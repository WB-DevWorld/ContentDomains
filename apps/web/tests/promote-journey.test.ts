import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PROGRESS_MS, budgetChoices, isLive, isUnpaid, moneyInput, parseProgress, promoteHref, promoteStep, quietNote, shortMoney, viewRange, viewsText } from "../src/features/connected/promote-plan.ts";

const POST = "00000000-0000-4000-8000-000000000001", OWNER = "00000000-0000-4000-8000-0000000000aa", NOW = 1_800_000_000_000;
const choices = { postId: POST, country: "GH", place: null, budget: "15", beneficiary: null, interests: [], dayparts: [], placements: ["search", "feed"], weekly: 7 };
const saved = (over: object = {}) => JSON.stringify({ owner: OWNER, at: NOW, choices, draft: null, ...over });

test("promoting one post is three steps with an address each (M-148)", () => {
  assert.equal(promoteHref(POST), `/promote/?post=${POST}`);
  assert.equal(promoteHref(POST, "pay"), `/promote/?post=${POST}&step=pay`);
  assert.equal(promoteStep(null), "who");
  assert.equal(promoteStep("nonsense"), "who");
  assert.equal(promoteStep("budget"), "budget");
});

test("ready budgets start at the smallest one and stay inside the limit", () => {
  assert.deepEqual(budgetChoices(1500, 1_000_000), [1500, 3000, 7500]);
  assert.deepEqual(budgetChoices(1500, 4000), [1500, 3000]);
  assert.deepEqual(budgetChoices(1500, 1000), [1500]);
  assert.equal(shortMoney("GHS", 1500), "GHS 15");
  assert.equal(shortMoney("GHS", 1550), "GHS 15.50");
  assert.equal(moneyInput(1505), "15.05");
});

test("the views shown never promise more than the money buys", () => {
  // GHS 15 at GHS 0.025 a view, where an open costs four views.
  assert.deepEqual(viewRange(1500, 25_000, 4), { least: 150, most: 600 });
  assert.equal(viewsText(1500, 25_000, 4), "about 150 to 600 views");
  assert.equal(viewsText(1500, 25_000, 1), "about 600 views");
});

test("a quiet Matlao is said before paying, not after", () => {
  assert.equal(quietNote(undefined, 150, 7), null);
  assert.match(quietNote({ basis: "none" }, 150, 7)!, /can’t yet tell/);
  assert.match(quietNote({ basis: "measured", forecastImpressions: 40 }, 150, 7)!, /about 40 views in 7 days/);
  assert.equal(quietNote({ basis: "measured", forecastImpressions: 150 }, 150, 7), null);
});

test("choices wait a day for money to be added, for the same account only", () => {
  assert.equal(parseProgress(saved(), OWNER, NOW)?.choices.postId, POST);
  assert.equal(parseProgress(saved(), "00000000-0000-4000-8000-0000000000bb", NOW), null, "another account");
  assert.equal(parseProgress(saved(), OWNER, NOW + PROGRESS_MS + 1), null, "too old");
  assert.equal(parseProgress(saved({ choices: { ...choices, postId: "../wallet" } }), OWNER, NOW), null, "not a post id");
  assert.equal(parseProgress(saved({ choices: { ...choices, interests: "all" } }), OWNER, NOW), null);
  assert.equal(parseProgress("{", OWNER, NOW), null);
  assert.equal(parseProgress(null, OWNER, NOW), null);
});

test("a paid promotion is never offered for payment again", () => {
  for (const status of ["in_review", "active", "needs_review", "settled", "ended"]) assert.equal(isUnpaid(status), false, status);
  assert.equal(isUnpaid("draft") && isUnpaid("awaiting_payment"), true);
  assert.equal(isLive("needs_review"), true);
});

test("choices are cleared at sign-out and offered again on the wallet page", () => {
  const read = (file: string) => readFileSync(new URL("../src/features/connected/" + file, import.meta.url), "utf8");
  assert.match(read("Shell.tsx"), /clearShopLocal\(\); clearProgress\(\);/);
  assert.match(read("Wallet.tsx"), /promoteHref\(promoting, "pay"\)/);
});
