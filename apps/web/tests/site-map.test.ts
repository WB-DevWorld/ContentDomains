import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { lookAddress, personAddress } from "../src/features/connected/readable-path.ts";
import { PUBLIC_PAGES, indexingOn, robotsText, sitemapCounts, sitemapEntries, sitemapFiles, sitemapIndexXml, sitemapResponse, sitemapXml } from "../src/features/connected/site-map.ts";
import { postMetadata, productMetadata, profileMetadata } from "../src/features/connected/link-preview.ts";

const id = "3f1c2b9e-8d4a-4c7b-9e2f-1a2b3c4d5e6f";
const origin = "https://matlao.example";
const answers = (routes: Record<string, unknown>) => ({ apiOrigin: "http://api:3001", fetcher: async (url: string) => {
  const body = routes[url.replace("http://api:3001", "")];
  return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 500 });
} });

test("nothing is offered to search engines until indexing is turned on (M-146)", async () => {
  assert.equal(indexingOn({}), false);
  assert.equal(indexingOn({ MATLAO_INDEXING_ENABLED: "1" }), false);
  assert.equal((await sitemapResponse(async () => "<x/>", {})).status, 404);
  assert.equal(robotsText(origin, false), "User-agent: *\nAllow: /\nDisallow: /api/out/\n");
  const on = { MATLAO_INDEXING_ENABLED: "true" };
  const answer = await sitemapResponse(async () => "<x/>", on);
  assert.equal(answer.status, 200);
  assert.match(answer.headers.get("content-type")!, /application\/xml/);
  assert.equal((await sitemapResponse(async () => null, on)).status, 404);
  assert.equal((await sitemapResponse(async () => { throw new Error("down"); }, on)).status, 503);
  assert.match(robotsText(origin, true), /Sitemap: https:\/\/matlao\.example\/sitemap\.xml/);
});

test("the files cover every post and profile", async () => {
  const deps = answers({ "/api/availability": { shop: true }, "/api/share/sitemap": { pageSize: 5000, posts: 5001, profiles: 3 }, "/api/share/sitemap/posts?page=1": { items: [{ id, updatedAt: "2026-12-22T10:00:00.000Z", title: "Knotless braids #osu", place: "Osu" }, { id: "../x" }] },
    "/api/share/sitemap/posts?page=9": { items: [] }, "/api/shop": { products: [{ id: "med-a_1" }, { id: "bad id" }] } });
  const files = sitemapFiles(await sitemapCounts(deps));
  assert.deepEqual(files, ["pages.xml", "products.xml", "posts-1.xml", "posts-2.xml", "profiles-1.xml"]);
  assert.match(sitemapIndexXml(origin, files), /<loc>https:\/\/matlao\.example\/sitemaps\/posts-2\.xml<\/loc>/);
  const posts = (await sitemapEntries("posts-1.xml", deps))!;
  assert.deepEqual(posts, [{ path: lookAddress({ id, title: "Knotless braids", place: { name: "Osu" } }), updatedAt: "2026-12-22T10:00:00.000Z" }]);
  assert.match(sitemapXml(origin, posts), /<lastmod>2026-12-22T10:00:00\.000Z<\/lastmod>/);
  assert.deepEqual(await sitemapEntries("products.xml", deps), [{ path: "/shop/product/?id=med-a_1" }]);
  assert.equal(await sitemapEntries("posts-9.xml", deps), null);
  for (const name of ["posts-0.xml", "users-1.xml", "posts-1", "../pages.xml"]) assert.equal(await sitemapEntries(name, deps), null);
  await assert.rejects(sitemapEntries("profiles-1.xml", deps));
  await assert.rejects(sitemapEntries("products.xml", answers({ "/api/availability": { shop: true }, "/api/shop": { products: [], incomplete: true } })));
  assert.deepEqual(await sitemapEntries("products.xml", answers({ "/api/availability": { shop: true }, "/api/shop": { products: [], incomplete: false } })), []);
  assert.ok(!sitemapXml("https://a&b", [{ path: "/" }]).includes("a&b"));
});

test("listed pages exist and may be indexed; public posts, profiles and products follow the switch", () => {
  for (const path of PUBLIC_PAGES) {
    const file = new URL(`../src/app${path}page.tsx`, import.meta.url);
    assert.ok(existsSync(file), path);
    assert.ok(!readFileSync(file, "utf8").includes("robots"), path + " is listed but asks not to be indexed");
  }
  const post = { id, caption: "Braids", author: { id, displayName: "Ama" }, image: null, listed: true };
  const account = { id, displayName: "Ama", handle: null, bio: "", image: null, listed: true };
  const product = { id: "a", title: "Wig", description: "", price: 1, currency: "GHS", variable: false, stock: 1, image: "https://x.example/a.jpg" };
  for (const [make, address] of [[(on?: boolean) => postMetadata(post, origin, on), lookAddress(post)!], [(on?: boolean) => profileMetadata(account, origin, on), personAddress(account)!], [(on?: boolean) => productMetadata(product, origin, on), "/shop/product/?id=a"]] as const) {
    assert.deepEqual(make().robots, { index: false, follow: false });
    assert.equal(make().alternates, undefined);
    assert.deepEqual(make(true).robots, { index: true, follow: true });
    assert.equal(make(true).alternates?.canonical, origin + address);
  }
  assert.deepEqual(postMetadata({ ...post, listed: false }, origin, true).robots, { index: false, follow: false }, "being looked at by staff");
  assert.deepEqual(postMetadata(null, origin, true).robots, { index: false, follow: false });
});
