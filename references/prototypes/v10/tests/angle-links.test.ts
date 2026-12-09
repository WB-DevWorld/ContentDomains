import test from "node:test";
import assert from "node:assert/strict";
import { angleIndex } from "../src/features/feed/slide.ts";
test("A reference opens the selected view on a matching post", () => {
  assert.equal(angleIndex("?photo=2", 3), 1);
  assert.equal(angleIndex("?angle=2", 3), 1);
  assert.equal(angleIndex("?q=style&angle=3", 3), 2);
});
test("Out-of-range, malformed or ambiguous views start on the first image", () => {
  for (const query of [
    "",
    "?photo=2&angle=3",
    "?photo=2&photo=3",
    "?photo=0",
    "?angle=2.1",
    "?angle=-1",
    "?angle=4",
    "?angle=0",
    "?angle=03",
    "?angle=2&angle=3",
    "?angle=2e0",
  ])
    assert.equal(angleIndex(query, 3), 0);
  assert.equal(angleIndex("?angle=2", 1), 0);
});
