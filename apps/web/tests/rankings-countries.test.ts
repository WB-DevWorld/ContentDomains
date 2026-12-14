import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { groupByRegion, localeRegion, preferredCountry, pushRecent, regionOf, searchCountries } from "../src/features/connected/ranking-countries.ts";

// Rankings with many countries (the 120-country case): one country at a time, a searchable
// picker grouped by region, and the visitor's own country first.
const available = ["GH", "NG", "KE", "ZA", "GB", "US", "JM", "BR", "CI", "AE", "IN", "FR"].map((countryCode, index) => ({ countryCode, lists: 12 - index }));
const codes = available.map(item => item.countryCode);

test("search finds countries by name start, word, code and everyday name", () => {
  assert.deepEqual(searchCountries(codes, "gh"), ["GH"], "exact code");
  assert.equal(searchCountries(codes, "nig")[0], "NG");
  assert.deepEqual(searchCountries(codes, "africa"), ["ZA"], "word inside the name");
  assert.deepEqual(searchCountries(codes, "uk"), ["GB"]);
  assert.deepEqual(searchCountries(codes, "usa"), ["US"]);
  assert.deepEqual(searchCountries(codes, "ivory"), ["CI"]);
  assert.deepEqual(searchCountries(codes, "cote"), ["CI"], "accents do not matter");
  assert.deepEqual(searchCountries(codes, "zzz"), []);
  assert.equal(searchCountries(codes, "").length, codes.length);
});

test("countries group by region, the current region first", () => {
  assert.equal(regionOf("GH"), "Africa");
  assert.equal(regionOf("JM"), "Caribbean");
  assert.equal(regionOf("QQ"), "Other");
  const groups = groupByRegion(codes, "Europe");
  assert.equal(groups[0].region, "Europe");
  assert.deepEqual(groups[0].codes, ["FR", "GB"]);
  assert.deepEqual(groupByRegion(codes)[0], { region: "Africa", codes: ["CI", "GH", "KE", "NG", "ZA"] });
});

test("the page opens on the visitor's country, with Ghana as the fallback", () => {
  assert.equal(preferredCountry(available, ["KE", "NG"]), "KE", "last choice wins");
  assert.equal(preferredCountry(available, [null, "XX", "ng"]), "NG", "skips hints with no rankings");
  assert.equal(preferredCountry(available, [null, undefined]), "GH");
  assert.equal(preferredCountry(available.filter(item => item.countryCode !== "GH"), []), "NG", "then the country with most lists");
  assert.equal(preferredCountry([], ["GH"]), "");
  assert.equal(localeRegion("en-GH"), "GH");
  assert.equal(localeRegion("en"), null);
  assert.deepEqual(pushRecent(["NG", "GH", "KE", "ZA", "US"], "GH"), ["GH", "NG", "KE", "ZA", "US"]);
  assert.equal(pushRecent(["A1", "A2", "A3", "A4", "A5"], "GH").length, 5);
});

test("the page loads one country's rankings and the server sends the country list", () => {
  const page = readFileSync(new URL("../src/features/connected/PublicRankings.tsx", import.meta.url), "utf8");
  assert.match(page, /useResource<\{ countries: CountryRow\[\]; suggested: string \| null \}>\("\/api\/rankings\/countries"\)/);
  assert.match(page, /rankingListsPath\(country, opening\)/, "one country's lists, through page-paths.ts (M-111)");
  assert.ok(!page.includes('useResource<{ items: Summary[] }>("/api/rankings")'), "never every ranking at once");
  assert.match(page, /<RankingCountryPicker /);
  assert.match(page, /<CountryOverview /);
});
