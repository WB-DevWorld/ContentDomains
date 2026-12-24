import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseCurrency, parseCurrency, readCurrency, withCurrency } from "../src/features/connected/shop-currency.ts";
import { soldByLine } from "../src/features/connected/shop-journey.ts";

// M-157: cedis or dollars, and who sells.
test("cedis leave every shop address as it was; dollars add one parameter", () => {
  assert.equal(withCurrency("/api/shop", "GHS"), "/api/shop");
  assert.equal(withCurrency("/api/shop", "USD"), "/api/shop?currency=USD");
  assert.equal(withCurrency("/api/shop?q=comb", "USD"), "/api/shop?q=comb&currency=USD");
});

test("the choice is kept on the device, and lasts the visit when the device cannot keep it", () => {
  const kept = new Map<string, string>();
  let full = false;
  Object.assign(globalThis, { window: { dispatchEvent: () => true }, localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error("full"); kept.set(k, v); } } });
  assert.equal(readCurrency(), "GHS");
  chooseCurrency("USD");
  assert.equal(readCurrency(), "USD");
  assert.deepEqual([...kept.values()], ["USD"]);
  full = true;
  chooseCurrency("GHS");
  assert.equal(readCurrency(), "GHS");
  assert.equal(parseCurrency("EUR"), "GHS");
});

test("the seller is named once, and not at all while the shop does not name sellers", () => {
  assert.equal(soldByLine([undefined, undefined]), "");
  assert.equal(soldByLine(["Consolidated Businesses", "Consolidated Businesses"]), "Sold by Consolidated Businesses");
  assert.equal(soldByLine(["A", undefined, "B"]), "Sold by A and B");
});
