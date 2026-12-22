import test from "node:test";
import assert from "node:assert/strict";
import { articlesSpent, narrationNote, type MonthlyUse } from "../src/features/connected/monthly-use.ts";

const use = (used: number, articles = 0): MonthlyUse => ({ narrationMinutes: { used, limit: 40 }, articles: { used: articles, limit: 20 }, videos: { used: 0, limit: 10 }, resetsAt: "2027-01-01T00:00:00.000Z" });

test("Studio mentions narration minutes only when little is left or the recording does not fit (M-146)", () => {
  assert.equal(narrationNote(null, 300), null);
  assert.equal(narrationNote(use(10), 300), null);
  assert.deepEqual(narrationNote(use(32), 300), { blocked: false, text: "You have about 8 minutes of narration left this month, of 40." });
  assert.equal(narrationNote(use(38), 180)?.blocked, true);
  assert.match(narrationNote(use(39.5), 60)!.text, /less than a minute/);
  assert.equal(articlesSpent(use(0, 19)), false);
  assert.equal(articlesSpent(use(0, 20)), true);
});
