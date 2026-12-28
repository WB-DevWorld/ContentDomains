import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { nextPlanUp, openingTerm, paymentChoice } from "../src/features/connected/plan-default.ts";
import { typedMinor } from "../src/features/connected/promotion-rules.ts";

const read = (file: string) => readFileSync(new URL("../src/features/connected/" + file, import.meta.url), "utf8");
const ORDER = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"];

test("the membership page offers the next plan up, never a smaller one (M-154)", () => {
  assert.equal(nextPlanUp(ORDER, ORDER.slice(1), "Free"), "Basic");
  assert.equal(nextPlanUp(ORDER, ORDER, "Pro"), "Max");
  assert.equal(nextPlanUp(ORDER, ORDER, "Ultra"), "Ultra");
  assert.equal(nextPlanUp(ORDER, ["Free", "Basic", "Pro", "Ultra"], "Pro"), "Ultra", "a plan that is not offered is skipped");
  assert.equal(nextPlanUp(ORDER, [], "Pro"), undefined);
});

test("a member who came to renew, or already chose a change, opens on that", () => {
  const now = Date.parse("2026-12-23T12:00:00Z"), days = [-7, -3, -1, 0, 2];
  const term = (change = {}) => ({ plan: "Pro", interval: "monthly", status: "active", paidThrough: "2027-01-13T00:00:00Z", scheduledPlan: null as string | null, scheduledInterval: null as string | null, ...change });
  const pro = { plan: "Pro", interval: "monthly" };
  assert.equal(openingTerm(null, days, now), null);
  assert.equal(openingTerm(term(), days, now), null, "nothing is due");
  assert.equal(openingTerm(term({ status: "ended" }), days, now), null);
  assert.deepEqual(openingTerm(term({ paidThrough: "2026-12-26T12:00:00Z" }), days, now), pro, "a reminder has gone out");
  for (const status of ["grace", "lapsed"]) assert.deepEqual(openingTerm(term({ status }), days, now), pro);
  const basic = { scheduledPlan: "Basic", scheduledInterval: "annual" };
  assert.deepEqual(openingTerm(term(basic), days, now), { plan: "Basic", interval: "annual" });
  assert.deepEqual(openingTerm(term({ ...basic, status: "grace" }), days, now), { plan: "Basic", interval: "annual" });
  assert.deepEqual(openingTerm(term({ scheduledPlan: "Free" }), days, now), { plan: "Free", interval: "monthly" });
  assert.deepEqual(openingTerm(term({ scheduledPlan: "Free", status: "grace" }), days, now), pro);
});

test("an open payment, or coming back from the payment page, keeps the page on that payment's plan", () => {
  const paid = { plan: "Pro", interval: "annual", status: "paid" }, open = { plan: "Max", interval: "monthly", status: "awaiting_payment" };
  assert.deepEqual(paymentChoice([paid], true), { plan: "Pro", interval: "annual" });
  assert.equal(paymentChoice([paid], false), null, "an old payment, not seen in this visit, does not hold the page");
  assert.deepEqual(paymentChoice([paid, open], false), { plan: "Max", interval: "monthly" });
  assert.equal(paymentChoice([], true), null);
  const page = read("Membership.tsx");
  assert.match(page, /if \(waiting\) setPaymentSeen\(true\)/, "a payment that settles while the page is open keeps holding it");
  assert.match(page, /if \(!state\) return;\s+setPaymentSeen\(true\)/);
  assert.match(page, /checking && quote\?\.action === "pay" && <p className="mb-checking"/, "a payment staff are checking is named beside the pay buttons");
  assert.doesNotMatch(page, /!checking/, "but it never locks the member out (M-150)");
});

test("paying keeps the page on the plan that was paid for, so a second tap cannot buy the next one", () => {
  const page = read("Membership.tsx");
  for (const action of ["async function choose(agreed", "async function payFromWallet(agreed"]) {
    const body = page.slice(page.indexOf(action));
    assert.ok(body.indexOf("setSelection(plan)") > 0 && body.indexOf("setSelection(plan)") < body.indexOf("await "), action);
  }
});

test("amounts are read as people type them", () => {
  for (const [text, minor] of [["50", 5000], ["50.", 5000], ["50.5", 5050], ["GHS 50", 5000], ["1,000", 100000], ["GHS 1,000.50", 100050], ["", null], ["1,50", null], ["abc", null], ["-5", null]] as const) assert.equal(typedMinor(text, "GHS"), minor, text);
});

test("the wallet shows its rules and the acceptance before the only button that starts a top-up", () => {
  const wallet = read("Wallet.tsx");
  const gate = wallet.indexOf("asked === null ?"), rules = wallet.indexOf("data.rules.map"), accept = wallet.indexOf("checked={accepted}"), pay = wallet.indexOf('type="submit"');
  assert.ok(gate > 0 && gate < rules && rules < accept && accept < pay);
  assert.match(wallet, /disabled=\{busy \|\| !accepted\}/);
  assert.match(wallet, /startTopUp = \(\) => asked === null \|\| !accepted \? undefined/, "pressing Enter cannot skip them");
  assert.match(wallet, /useEffect\(\(\) => setAgreedTo\(null\), \[asked\]\)/, "any new amount clears the tick (EA-133)");
  assert.match(wallet, /accepted = asked !== null && agreedTo === asked/, "the tick counts only for the amount it was given for");
});

test("your own profile leads with your work, and the links to your other pages follow it", () => {
  const profile = read("ProfilePortfolio.tsx");
  assert.ok(profile.indexOf('className="ct-albums"') < profile.indexOf('className="mn-me-links ct-me-links"'));
  assert.ok(profile.indexOf("<ProfileEditor profile") < profile.indexOf('className="ct-portfolio-counts"'), "the editor opens beside its button");
});

test("a product's price and buy button stay in reach while the install card would cover them", () => {
  assert.match(read("ShopProduct.tsx"), /rootMargin: "0px 0px -190px 0px", threshold/);
  assert.match(read("shop-front.css"), /body:has\(\.shp-buybar\) \.mn-install \{ display: none; \}/);
});
