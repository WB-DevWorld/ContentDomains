import test from "node:test";
import assert from "node:assert/strict";
import { entryLines, parseEntryLines, parsePastedKeywords, parseSourceLines, sourceLines } from "../src/features/connected/research-paste.ts";

test("pasted DataForSEO rows keep cells as given and skip a header", () => {
  const rows = parsePastedKeywords("Keyword\tSearch volume\tCompetition\tCPC\nknotless braids accra\t1300\t0.42\t$0.18\ncornrows near me\t\t\t\n", "dataforseo");
  assert.deepEqual(rows, [
    { keyword: "knotless braids accra", monthlySearchVolume: "1300", competition: "0.42", cpcUsd: "0.18" },
    { keyword: "cornrows near me", monthlySearchVolume: undefined, competition: undefined, cpcUsd: undefined },
  ]);
});

test("pasted trends rows carry only the interest value", () => {
  assert.deepEqual(parsePastedKeywords("braids,72\nfade,", "search_trends"), [{ keyword: "braids", trendIndex: "72" }, { keyword: "fade", trendIndex: undefined }]);
});

test("ranking sources and entries round-trip through their text form", () => {
  const sources = parseSourceLines("Salon survey | https://example.test | 2026-12-01 | 400 answers\nTrends export | | 2026-11-30");
  assert.deepEqual(sources, [{ name: "Salon survey", url: "https://example.test", retrievedOn: "2026-12-01", note: "400 answers" }, { name: "Trends export", retrievedOn: "2026-11-30" }]);
  assert.deepEqual(parseSourceLines(sourceLines(sources)), sources);
  const entries = parseEntryLines("Knotless braids | Survey, 31%\nCornrows");
  assert.deepEqual(entries, [{ styleName: "Knotless braids", evidence: "Survey, 31%" }, { styleName: "Cornrows", evidence: "" }]);
  assert.deepEqual(parseEntryLines(entryLines(entries.slice(0, 1))), entries.slice(0, 1));
});
