import test from "node:test";
import assert from "node:assert/strict";
import { isGhanaPhone } from "../src/features/connected/shop-helpers.ts";

// M-143: the checkout only offers to continue with a number the courier can call.
test("Ghana phone numbers are accepted however they are usually typed, and others are not", () => {
  for (const ok of ["0241234567", "024 123 4567", "+233 24 123 4567", "233241234567", "(030) 212-3456"]) assert.equal(isGhanaPhone(ok), true, ok);
  for (const bad of ["", "24123456", "0941234567", "02412345678", "+234 803 123 4567", "024 123 456a"]) assert.equal(isGhanaPhone(bad), false, bad);
});
