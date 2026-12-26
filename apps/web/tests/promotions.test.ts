import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { budgetMinor, formatMicros, formatMinor, guaranteedImpressions, microsInput, parseMicros, priceTable, spendFormula, viewable, exploreResults, withoutSponsored } from "../src/features/connected/promotion-rules.ts";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("Promote prices are shown from integer micro units (M-058)", () => {
  assert.equal(formatMicros("GHS", 15000), "GHS 0.015");
  assert.equal(formatMicros("GHS", 60000), "GHS 0.06");
  assert.equal(formatMicros("GHS", 2_500_000), "GHS 2.50");
  assert.equal(formatMinor("GHS", 1250), "GHS 12.50");
  assert.deepEqual(priceTable(15000, 4, 6).map(row => row.micros), [15000, 60000, 90000]);
  assert.equal(spendFormula(4, 6), "b × (I + 3C + 5Q)");
  assert.equal(guaranteedImpressions(1500, 15000, 6), 166);
  assert.equal(guaranteedImpressions(1500, 15000, 4), 250);
});

test("budgets and admin prices parse without floating point", () => {
  assert.equal(budgetMinor("15"), 1500);
  assert.equal(budgetMinor("15.5"), 1550);
  assert.equal(budgetMinor("0.1 "), 10);
  assert.equal(budgetMinor("15.555"), null);
  assert.equal(budgetMinor("-1"), null);
  assert.equal(parseMicros("0.015"), 15000);
  assert.equal(parseMicros("2.5"), 2_500_000);
  assert.equal(parseMicros("0.0000001"), null);
  assert.equal(microsInput(15000), "0.015");
  assert.equal(microsInput(2_000_000), "2");
});

test("a sponsored post is not repeated in organic results, and only visible foreground slots count", () => {
  const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(withoutSponsored(items, ["b"]).map(item => item.id), ["a", "c"]);
  assert.equal(withoutSponsored(items, []), items);
  const slot = { post: { id: "b" }, token: "t" };
  assert.deepEqual(exploreResults(items, [slot]), { organic: [{ id: "a" }, { id: "c" }], sponsored: [slot] });
  // Every match is a paid one: the post is shown as an ordinary result, not "No matching posts".
  assert.deepEqual(exploreResults([], [slot]), { organic: [{ id: "b" }], sponsored: [] });
  assert.deepEqual(exploreResults([], []), { organic: [], sponsored: [] });
  assert.match(read("src/features/connected/ExploreGrid.tsx"), /const \{ organic, sponsored \} = exploreResults\(result\.items/);
  assert.equal(viewable(0.5, 50, false), true);
  assert.equal(viewable(0.49, 50, false), false);
  assert.equal(viewable(1, 50, true), false);
  assert.equal(viewable(1, 50, false, true), false);
});

test("Promote and Admin › Promotions are wired, and slots carry the Sponsored label", () => {
  assert.match(read("src/features/connected/admin-sections.ts"), /\/admin\/promotions\//);
  assert.match(read("src/app/admin/promotions/page.tsx"), /AdminPromotions/);
  const explore = read("src/features/connected/ExploreGrid.tsx");
  assert.match(explore, /<SponsoredLabel search /);
  assert.match(explore, /Promoted by/);
  assert.match(explore, /useViewabilityBeacon/);
  assert.match(read("src/features/connected/promotion-beacon.ts"), /IntersectionObserver/);
  assert.match(read("src/features/connected/Post.tsx"), /Promote this post/);
});

test("Matlao Ads: native ads are labelled, never first, and Rankings rules are shown to readers (M-132)", () => {
  const ads = read("src/features/connected/ads.tsx");
  assert.match(ads, /Sponsors sit beside lists, never in them/);
  assert.match(ads, /Paid results never take first place/);
  assert.match(ads, /Rankings can’t be bought/);
  assert.match(read("src/features/connected/PublicRankings.tsx"), /<RankingsRulesLine \/>/);
  assert.match(read("src/features/connected/Feed.tsx"), /<InlineSponsored /);
  assert.match(read("src/features/connected/People.tsx"), /SponsoredPersonCard/);
});
