import assert from "node:assert/strict";
import test from "node:test";
import { hasRequiredDuration } from "../src/features/studio/narration.ts";

test("only Ultra qualifies with a measured 30-second explanation", () => {
  assert.equal(hasRequiredDuration(30, "Ultra"), true);
  assert.equal(hasRequiredDuration(29.99, "Ultra"), false);
  assert.equal(hasRequiredDuration(30, "Max"), false);
  assert.equal(hasRequiredDuration(60, "Max"), true);
});

test("narration qualifies at sixty measured seconds and rejects missing duration", () => {
  for (const value of [0, 59.999, Infinity, NaN]) assert.equal(hasRequiredDuration(value), false);
  for (const value of [60, 60.001, 122]) assert.equal(hasRequiredDuration(value), true);
});
