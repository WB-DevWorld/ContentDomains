import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { NOT_A_PROMISE, PROGRESS_MS, boughtTogether, budgetChoices, budgetUsed, daysText, ideaText, isLive, isPaused, isUnpaid, moneyInput, parseProgress, placementsOf, promoteHref, promoteStep, shortMoney, viewRange, viewsSoFar, viewsText, whereItShows, type Idea } from "../src/features/connected/promote-plan.ts";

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

test("the same range, from the prices alone, stands at the budget and the payment with its limit beside it (M-226)", () => {
  // GHS 75 with enquiries counted: the owner's example.
  assert.equal(viewsText(7500, 25_000, 6), "about 500 to 3,000 views");
  assert.match(NOT_A_PROMISE, /not a promise\. If fewer people view posts in the places and interests you choose/);
  const read = (file: string) => readFileSync(new URL("../src/features/connected/" + file, import.meta.url), "utf8");
  for (const file of ["promote-shared.tsx", "PromoteFlow.tsx", "PromoteSeveral.tsx"]) assert.match(read(file), /className="prm-note">\{NOT_A_PROMISE\}/, file);
  // No number worked out from visits comes back beside it.
  for (const file of ["promote-shared.tsx", "PromoteFlow.tsx", "PromoteSeveral.tsx", "promote-plan.ts"]) assert.doesNotMatch(read(file), /forecastImpressions|ReachSummary|visitorsPerDay|Likely in/, file);
});

test("a running promotion reads its real counts beside the range it bought (M-226)", () => {
  assert.equal(viewsSoFar(21, true, viewsText(7500, 25_000, 6)), "21 views so far. Your budget can buy about 500 to 3,000 views.");
  assert.equal(viewsSoFar(1, false, "about 600 views"), "1 view in all. Your budget could buy about 600 views.");
  // Something spent never reads as nothing, and something left never reads as all of it.
  assert.deepEqual(budgetUsed(0, 7500), { percent: 0, text: "0%" });
  assert.deepEqual(budgetUsed(25_000, 7500), { percent: 1, text: "less than 1%" });
  assert.deepEqual(budgetUsed(74_900_000, 7500), { percent: 99, text: "99%" });
  assert.deepEqual(budgetUsed(75_000_000, 7500), { percent: 100, text: "100%" });
});

test("where a promotion shows is said for phones and laptops, and one area is only in Explore (M-226)", () => {
  assert.deepEqual(placementsOf(["feed"], true, true), ["search", "feed"]);
  assert.deepEqual(placementsOf(["people"], false, false), ["search"], "People lists are for the creator’s own posts");
  assert.deepEqual(placementsOf(["feed"], true, false), ["feed"]);
  const [phone, laptop] = whereItShows(["search", "feed"], null);
  assert.equal(phone, "On a phone: in Explore when people search or filter and in the Feed after several other posts.");
  assert.match(laptop!, /^On a laptop: .* and beside the Feed\.$/);
  assert.deepEqual(whereItShows(["search"], null), ["On phones and laptops: in Explore when people search or filter."]);
  assert.match(whereItShows(["search", "feed"], "Osu").join(" "), /posts from Osu\. .*doesn’t show in the Feed/);
  assert.match(whereItShows(["feed"], "Osu")[0]!, /can’t show yet/);
  const audience = { country: "GH", placeId: null, interests: [], hours: [], frequencyCap: 7, placements: [] };
  const say = (idea: Partial<Idea>) => ideaText({ kind: "country", name: null, audience, ...idea });
  assert.equal(say({ name: "Ghana" }), "Show it in all of Ghana");
  assert.equal(say({ kind: "place", name: "Madina" }), "Show it in Madina instead");
  assert.equal(say({ kind: "placements", added: ["feed", "people"] }), "Also show it in the Feed and People lists");
});

test("booked days read as dates, with gaps kept", () => {
  assert.equal(daysText(["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-08"]), "Fri 1 Jan 2027 to Sun 3 Jan 2027, Fri 8 Jan 2027");
});

test("a pause closes every way to pay, and the wallet message does not (M-142)", () => {
  // The sentences are the server's own: this fails if they change there.
  const server = readFileSync(new URL("../../api/src/promotions/promotion.service.ts", import.meta.url), "utf8");
  const reasons = [...server.slice(server.indexOf("private checkoutClosed(settings: PromotionSettings)"), server.indexOf("private publicTerms(")).matchAll(/return '([^']+)'/g)].map(match => match[1]);
  assert.equal(reasons.filter(reason => isPaused({ reason })).length, 1);
  assert.ok(reasons.some(reason => reason.startsWith("Pay from your Matlao wallet") && !isPaused({ reason, soldHere: true })));
  assert.equal(isPaused({ reason: null }), false);
  assert.equal(isPaused({ reason: "Promotions aren’t sold in Kenya yet.", soldHere: false }), true, "not sold here closes every way to pay too (M-235)");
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
