import assert from "node:assert/strict";
import test from "node:test";
import { shopClosedFor } from "../src/shop-door.ts";
import { findCountries, sameAvailability, whereShown } from "../src/features/connected/shop-availability.ts";
import { current, isShopPath, noteShopShown } from "../src/features/connected/shop-shown.ts";
import { sitemapCounts, sitemapEntries, sitemapFiles } from "../src/features/connected/site-map.ts";

const countries = ["Benin", "Côte d’Ivoire", "Ghana", "Kenya", "Nigeria", "Togo", "Zambia"].map((name, at) => ({ code: ["BJ", "CI", "GH", "KE", "NG", "TG", "ZM"][at], name, members: 0 }));
const on = { enabled: true, hiddenCountries: [] as string[], showUnknown: true };

test("the state of the Shop is said in words, the master switch first (M-218)", () => {
  assert.equal(whereShown(on, countries).title, "The Shop is on in every country");
  assert.match(whereShown({ ...on, enabled: false, hiddenCountries: ["NG"] }, countries).title, /off everywhere/);
  const nigeria = whereShown({ ...on, hiddenCountries: ["NG"] }, countries);
  assert.equal(nigeria.title, "The Shop is hidden in Nigeria");
  assert.match(nigeria.text, /On in the other 6\. People whose country isn’t known still see it\./);
  assert.equal(whereShown({ ...on, hiddenCountries: countries.filter(item => item.code !== "GH").map(item => item.code) }, countries).title, "The Shop is on only in Ghana");
  assert.equal(whereShown({ ...on, showUnknown: false, hiddenCountries: countries.map(item => item.code) }, countries).text, "Nobody sees it.");
  assert.match(whereShown({ ...on, showUnknown: false }, countries).text, /country isn’t known don’t see it/);
});

test("countries are found by part of a name, without accents, or by code", () => {
  assert.deepEqual(findCountries(countries, "cote").map(item => item.code), ["CI"]);
  assert.deepEqual(findCountries(countries, " ng ").map(item => item.code), ["NG"]);
  assert.deepEqual(findCountries(countries, "n").map(item => item.code), ["NG", "BJ", "GH", "KE"], "names that start with it come first");
  assert.equal(findCountries(countries, "").length, countries.length);
  assert.equal(findCountries(countries, "atlantis").length, 0);
  assert.ok(sameAvailability({ ...on, hiddenCountries: ["NG", "KE"] }, { ...on, hiddenCountries: ["KE", "NG"] }));
  assert.ok(!sameAvailability(on, { ...on, showUnknown: false }));
});

test("a shop page asks the API first, passes on only the country, and opens when the API is away", async () => {
  let asked: { url: string; headers: Record<string, string> } | null = null;
  const api = (body: unknown, status = 200) => (async (url: string, options: { headers: Record<string, string> }) => { asked = { url, headers: options.headers }; return new Response(JSON.stringify(body), { status }); }) as unknown as typeof fetch;
  const visitor = new Headers({ "cf-ipcountry": "NG", cookie: "private=1", "cf-connecting-ip": "192.0.2.1" });
  assert.equal(await shopClosedFor(visitor, { apiOrigin: "http://api:3001", fetcher: api({ shop: false }) }), true);
  assert.deepEqual(asked, { url: "http://api:3001/api/availability", headers: { accept: "application/json", "cf-ipcountry": "NG" } });
  assert.equal(await shopClosedFor(new Headers(), { fetcher: api({ shop: true }) }), false);
  assert.equal(await shopClosedFor(visitor, { fetcher: api({}, 503) }), false);
  assert.equal(await shopClosedFor(visitor, { fetcher: (async () => { throw new Error("away"); }) as unknown as typeof fetch }), false);
  for (const path of ["/shop", "/shop/", "/shop/product/", "/Shop/bag/"]) assert.ok(isShopPath(path), path);
  for (const path of ["/shopping/", "/admin/shop/", "/"]) assert.ok(!isShopPath(path), path);
});

test("the page follows the last live answer and ignores one a browser kept", () => {
  const kept = new Map<string, string>(); let told = 0;
  const names = ["window", "document", "localStorage"] as const;
  const before = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name));
  const set = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  set("window", { dispatchEvent: () => { told++; return true; } });
  set("document", { documentElement: { getAttribute: () => null } });
  set("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value) });
  try {
    noteShopShown(new Headers({ "matlao-shop": "off" }));
    assert.deepEqual([...kept.values()], ["off"]);
    noteShopShown(new Headers({ "matlao-shop": "on", "cache-control": "public, max-age=60" }));
    noteShopShown(new Headers());
    noteShopShown(new Headers({ "matlao-shop": "perhaps" }));
    assert.deepEqual([...kept.values()], ["off"]);
    noteShopShown(new Headers({ "matlao-shop": "on", "cache-control": "no-store" }));
    assert.deepEqual([...kept.values()], ["on"]);
    assert.equal(told, 2);
    Object.assign(globalThis.localStorage, { setItem: () => { throw new Error("full"); }, removeItem: (key: string) => kept.delete(key) });
    noteShopShown(new Headers({ "matlao-shop": "off" }));
    assert.equal(current(), "off", "a device that cannot store it still follows the new answer");
    assert.equal(kept.size, 0, "and forgets the old one");
  } finally { names.forEach((name, at) => before[at] ? Object.defineProperty(globalThis, name, before[at]!) : Reflect.deleteProperty(globalThis, name)); }
});

test("search engines are told nothing of a hidden Shop", async () => {
  const deps = { apiOrigin: "http://api:3001", fetcher: async (url: string) => new Response(JSON.stringify(url.endsWith("/api/availability") ? { shop: false } : url.endsWith("/api/shop") ? { products: [{ id: "a" }] } : { pageSize: 5000, posts: 0, profiles: 0 })) };
  assert.ok(!(await sitemapEntries("pages.xml", deps))!.some(entry => entry.path.startsWith("/shop")));
  assert.deepEqual(await sitemapEntries("products.xml", deps), []);
  assert.ok(sitemapFiles(await sitemapCounts(deps)).includes("pages.xml"));
});
