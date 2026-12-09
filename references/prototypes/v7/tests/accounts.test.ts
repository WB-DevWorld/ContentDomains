import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { IDBFactory } from "fake-indexeddb";
import {
  actorStorageKey,
  communityAccounts,
  destination,
  getActorId,
  getActorPlan,
  setActorPlan,
  setSession,
} from "../src/features/account/actor.ts";
import {
  getFollows,
  getFollowers,
  isBlocked,
  setBlocked,
  toggleFollow,
} from "../src/features/account/follows.ts";
import {
  freshDraft,
  readDraft,
  writeDraft,
} from "../src/features/studio/draft-store.ts";
import {
  createEnquiry,
  closeThread,
  messages,
  myReports,
  reply,
  submitReport,
  threadStatus,
  threads,
} from "../src/features/activity/activity-store.ts";
class StorageMock {
  #values = new Map<string, string>();
  get length() {
    return this.#values.size;
  }
  key(i: number) {
    return [...this.#values.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.#values.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.#values.set(k, v);
  }
  removeItem(k: string) {
    this.#values.delete(k);
  }
}
beforeEach(() => {
  const localStorage = new StorageMock(),
    sessionStorage = new StorageMock();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), { localStorage, sessionStorage }),
  });
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    value: new IDBFactory(),
  });
});
test("account context partitions the original personal database, organization drafts and membership", async () => {
  assert.equal(getActorId(), "guest");
  setSession("personal");
  const personal = await readDraft();
  await writeDraft({ ...freshDraft(), title: "My original draft" }, personal);
  setActorPlan("Plus");
  assert.equal(actorStorageKey("legacy"), "legacy");
  setSession("salon");
  assert.equal(getActorPlan(), "Pro");
  assert.equal((await readDraft()).draft.title, "");
  assert.notEqual(actorStorageKey("legacy"), "legacy");
  setSession("personal");
  assert.equal((await readDraft()).draft.title, "My original draft");
  assert.equal(getActorPlan(), "Plus");
  window.localStorage.setItem(
    "matlao:membership-term:personal",
    JSON.stringify({ plan: "Plus", end: Date.now() - 1 }),
  );
  assert.equal(getActorPlan(), "Free");
  assert.equal(destination("//other.example/"), "/");
  assert.equal(
    destination("/look/soft-knotless-braids/#services"),
    "/look/soft-knotless-braids/#services",
  );
});
test("Free incoming follow gate is reversible and preserves earlier followers", () => {
  setSession("salon");
  assert.match(toggleFollow("personal"), /20/);
  setSession("personal");
  const eligible = communityAccounts
    .filter((a) => a.id.startsWith("editorial-") && a.plan !== "Free")
    .slice(0, 20);
  assert.equal(eligible.length, 20);
  for (const a of eligible) assert.equal(toggleFollow(a.id), "");
  assert.equal(getFollows().length, 20);
  setSession("salon");
  assert.equal(toggleFollow("personal"), "");
  setSession("personal");
  toggleFollow(eligible[0].id);
  assert.deepEqual(getFollowers(), ["salon"]);
  setSession("ama-mensah");
  assert.match(toggleFollow("personal"), /20/);
  setSession("personal");
  setBlocked("salon", true);
  assert.equal(isBlocked("salon", "personal"), true);
  assert.deepEqual(getFollowers(), []);
  setBlocked("salon", false);
  assert.equal(isBlocked("salon", "personal"), false);
});
test("thread snapshots are stable, visible only to participants and close to replies", () => {
  const offer = {
    id: "offer1",
    providerId: "salon",
    providerName: "Osu Curl Club",
    kind: "service" as const,
    title: "Twist consult",
    locality: "Osu",
    postSlug: "example",
  };
  setSession("personal");
  const { id } = createEnquiry(offer, "Do you offer this length?");
  assert.equal(
    createEnquiry({ ...offer, title: "Renamed" }, "Another question").existing,
    true,
  );
  assert.equal(threads()[0].offer.title, "Twist consult");
  setSession("ama-mensah");
  assert.deepEqual(threads(), []);
  assert.throws(() => reply(id, "intercept"), /unavailable/);
  setSession("salon");
  reply(id, "Yes, let’s discuss it.");
  assert.equal(threadStatus(threads()[0]), "Responded");
  setSession("personal");
  assert.equal(messages(id)[0].by, "salon");
  closeThread(id);
  assert.throws(() => reply(id, "again"), /closed/);
});
test("reports generate account-specific receipts and stop reported enquiry replies", () => {
  setSession("personal");
  const { id } = createEnquiry(
    {
      id: "p",
      providerId: "salon",
      providerName: "Osu Curl Club",
      kind: "product",
      title: "Comb",
      locality: "Osu",
    },
    "Available?",
  );
  const receipt = submitReport(
    "enquiry",
    id,
    "Comb enquiry",
    "Spam or scam",
    "Please review.",
  );
  assert.equal(myReports()[0].id, receipt);
  assert.equal(threadStatus(threads()[0]), "Reported");
  setSession("salon");
  assert.deepEqual(myReports(), []);
  assert.throws(() => reply(id, "hello"), /closed/);
});

test("moderator review can hide a reported post and the reporter can request reconsideration", async () => {
  const { allReports, appealReport, hiddenPostIds, reviewReport } =
    await import("../src/features/activity/activity-store.ts");
  const { setStaffRole } =
    await import("../src/features/membership/staff-role.ts");
  setSession("personal");
  const receipt = submitReport(
    "post",
    "copper-locs",
    "Copper locs",
    "Copyright or permission",
    "Please check the source.",
  );
  assert.deepEqual(hiddenPostIds(), []);
  setSession("salon");
  assert.deepEqual(allReports(), []);
  assert.throws(() => reviewReport(receipt, "ok"), /moderator/);
  setStaffRole("salon", "Moderator");
  assert.equal(allReports()[0].id, receipt);
  reviewReport(receipt, "Source pending", true);
  assert.deepEqual(hiddenPostIds(), ["copper-locs"]);
  setSession("personal");
  appealReport(receipt, "Source release provided.");
  assert.equal(myReports()[0].state, "Review requested");
  setSession("salon");
  reviewReport(receipt, "Source release reviewed", false);
  assert.deepEqual(hiddenPostIds(), []);
  setStaffRole("salon", null);
});

test("involuntary block shortfall permits new follows for 72 hours, deliberate unfollow ends grace", async (t) => {
  const { incomingGraceUntil } =
    await import("../src/features/account/follows.ts");
  let clock = 1700000000000;
  t.mock.method(Date, "now", () => clock);
  setSession("personal");
  const accounts = communityAccounts
    .filter((a) => a.id.startsWith("editorial-") && a.plan !== "Free")
    .slice(0, 19);
  for (const a of accounts) toggleFollow(a.id);
  toggleFollow("esi-owusu");
  setSession("esi-owusu");
  setBlocked("personal", true);
  assert.equal(incomingGraceUntil("personal"), clock + 72 * 3600000);
  setSession("salon");
  assert.equal(toggleFollow("personal"), "");
  clock += 72 * 3600000;
  setSession("ama-mensah");
  assert.match(toggleFollow("personal"), /20/);
  setSession("personal");
  assert.deepEqual(getFollowers(), ["salon"]);
  clock -= 24 * 3600000;
  toggleFollow(accounts[0].id);
  assert.equal(incomingGraceUntil("personal"), 0);
});

test("moderating a comment never hides the enclosing post", async () => {
  const { hiddenObjectIds, hiddenPostIds, reviewReport } =
    await import("../src/features/activity/activity-store.ts");
  const { setStaffRole } =
    await import("../src/features/membership/staff-role.ts");
  setSession("personal");
  const id = submitReport(
    "comment",
    "look/one",
    "Example",
    "Other",
    "Review please.",
  );
  setSession("salon");
  setStaffRole("salon", "Moderator");
  reviewReport(id, "Comment hidden", true);
  assert.deepEqual(hiddenObjectIds("comment"), ["look/one"]);
  assert.deepEqual(hiddenPostIds(), []);
  setStaffRole("salon", null);
});

test("ordinary closure allows a new enquiry, repeated sends retain one open episode and old snapshots", async () => {
  const offer = {
    id: "braid-offer",
    providerId: "salon",
    providerName: "Osu Curl Club",
    kind: "service" as const,
    title: "Braids in Osu",
    locality: "Osu",
    postSlug: "braid-post",
    priceLabel: "GHS 250",
  };
  const { sendEnquiry } =
    await import("../src/features/activity/activity-store.ts");
  setSession("personal");
  const first = await sendEnquiry(offer, "Is Tuesday available?");
  setSession("salon");
  closeThread(first.id);
  setSession("personal");
  const revised = { ...offer, priceLabel: "GHS 275" };
  const [second, duplicate] = await Promise.all([
    sendEnquiry(revised, "Is Friday free?"),
    sendEnquiry(revised, "Is Friday free?"),
  ]);
  assert.notEqual(second.id, first.id);
  assert.equal(duplicate.id, second.id);
  assert.equal(threads().length, 2);
  assert.equal(
    threads().find((t) => t.id === first.id)?.offer.priceLabel,
    "GHS 250",
  );
  assert.equal(
    threads().find((t) => t.id === second.id)?.offer.priceLabel,
    "GHS 275",
  );
  submitReport(
    "enquiry",
    second.id,
    "Braids conversation",
    "Other",
    "Please review.",
  );
  closeThread(second.id);
  assert.throws(() => createEnquiry(revised, "Third try"), /reported/);
  setSession("salon");
  setBlocked("personal", true);
  setSession("personal");
  assert.throws(
    () => createEnquiry({ ...offer, id: "another" }, "New service?"),
    /cannot receive/,
  );
});
