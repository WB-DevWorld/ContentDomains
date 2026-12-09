import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import {
  freshDraft,
  readDraft,
  writeDraft,
  DraftConflict,
} from "../src/features/studio/draft-store.ts";
import {
  addReadyDraftToFeed,
  changeDevicePost,
  listDevicePosts,
  loadDeviceAsset,
} from "../src/features/local-posts/post-store.ts";

beforeEach(() => {
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    value: new IDBFactory(),
  });
  Object.defineProperty(globalThis, "IDBKeyRange", {
    configurable: true,
    value: IDBKeyRange,
  });
});

async function ready(title = "Twists") {
  const old = await readDraft();
  const draft = {
    ...old.draft,
    title,
    alt: "Black twists from the side",
    caption: "Just finished these twists. #Accra",
    media: new Blob(["private photo"], { type: "image/png" }),
    narration: new Blob(["private narration"], { type: "audio/wav" }),
    seconds: 60,
    collection: "Twists",
    collections: ["Twists"],
    country: "GH",
    locality: "Osu",
    rights: true,
    step: 3,
    ready: true,
  };
  return writeDraft(draft, old);
}

test("two clicks on the same ready draft make one durable private post and open a new draft", async () => {
  const rev = await ready();
  const ids = await Promise.all([
    addReadyDraftToFeed(rev),
    addReadyDraftToFeed(rev),
  ]);
  assert.equal(ids[0], ids[1]);
  const [post] = await listDevicePosts();
  assert.equal((await listDevicePosts()).length, 1);
  assert.equal(post.sourceRevision, rev);
  assert.equal(post.caption, "Just finished these twists. #Accra");
  assert.equal(
    await (await loadDeviceAsset(post.id, "media"))?.text(),
    "private photo",
  );
  assert.equal(
    await (await loadDeviceAsset(post.id, "narration"))?.text(),
    "private narration",
  );
  const fresh = await readDraft();
  assert.equal(fresh.draft.media, null);
  assert.equal(fresh.draft.ready, false);
  assert.deepEqual(fresh.draft.collections, ["Twists"]);
  const updated = await writeDraft(
    { ...freshDraft(), collections: ["Twists"], title: "Unsaved idea" },
    fresh,
  );
  assert.equal(await addReadyDraftToFeed(rev), post.id);
  assert.equal((await readDraft()).revision, updated);
  assert.equal((await readDraft()).draft.title, "Unsaved idea");
});

test("a stale tab or incomplete draft cannot project a device post", async () => {
  const rev = await ready();
  const prev = await readDraft();
  await writeDraft({ ...prev.draft, seconds: 59.9 }, prev);
  await assert.rejects(addReadyDraftToFeed(rev), /changed/);
  await assert.rejects(addReadyDraftToFeed(rev + 1), /Finish/);
  assert.deepEqual(await listDevicePosts(), []);
  assert.equal((await readDraft()).draft.title, "Twists");
});

test("editing preserves media and deleting a post clears its assets and receipt", async () => {
  const rev = await ready();
  const id = await addReadyDraftToFeed(rev);
  const [first] = await listDevicePosts();
  await changeDevicePost(first, {
    title: "Twists in Osu",
    caption: "A revised caption",
    alt: "Twists",
  });
  await assert.rejects(changeDevicePost(first, "remove"), /changed/);
  const [second] = await listDevicePosts();
  assert.equal(second.id, id);
  assert.equal(second.caption, "A revised caption");
  assert.equal((await loadDeviceAsset(id, "media"))?.type, "image/png");
  await changeDevicePost(second, "remove");
  assert.equal((await listDevicePosts()).length, 0);
  assert.equal(await loadDeviceAsset(id, "media"), undefined);
  assert.equal(await loadDeviceAsset(id, "narration"), undefined);
  await assert.rejects(addReadyDraftToFeed(rev), /changed/);
});

test("subsequent posts keep distinct IDs and older open drafts cannot overwrite the new draft", async () => {
  const rev = await ready();
  const previous = await readDraft();
  const first = await addReadyDraftToFeed(rev);
  await assert.rejects(
    writeDraft({ ...previous.draft, title: "Stale title" }, previous),
    DraftConflict,
  );
  const second = await addReadyDraftToFeed(await ready("Bantu knots"));
  assert.notEqual(first, second);
  assert.equal((await listDevicePosts()).length, 2);
});

test("library reuse keeps independent file custody after a post is removed", async () => {
  const { addLibraryItem, listLibrary, readLibraryBlob } =
    await import("../src/features/studio/library-store.ts");
  const prev = await readDraft();
  const rev = await ready();
  const readyDraft = await readDraft();
  const file = readyDraft.draft.media!;
  const item = await addLibraryItem(file, "photo.png", "image");
  const version = await writeDraft(
    { ...readyDraft.draft, mediaId: item.id },
    readyDraft,
  );
  assert.equal((await readDraft()).draft.media?.size, file.size);
  assert.ok(version > rev && rev > prev.revision);
  const id = await addReadyDraftToFeed(version);
  const [post] = await listDevicePosts();
  assert.equal(post.mediaId, item.id);
  assert.equal(
    await (await loadDeviceAsset(id, "media"))?.text(),
    "private photo",
  );
  await changeDevicePost(post, "remove");
  assert.equal((await listLibrary()).length, 1);
  assert.equal(await (await readLibraryBlob(item)).text(), "private photo");
});
