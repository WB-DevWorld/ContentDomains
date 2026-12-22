import assert from "node:assert/strict";
import { test } from "node:test";
import { listText } from "../src/features/connected/interests.ts";

// M-146: the styles a member likes.
test("styles read as a sentence", () => {
  assert.deepEqual([[], ["Braids"], ["Braids", "Locs"], ["Braids", "Locs", "Wigs"]].map(listText), ["", "Braids", "Braids and Locs", "Braids, Locs and Wigs"]);
});
