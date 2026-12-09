import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { setSession, setActorPlan } from "../src/features/account/actor.ts";
import {
  readPostOfferings,
  postOfferingLinks,
  type DeviceOfferSource,
} from "../src/features/listings/post-offerings.ts";
import {
  submitReport,
  reviewReport,
} from "../src/features/activity/activity-store.ts";
import { setBlocked } from "../src/features/account/follows.ts";
import { setStaffRole } from "../src/features/membership/staff-role.ts";
import {
  activePlacements,
  attachService,
  saveListing,
  type ProfileListing,
} from "../src/features/listings/storage.ts";
import {
  officialIn,
  externalIn,
  marketConfig,
  saveMarketRules,
  permittedProducts,
  externalProducts,
} from "../src/features/shop/catalog.ts";
import {
  adjustItem,
  cartLines,
  startOrder,
  actOnOrder,
  readShop,
} from "../src/features/shop/orders.ts";
class MemoryStorage {
  #map = new Map<string, string>();
  get length() {
    return this.#map.size;
  }
  key(i: number) {
    return [...this.#map.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.#map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.#map.set(k, v);
  }
  removeItem(k: string) {
    this.#map.delete(k);
  }
}
beforeEach(() => {
  Object.defineProperty(globalThis, "navigator", {
    value: {},
    configurable: true,
  });
  const localStorage = new MemoryStorage();
  Object.defineProperty(globalThis, "localStorage", {
    value: localStorage,
    configurable: true,
  });
  Object.defineProperty(globalThis, "window", {
    value: Object.assign(new EventTarget(), {
      localStorage,
      sessionStorage: new MemoryStorage(),
    }),
    configurable: true,
  });
  setSession("salon");
});
const service: ProfileListing = {
  id: "s1",
  ownerId: "salon",
  name: "Knotless refresh",
  kind: "service",
  country: "GH",
  areas: ["Spintex"],
  category: "Braids",
  description: "Example service",
  example: "own",
  image: "/media/braids-sm.webp",
  active: true,
  createdAt: 0,
};
const target = {
  id: "soft-knotless-braids",
  ownerId: "ama-mensah",
  category: "Braids",
  country: "GH",
  locality: "Osu",
};
test("placements enforce every operating area, relevance, creator control and blocks across active accounts", async () => {
  await saveListing(service);
  await attachService(target, service.id);
  await attachService(target, service.id);
  assert.equal(activePlacements(target).length, 1);
  await saveListing({ ...service, areas: ["Spintex", "Osu"] });
  assert.equal(activePlacements(target).length, 0);
  await assert.rejects(attachService(target, service.id), /operating area/);
  setActorPlan("Max");
  await attachService(target, service.id);
  await assert.rejects(
    attachService({ ...target, category: "Locs" }, service.id),
    /relevant/,
  );
  setSession("ama-mensah");
  setActorPlan("Pro");
  assert.equal(
    activePlacements({ ...target, refuseAlternatives: true }).length,
    0,
  );
  setBlocked("salon", true);
  assert.equal(activePlacements(target).length, 0);
  setSession("personal");
  await assert.rejects(
    saveListing({ ...service, name: "Other owner" }),
    /owns/,
  );
});
test("checkout records goods, customer decisions and refunds separately, once per transition", async () => {
  await adjustItem("comb", 2);
  const cart = JSON.stringify(cartLines(readShop().cart));
  await assert.rejects(startOrder("delivery", "NG", "Yaba", cart), /eligible/);
  const id = await startOrder("delivery", "GH", "Osu", cart);
  await assert.rejects(
    startOrder("delivery", "GH", "Osu", cart),
    /bag changed/,
  );
  await actOnOrder(id, "issue-quote");
  await actOnOrder(id, "decline-quote");
  assert.equal(readShop().orders[0].stage, "refund-pending");
  await actOnOrder(id, "confirm-refund");
  await assert.rejects(actOnOrder(id, "confirm-refund"));
  assert.deepEqual(
    readShop().orders[0].payments.map((p) => [p.role, p.amount]),
    [
      ["goods", 76],
      ["refund", 76],
    ],
  );
  await adjustItem("pick", 1);
  const second = await startOrder(
    "delivery",
    "GH",
    "Labone",
    JSON.stringify(cartLines(readShop().cart)),
  );
  await assert.rejects(actOnOrder(second, "pay-delivery"));
  await actOnOrder(second, "issue-quote");
  await actOnOrder(second, "accept-quote");
  await actOnOrder(second, "pay-delivery");
  assert.deepEqual(
    readShop().orders[0].payments.map((p) => [p.role, p.amount]),
    [
      ["goods", 45],
      ["delivery", 30],
    ],
  );
  setSession("personal");
  assert.equal(readShop().orders.length, 0);
});
test("independent operator controls gate products, external links, countries and new sales", async () => {
  const rules = marketConfig();
  assert.equal(officialIn("GH"), true);
  assert.equal(externalIn("NG"), false);
  assert.throws(
    () => saveMarketRules({ ...rules, officialEnabled: false }, "pause"),
    /operator/,
  );
  setStaffRole("salon", "Shop operator");
  saveMarketRules(
    {
      ...rules,
      externalCountries: ["NG"],
      officialCategories: ["Accessories"],
    },
    "Check market roll-out",
  );
  assert(permittedProducts("GH").every((p) => p.category === "Accessories"));
  assert.equal(externalIn("GH"), false);
  assert.equal(externalIn("NG"), true);
  await assert.rejects(adjustItem("comb", 1), /unavailable/);
  assert(
    externalProducts.every(
      (p) =>
        p.url.startsWith("https://flairoc.com/intl/buy/") &&
        !("price" in p) &&
        !("currency" in p),
    ),
  );
});

test("feed links open eligible own products and third-party services; changes update each independently", async () => {
  const post = { ...target, id: "member-post", ownerId: "personal" };
  const device: DeviceOfferSource = {
    visible: true,
    photo: false,
    offer: {
      kind: "product",
      listingId: "oil",
      name: "Hair oil",
      locality: "Osu",
      country: "GH",
    },
  };
  const product: ProfileListing = {
    ...service,
    id: "oil",
    ownerId: "personal",
    name: "Hair oil",
    kind: "product",
  };
  const links = () => postOfferingLinks(readPostOfferings(post, device));
  setSession("personal");
  await saveListing(product);
  setSession("salon");
  await saveListing(service);
  await attachService(post, service.id);
  setSession("ama-mensah");
  assert.deepEqual(links(), [
    { label: "Product attached", hash: "#original-service" },
    { label: "Service available", hash: "#services" },
  ]);
  const receipt = submitReport(
    "attachment",
    post.id + "/" + service.id,
    service.name,
    "Misleading offering",
    "",
  );
  setStaffRole("ama-mensah", "Moderator");
  reviewReport(receipt, "Remove this placement", true);
  assert.deepEqual(
    links().map((link) => link.label),
    ["Product attached"],
  );
  setSession("salon");
  await assert.rejects(attachService(post, service.id), /after review/);
  setSession("personal");
  await saveListing({ ...product, active: false });
  assert.deepEqual(links(), []);
});

test("private, moderated, blocked, unowned, missing and out-of-plan offers cannot advertise on a post", async () => {
  const post = { ...target, id: "history", ownerId: "salon" };
  const device: DeviceOfferSource = {
    visible: true,
    photo: true,
    offer: {
      kind: "service",
      name: "Legacy service",
      locality: "Spintex",
      country: "GH",
    },
  };
  const links = (source = device) =>
    postOfferingLinks(readPostOfferings(post, source));
  assert.equal(links().length, 1);
  assert.equal(links({ ...device, photo: false }).length, 0);
  assert.equal(links({ ...device, visible: false }).length, 0);
  setActorPlan("Free");
  assert.equal(links().length, 0);
  setActorPlan("Basic");
  setSession("personal");
  setBlocked("salon", true);
  assert.equal(links().length, 0);
  setBlocked("salon", false);
  const offer = {
    kind: "product" as const,
    name: "Hair oil",
    locality: "Osu",
    listingId: "p1",
  };
  assert.equal(links({ ...device, offer }).length, 0);
  const product = {
    ...service,
    id: "p1",
    ownerId: "personal",
    kind: "product" as const,
  };
  await saveListing(product);
  assert.equal(links({ ...device, offer }).length, 0);
  const report = submitReport(
    "post",
    "device:salon:history",
    "History",
    "Spam or scam",
    "",
  );
  setStaffRole("personal", "Moderator");
  reviewReport(report, "Hide the post", true);
  assert.deepEqual(links(), []);
});

test("a moderator can hide the original offer without suppressing other providers on the same post", async () => {
  const post = { ...target, id: "p", ownerId: "personal" };
  await saveListing(service);
  await attachService(post, service.id);
  setSession("personal");
  const product: ProfileListing = {
    ...service,
    id: "own",
    ownerId: "personal",
    kind: "product",
  };
  await saveListing(product);
  setSession("ama-mensah");
  const report = submitReport(
    "offer",
    product.id,
    product.name,
    "Misleading offering",
    "",
  );
  setStaffRole("ama-mensah", "Moderator");
  reviewReport(report, "Hide the listing", true);
  const result = readPostOfferings(post, {
    visible: true,
    photo: true,
    offer: {
      kind: "product",
      listingId: product.id,
      name: product.name,
      locality: "Osu",
    },
  });
  assert.equal(result.owned, null);
  assert.deepEqual(postOfferingLinks(result), [
    { label: "Service available", hash: "#services" },
  ]);
});
