import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("the add-to-bag confirmation scrolls clear of the install card and the phone tab bar", () => {
  const shop = readFileSync(new URL("../src/features/connected/shop-catalog.ts", import.meta.url), "utf8");
  assert.match(shop, /querySelectorAll<HTMLElement>\("\.mn-install, \.mn-mobile-nav"\)/);
  assert.match(shop, /scrollParent\(element\)\.scrollBy\(\{ top: overlap/);
});
