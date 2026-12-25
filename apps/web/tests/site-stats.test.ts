import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beforeSend, loaderScript, resetTracker, serverPageView, trackerResponse, umamiOrigin, visitorIp, websiteId } from "../src/features/analytics/site-stats.ts";

// M-125: Umami site analytics, same-origin, off unless the server has a website id.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const ID = "94db1cb1-74f4-4a40-ad6c-962362670409";

test("the loader is empty without a valid website id", () => {
  for (const bad of [undefined, "", "abc", ID + "x", "<script>"]) assert.equal(loaderScript(websiteId(bad)), "");
  assert.equal(websiteId(" " + ID.toUpperCase() + " "), ID);
});

test("the tracker loads from Matlao's own address, without search strings, hashes or DNT visitors", () => {
  const script = loaderScript(ID);
  assert.match(script, /s.src="\/stats\/script.js"/);
  assert.match(script, /hostUrl=location.origin\+"\/stats"/);
  assert.match(script, /excludeSearch="true"/);
  assert.match(script, /excludeHash="true"/);
  assert.match(script, /doNotTrack="true"/);
  assert.ok(script.includes(JSON.stringify(ID)));
});

test("the tracker and page views go only through Matlao's own routes (M-164)", () => {
  const config = read("../next.config.ts");
  assert.match(config, /source: "\/stats\/script.js", destination: "\/stats-script\/"/);
  assert.doesNotMatch(config, /destination: umamiOrigin/);
  assert.match(config, /source: "\/stats\/api\/send", destination: "\/stats-send\/"/);
  assert.match(read("../../../ops/Dockerfile.web"), /ARG UMAMI_INTERNAL_ORIGIN=https:\/\/visits.cetechbpa.com\nENV UMAMI_INTERNAL_ORIGIN=\$UMAMI_INTERNAL_ORIGIN/);
  assert.doesNotMatch(config, /source: "\/stats\/:path\*", destination/);
  assert.match(read("../src/app/layout.tsx"), /<script src="\/stats-loader\/" defer \/>/);
});

test("private pages, ids and codes are never sent, and referrers keep only their site (M-164)", () => {
  const send = (url: string, referrer = "") => beforeSend("event", { website: ID, url, referrer }, undefined, "https://matlao.com");
  for (const url of ["https://matlao.com/me/", "https://matlao.com/shop/orders/", "https://matlao.com/wallet", "https://matlao.com/share/abc/", "/me/", "/settings/articles/", "/shop/orders/", "/shop/pay/?order=1", "/admin/users/", "/wallet/", "/share/abc/", "/intelligence/invoice/?id=MDI-2026-000001", "/post/123456/", "/look/3f2a9c1e-1111-2222-3333-444455556666/", "/explore/aB3dE5fG7hJ9kL1mN3pQ5rS7tU9/"]) assert.equal(send(url), false, url);
  assert.deepEqual(send("/explore?q=braids#top", "https://www.google.com/search?q=braids"), { website: ID, url: "https://matlao.com/explore/", referrer: "https://www.google.com" });
  assert.equal((send("/shop/returns/", "https://matlao.com/me/") as { referrer: string }).referrer, "");
  assert.equal((send("https://matlao.com/maker/ama-braids/") as { url: string }).url, "https://matlao.com/maker/:name/");
  assert.equal((send("/intelligence/") as { url: string }).url, "https://matlao.com/intelligence/");
  assert.equal(beforeSend("event", null), false);
  assert.equal(beforeSend("event", { website: ID, name: "x", data: { email: "a@b" } }), false);
  assert.equal(send("https://matlao.com/%6De/"), false);
  assert.equal(send("https://matlao.com//me/"), false);
  const titled = beforeSend("event", { website: ID, url: "/profile/?id=7", title: "Ama Mensah · Matlao" }, undefined, "https://matlao.com") as Record<string, unknown>;
  assert.equal(titled.url, "https://matlao.com/profile/");
  assert.equal("title" in titled, false);
});

test("the loader defines the filter before the tracker and the filter runs on its own", () => {
  const script = loaderScript(ID);
  assert.ok(script.indexOf("matlaoStatsBeforeSend=") < script.indexOf("createElement"));
  assert.match(script, /beforeSend="matlaoStatsBeforeSend"/);
  const window: Record<string, (t: string, p: unknown) => unknown> = {};
  new Function("window", "document", "location", script)(window, { querySelector: () => null, createElement: () => ({ dataset: {} }), head: { appendChild() {} } }, { origin: "https://matlao.com" });
  assert.equal(window.matlaoStatsBeforeSend("event", { url: "https://matlao.com/shop/orders/" }), false);
  assert.equal((window.matlaoStatsBeforeSend("event", { url: "https://matlao.com/maker/ama-braids/", title: "Ama" }) as { url: string }).url, "https://matlao.com/maker/:name/");
  assert.deepEqual(window.matlaoStatsBeforeSend("event", { url: "https://matlao.com/explore/", referrer: "https://matlao.com/" }), { url: "https://matlao.com/explore/", referrer: "" });
});

test("the visitor's address comes from the server's own proxy or Cloudflare, never from the visitor", () => {
  const h = (values: Record<string, string>) => new Headers(values);
  assert.equal(visitorIp(h({ "x-forwarded-for": "1.2.3.4, 41.66.0.9" }), false), "41.66.0.9");
  assert.equal(visitorIp(h({ "x-forwarded-for": "41.66.0.9", "cf-connecting-ip": "9.9.9.9" }), false), "41.66.0.9");
  assert.equal(visitorIp(h({ "x-forwarded-for": "172.70.1.1", "cf-connecting-ip": "2c0f:2a80::1" }), true), "2c0f:2a80::1");
  assert.equal(visitorIp(h({ "x-forwarded-for": "not-an-ip" }), false), null);
  assert.equal(visitorIp(h({}), true), null);
});

test("the shared Umami is the default address unless a plain origin is set", () => {
  assert.equal(umamiOrigin(undefined), "https://visits.cetechbpa.com");
  assert.equal(umamiOrigin("http://user:pw@x/"), "https://visits.cetechbpa.com");
  assert.equal(umamiOrigin("https://visits.cetechbpa.com/"), "https://visits.cetechbpa.com");
  assert.equal(umamiOrigin("http://umami:3000"), "http://umami:3000");
});

test("the server passes on only filtered page views for its own website, with its own visitor address", () => {
  const view = (payload: Record<string, unknown>, type = "event") => serverPageView({ type, payload }, ID, "41.66.0.9");
  const base = { website: ID, hostname: "matlao.com", url: "https://matlao.com/explore/", title: "Explore" };
  assert.deepEqual(view({ ...base, ip: "8.8.8.8", userAgent: "x", browser: "y", os: "z", device: "d", referrer: "https://matlao.com/me/" }), { type: "event", payload: { website: ID, hostname: "matlao.com", url: "https://matlao.com/explore/", referrer: "", ip: "41.66.0.9" } });
  assert.equal(view({ ...base, url: "https://matlao.com/me/" }), null);
  assert.equal(view({ ...base, url: "/shop/orders/" }), null);
  assert.equal(view({ ...base, website: "11111111-2222-3333-4444-555555555555" }), null);
  assert.equal(view(base, "identify"), null);
  assert.equal(view({ ...base, hostname: "evil.com/<x>" }), null);
  assert.equal(serverPageView({ type: "event", payload: base }, null, "41.66.0.9"), null);
  assert.equal((serverPageView({ type: "event", payload: base }, ID, null)?.payload as Record<string, unknown>).ip, undefined);
  const route = read("../src/app/stats-send/route.ts");
  assert.match(route, /serverPageView\(body, websiteId\(process.env.UMAMI_WEBSITE_ID\), ip\)/);
  assert.match(route, /headers.set\("X-Visitor-Ip", ip\)/);
  assert.doesNotMatch(route, /cookie/i);
});

test("the tracker is fetched with no visitor headers at all and kept for an hour", async () => {
  resetTracker();
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response("/*umami*/"); }) as unknown as typeof fetch;
  const first = await trackerResponse(fetcher, 1000);
  assert.equal(await first.text(), "/*umami*/");
  assert.equal(first.headers.get("content-type"), "text/javascript; charset=utf-8");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://visits.cetechbpa.com/script.js");
  const sent = new Headers(calls[0].init.headers);
  assert.deepEqual([...sent.keys()], ["accept"]);
  await trackerResponse(fetcher, 1000 + 59 * 60 * 1000);
  assert.equal(calls.length, 1);
  const failing = (async () => { throw new Error("down"); }) as unknown as typeof fetch;
  assert.equal(await (await trackerResponse(failing, 1000 + 61 * 60 * 1000)).text(), "/*umami*/");
  resetTracker();
  const empty = await trackerResponse(failing, 0);
  assert.equal(await empty.text(), "");
  assert.equal(empty.headers.get("cache-control"), "no-store");
  const route = read("../src/app/stats-script/route.ts");
  assert.match(route, /return trackerResponse\(\)/);
  assert.doesNotMatch(route, /GET\(\s*request/);
});

test("a hand-made event without a filtered address is never passed on", () => {
  assert.equal(serverPageView({ type: "event", payload: { website: ID, hostname: "matlao.com", name: "signup", data: { email: "a@b.c" } } }, ID, "41.66.0.9"), null);
  const view = serverPageView({ type: "event", payload: { website: ID, hostname: "matlao.com", url: "https://matlao.com/explore/", name: "x", data: { a: 1 }, tag: "t", timestamp: 1 } }, ID, null);
  assert.deepEqual(view, { type: "event", payload: { website: ID, hostname: "matlao.com", url: "https://matlao.com/explore/" } });
});

test("one tracker fetch is shared, a failure waits a minute, and an oversized tracker is refused", async () => {
  resetTracker();
  let calls = 0;
  const slow = (async () => { calls++; await new Promise(r => setTimeout(r, 20)); return new Response("/*u*/"); }) as unknown as typeof fetch;
  const answers = await Promise.all([trackerResponse(slow, 0), trackerResponse(slow, 0), trackerResponse(slow, 0)]);
  assert.equal(calls, 1);
  for (const a of answers) assert.equal(await a.text(), "/*u*/");
  resetTracker();
  let tries = 0;
  const down = (async () => { tries++; throw new Error("down"); }) as unknown as typeof fetch;
  await trackerResponse(down, 0);
  await trackerResponse(down, 30_000);
  assert.equal(tries, 1);
  await trackerResponse(down, 61_000);
  assert.equal(tries, 2);
  resetTracker();
  const huge = (async () => new Response("é".repeat(40 * 1024))) as unknown as typeof fetch;
  assert.equal(await (await trackerResponse(huge, 0)).text(), "");
});

test("the address sent is the encoded path, so a decoded ? or # never becomes a query", () => {
  const out = beforeSend("event", { url: "https://matlao.com/collection/a%3Fq%3Dx/" }, undefined, "https://matlao.com") as { url: string };
  assert.equal(out.url, "https://matlao.com/collection/a%3Fq=x/");
  assert.equal(beforeSend("event", { url: "https://matlao.com/x/%2E%2E%2Fme/" }, undefined, "https://matlao.com"), false);
  assert.equal(beforeSend("event", { url: "https://matlao.com/me/..%2Fexplore/" }, undefined, "https://matlao.com"), false);
  assert.equal(beforeSend("event", { url: "https://matlao.com/shop/orders/%2E/" }, undefined, "https://matlao.com"), false);
  assert.equal((beforeSend("event", { url: "https://matlao.com/look/x%23y/" }, undefined, "https://matlao.com") as { url: string }).url, "https://matlao.com/look/x%23y/");
});
