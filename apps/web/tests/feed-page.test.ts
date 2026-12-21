import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dedupeById } from "../src/features/connected/feed-page.ts";

test("a later For you page does not show a card that was already returned", () => {
  const first = [{ id: "returned" }, { id: "anchor" }];
  const repeated = [{ id: "returned" }];
  const older = [{ id: "older" }];
  assert.deepEqual(dedupeById([...first, ...repeated, ...older]).map((item) => item.id), ["returned", "anchor", "older"]);
  assert.deepEqual(dedupeById([...first, ...repeated, ...repeated]).map((item) => item.id), ["returned", "anchor"]);
});

// EA-049: a follow or a comment refreshed the feed and dropped every post opened with "Show more posts".
const keepLoadedPosts = <T extends { id: string }>(first: T[], loaded: T[]) => dedupeById([...first, ...loaded]);
test("a refreshed first page keeps the posts already opened with Show more posts", () => {
  const before = [{ id: "a", comments: 0 }, { id: "b", comments: 0 }];
  const loaded = [{ id: "c", comments: 0 }, { id: "d", comments: 0 }];
  const refreshed = [{ id: "new", comments: 0 }, { id: "a", comments: 1 }, { id: "b", comments: 0 }];
  assert.deepEqual(keepLoadedPosts(before, loaded).map((post) => post.id), ["a", "b", "c", "d"]);
  const after = keepLoadedPosts(refreshed, loaded);
  assert.deepEqual(after.map((post) => post.id), ["new", "a", "b", "c", "d"]);
  assert.equal(after.find((post) => post.id === "a")?.comments, 1, "the fresh copy wins");
  // A post that moved from a later page onto the refreshed first page shows once, in its new place.
  assert.deepEqual(keepLoadedPosts([{ id: "c" }, { id: "a" }], [{ id: "c" }, { id: "d" }]).map((post) => post.id), ["c", "a", "d"]);
});

test("the feed clears its loaded pages only for another viewer, not on every refresh", () => {
  const source = readFileSync(new URL("../src/features/connected/Feed.tsx", import.meta.url), "utf8");
  const clear = source.match(/setExtra\(\[\]\); setCursor\(undefined\);[\s\S]*?\}, \[([^\]]*)\]\);/);
  assert.ok(clear, "Results still clears its loaded pages somewhere");
  assert.equal(clear[1], "scope");
  assert.match(source, /const posts = dedupeById\(\[\.\.\.\(page\?\.items \?\? \[\]\), \.\.\.extra\]\);/);
  // Another feed view starts afresh because Results is keyed by its request.
  assert.match(source, /<Results key=\{request\}/);
});
