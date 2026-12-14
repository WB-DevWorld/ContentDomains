import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPrimer, createRequestSharing, createScopeCarry } from "../src/features/connected/resource-cache.ts";
import { createCountBatcher } from "../src/features/connected/featured-count.ts";
import {
  postAttachmentsPath, postCommentsPath, postPagePath, postPageParts, postRelatedPath, rankingListsPath, rankingPath,
} from "../src/features/connected/page-paths.ts";

const source = (name: string) => readFileSync(new URL("../src/features/connected/" + name, import.meta.url), "utf8");
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test("a read made while the session loads is kept once the session is confirmed (M-111)", () => {
  const carry = createScopeCarry();
  const guest = JSON.stringify([null, null, 0]);
  const member = JSON.stringify(["user-1", "account-1", 0]);
  assert.equal(carry.next(true, guest), guest);
  assert.equal(carry.next(false, member), guest, "the confirmed viewer keeps the key, so nothing reloads");
  assert.equal(carry.next(false, member), guest);
  assert.equal(carry.next(false, guest), guest, "signed out after: the guest key, which is new for a member's data");
  const other = JSON.stringify(["user-2", "account-2", 1]);
  assert.equal(carry.next(false, other), other, "another account always loads afresh");
});

test("a resource first shown after the session loaded keeps its own scope", () => {
  const carry = createScopeCarry();
  assert.equal(carry.next(false, "account-1"), "account-1");
  assert.equal(carry.next(false, "guest"), "guest");
});

test("identical reads in flight together make one request, and leave it only when all callers have", async () => {
  const sharing = createRequestSharing();
  let calls = 0;
  let resolve!: (value: string) => void;
  let seenSignal!: AbortSignal;
  const fetcher = (signal: AbortSignal) => { calls += 1; seenSignal = signal; return new Promise<string>(done => { resolve = done; }); };
  const first = new AbortController(), second = new AbortController(), third = new AbortController();
  const a = sharing.get("shop|/api/shop", fetcher, first.signal);
  const b = sharing.get("shop|/api/shop", fetcher, second.signal);
  const c = sharing.get("shop|/api/shop", fetcher, third.signal);
  assert.equal(calls, 1);
  third.abort();
  await assert.rejects(c, { name: "AbortError" });
  assert.equal(seenSignal.aborted, false, "the others still wait for it");
  resolve("catalog");
  assert.equal(await a, "catalog");
  assert.equal(await b, "catalog");
  assert.equal(sharing.size(), 0);
  sharing.get("shop|/api/shop", fetcher, new AbortController().signal);
  assert.equal(calls, 2, "a later read asks afresh");
});

test("a shared read is cancelled when its last caller leaves", async () => {
  const sharing = createRequestSharing();
  let seenSignal!: AbortSignal;
  const fetcher = (signal: AbortSignal) => { seenSignal = signal; return new Promise<string>(() => {}); };
  const one = new AbortController(), two = new AbortController();
  const a = sharing.get("k", fetcher, one.signal);
  const b = sharing.get("k", fetcher, two.signal);
  one.abort(); two.abort();
  await assert.rejects(a, { name: "AbortError" });
  await assert.rejects(b, { name: "AbortError" });
  assert.equal(seenSignal.aborted, true);
  assert.equal(sharing.size(), 0);
});

test("a failed shared read reaches every caller", async () => {
  const sharing = createRequestSharing();
  const fetcher = async () => { await tick(); throw new Error("Matlao is updating."); };
  const a = sharing.get("k", fetcher, new AbortController().signal);
  const b = sharing.get("k", fetcher, new AbortController().signal);
  await assert.rejects(a, /updating/);
  await assert.rejects(b, /updating/);
});

test("primed page parts are used once, by the same session generation, while fresh", () => {
  const primer = createPrimer(15000);
  primer.prime("/api/posts/p/related", { groups: [] }, 1, 1000);
  assert.equal(primer.take("/api/posts/p/related", 2, 1001), null, "another session generation never sees it");
  primer.prime("/api/posts/p/related", { groups: [] }, 1, 1000);
  assert.deepEqual(primer.take("/api/posts/p/related", 1, 2000), { data: { groups: [] } });
  assert.equal(primer.take("/api/posts/p/related", 1, 2000), null, "used once");
  primer.prime("/api/posts/p/comments?limit=50", { items: [] }, 1, 1000);
  assert.equal(primer.take("/api/posts/p/comments?limit=50", 1, 17000), null, "too old");
});

test("the post page asks once and hands each part the address it would have asked for", () => {
  const id = "9164678a-0316-4b77-9c55-c0d5080f06ec";
  assert.equal(postPagePath(id), `/api/posts/${id}/page`);
  assert.equal(postPagePath(id, "a b"), `/api/posts/${id}/page?key=a%20b`);
  const parts = postPageParts({ post: { id }, comments: { items: [1] }, attachments: { items: [] }, related: null }, "k");
  assert.deepEqual(parts.map(([path]) => path), [`/api/posts/${id}/comments?limit=50&key=k`, `/api/posts/${id}/attachments?key=k`]);
  assert.equal(postRelatedPath(id), `/api/posts/${id}/related`);
  // The parts themselves read these same helpers, so the addresses cannot drift apart.
  assert.match(source("Discussion.tsx"), /useResource<Page<Comment>>\(postCommentsPath\(postId, linkKey\)/);
  assert.match(source("Offerings.tsx"), /useResource<Page<Attachment>>\(postAttachmentsPath\(post\.id, linkKey\)/);
  const post = source("Post.tsx");
  assert.match(post, /postRelatedPath\(postId\)/);
  assert.match(post, /postPagePath\(id, key\)/);
  assert.match(post, /primeResource\(path, data\)/);
  assert.equal(postCommentsPath(id), `/api/posts/${id}/comments?limit=50`);
  assert.equal(postAttachmentsPath(id), `/api/posts/${id}/attachments`);
});

test("Rankings opens a list's detail with the lists, then keeps the lists' address while tabs change", () => {
  assert.equal(rankingListsPath("GH", ""), "/api/rankings?country=GH&open=first");
  assert.equal(rankingListsPath("GH", "abc"), "/api/rankings?country=GH&open=abc");
  assert.equal(rankingPath("abc"), "/api/rankings/abc");
  const page = source("PublicRankings.tsx");
  assert.match(page, /const \[opening\] = useState\(requested\)/);
  assert.match(page, /rankingListsPath\(country, opening\)/);
  assert.match(page, /primeResource\(rankingPath\(data\.opened\.id\), \{ list: data\.opened \}\)/);
});

test("Featured circles seen together are counted in one request, 20 ids at most", () => {
  const sent: { kind: string; ids: string[] }[] = [];
  let scheduled: (() => void) | null = null;
  const batcher = createCountBatcher(async (_csrf, kind, ids) => { sent.push({ kind, ids }); }, 250, fn => { scheduled = fn; });
  for (let index = 0; index < 23; index += 1) batcher.add("csrf", "seen", "id-" + index);
  batcher.add("csrf", "seen", "id-0");
  batcher.add("csrf", "open", "id-5");
  assert.equal(sent.length, 0, "nothing is sent before the short wait");
  scheduled!();
  assert.deepEqual(sent.map(batch => [batch.kind, batch.ids.length]), [["seen", 20], ["seen", 3], ["open", 1]]);
  assert.match(source("Featured.tsx"), /createCountBatcher/);
});

test("useResource keeps the session-loading read, shares identical reads and takes primed parts", () => {
  const resource = source("resource.ts");
  assert.match(resource, /carry\.current\.next\(status === "loading", scope\)/);
  assert.match(resource, /sharing\.get<T>\(key/);
  assert.match(resource, /primer\.take\(path, sessionRequestEpoch\(\)\)/);
  assert.match(resource, /A reload always asks afresh/);
  assert.match(resource, /uncarried\.current === carried \? fresh : carried/, "a failed early read is asked again");
});

test("the Feed is not rebuilt when the session is confirmed on page load (M-111)", () => {
  const feed = source("Feed.tsx");
  assert.match(feed, /<FeedContent key=\{useCarriedScope\(viewerScope\(session\)\)\} \/>/);
  assert.ok(!/<FeedContent key=\{viewerScope\(session\)\} \/>/.test(feed), "keying by the raw viewer scope repeated every Feed read");
  assert.match(source("resource.ts"), /export function useCarriedScope/);
});
