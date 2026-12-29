import test from "node:test";
import assert from "node:assert/strict";
import { afterText, visitIsOver } from "../src/features/connected/booking-words.ts";

// M-201: a client reviews a visit, and says later how it lasted.
test("days read as weeks from the first week on", () => {
  assert.deepEqual([1, 6, 7, 13, 14, 23].map(afterText), ["1 day", "6 days", "1 week", "1 week", "2 weeks", "3 weeks"]);
});

test("only the client of a visit that is over is offered a review", () => {
  const now = Date.parse("2027-01-15T12:00:00Z");
  const visit = { role: "client", status: "confirmed", startsAt: "2027-01-15T10:00:00Z", service: { durationMinutes: 120 as number | null } };
  assert.equal(visitIsOver(visit, now), true);
  assert.equal(visitIsOver(visit, now - 1), false, "still going on");
  assert.equal(visitIsOver({ ...visit, startsAt: "2027-01-15T11:30:00Z", service: {} }, now), false, "no length given counts as one hour");
  assert.equal(visitIsOver({ ...visit, role: "seller" }, now), false);
  assert.equal(visitIsOver({ ...visit, status: "completed" }, now), true);
  for (const status of ["requested", "disputed", "client_no_show", "seller_no_show", "cancelled_by_client", "needs_review"]) assert.equal(visitIsOver({ ...visit, status }, now), false, status);
});
