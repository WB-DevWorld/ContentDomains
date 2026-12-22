import assert from "node:assert/strict";
import test from "node:test";
import { isSavedMessage, noticesOf, removedMessage, savedMessage, savePath, waitingMessage, withNotices } from "../src/features/connected/shop-saves.ts";
import { facetsOf, refineProducts } from "../src/features/connected/shop-refine.ts";
import { parseSeen } from "../src/features/connected/shop-local.ts";
import { productMetadata, type ShareProduct } from "../src/features/connected/link-preview.ts";

const answer = { ids: ["a", "b"], products: [], reachable: true, max: 200, saves: [
  { productId: "a", notifyStock: true, notifyPrice: false, savedAt: "2026-12-22T00:00:00.000Z" },
  { productId: "b", notifyStock: false, notifyPrice: false, savedAt: "2026-12-21T00:00:00.000Z" },
] };

test("a saved product's notices are off unless the member turned them on (M-145)", () => {
  assert.deepEqual(noticesOf(answer, "a"), { notifyStock: true, notifyPrice: false });
  assert.deepEqual(noticesOf(answer, "missing"), { notifyStock: false, notifyPrice: false });
  assert.deepEqual(noticesOf(null, "a"), { notifyStock: false, notifyPrice: false });
  const next = withNotices(answer, "b", { notifyPrice: true });
  assert.deepEqual(noticesOf(next, "b"), { notifyStock: false, notifyPrice: true });
  assert.deepEqual(noticesOf(next, "a"), { notifyStock: true, notifyPrice: false }, "other products keep theirs");
  assert.equal(noticesOf(answer, "b").notifyPrice, false, "the old list is untouched, so a failed change can go back");
  assert.equal(savePath("wcs-flairoc-1"), "/api/shop/saves/wcs-flairoc-1");
});

test("only something just saved leads to the saved list", () => {
  assert.ok(isSavedMessage(savedMessage("Wig")) && isSavedMessage(waitingMessage("Wig")));
  assert.ok(!isSavedMessage(removedMessage("Wig")) && !isSavedMessage("Wig is in your bag."));
});

test("a visitor's save of a product survives sign-in, and post ids stay strict", async () => {
  const store = new Map<string, string>();
  (globalThis as Record<string, unknown>).sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } };
  const { rememberPending, readPending } = await import("../src/features/connected/pending-store.ts");
  for (const kind of ["product", "restock"] as const) {
    rememberPending({ kind, id: "wcs-flairoc-39589", label: "Grey wig" }, "/shop/", 1);
    assert.equal(readPending(2)?.kind, kind);
  }
  rememberPending({ kind: "product", id: "../me", label: "x" }, "/shop/", 1);
  assert.equal(readPending(2), null);
  rememberPending({ kind: "save", id: "wcs-flairoc-39589", label: "x" }, "/shop/", 1);
  assert.equal(readPending(2), null);
});

test("dollar prices are never read as cedis", () => {
  const products = [{ price: 72, currency: "USD", stock: 9 }, { price: 80, currency: "GHS", stock: 9 }, { price: 300, currency: "GHS", stock: 9 }];
  assert.deepEqual(refineProducts(products, { prices: ["50-100"], options: [] }, true), [products[1]]);
  assert.equal(refineProducts(products, { prices: [], options: [] }, true).length, 3);
  assert.deepEqual(facetsOf([products[0], { price: 700, currency: "USD", stock: 1 }], true).bands, [], "no cedi bands for a dollar-only shelf");
  const seen = { id: "a", title: "Wig", image: null, price: 72, variable: false, currency: "USD" };
  assert.deepEqual(parseSeen(JSON.stringify([seen, { ...seen, currency: 5 }])), [seen]);
  const share: ShareProduct = { id: "a", title: "Wig", description: "", price: 72.18, currency: "USD", variable: true, stock: 9, image: null };
  assert.match(JSON.stringify(productMetadata(share, "https://matlao.com")), /Wig · From USD 72\.18/);
});
