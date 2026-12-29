import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { ApiError } from "../src/features/connected/api.ts";
import { LOOKS, findPlaced, unanswered } from "../src/features/connected/checkout-answer.ts";
import { notAddedText } from "../src/features/connected/shop-bag.ts";
import type { Bag } from "../src/features/connected/shop-catalog.ts";

// EA-190: the answer to "Pay now" never came. EA-191: "Add to bag" adds.
const wanted = [{ productId: "comb", quantity: 2 }];
const order = (id: string, more: object = {}) => ({ id, stage: "pickup", lines: [{ productId: "comb", quantity: 2, title: "Comb", unitPrice: 5 }], goodsPaymentUrl: null, ...more });
const bag = (lines: object[], orders: object[]) => ({ lines, orders, total: 0 }) as unknown as Bag;
const comb = { productId: "comb", quantity: 2 };
const lost = new ApiError("We could not reach Matlao.", 0, "connection_failed");
/** Answers in turn, the last one again and again; null is a read that failed. */
function run(answers: (Bag | null)[], error: unknown = lost, known: string[] = ["old"]) {
  let looks = 0;
  const found = findPlaced(async () => { const next = answers[Math.min(looks++, answers.length - 1)]; if (!next) throw lost; return next; }, new Set(known), wanted, error, async () => {});
  return found.then(result => ({ result, looks }));
}

test("an order whose answer was lost is found and gone on with", async () => {
  const { result, looks } = await run([bag([], [order("new"), order("old")])]);
  assert.equal(result.order?.id, "new"); assert.equal(looks, 1);
  assert.equal((await run([null, null, bag([], [order("new")])])).result.order?.id, "new", "also when the connection comes back a little later");
  assert.equal((await run([bag([comb], [order("new")])])).result.order?.id, "new", "also when the same thing was put in the bag again on another device");
});

test("a shop still at work is waited for, then the order is shown as it is", async () => {
  const working = order("new", { stage: "awaiting-payment" }), done = order("new", { stage: "awaiting-payment", goodsPaymentUrl: "https://checkout.paystack.com/x" });
  const later = await run([bag([comb], []), bag([], [working]), bag([], [done])]);
  assert.equal(later.result.order?.goodsPaymentUrl, done.goodsPaymentUrl); assert.equal(later.looks, 3);
  assert.equal((await run([bag([], [working])])).result.order?.id, "new");
  assert.equal((await run([bag([], [working]), null])).result.order?.id, "new", "an order once seen is not taken back");
  assert.equal((await run([bag([], [order("new", { stage: "awaiting-payment", payment: "momo", momoExpiresAt: "2026-12-28T10:00:00Z" })])])).looks, 1);
});

test("no order: only a bag that was read and still holds the items says so", async () => {
  const none = await run([bag([comb], [order("old")])]);
  assert.deepEqual(none.result, { order: null, inBag: true }); assert.equal(none.looks, LOOKS.length);
  assert.deepEqual((await run([null])).result, { order: null, inBag: false }, "nothing could be read, so nothing is claimed");
  assert.deepEqual((await run([bag([comb], []), null])).result, { order: null, inBag: false });
  assert.deepEqual((await run([bag([], [order("old")])])).result, { order: null, inBag: false }, "an earlier order is not this one");
  assert.deepEqual((await run([bag([], [order("new", { lines: [{ productId: "comb", quantity: 1 }] })])])).result, { order: null, inBag: false }, "nor is one for something else");
  const closed = await run([bag([comb], [order("new", { stage: "cancelled" })])]);
  assert.deepEqual([closed.result, closed.looks], [{ order: null, inBag: true }, 1], "the shop closed it and gave the items back");
});

test("an answer that Matlao gave is not waited for again", async () => {
  assert.equal((await run([bag([comb], [])], new ApiError("This request could not be completed.", 500, undefined, { statusCode: 500 }))).looks, 1);
  assert.ok(unanswered(lost) && unanswered(new ApiError("Matlao is updating.", 502)) && unanswered(new ApiError("Unexpected.", 200)));
  assert.ok(!unanswered(new ApiError("Your bag changed.", 409)) && !unanswered(new Error("other")));
});

test("adding sends what to add, never a total from an old page, and a lost answer asks to look first", () => {
  assert.match(notAddedText(lost), /couldn’t confirm.*check the number in your bag/);
  assert.equal(notAddedText(new ApiError("Only 5 left.", 409)), "Only 5 left.");
  const read = (name: string) => readFileSync(new URL("../src/features/connected/" + name, import.meta.url), "utf8");
  for (const name of ["Shop.tsx", "ShopProduct.tsx", "ShopSaves.tsx"]) assert.match(read(name), /method: "POST", csrfToken: session!?\.csrfToken, body: \{ add: /, name);
  assert.doesNotMatch(read("ShopProduct.tsx") + read("ShopSaves.tsx"), /"\/api\/shop\/bag\/".{0,80}"PUT"/);
});
