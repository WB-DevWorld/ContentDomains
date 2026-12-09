import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { looks } from "../src/data/catalog.ts";
import { setSession } from "../src/features/account/actor.ts";
import { setBlocked } from "../src/features/account/follows.ts";
import {
  reportReasons,
  reviewReport,
  submitReport,
} from "../src/features/activity/activity-store.ts";
import { setStaffRole } from "../src/features/membership/staff-role.ts";
import {
  briefsFor,
  editorialAccounts,
} from "../src/features/community/seed.ts";
import { approveWork } from "../src/features/community/review.ts";
import { readDraft, writeDraft } from "../src/features/studio/draft-store.ts";
import {
  addReadyDraftToFeed,
  changeDevicePost,
  readDevicePost,
} from "../src/features/local-posts/post-store.ts";
import {
  removeBookmarks,
  savedIds,
  savedSnapshot,
  toggleBookmark,
} from "../src/features/saved/bookmarks.ts";
import { resolveSaved } from "../src/features/saved/resolve.ts";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    key(i: number) {
      return [...values.keys()][i] ?? null;
    },
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
    removeItem(key: string) {
      values.delete(key);
    },
  };
}
beforeEach(() => {
  const localStorage = memoryStorage();
  const window = Object.assign(new EventTarget(), {
    localStorage,
    sessionStorage: memoryStorage(),
  });
  for (const [key, value] of Object.entries({
    window,
    localStorage,
    indexedDB: new IDBFactory(),
    IDBKeyRange,
  }))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  setSession("personal");
});
const current = () => savedIds(savedSnapshot());

test("bookmarks open their original fixture, published post and approved work; blocked, removed and legacy items can be kept or cleared", async () => {
  const brief = briefsFor(editorialAccounts[0])[0];
  setStaffRole("personal", "Editorial reviewer");
  await approveWork(
    brief,
    {
      briefId: brief.id,
      title: "Approved style",
      alt: "A hairstyle concept",
      image: new Blob(["original"], { type: "image/jpeg" }),
      audio: new Blob(["recording"], { type: "audio/wav" }),
      seconds: 90,
      rights: "Original",
      transcript: "Creator explanation",
      article: "Details",
      reviewer: "Sena Addo",
      reviewedAt: 1,
      digest: "a".repeat(64),
    },
    true,
  );
  setSession("salon");
  const old = await readDraft();
  const revision = await writeDraft(
    {
      ...old.draft,
      title: "Accra twists",
      alt: "Twisted sections",
      caption: "A finished style",
      media: new Blob(["photo"], { type: "image/jpeg" }),
      narration: new Blob(["voice"], { type: "audio/wav" }),
      seconds: 90,
      collection: "Twists",
      collections: ["Twists"],
      country: "GH",
      locality: "Osu",
      step: 3,
      ready: true,
      rights: true,
    },
    old,
  );
  const id = await addReadyDraftToFeed(revision);
  const post = (await readDevicePost("salon", id))!;
  setSession("personal");
  const fixture = looks[0].slug,
    device = "device:salon:" + id,
    editorial = "editorial:" + brief.id;
  for (const key of [editorial, fixture, device, "removed-v1"])
    toggleBookmark(key);
  let result = await resolveSaved(current(), "personal");
  assert.deepEqual(
    result.cards.map((item) => item.slug),
    [editorial, fixture, device],
  );
  assert.deepEqual(
    result.cards.map((item) => item.href),
    [
      "/community/?account=" +
        brief.accountId +
        "&work=" +
        encodeURIComponent(brief.id),
      "/look/" + fixture + "/",
      "/post/?owner=salon&id=" + id,
    ],
  );
  assert.deepEqual(result.unavailable, ["removed-v1"]);
  setBlocked("salon", true);
  result = await resolveSaved(current(), "personal");
  assert.deepEqual(result.unavailable, [device, "removed-v1"]);
  assert.ok(!JSON.stringify(result.cards).includes("Accra twists"));
  setBlocked("salon", false);
  assert.ok(
    (await resolveSaved(current(), "personal")).cards.some(
      (c) => c.slug === device,
    ),
  );

  setSession("salon");
  await changeDevicePost(post, "remove");
  setSession("personal");
  const moderation = submitReport(
    "post",
    editorial,
    "Reviewed original",
    reportReasons[0],
    "",
  );
  setStaffRole("personal", "Moderator");
  reviewReport(moderation, "Hidden after review", true);
  result = await resolveSaved(current(), "personal");
  assert.deepEqual(
    result.cards.map((item) => item.slug),
    [fixture],
  );
  assert.deepEqual(result.unavailable, [editorial, device, "removed-v1"]);
  assert.ok(!JSON.stringify(result.cards).includes("Approved style"));
  toggleBookmark(looks[1].slug);
  removeBookmarks("personal", result.unavailable);
  assert.deepEqual(current(), [fixture, looks[1].slug]);

  setSession("salon");
  assert.deepEqual(current(), []);
  toggleBookmark(fixture);
  removeBookmarks("personal", [fixture]);
  assert.deepEqual(current(), [fixture]);
  setSession("personal");
  assert.deepEqual(current(), [fixture, looks[1].slug]);
});

test("failed storage reads preserve independent bookmarks for retry; invalid legacy and never-approved IDs remain removable", async () => {
  const pendingEditorial = "editorial:" + briefsFor(editorialAccounts[0])[0].id;
  const values = [
    "device:salon:missing",
    pendingEditorial,
    "device::legacy",
    looks[0].slug,
    looks[0].slug,
  ];
  let result = await resolveSaved(values, "personal");
  assert.deepEqual(result.unavailable, values.slice(0, 3));
  Object.defineProperty(globalThis, "indexedDB", {
    value: undefined,
    configurable: true,
  });
  result = await resolveSaved(values, "personal");
  assert.deepEqual(result.unreadable, values.slice(0, 2));
  assert.deepEqual(result.unavailable, ["device::legacy"]);
  assert.deepEqual(
    result.cards.map((item) => item.slug),
    [looks[0].slug],
  );
});
