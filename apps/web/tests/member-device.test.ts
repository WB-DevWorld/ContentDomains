import { readFileSync } from "node:fs";
import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { keepDelivery, readDelivery } from "../src/features/connected/delivery-draft.ts";
import { forgetMember, listsAreAMembers, memberGone, memberHere, memberUnsure } from "../src/features/connected/member-device.ts";
import { isMarkOf, markOf } from "../src/features/connected/member-mark.ts";
import { compareRaw, guestBagRaw, parseCompare, parseGuestBag, parseSeen, rememberSeen, seenRaw, setCompared, setGuestQuantity } from "../src/features/connected/shop-local.ts";
import { keepDraft, readDraft } from "../src/features/connected/shop-momo.ts";
import { readProgress, saveProgress } from "../src/features/connected/promote-plan.ts";

// EA-111 and EA-187: what stays on a device, and for whom.
class Kept {
  constructor(from: object = {}) { Object.assign(this, from); }
  getItem(key: string): string | null { return Object.hasOwn(this, key) ? (this as Record<string, unknown>)[key] as string : null; }
  setItem(key: string, value: string) { (this as Record<string, unknown>)[key] = value; }
  removeItem(key: string) { delete (this as Record<string, unknown>)[key]; }
}
const tab = (kept: object) => Object.assign(globalThis, { sessionStorage: kept });
let shared: Kept;
beforeEach(() => { shared = new Kept(); Object.assign(globalThis, { localStorage: shared }); tab(new Kept()); memberUnsure(); });

const ama = "3f0c6a52-1111-4a4a-8a8a-000000000001", kofi = "3f0c6a52-1111-4a4a-8a8a-000000000002";
const post = "3f0c6a52-2222-4a4a-8a8a-000000000003";
const look = (id: string) => rememberSeen({ id, title: id, image: null, price: 5, variable: false, currency: "GHS" });
const seen = () => parseSeen(seenRaw()).map(item => item.id);
const compared = () => parseCompare(compareRaw());
const bag = () => parseGuestBag(guestBagRaw());
const promote = () => saveProgress({ owner: ama, at: Date.now(), draft: null, choices: { postId: post, country: "GH", place: null, budget: "15", countFor: null, interests: [], dayparts: [], placements: [], weekly: 2 } });
/** Ama signed in, with something of every kind on the device. */
function amaWasHere() {
  memberHere(ama);
  look("comb"); setCompared("comb", true); promote();
  keepDraft("order-1", { transactionId: "123456", screenshot: "", name: "" });
  keepDelivery(ama, { picked: "delivery-station", details: { town: "Tamale" } });
}
const nothingOfAma = () => {
  assert.deepEqual([seen(), compared(), bag()], [[], [], []]);
  assert.equal(readProgress(ama), null); assert.equal(readDraft("order-1").transactionId, ""); assert.equal(readDelivery(ama), null);
};

test("a different member who signs in finds nothing of the one before", () => {
  amaWasHere(); setGuestQuantity("not-moved-yet", 1);
  memberHere(kofi);
  nothingOfAma();
  look("wrap"); memberHere(kofi); memberHere(kofi);
  assert.deepEqual(seen(), ["wrap"], "his own list is not cleared by later checks");
});

test("when a sign-in just ends, a guest sees no lists and the same member gets everything back", () => {
  amaWasHere();
  assert.equal(listsAreAMembers(), true, "while the page still asks who is there, the list waits");
  memberGone(); memberGone();
  assert.deepEqual([seen(), compared()], [[], []]);
  assert.equal(listsAreAMembers(), false, "what a guest looks at next is shown to the guest");
  look("wrap"); setCompared("wrap", true); setGuestQuantity("wrap", 2);
  memberHere(ama);
  assert.deepEqual(seen(), ["wrap", "comb"]); assert.deepEqual(compared(), ["comb", "wrap"]); assert.deepEqual(bag(), [{ id: "wrap", quantity: 2 }]);
  assert.ok(readProgress(ama)); assert.equal(readDraft("order-1").transactionId, "123456"); assert.equal(readDelivery(ama)?.details.town, "Tamale");
});

test("a guest's bag moves into the account they sign in to, also after somebody else's sign-in ended", () => {
  setGuestQuantity("pick", 1); memberHere(ama);
  assert.deepEqual(bag(), [{ id: "pick", quantity: 1 }], "a first sign-in on this device touches nothing");
  memberGone();
  assert.deepEqual(bag(), [], "a line that had not moved yet is Ama's");
  setGuestQuantity("wrap", 2); look("wrap");
  memberHere(kofi);
  assert.deepEqual(bag(), [{ id: "wrap", quantity: 2 }]); assert.deepEqual(seen(), ["wrap"]);
  assert.equal(readProgress(ama), null); assert.equal(readDraft("order-1").transactionId, "");
  forgetMember(); memberHere(ama);
  assert.deepEqual(bag(), [], "and what was put away for her is gone since he signed in");
});

/** Somebody opens a page: it does not know yet who they are, and the shop can be used already. */
const pickMeanwhile = () => { memberUnsure(); look("wrap"); setCompared("wrap", true); setGuestQuantity("wrap", 2); setGuestQuantity("comb", 3); };

test("what a guest picks before the page knows that the sign-in ended stays the guest's", () => {
  amaWasHere(); setGuestQuantity("comb", 1);
  pickMeanwhile();
  assert.deepEqual(bag(), [{ id: "comb", quantity: 3 }, { id: "wrap", quantity: 2 }], "nothing moves while the page asks");
  memberGone(); memberGone();
  assert.deepEqual([seen(), compared()], [["wrap"], ["wrap"]]);
  assert.deepEqual(bag(), [{ id: "comb", quantity: 2 }, { id: "wrap", quantity: 2 }], "one comb was Ama's");
  const his = shared.getItem("matlao:guest-bag");
  memberHere(kofi);
  assert.equal(shared.getItem("matlao:guest-bag"), his); assert.deepEqual(seen(), ["wrap"]);
  assert.doesNotMatch(JSON.stringify(shared), /"away"|"theirs"/, "nothing of hers is left");
});

test("the same when the check fails first, and when another member is the first answer", () => {
  amaWasHere(); pickMeanwhile(); setCompared("comb", false);
  memberUnsure(); look("pick"); // Still no answer, and another page.
  memberHere(kofi);
  assert.deepEqual([seen(), compared()], [["pick", "wrap"], ["wrap"]]); assert.deepEqual(bag().map(line => line.id), ["wrap", "comb"]);
  assert.equal(readProgress(ama), null);
});

test("the member before gets back their own lists, not what a guest took out of them", () => {
  amaWasHere(); setGuestQuantity("comb", 1);
  memberUnsure(); setCompared("comb", false); setGuestQuantity("comb", 0);
  memberGone();
  assert.deepEqual([seen(), compared(), bag()], [[], [], []]);
  memberHere(ama);
  assert.deepEqual([seen(), compared(), bag()], [["comb"], ["comb"], [{ id: "comb", quantity: 1 }]]);
});

test("a signed-in member who is quicker than the check keeps everything, in every tab", () => {
  amaWasHere(); pickMeanwhile();
  assert.deepEqual([seen(), compared()], [["wrap", "comb"], ["comb", "wrap"]]);
  memberHere(ama); memberHere(ama);
  assert.deepEqual([seen(), compared()], [["wrap", "comb"], ["comb", "wrap"]]); assert.deepEqual(bag(), [{ id: "wrap", quantity: 2 }, { id: "comb", quantity: 3 }]);
  // All of that is hers now: when her sign-in ends, a guest sees none of it.
  memberGone(); assert.deepEqual([seen(), compared(), bag()], [[], [], []]);
});

test("no room for the copy: the lists stay whole", () => {
  amaWasHere(); memberUnsure();
  const write = shared.setItem; let full = true;
  Object.defineProperty(shared, "setItem", { value(key: string, value: string) { if (full && key === "matlao:member-device") throw new Error("full"); write.call(shared, key, value); }, configurable: true, enumerable: false });
  look("wrap"); assert.equal(listsAreAMembers(), true); assert.deepEqual(seen(), ["wrap", "comb"]);
  full = false; memberHere(ama); assert.deepEqual(seen(), ["wrap", "comb"]);
});

test("each tab clears its own forms when it hears of another member, or of a sign-out in another tab", () => {
  const first = new Kept(), second = new Kept();
  tab(first); amaWasHere();
  tab(second); memberHere(ama); keepDraft("order-2", { transactionId: "777777", screenshot: "", name: "" });
  tab(first); memberHere(kofi); look("wrap");
  tab(second); assert.equal(readDraft("order-2").transactionId, "777777"); memberHere(kofi);
  assert.equal(readDraft("order-2").transactionId, ""); assert.deepEqual(seen(), ["wrap"], "his list is not cleared a second time");
  keepDraft("order-3", { transactionId: "888888", screenshot: "", name: "" });
  tab(first); forgetMember();
  tab(second); memberGone();
  assert.equal(readDraft("order-3").transactionId, "");
});

test("signing out by hand leaves nothing, and the mark names nobody", () => {
  amaWasHere();
  const marks = (shared.getItem("matlao:member-device") ?? "") + (globalThis.sessionStorage.getItem("matlao:member-tab") ?? "") + (globalThis.sessionStorage.getItem("matlao:delivery") ?? "");
  assert.ok(marks); assert.ok(!marks.includes(ama) && !marks.includes(ama.slice(0, 8)));
  assert.notEqual(markOf(ama), markOf(ama)); assert.ok(isMarkOf(markOf(ama), ama)); assert.ok(!isMarkOf(markOf(ama), kofi)); assert.ok(!isMarkOf("", ama) && !isMarkOf(null, ama));
  forgetMember(); nothingOfAma(); memberGone();
  look("wrap"); setGuestQuantity("wrap", 1); memberHere(kofi);
  assert.deepEqual([seen(), bag().length], [["wrap"], 1], "what a guest chose after that is the guest's");
});

test("a typed delivery comes back for its member only, checked, and without a tick nobody made", () => {
  const owner = JSON.stringify([ama, "account"]);
  const typed = { picked: "delivery-same-day", details: { area: "Osu", address: "12 Palm Street", whatsapp: "024 123 4567" } };
  assert.equal(readDelivery(owner), null);
  keepDelivery(owner, typed);
  assert.deepEqual(readDelivery(owner), typed); assert.equal("keepWhatsapp" in readDelivery(owner)!.details, false);
  assert.equal(readDelivery(JSON.stringify([kofi, "account"])), null); assert.equal(readDelivery(JSON.stringify([ama, "another account"])), null);
  keepDelivery(owner, { ...typed, details: { ...typed.details, keepWhatsapp: true } });
  assert.equal(readDelivery(owner)!.details.keepWhatsapp, true);
  keepDelivery(owner, { picked: "<b>", details: { area: 5, address: "x".repeat(201), phone: "024 123 4567", keepWhatsapp: "yes", accept: true } } as never);
  assert.deepEqual(readDelivery(owner), { picked: "", details: { phone: "024 123 4567" } });
  for (const broken of ["{", "[]", "5", "{\"who\":1}"]) { globalThis.sessionStorage.setItem("matlao:delivery", broken); assert.equal(readDelivery(owner), null); }
});

test("without storage, or with a full one, nothing fails", () => {
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("full"); }, removeItem() { throw new Error("blocked"); } };
  Object.assign(globalThis, { localStorage: blocked, sessionStorage: blocked });
  memberHere(ama); keepDelivery(ama, { picked: "", details: {} }); assert.equal(readDelivery(ama), null);
  memberGone(); memberHere(kofi); forgetMember(); assert.equal(listsAreAMembers(), false);
  // Full: the old mark goes rather than calling the new member a stranger at every check.
  Object.assign(globalThis, { localStorage: shared }); tab(new Kept()); memberHere(ama); look("comb");
  const write = shared.setItem; Object.defineProperty(shared, "setItem", { value() { throw new Error("full"); }, configurable: true, enumerable: false });
  memberHere(kofi); assert.deepEqual(seen(), []);
  Object.defineProperty(shared, "setItem", { value: write, configurable: true, enumerable: false });
  look("wrap"); memberHere(kofi); assert.deepEqual(seen(), ["wrap"]);
});

test("checkout and the session use these rules", () => {
  const read = (name: string) => readFileSync(new URL("../src/features/connected/" + name, import.meta.url), "utf8");
  const session = read("session.tsx");
  assert.ok(session.indexOf("memberHere(next.session.user.id)") > 0 && session.indexOf("memberHere(next.session.user.id)") < session.indexOf("setState(next);"), "cleared before a page hears of the new member");
  assert.match(session, /else if \(!next\.checking\) memberUnsure\(\);/);
  const shop = read("Shop.tsx");
  assert.match(shop, /useState<DeliveryDraft>\(NO_DRAFT\)/, "nothing is read from the device while drawing for the first time");
  assert.match(shop, /if \(readDelivery\(owner\)\) clearDelivery\(\);\s+if \(!stillHere\(\)\)/);
});
