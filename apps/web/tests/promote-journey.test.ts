import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PROGRESS_MS, boughtTogether, budgetChoices, isLive, isPaused, isUnpaid, likelyViews, moneyInput, parseProgress, promoteHref, promoteStep, quietNote, shortMoney, viewRange, viewsText } from "../src/features/connected/promote-plan.ts";

const POST = "00000000-0000-4000-8000-000000000001", OWNER = "00000000-0000-4000-8000-0000000000aa", NOW = 1_800_000_000_000;
const choices = { postId: POST, country: "GH", place: null, budget: "15", countFor: null, interests: [], dayparts: [], placements: ["search", "feed"], weekly: 7 };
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
  assert.match(quietNote({ basis: "measured", forecastImpressions: 40 }, 150, 7)!, /longer than 7 days/);
  assert.equal(quietNote({ basis: "measured", forecastImpressions: 150 }, 150, 7), null);
  // The likely number comes from real visits and never passes what the money buys.
  assert.equal(likelyViews({ basis: "measured", forecastImpressions: 160 }, 600), 160);
  assert.equal(likelyViews({ basis: "measured", forecastImpressions: 6300 }, 600), null);
  assert.equal(likelyViews({ basis: "none" }, 600), null);
});

test("a pause closes every way to pay, and the wallet message does not (M-142)", () => {
  // The sentences are the server's own: this fails if they change there.
  const server = readFileSync(new URL("../../api/src/promotions/promotion.service.ts", import.meta.url), "utf8");
  const reasons = [...server.slice(server.indexOf("private checkoutClosed(settings: PromotionSettings)"), server.indexOf("private publicTerms(")).matchAll(/return '([^']+)'/g)].map(match => match[1]);
  assert.equal(reasons.filter(isPaused).length, 1);
  assert.ok(reasons.some(reason => reason.startsWith("Pay from your Matlao wallet") && !isPaused(reason)));
  assert.equal(isPaused(null), false);
});

test("a waiting top-up is never answered with a second one", () => {
  const shared = readFileSync(new URL("../src/features/connected/promote-shared.tsx", import.meta.url), "utf8");
  assert.ok(shared.indexOf("if (waiting) return") > 0 && shared.indexOf("if (waiting) return") < shared.indexOf('"/api/wallet/top-ups"'));
  assert.match(readFileSync(new URL("../src/features/connected/Wallet.tsx", import.meta.url), "utf8"), /promoting && data\.payPromotions && !data\.pending\.some\(top => top\.status !== "needs_review"\) && data\.balanceMinor >= promoting\.needMinor/);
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

test("promotions bought together are paid and cancelled together", () => {
  assert.equal(boughtTogether("One of 3 campaigns bought together (1a2b3c4d)."), 3);
  assert.equal(boughtTogether(null), 1);
  // The note is the server's: this fails if its wording changes there.
  assert.match(readFileSync(new URL("../../api/src/promotions/promotion.service.ts", import.meta.url), "utf8"), /`One of \$\{prepared\.length\} campaigns bought together /);
});

test("choices are cleared at sign-out and offered again on the wallet page", () => {
  const read = (file: string) => readFileSync(new URL("../src/features/connected/" + file, import.meta.url), "utf8");
  assert.match(read("signout.ts"), /forgetMember\(\);/); // What that clears is tried in member-device.test.ts.
  assert.match(read("Wallet.tsx"), /promoteHref\(promoting\.postId, "pay"\)/);
});
