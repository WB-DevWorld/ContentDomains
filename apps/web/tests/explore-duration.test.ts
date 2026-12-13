import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

test("an Explore card labels a clip's length and the voice note's length separately", () => {
  const grid = readFileSync(new URL("../src/features/connected/ExploreGrid.tsx", import.meta.url), "utf8");
  assert.match(grid, /Video\{typeof visual\.durationSeconds === "number" \? " " \+ clock\(visual\.durationSeconds\) : ""\}/);
  assert.match(grid, /<span>Voice \{clock\(narration\)\}<\/span>/);
});
