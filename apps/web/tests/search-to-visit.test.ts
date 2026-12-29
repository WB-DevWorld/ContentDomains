import test from "node:test";
import assert from "node:assert/strict";
import { isQuiet, pathSteps, shareOf, weekLabel, type PathWeek } from "../src/features/connected/search-to-visit.ts";

// M-176: Admin > Search to visit.
const week: PathWeek = { from: "2026-12-14", to: "2026-12-20", inProgress: false, searches: 40, usefulSearches: 18, looksOpened: 200, enquiries: 12, lookEnquiries: 9, enquiriesDue: 12, answeredInADay: 7, bookingsPaid: 5, visits: 4, visitsReviewed: 1, makersWithNewClient: 3, returningClients: 1 };

test("small shares keep one decimal, and nothing is divided by zero", () => {
  assert.equal(shareOf(9, 200), "4.5%");
  assert.equal(shareOf(10, 200), "5%");
  assert.equal(shareOf(18, 40), "45%");
  assert.equal(shareOf(0, 40), "0%");
  assert.equal(shareOf(1, 0), "");
});

test("a week reads as dates, across months and years too", () => {
  assert.equal(weekLabel(week), "14 to 20 Dec");
  assert.equal(weekLabel({ from: "2026-12-28", to: "2027-01-03" }), "28 Dec to 3 Jan");
});

test("the path runs from search to visit, with a share only where it is fair", () => {
  const steps = pathSteps(week);
  assert.deepEqual(steps.map(step => step.count), [40, 18, 200, 9, 12, 5, 4, 1]);
  assert.deepEqual(steps.map(step => step.share).filter(Boolean), ["45% of searches", "4.5% of looks opened", "25% of visits"]);
  assert.equal(isQuiet(week), false);
  assert.ok(pathSteps({ ...week, searches: 0, looksOpened: 0, visits: 0 }).every(step => !step.share));
});
