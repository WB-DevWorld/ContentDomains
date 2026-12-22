import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { carryFirstPage, dedupeById, feedPosts } from "../src/features/connected/feed-page.ts";

test("a later For you page does not show a card that was already returned", () => {
  const first = [{ id: "returned" }, { id: "anchor" }];
  const repeated = [{ id: "returned" }];
  const older = [{ id: "older" }];
  assert.deepEqual(dedupeById([...first, ...repeated, ...older]).map((item) => item.id), ["returned", "anchor", "older"]);
  assert.deepEqual(dedupeById([...first, ...repeated, ...repeated]).map((item) => item.id), ["returned", "anchor"]);
});

// EA-049: a follow or a comment refreshed the feed and dropped every post opened with "Show more posts".
const keepLoadedPosts = <T extends { id: string }>(first: T[], loaded: T[]) => feedPosts(first, [], loaded);
test("a refreshed first page keeps the posts already opened with Show more posts", () => {
  const before = [{ id: "a", comments: 0 }, { id: "b", comments: 0 }];
  const loaded = [{ id: "c", comments: 0 }, { id: "d", comments: 0 }];
  const refreshed = [{ id: "new", comments: 0 }, { id: "a", comments: 1 }, { id: "b", comments: 0 }];
  assert.deepEqual(keepLoadedPosts(before, loaded).map((post) => post.id), ["a", "b", "c", "d"]);
  const after = feedPosts(refreshed, carryFirstPage(before, [], true), loaded);
  assert.deepEqual(after.map((post) => post.id), ["new", "a", "b", "c", "d"]);
  assert.equal(after.find((post) => post.id === "a")?.comments, 1, "the fresh copy wins");
  // A post that moved from a later page onto the refreshed first page shows once, in its new place.
  assert.deepEqual(keepLoadedPosts([{ id: "c" }, { id: "a" }], [{ id: "c" }, { id: "d" }]).map((post) => post.id), ["c", "a", "d"]);
});

test("a follow that re-ranks a same-length first page does not drop the post it pushes out", () => {
  // For you, three posts a page; the member opened page 2, then followed the author of f1.
  const before = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const loaded = [{ id: "d" }, { id: "e" }, { id: "f" }];
  const refreshed = [{ id: "f1" }, { id: "a" }, { id: "b" }]; // same length, c pushed out
  const carried = carryFirstPage(before, [], true);
  const after = feedPosts(refreshed, carried, loaded).map((post) => post.id);
  assert.deepEqual(after, ["f1", "a", "b", "c", "d", "e", "f"]);
  // A second refresh pushes b out too; c, carried from the first refresh, still stays.
  const again = [{ id: "f2" }, { id: "f1" }, { id: "a" }];
  const carriedAgain = carryFirstPage(refreshed, carried, true);
  assert.deepEqual(feedPosts(again, carriedAgain, loaded).map((post) => post.id), ["f2", "f1", "a", "b", "c", "d", "e", "f"]);
  // With no later page loaded the new first page's cursor reaches c, so nothing is carried.
  assert.deepEqual(carryFirstPage(before, [], false), []);
});

test("the feed clears its loaded pages only for another viewer, not on every refresh", () => {
  const source = readFileSync(new URL("../src/features/connected/Feed.tsx", import.meta.url), "utf8");
  const clear = source.match(/setExtra\(\[\]\); setCarried\(\[\]\); setCursor\(undefined\);[\s\S]*?\}, \[([^\]]*)\]\);/);
  assert.ok(clear, "Results still clears its loaded pages somewhere");
  assert.equal(clear[1], "scope");
  assert.match(source, /const posts = feedPosts\(page\?\.items \?\? \[\], carried, extra\);/);
  assert.match(source, /setCarried\(current => carryFirstPage\(shownFirst\.items, current, extra\.length > 0\)\)/);
  // Another feed view starts afresh because Results is keyed by its request,
  // and by a new choice of styles, which puts For you in another order (M-146).
  assert.match(source, /<Results key=\{request \+ "#" \+ ranked\}/);
});
