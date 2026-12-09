import test from "node:test";
import assert from "node:assert/strict";
import {
  activationIssue,
  day,
  deadline,
  dueAt,
  effectivePlan,
  empty,
  guaranteedImpressions,
  price,
  selectablePlans,
  membershipMenuLabel,
  renewalQuote,
  reviewCampaign,
  settlement,
  type Campaign,
  type Membership,
} from "../src/features/membership/model.ts";
const anchor = Date.UTC(2027, 0, 31, 10);
const sub: Membership = {
  plan: "Max",
  interval: "Monthly",
  anchor,
  paidPeriods: 1,
  scheduledFree: false,
};
const post = {
  id: "p",
  title: "Locs",
  creator: "Kofi",
  href: "/",
  category: "Hair",
  country: "GH",
  area: "Osu",
  own: true,
  published: anchor,
};
const c: Campaign = {
  id: "c",
  payer: "a",
  payerName: "A",
  post,
  country: "GH",
  area: "",
  budget: 1000,
  beneficiary: true,
  status: "In review",
  created: anchor,
};
test("month-end anniversary survives February and exact 168h boundary", () => {
  assert.equal(dueAt(sub), Date.UTC(2027, 1, 28, 10));
  assert.equal(dueAt(sub, 2), Date.UTC(2027, 2, 31, 10));
  assert.equal(effectivePlan(sub, dueAt(sub) + 7 * day - 1), "Max");
  assert.equal(effectivePlan(sub, dueAt(sub) + 7 * day), "Free");
  assert.equal(
    effectivePlan({ ...sub, scheduledFree: true }, dueAt(sub)),
    "Free",
  );
});
test("late reactivation skips obsolete periods and quotes prorated anchored access", () => {
  const quote = renewalQuote(sub, Date.UTC(2027, 3, 15, 10));
  assert.equal(quote.ends, Date.UTC(2027, 3, 30, 10));
  assert.equal(quote.amount, 150);
  assert.equal(price("Ultra", "Annual"), 5760);
});
test("featured activations enforce ownership, time, tier, unique publication and UTC allowance", () => {
  assert.equal(activationIssue("Max", post, [], anchor), null);
  assert.ok(activationIssue("Max", post, [], anchor + day));
  assert.ok(activationIssue("Pro", post, [], anchor));
  assert.ok(activationIssue("Ultra", { ...post, own: false }, [], anchor));
  assert.ok(activationIssue("Ultra", post, [{ at: anchor, post }], anchor + 1));
  assert.ok(
    activationIssue(
      "Max",
      { ...post, id: "second" },
      [{ at: anchor, post }],
      anchor + 1,
    ),
  );
});
test("highest-outcome campaign charges and full underdelivery refund", () => {
  assert.equal(guaranteedImpressions(1000), 166);
  assert.deepEqual(settlement(1000, 500, 15, 5), { spent: 570, refund: 430 });
  assert.deepEqual(settlement(1000, 1, 0, 1), { spent: 6, refund: 1000 });
  assert.throws(() => settlement(1000, 2, 2, 1));
  assert.throws(() => settlement(1000, 1000, 1, 0));
});
test("review decisions are authorized by demo role, auditable and terminal", () => {
  const initial = { ...empty, campaigns: [c] };
  assert.throws(() =>
    reviewCampaign(initial, c.id, "Finance reviewer", "approve", "ok!", anchor),
  );
  const active = reviewCampaign(
    initial,
    c.id,
    "Campaign reviewer",
    "approve",
    "Eligible",
    anchor,
  );
  const end = deadline(active.campaigns[0]) + 2 * day;
  assert.throws(() =>
    reviewCampaign(
      active,
      c.id,
      "Finance reviewer",
      "settle",
      "Reconciled",
      end - 1,
    ),
  );
  const done = reviewCampaign(
    active,
    c.id,
    "Finance reviewer",
    "settle",
    "Reconciled",
    end,
  );
  assert.equal(done.campaigns[0].refund, 1000);
  assert.equal(done.audit.length, 2);
  assert.equal(done.audit.at(-1)?.before, "Approved");
  assert.throws(() =>
    reviewCampaign(done, c.id, "Finance reviewer", "settle", "Retry", end),
  );
});
test("visible local appearances are capped per viewer over rolling 24 hours", async () => {
  const { canCountAppearance, recentAppearances } =
    await import("../src/features/membership/model.ts");
  const history = [
    { viewer: "u", at: anchor - 2 },
    { viewer: "u", at: anchor - 1 },
    { viewer: "u", at: anchor - 8 * day },
  ];
  assert.equal(canCountAppearance(history, "u", anchor), false);
  assert.equal(canCountAppearance(history, "v", anchor), true);
  assert.equal(canCountAppearance(history, "u", anchor + day), true);
  assert.equal(recentAppearances(history, anchor).length, 2);
});
test("model campaign budget accepts USD 1 minimum without an invented maximum", async () => {
  const { campaignBudget } =
    await import("../src/features/membership/model.ts");
  assert.equal(campaignBudget("0.99"), null);
  assert.equal(campaignBudget("1"), 1000);
  assert.equal(campaignBudget("1234.56"), 1234560);
  assert.equal(campaignBudget("1.001"), null);
});
test("reserved event funds survive click to enquiry upgrade and cannot overrun cap", async () => {
  const { admitImpression, attributeEvent, ledgerBalance } =
    await import("../src/features/membership/model.ts");
  const viewed = admitImpression(8, [], anchor, true);
  assert.deepEqual(ledgerBalance(8, viewed, anchor, true), {
    spent: 1,
    reserved: 5,
    available: 2,
  });
  assert.throws(() => admitImpression(8, viewed, anchor, true));
  const clicked = attributeEvent(viewed, 0, "click", anchor + 1, true);
  assert.deepEqual(ledgerBalance(8, clicked, anchor + 1, true), {
    spent: 4,
    reserved: 2,
    available: 2,
  });
  assert.deepEqual(
    attributeEvent(clicked, 0, "enquiry", anchor + 2, false),
    clicked,
  );
  const enquired = attributeEvent(clicked, 0, "enquiry", anchor + 2, true);
  assert.deepEqual(ledgerBalance(8, enquired, anchor + 2, true), {
    spent: 6,
    reserved: 0,
    available: 2,
  });
  assert.deepEqual(
    attributeEvent(enquired, 0, "click", anchor + 3, true),
    enquired,
  );
  assert.deepEqual(ledgerBalance(8, clicked, anchor + day, true), {
    spent: 4,
    reserved: 0,
    available: 4,
  });
  assert.deepEqual(
    attributeEvent(clicked, 0, "enquiry", anchor + day, true),
    clicked,
  );
});
test("the plan selector and the renewal button preserve the same anniversary after nonpayment", async () => {
  const { changeQuote } = await import("../src/features/membership/model.ts");
  const late = Date.UTC(2027, 3, 15, 10);
  const reactivated = changeQuote(sub, "Max", "Monthly", late);
  assert.equal(reactivated.membership.anchor, sub.anchor);
  assert.equal(dueAt(reactivated.membership), renewalQuote(sub, late).ends);
  assert.equal(reactivated.amount, renewalQuote(sub, late).amount);
  assert.throws(() => changeQuote(sub, "Ultra", "Annual", late));
  const upgrade = changeQuote(sub, "Ultra", "Monthly", anchor + 14 * day);
  assert.equal(upgrade.amount, 150);
  assert.equal(dueAt(upgrade.membership), dueAt(sub));
});

test("membership navigation and downgrade choices follow the signed-in member's current plan", () => {
  assert.equal(membershipMenuLabel("guest", "Free"), null);
  assert.equal(membershipMenuLabel("personal", "Free"), "Upgrade");
  assert.equal(membershipMenuLabel("salon", "Pro"), "Manage membership");
  assert.deepEqual(selectablePlans("Free"), [
    "Basic",
    "Plus",
    "Pro",
    "Max",
    "Ultra",
  ]);
  assert.deepEqual(selectablePlans("Pro"), [
    "Free",
    "Basic",
    "Plus",
    "Pro",
    "Max",
    "Ultra",
  ]);
});
