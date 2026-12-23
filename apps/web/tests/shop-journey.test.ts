import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { NO_REFINE, facetsOf, refineFromSearch, refineProducts, withRefine } from "../src/features/connected/shop-refine.ts";
import { guestBagRaw, moveGuestBag, movedMessage, parseGuestBag, parseSeen, rememberSeen, seenRaw, setGuestQuantity } from "../src/features/connected/shop-local.ts";
import { checkedMessage, choicesLine, deliverySentence, isNew, lengthInches, lengthPlace, lookTag, lowStock, orderSteps } from "../src/features/connected/shop-journey.ts";
import { fetchShareProduct, productMetadata } from "../src/features/connected/link-preview.ts";

// M-144: the shop's shelf, bag, orders and product pages.
const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
function device() {
  const kept = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } } });
  return kept;
}
const wig = { price: 180, stock: 9, variable: true, variations: [
  { id: "w-14", price: 180, stock: 4, image: null, sku: null, attributes: { Length: "14 in" } },
  { id: "w-18", price: 260, stock: 0, image: null, sku: null, attributes: { Length: "18 in" } },
  { id: "w-22", price: 320, stock: 5, image: null, sku: null, attributes: { Length: "22 in" } },
] };
const comb = { price: 38, stock: 3 };

test("price and option filters must fit one thing a shopper can actually buy", () => {
  const all = [wig, comb];
  assert.deepEqual(refineProducts(all, NO_REFINE, true), all);
  assert.deepEqual(refineProducts(all, { prices: ["0-50"], options: [] }, true), [comb]);
  assert.deepEqual(refineProducts(all, { prices: ["250-500"], options: ["Length:22 in"] }, true), [wig]);
  assert.deepEqual(refineProducts(all, { prices: ["100-250"], options: ["Length:22 in"] }, true), [], "another length's price does not count");
  assert.deepEqual(refineProducts(all, { prices: [], options: ["Length:18 in"] }, true), []);
  assert.deepEqual(refineProducts(all, { prices: [], options: ["Length:18 in"] }, false), [wig]);
});

test("a sold-out option is not offered as a filter unless out of stock is shown", () => {
  assert.deepEqual(facetsOf([wig, comb], true).options, [{ name: "Length", options: ["14 in", "22 in"] }]);
  assert.deepEqual(facetsOf([wig, comb], false).options[0].options, ["14 in", "18 in", "22 in"]);
});

test("filters survive in the address and ignore nonsense", () => {
  const refine = { prices: ["0-50"], options: ["Length:18 in"] };
  assert.deepEqual(refineFromSearch(withRefine("?q=wig", refine)), refine);
  assert.match(withRefine("?q=wig", refine), /q=wig/);
  assert.deepEqual(refineFromSearch("?price=9-1").prices, []);
  assert.equal(withRefine("", NO_REFINE), "");
});

test("a visitor's bag stays on the device, survives damage and moves once at sign-in", async () => {
  device();
  assert.ok(setGuestQuantity("med-a", 2) && setGuestQuantity("med-b", 1) && setGuestQuantity("med-c", 1));
  assert.deepEqual(parseGuestBag('[{"id":"<x>","quantity":1},{"id":"ok","quantity":-1},null]'), []);
  assert.deepEqual(parseGuestBag("{broken"), []);
  const puts: [string, number][] = [];
  const result = await moveGuestBag([{ productId: "med-a", quantity: 1 }], async (id, quantity) => {
    if (id === "med-b") throw new Error("refused");
    if (id === "med-c") throw new Error("offline");
    puts.push([id, quantity]);
  }, error => (error as Error).message === "refused");
  assert.deepEqual(puts, [["med-a", 3]], "added to what the account already had");
  assert.deepEqual(result, { moved: 1, refused: 1, kept: 1 });
  assert.deepEqual(parseGuestBag(guestBagRaw()), [{ id: "med-c", quantity: 1 }], "only the line that failed for now stays");
  assert.ok(movedMessage(result));
  // Closing the page before the shop answers keeps the line; stock already known caps the total.
  setGuestQuantity("med-c", 5);
  await moveGuestBag([{ productId: "med-c", quantity: 1, stock: 3 }], async (_, quantity) => { assert.equal(parseGuestBag(guestBagRaw()).length, 1); assert.equal(quantity, 3); }, () => false);
  assert.equal(guestBagRaw(), "");
});

test("recently viewed keeps the newest first, once each, and at most twelve", () => {
  device();
  for (let n = 0; n < 15; n++) rememberSeen({ id: "p" + n, title: "P" + n, image: null, price: 1, variable: false, currency: "GHS" });
  rememberSeen({ id: "p10", title: "P10", image: null, price: 1, variable: false, currency: "GHS" });
  const seen = parseSeen(seenRaw());
  assert.equal(seen.length, 12);
  assert.equal(seen[0].id, "p10");
  assert.equal(new Set(seen.map(item => item.id)).size, 12);
});

test("delivery wording matches how each shop really charges", () => {
  const settings = { deliveryCountries: ["GH"], pickupEnabled: true, pickupDesk: "Osu", countries: { GH: "Ghana" } };
  assert.match(deliverySentence([{ store: { mode: "sell" } }], settings), /before you pay/);
  assert.match(deliverySentence([{ store: { mode: "sell" } }], settings), /^Delivery in Ghana\. Your bag shows the choices/, "never limited to the listed areas: a bus station serves the rest (M-151)");
  assert.match(deliverySentence([{ store: { mode: "sell" } }], { ...settings, deliveryAreas: ["Osu", "Labone"] }), /^Delivery in Ghana\./);
  assert.match(deliverySentence([{}], settings), /pay for the goods, then approve/);
  assert.equal(deliverySentence([{ store: { mode: "redirect" } }], settings), "");
  assert.equal(deliverySentence([{ store: { mode: "sell" } }], { ...settings, deliveryAreas: [] }), "", "no listed area means pickup only");
});

test("small helpers say only what is known", () => {
  assert.equal(lengthInches("18 in"), 18);
  assert.equal(lengthInches("Large"), null);
  assert.equal(lengthPlace(14), "at the shoulders");
  assert.equal(lowStock(2), "Only 2 left");
  assert.equal(lowStock(99) + lowStock(0), "");
  assert.equal(choicesLine([{ name: "Length", options: ["a", "b"] }, { name: "Cap", options: ["x"] }]), "2 lengths");
  assert.equal(lookTag({ title: "Knotless braiding hair", category: "Hair" }), "braids");
  assert.equal(lookTag({ title: "Vinyl gloves", category: "Shop" }), null);
  assert.equal(isNew(null, Date.now()), false);
});

test("a shared product shows its name, price and photo, and a missing one stays generic", async () => {
  const product = (over: object) => ({ product: { id: "med-1", title: "Body wave wig", description: "Soft.", price: 450.5, stock: 3, variable: true, image: "https://shop.matlao.com/w.jpg", ...over } });
  const deps = (body: object, status = 200) => ({ apiOrigin: "http://api", fetcher: async () => new Response(JSON.stringify(body), { status }) });
  const found = productMetadata(await fetchShareProduct("med-1", deps(product({}))), "https://matlao.com");
  assert.equal(found.openGraph?.title, "Body wave wig · From GHS 450.50");
  assert.deepEqual(found.openGraph?.images, [{ url: "https://shop.matlao.com/w.jpg", alt: "Body wave wig" }]);
  assert.deepEqual(found.robots, { index: false, follow: false });
  assert.match(String(productMetadata(await fetchShareProduct("med-1", deps(product({ stock: 0 }))), null).openGraph?.title), /Out of stock/);
  assert.equal((await fetchShareProduct("med-1", deps(product({ image: "javascript:alert(1)" }))))?.image, null);
  assert.equal(await fetchShareProduct("../x", deps(product({}))), null);
  assert.equal(await fetchShareProduct("med-1", deps({}, 404)), null);
  assert.equal(productMetadata(null, "https://matlao.com").openGraph?.title, "Matlao");
});

test("the bag and orders have their own pages, and old links still arrive", () => {
  assert.match(read("src/app/shop/bag/page.tsx"), /view="bag"/);
  assert.match(read("src/app/shop/orders/page.tsx"), /view="orders"/);
  const shop = read("src/features/connected/Shop.tsx");
  assert.match(shop, /#ms-bag"\) router\.replace\("\/shop\/bag\/"\)/);
  assert.match(shop, /#ms-orders"\) router\.replace\("\/shop\/orders\/"/);
  assert.match(read("src/features/connected/ShopReturn.tsx"), /\/shop\/orders\//);
  assert.doesNotMatch(read("src/features/connected/ShopProduct.tsx"), /\/shop\/#ms-bag/);
});

test("looks under a product come from the feed, never from recorded searches, and never claim the product was used", () => {
  const looks = read("src/features/connected/ShopLooks.tsx");
  assert.doesNotMatch(looks, /api\/search/);
  assert.match(looks, /"\/explore\/\?q=" \+ encodeURIComponent\("#" \+ tag\)/);
  assert.match(looks, /may not have used this product/);
});

test("order progress shows only what the shop has confirmed", () => {
  const now = (order: Parameters<typeof orderSteps>[0]) => orderSteps(order)?.find(step => step.state === "now")?.label;
  assert.equal(now({ stage: "awaiting-payment", method: "delivery", backend: "medusa" }), "Payment", "never says paid before it is");
  assert.equal(now({ stage: "pickup", method: "pickup", backend: "medusa" }), "Being prepared");
  assert.equal(now({ stage: "pickup", method: "pickup", backend: "medusa", readyAt: "2026-12-22" }), "Ready to collect");
  for (const stage of ["awaiting-quote", "quote-ready", "delivery-due", "quote-expired"]) assert.equal(now({ stage, method: "delivery" }), "Delivery payment", "not paid yet");
  assert.equal(now({ stage: "ready-to-dispatch", method: "delivery" }), "Being prepared");
  assert.equal(now({ stage: "dispatched", method: "delivery", backend: "medusa" }), "On its way");
  assert.equal(orderSteps({ stage: "dispatched", method: "delivery" })?.at(-1)?.label, "On its way", "the original shop never reports arrival");
  assert.ok(orderSteps({ stage: "dispatched", method: "delivery", backend: "medusa", deliveredAt: "2026-12-22" })?.every(step => step.state === "done"));
  for (const stage of ["cancelled", "refunded", "refund-pending", "needs-review"]) assert.equal(orderSteps({ stage, method: "pickup" }), null);
});

test("the shop's styles never touch another page's classes", () => {
  const css = read("src/features/connected/shop-front.css");
  assert.doesNotMatch(css, /\.sf-/, "sf- belongs to the feed, which loads this file through its shop rail");
});

test("a closed order is never announced as paid (M-151)", () => {
  assert.equal(checkedMessage(["awaiting-payment"]), "");
  assert.match(checkedMessage(["cancelled", "awaiting-payment"]), /closed without a confirmed payment/);
  assert.match(checkedMessage(["needs-review"]), /checking a payment/);
  assert.match(checkedMessage(["cancelled", "pickup"]), /Payment confirmed/);
});
