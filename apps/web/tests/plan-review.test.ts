import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ApiError } from "../src/features/connected/api.ts";
import { changeValue, confirmLabel, declineLabel, failure, lookFailure, openLabel, partText, priceText, reviewTitle, whenText, type PlanReview } from "../src/features/connected/plan-review.ts";

const read = (file: string) => readFileSync(new URL("../src/features/connected/" + file, import.meta.url), "utf8");
const cedis = (amount: number) => ({ amount, shown: amount });
const base: PlanReview = {
  type: "upgrade", from: { plan: "Plus", per: "a month", price: cedis(80) }, to: { plan: "Pro", per: "a month", price: cedis(150) }, currency: "GHS", shownCurrency: "GHS",
  payNow: { ...cedis(47.42), kind: "upgrade", whole: cedis(70), daysLeft: 21, daysInPeriod: 31 }, starts: "payment", startsAt: null, covers: { from: "2027-01-25T12:00:00Z", to: "2027-02-15T12:00:00Z" },
  nextPayment: { at: "2027-02-15T12:00:00Z", price: cedis(150) }, overYear: null, graceDays: 7, keepUntil: null, gains: [], losses: [], replaces: { scheduled: null, payment: null },
};
const later = { payNow: null, covers: null, starts: "date", startsAt: "2027-02-15T12:00:00Z" } as const;
const free = { plan: "Free", per: null, price: cedis(0) };
const say = (change: Partial<PlanReview>) => ({ ...base, ...change });

test("each kind of change has its own title, words and two clear choices (M-190)", () => {
  const cases: [PlanReview, string, string, string, RegExp][] = [
    [say({ type: "start", from: free }), "Start Pro?", "Confirm and go to payment", "Stay on Free", /starts as soon as your payment is confirmed\. Until then nothing changes/],
    [base, "Upgrade to Pro?", "Confirm and go to payment", "Keep current plan", /starts as soon as your payment is confirmed/],
    [say({ ...later, type: "downgrade", from: base.to, to: base.from }), "Move down to Plus?", "Confirm change", "Keep current plan", /You keep everything in Pro until .*2027\. Plus starts that day/],
    [say({ ...later, type: "interval", from: base.to, to: { ...base.to, per: "a year" } }), "Pay for Pro yearly?", "Confirm change", "Keep current plan", /From then you pay yearly/],
    [say({ ...later, type: "cancel", from: base.to, to: free, nextPayment: null }), "Cancel your Pro plan?", "Cancel my plan", "Keep current plan", /until .*2027\. Then your account moves to Free/],
    [say({ ...later, type: "cancel", from: base.to, to: free, nextPayment: null, starts: "now", startsAt: null }), "Cancel your Pro plan?", "Cancel my plan", "Keep current plan", /moves to Free within a few minutes/],
    [say({ ...later, type: "keep", from: base.to, to: base.to, starts: "now", startsAt: null }), "Keep Pro?", "Keep Pro", "Not now", /the change you had planned is dropped/],
    [say({ type: "renew", from: base.to }), "Renew Pro?", "Confirm and go to payment", "Not now", /Pro continues through/],
  ];
  for (const [review, title, yes, no, when] of cases) {
    assert.equal(reviewTitle(review), title);
    assert.equal(confirmLabel(review, false), yes, title);
    assert.equal(declineLabel(review), no, title);
    assert.match(whenText(review), when);
    assert.doesNotMatch(openLabel(review), /pay GHS/i, "opening the review never sounds like paying");
  }
  assert.equal(confirmLabel(base, true), "Confirm and pay GHS 47.42", "the wallet pays at once, so the button says the amount");
});

test("the part-period price, foreign prices and empty limits are said in full", () => {
  assert.equal(partText(base), "The price difference is GHS 70. You pay only for the 21 of 31 days left in this period.");
  assert.match(partText(say({ payNow: { ...base.payNow!, kind: "reactivation" } }))!, /^The full price is GHS 70\. .*nothing for the time you were away/, "the words follow the reason, not the title");
  assert.equal(partText(say({ payNow: { ...base.payNow!, whole: null } })), null);
  assert.equal(priceText({ currency: "GHS", shownCurrency: "USD" }, { amount: 150, shown: 12 }), "USD 12 (charged as GHS 150)");
  assert.equal(changeValue({ key: "attachmentsOnOthers", label: "", kind: "number", from: 100, to: 0 }, 0), "None");
  assert.equal(changeValue({ key: "promoteCredit", label: "", kind: "money", from: 100, to: 30 }, 30), "GHS 30");
});

test("only a lost answer may repeat the same confirmation; a refusal shows the change afresh", () => {
  assert.deepEqual([failure(new ApiError("x", 0)).again, failure(new ApiError("Your payment is being prepared.", 409, "plan_payment_preparing")).again], [true, true]);
  for (const status of [400, 401, 403, 409, 429, 500, 502, 503, 504]) assert.equal(failure(new ApiError("x", status)).again, false, String(status));
  assert.doesNotMatch(lookFailure(new ApiError("x", 0)), /went through|charged/, "looking sends nothing");
  assert.match(failure(new ApiError("x", 401)).text, /session has expired and your plan was not changed/);
  assert.equal(failure(new ApiError("general", 503, undefined, { message: "The payment service did not answer. Nothing was charged." })).text, "The payment service did not answer. Nothing was charged.");
  assert.equal(failure(new ApiError("general", 500, undefined, { message: "secret detail" })).text, "general");
});

test("a plan changes only from the review, everywhere a plan can change", () => {
  for (const [file, address] of [["Membership.tsx", "/api/billing/choose"], ["PilotOffer.tsx", "/api/billing/pilot/claim"], ["Intelligence.tsx", "/api/intelligence/checkout"]] as const) {
    const page = read(file);
    assert.match(page, /<PlanReviewDialog /, file);
    const sent = page.split(address).slice(1);
    assert.ok(sent.length > 0);
    for (const call of sent) assert.match(call.slice(0, 200), /agreed/, file);
  }
  const page = read("Membership.tsx");
  assert.match(page.slice(page.indexOf("async function payFromWallet")), /result\.action !== "paid"/, "only a paid answer says the plan is active");
  const dialog = read("PlanReview.tsx");
  assert.match(dialog, /if \(!current \|\| busy\) return/, "one press at a time");
  assert.match(dialog, /onCancel=\{event => \{ if \(busy\) event\.preventDefault\(\); \}\}/, "Escape cannot hide a request that is still running");
  assert.doesNotMatch(dialog.slice(dialog.indexOf("function Losses")), /<details/, "what you give up is never folded away");
});
