import test from "node:test";
import assert from "node:assert/strict";
import {
  day,
  dueAt,
  effectivePlan,
  scheduleTerm,
  termRenewal,
  type Membership,
} from "../src/features/membership/model.ts";

const start = Date.UTC(2027, 0, 31, 10);
const paid: Membership = {
  plan: "Max",
  interval: "Monthly",
  anchor: start,
  paidPeriods: 1,
  scheduledFree: false,
};
const due = Date.UTC(2027, 1, 28, 10);

test("a scheduled paid downgrade preserves current access and quotes quarterly billing on the original day", () => {
  const pending = scheduleTerm(paid, "Plus", "Quarterly", start + day);
  assert.equal(effectivePlan(pending, due - 1), "Max");
  assert.equal(effectivePlan(pending, due), "Plus");
  assert.equal(effectivePlan(pending, due + 7 * day), "Free");
  const result = termRenewal(pending, due + 3 * day);
  assert.equal(result.amount, 216);
  assert.equal(result.membership.plan, "Plus");
  assert.equal(result.ends, Date.UTC(2027, 4, 31, 10));
  assert.equal(dueAt(result.membership), result.ends);
  assert.equal(effectivePlan(result.membership, due + 8 * day), "Plus");
  assert.equal(
    termRenewal(result.membership, result.ends).ends,
    Date.UTC(2027, 7, 31, 10),
  );
});

test("an unpaid scheduled upgrade cannot grant the higher tier; free cancellation clears the scheduled paid change", () => {
  const pending = scheduleTerm(paid, "Ultra", "Annual", start);
  assert.equal(effectivePlan(pending, due + day), "Max");
  assert.equal(termRenewal(pending, due).membership.plan, "Ultra");
  const cancel = scheduleTerm(pending, "Free", "Monthly", start);
  assert.equal(effectivePlan(cancel, due), "Free");
  assert.throws(() => termRenewal(cancel, due));
  const keep = scheduleTerm(cancel, "Max", "Monthly", start);
  assert.equal(keep.nextTerm, undefined);
  assert.equal(keep.scheduledFree, false);
  assert.throws(() => scheduleTerm(paid, "Basic", "Monthly", due));
});
