import test from "node:test";
import assert from "node:assert/strict";
import { looks } from "../src/data/catalog.ts";
import { editorialAccounts } from "../src/features/community/seed.ts";
import type { DevicePost } from "../src/features/local-posts/post-store.ts";
import {
  organicEntries,
  rankOrganic,
  organicPage,
  type FeedMode,
} from "../src/features/feed/organic.ts";
const [account] = editorialAccounts;
const fixture: DevicePost = {
  id: "member-one",
  ownerId: "kojo-asare",
  category: "Braids",
  title: "Centre part",
  caption: "Reference #Parting",
  alt: "Middle part",
  mediaKind: "image",
  collection: "New shapes",
  country: "GH",
  locality: "Osu",
  seconds: 65,
  createdAt: Date.parse("2026-12-08T09:00Z"),
  updatedAt: 0,
  revision: 1,
  sourceRevision: 1,
};
const blob = new Blob(["fixture"]);
const curated = Array.from({ length: 4 }, (_, i) => ({
  account,
  work: {
    briefId: account.id + "/0" + (i + 1),
    title: "Braids #parting",
    image: blob,
    digest: "",
    audio: blob,
    seconds: 60,
    alt: "Braids",
    rights: "Preview",
    transcript: "",
    article: "",
    reviewer: "Reviewer",
    reviewedAt: Date.parse("2026-12-08T13:00Z") + i,
  },
}));
const pool = organicEntries(looks, [fixture], curated);
const selection = {
  mode: "discover" as FeedMode,
  maker: "",
  style: "All styles",
  domain: "Hair",
  area: "",
  tag: "",
  interests: [],
  follows: [],
  saved: [],
  seed: 12345,
};
test("For you ranks all three sources together and diversifies equally relevant results", () => {
  const ranked = rankOrganic(pool, selection);
  assert.deepEqual(
    ranked.slice(0, 3).map((row) => row.kind),
    ["curated", "curated", "member"],
  );
  const preferred = rankOrganic(pool, {
    ...selection,
    interests: ["Cuts"],
    follows: ["kojo-asare"],
  });
  assert.equal(preferred[0].kind, "catalogue");
  assert.equal(preferred[0].style, "Cuts");
  assert.deepEqual(
    rankOrganic(organicEntries(looks, [], []), selection).map((r) => r.key),
    looks.map((l) => l.slug),
  );
});
test("Following uses one timeline and exact explicit facets for all three kinds", () => {
  const filtered = rankOrganic(pool, {
    ...selection,
    mode: "following",
    follows: [account.id, "kojo-asare", "ama-mensah"],
    area: "Osu",
    style: "Braids",
    tag: "parting",
  });
  assert.deepEqual(
    filtered.map((r) => r.kind),
    ["curated", "curated", "curated", "curated", "member", "catalogue"],
  );
  assert.ok(
    filtered.every((r, i) => !i || r.published <= filtered[i - 1].published),
  );
  assert.deepEqual(rankOrganic(pool, { ...selection, mode: "following" }), []);
  assert.deepEqual(rankOrganic(pool, { ...selection, tag: "part" }), []);
});
test("Surprise shuffles all sources using one draw; the filtered order remains stable", () => {
  const s = { ...selection, mode: "surprise" as const };
  const rows = rankOrganic(pool, s);
  assert.equal(new Set(rows.map((r) => r.key)).size, pool.length);
  assert.deepEqual(
    rows,
    rankOrganic(pool, { ...s, interests: ["Cuts"], saved: [looks[0].slug] }),
  );
  assert.notDeepEqual(rows, rankOrganic(pool, { ...s, seed: 67891 }));
  assert.deepEqual(
    rankOrganic(pool, { ...s, style: "Braids" }),
    rows.filter((r) => r.style === "Braids"),
  );
  assert.deepEqual(rankOrganic(pool, { ...s, domain: "Fashion" }), []);
});

test("twelve-card reveal appends the next ranked works without duplicates or shuffling", () => {
  const ranked = rankOrganic(pool, { ...selection, mode: "surprise" });
  const first = organicPage(ranked, 1),
    second = organicPage(ranked, 2);
  assert.equal(first.cards.length, 12);
  assert.equal(first.nextCount, ranked.length - 12);
  assert.deepEqual(second.cards.slice(0, 12), first.cards);
  assert.equal(second.nextCount, 0);
  assert.deepEqual(second.cards, ranked);
  assert.equal(new Set(second.cards.map((r) => r.key)).size, ranked.length);
});
