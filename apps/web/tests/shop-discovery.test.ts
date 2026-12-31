import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_FEED_GROUP_EVERY, DEFAULT_FILTERS, addable, categoryName, justPaid, openIn, photosFirst, feedGroupAfter, feedGroupEvery, contextStems, feedShopGroup, filtersFromSearch, postShopSuggestions, productPath, sendProductView, shopQuery, stems } from "../src/features/connected/shop-helpers.ts";

// M-075: product pages, shop discovery, the feed product group and post suggestions.
const product = (id: string, title: string, category: string, stock = 5) => ({ id, title, description: "", category, price: 10, stock, categories: [category] });
const link = (id: string, title: string, category = "Wigs") => ({ id, title, category, url: "https://flairoc.com/" + id });

test("product links are query-string pages and the default shop request has no parameters", () => {
  assert.equal(productPath("woo-12"), "/shop/product/?id=woo-12");
  assert.equal(shopQuery(DEFAULT_FILTERS), "");
  assert.equal(shopQuery({ q: "  satin  bonnet ", category: "Accessories", sort: "price-asc", inStock: true, source: "matlao" }), "?q=satin+bonnet&category=Accessories&sort=price-asc&stock=in&source=matlao");
  assert.deepEqual(filtersFromSearch("?sort=cheap&source=other&category=Wigs"), { ...DEFAULT_FILTERS, category: "Wigs" });
  assert.deepEqual(filtersFromSearch(shopQuery({ q: "comb", category: "All", sort: "newest", inStock: true, source: "flairoc" })), { q: "comb", category: "All", sort: "newest", inStock: true, source: "flairoc" });
});

test("the feed group has 5 to 10 items or none, and FLAIROC links count", () => {
  const four = [1, 2, 3, 4].map(n => product("p" + n, "Comb " + n, "Tools"));
  assert.deepEqual(feedShopGroup(four, []), []);
  assert.equal(feedShopGroup(four, [link("w1", "Curly wig")]).length, 5);
  const soldOut = [...four, product("gone", "Gone", "Tools", 0)];
  assert.deepEqual(feedShopGroup(soldOut, []), [], "sold-out products are not eligible");
  const many = Array.from({ length: 12 }, (_, n) => product("p" + n, "Item " + n, "Tools"));
  const group = feedShopGroup(many, [link("w1", "Curly wig")]);
  assert.equal(group.length, 10);
  assert.ok(group.every(item => item.kind === "matlao"), "without context the shop's own order stands");
});

test("the feed group prefers items that match the surrounding hashtags", () => {
  const products = [product("comb", "Detangling comb", "Styling tools"), product("wrap", "Satin wrap", "Accessories"), product("pick", "Hair pick", "Styling tools"), product("clip", "Clips", "Styling tools")];
  const context = contextStems([{ hashtags: ["wigs", "satin"] }, { hashtags: ["Hair"] }]);
  assert.deepEqual(context, ["wig", "satin"]);
  const group = feedShopGroup(products, [link("w1", "Curly wig")], context);
  assert.equal(group.length, 5);
  assert.deepEqual(group.slice(0, 2).map(item => item.kind === "matlao" ? item.product.id : item.link.id), ["wrap", "w1"]);
});

test("post suggestions appear only when a product fits the post, never filler", () => {
  const products = [product("comb", "Detangling comb", "Styling tools"), product("wrap", "Satin wrap", "Accessories"), product("brush", "Edge brush", "Styling tools", 0)];
  assert.deepEqual(postShopSuggestions(products, { hashtags: ["braids"], caption: "Knotless braids for the weekend" }), []);
  assert.deepEqual(postShopSuggestions(products, { hashtags: ["hair"], caption: "New hair style" }), [], "generic words do not count");
  assert.deepEqual(postShopSuggestions(products, { caption: "Wrapped at night in a satin wrap" }).map(p => p.id), ["wrap"]);
  assert.deepEqual(postShopSuggestions(products, { hashtags: ["edges", "brushes"] }), [], "sold-out products are left out");
  assert.deepEqual(stems("Brushes Wigs curls"), ["brush", "wig", "curl"]);
});

test("the bag never takes more than stock or 99, and a product view never throws", async () => {
  assert.equal(addable(3, 1), 2);
  assert.equal(addable(500, 0), 99);
  assert.equal(addable(2, 5), 0);
  let sent: { url: string; body: unknown } | null = null;
  sendProductView("woo-3", (async (url: string, init: RequestInit) => { sent = { url, body: JSON.parse(String(init.body)) }; return new Response(null, { status: 404 }); }) as typeof fetch);
  assert.deepEqual(sent, { url: "/api/commerce/events", body: { kind: "product_view", surface: "shop", product: "woo-3" } });
  sendProductView("woo-3", (() => { throw new Error("offline"); }) as unknown as typeof fetch);
  sendProductView("woo-3", (() => Promise.reject(new Error("offline"))) as unknown as typeof fetch);
  await new Promise(resolve => setTimeout(resolve, 10));
});

test("M-087: the feed group's spacing follows the admin setting, defaults to 12 and 0 turns it off", () => {
  assert.equal(feedGroupEvery(null), DEFAULT_FEED_GROUP_EVERY);
  assert.equal(feedGroupEvery({}), 12);
  assert.equal(feedGroupEvery({ feedGroupEvery: 8 }), 8);
  assert.equal(feedGroupEvery({ feedGroupEvery: 0 }), 0);
  for (const bad of [3, 51, 7.5, -1]) assert.equal(feedGroupEvery({ feedGroupEvery: bad }), 12);
  const after = (every: number) => Array.from({ length: 30 }, (_, index) => index).filter(index => feedGroupAfter(index, every));
  assert.deepEqual(after(12), [11, 23]);
  assert.deepEqual(after(8), [7, 15, 23]);
  assert.deepEqual(after(0), []);
});

test("sold-out products are hidden only on request, and an old address with stock=any still opens the shelf (M-224)", () => {
  assert.equal(filtersFromSearch("?stock=in").inStock, true);
  assert.equal(shopQuery(filtersFromSearch("?stock=any")), "");
  assert.equal(filtersFromSearch("?category=Shop").category, "All");
});

test("products with a photo come first and keep the shop's order; Shop is not a category (M-224)", () => {
  const at = (id: string, image: string | null) => ({ id, image });
  assert.deepEqual(photosFirst([at("a", null), at("b", "/b.jpg"), at("c", null), at("d", "/d.jpg")]).map(p => p.id), ["b", "d", "a", "c"]);
  assert.deepEqual([" Shop ", "Workshop tools"].map(categoryName), ["", "Workshop tools"]);
});

test("a country is open when Matlao or a partner sells there (M-224)", () => {
  const settings = { officialEnabled: true, officialCountries: ["GH"], externalEnabled: true, externalCountries: ["NG"] };
  assert.deepEqual(["GH", "NG", "KE"].map(country => openIn(settings, country)), [true, true, false]);
  assert.equal(openIn({ ...settings, officialEnabled: false }, "GH"), false);
});

test("notifications are offered only after a payment that has just come in (M-224)", () => {
  const now = Date.parse("2026-12-31T12:00:00Z"); const paid = (at: string | null) => [{ goodsPaidAt: null }, { goodsPaidAt: at }];
  assert.deepEqual([justPaid(paid("2026-12-31T11:45:00Z"), now), justPaid(paid("2026-12-31T12:01:00Z"), now)], [true, true], "also one confirmed while the page is open");
  assert.deepEqual([justPaid(paid("2026-12-30T12:00:00Z"), now), justPaid(paid(null), now), justPaid(paid("2026-12-31T11:45:00Z"), 0)], [false, false, false]);
});
