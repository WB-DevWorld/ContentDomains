import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("sideways tab rows show an arrow and fade only at an end with more to show", () => {
  const row = read("../src/components/ScrollRow.tsx");
  const css = read("../src/components/scroll-row.css");
  assert.match(row, /el\.scrollLeft > 1/);
  assert.match(row, /el\.scrollLeft \+ el\.clientWidth < el\.scrollWidth - 1/);
  assert.match(row, /el\.scrollBy\(\{ left: direction \*/);
  assert.match(row, /prefers-reduced-motion: reduce/);
  assert.match(row, /\[aria-current="page"\], \[aria-selected="true"\]/);
  assert.match(css, /\.scroll-row\[data-start\] \.scroll-row-arrow-start/);
  assert.match(css, /\.scroll-row\[data-end\] \.scroll-row-arrow-end/);
});

test("the admin tabs and ranking tabs use the shared row", () => {
  assert.match(read("../src/features/connected/AdminNav.tsx"), /<ScrollRow className="ct-admin-siblings"/);
  assert.match(read("../src/features/connected/PublicRankings.tsx"), /<ScrollRow viewportClassName="rk-tabs" role="tablist"/);
});
