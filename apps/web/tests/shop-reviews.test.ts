import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compareRows } from "../src/features/connected/shop-compare.ts";
import { canReview } from "../src/features/connected/shop-journey.ts";
import { clearShopLocal, compareRaw, parseCompare, setCompared } from "../src/features/connected/shop-local.ts";

// M-146: shop product reviews and comparing products.
const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("up to four products are kept for comparing, and signing out clears them", () => {
  const kept = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } } });
  for (const id of ["a", "b", "c", "d"]) assert.equal(setCompared(id, true), true);
  assert.equal(setCompared("e", true), false);
  assert.equal(setCompared("b", false), true);
  assert.equal(setCompared("e", true), true);
  assert.deepEqual(parseCompare(compareRaw()), ["a", "c", "d", "e"]);
  clearShopLocal();
  assert.deepEqual(parseCompare(compareRaw()), []);
  assert.deepEqual(parseCompare('["ok","../x",3,"ok"]'), ["ok"]);
  assert.deepEqual(parseCompare("{broken"), []);
});

test("the comparison shows every option and detail once, and says which product lacks one", () => {
  assert.deepEqual(compareRows([
    { variable: true, variationAttributes: [{ name: "Length", options: ["14 in", "18 in"] }], attributes: [{ name: "Length", options: ["14 in", "18 in"] }, { name: "Lace", options: ["HD"] }] },
    { attributes: [{ name: "length", options: ["16 in"] }, { name: "Empty", options: [] }] },
  ]), [{ name: "Length", values: ["14 in, 18 in", "16 in"] }, { name: "Lace", values: ["HD", ""] }]);
  assert.deepEqual(compareRows([]), []);
});

test("an order offers a review once the goods have reached the shopper", () => {
  assert.equal(canReview({ stage: "collected" }), true);
  assert.equal(canReview({ stage: "dispatched", backend: "woocommerce" }), true);
  assert.equal(canReview({ stage: "dispatched", backend: "medusa", deliveredAt: null }), false);
  assert.equal(canReview({ stage: "refunded", backend: "medusa", deliveredAt: "2026-12-22T10:00:00Z" }), true);
  assert.equal(canReview({ stage: "ready-to-dispatch" }), false);
});

test("reviews sit on the product page only where Matlao sells the product", () => {
  const page = read("src/features/connected/ShopProduct.tsx");
  assert.match(page, /\{!redirect && <ProductReviews /);
  assert.match(read("src/app/shop/compare/page.tsx"), /index: false/);
});
