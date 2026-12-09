import test from "node:test";
import assert from "node:assert/strict";
import { looks } from "../src/data/catalog.ts";
import type { DevicePost } from "../src/features/local-posts/post-store.ts";
import { relatedWorks } from "../src/features/discovery/ranking.ts";
import {
  deviceCard,
  relatedPool,
} from "../src/features/discovery/related-pool.ts";
import {
  briefsFor,
  editorialAccounts,
} from "../src/features/community/seed.ts";
import type { SeedWork } from "../src/features/community/review.ts";

const base: DevicePost = {
  id: "current",
  ownerId: "personal",
  domain: "Hair",
  deviceVisible: true,
  title: "Parting a braid",
  category: "Braids",
  collection: "Practice",
  country: "GH",
  locality: "Osu",
  caption: "#Parting",
  alt: "Braids",
  seconds: 65,
  mediaKind: "image",
  createdAt: 2,
  updatedAt: 2,
  revision: 1,
  sourceRevision: 1,
};
const account = editorialAccounts[0];
function original(index: number): SeedWork {
  return {
    briefId: briefsFor(account)[index].id,
    title: "Approved concept " + index,
    alt: "Reference concept",
    image: new Blob(["i"]),
    audio: new Blob(["voice"]),
    seconds: 60,
    article: "Source-grounded explanation",
    transcript: "Reviewed recording",
    digest: "digest-" + index,
    reviewer: "Editor",
    rights: "Original",
    reviewedAt: 2,
  };
}
test("a published member post has qualified organic links to the same author, similarities and wider work", () => {
  const same = { ...base, id: "another", title: "Second angle" };
  const other = {
    ...base,
    id: "another",
    ownerId: "salon",
    category: "Natural",
    caption: "#parting",
    title: "Parting study",
  };
  const hidden = { ...base, id: "hidden" };
  const neverPublic = { ...base, id: "outside", deviceVisible: false };
  const blocked = { ...base, id: "blocked", ownerId: "ama-mensah" };
  const pool = relatedPool(
    looks,
    [base, same, other, same, hidden, neverPublic, blocked],
    [],
    ["ama-mensah"],
    ["device:personal:hidden"],
  );
  const groups = relatedWorks(deviceCard(base), pool);
  const rows = groups.flatMap((g) => g.items),
    ids = rows.map((p) => p.slug);
  const creator = groups.find((g) => g.title === "More from this creator")!
    .items[0];
  assert.equal(creator.slug, "device:personal:another");
  assert.equal(creator.maker, "Sena Addo");
  assert.equal(creator.href, "/post/?owner=personal&id=another");
  assert.ok(
    groups
      .find((g) => g.title === "More like this")
      ?.items.some((p) => p.category === "Braids"),
  );
  assert.ok(
    pool.some(
      (p) =>
        p.slug === "device:salon:another" &&
        p.maker === "Osu Curl Club" &&
        p.tags?.includes("parting"),
    ),
  );
  assert.ok(
    groups.find((g) => g.title === "Explore something different")?.items.length,
  );
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(!ids.includes("device:personal:current"));
  assert.ok(
    !pool.some(
      (p) =>
        p.makerSlug === "ama-mensah" ||
        p.slug === "device:personal:hidden" ||
        p.slug === "device:personal:outside",
    ),
  );
});
test("curated originals keep their own profile, visibility, and post identity", () => {
  const [a, b] = [original(0), original(1)];
  const empty = relatedPool([], [], [], [], []);
  assert.equal(empty.length, 0);
  const approved = relatedPool(
    looks,
    [],
    [a, b, { ...a, briefId: "unrecognized" }],
    [],
    [],
  );
  const current = approved.find(
    (item) => item.slug === "editorial:" + a.briefId,
  )!;
  const same = relatedWorks(current, approved).find(
    (group) => group.title === "More from this creator",
  )!.items;
  assert.equal(same.length, 1);
  assert.equal(same[0].slug, "editorial:" + b.briefId);
  assert.equal(same[0].makerSlug, account.id);
  assert.equal(
    same[0].href,
    "/community/?account=" +
      encodeURIComponent(account.id) +
      "&work=" +
      encodeURIComponent(b.briefId),
  );
  assert.equal(relatedPool([], [], [a, b], [account.id], []).length, 0);
  assert.equal(
    relatedPool([], [], [a], [], ["editorial:" + a.briefId]).length,
    0,
  );
});
