import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { addLibraryItem } from "../src/features/studio/library-store.ts";
import { openStore, storeName } from "../src/features/studio/local-db.ts";
import {
  readDraft,
  writeDraft,
  type Draft,
} from "../src/features/studio/draft-store.ts";
import {
  narrationConsentKey,
  narrationItemKey,
  readNarrationHistory,
} from "../src/features/studio/narration-reuse.ts";
import {
  addReadyDraftToFeed,
  changeDevicePost,
  listDevicePosts,
} from "../src/features/local-posts/post-store.ts";

beforeEach(() => {
  Object.defineProperty(globalThis, "indexedDB", {
    value: new IDBFactory(),
    configurable: true,
  });
  Object.defineProperty(globalThis, "IDBKeyRange", {
    value: IDBKeyRange,
    configurable: true,
  });
});

async function ready(narrationId: string, patch: Partial<Draft> = {}) {
  const previous = await readDraft();
  return writeDraft(
    {
      ...previous.draft,
      title: "Look",
      media: new Blob(["photo"]),
      narration: previous.draft.narration || new Blob(["audio"]),
      narrationId,
      country: "GH",
      locality: "Osu",
      collection: "Looks",
      collections: ["Looks"],
      rights: true,
      seconds: 60,
      ready: true,
      transcript: "Explanation",
      autoPublishTranscript: true,
      useTranscript: true,
      ...patch,
    },
    previous,
  );
}

test("a new recording can be public; a private use needs a separate decision on each later public post", async () => {
  const item = await addLibraryItem(new Blob(["audio"]), "voice.wav", "audio");
  assert.equal(await readNarrationHistory(item.id, "personal"), "clear");
  await addReadyDraftToFeed(await ready(item.id));
  const privateId = await addReadyDraftToFeed(
    await ready(item.id, { plan: "Pro", privateNarration: true }),
  );
  assert.equal(await readNarrationHistory(item.id, "personal"), "private");
  const revision = await ready(item.id);
  await assert.rejects(addReadyDraftToFeed(revision), /Confirm public reuse/);
  await assert.rejects(
    addReadyDraftToFeed(
      await ready(item.id, { publicNarrationConsentFor: "another-file" }),
    ),
    /Confirm public reuse/,
  );
  const granted = await ready(item.id, { publicNarrationConsentFor: item.id });
  const publicId = await addReadyDraftToFeed(granted);
  assert.equal(await addReadyDraftToFeed(granted), publicId);
  const posts = await listDevicePosts();
  const original = posts.find((post) => post.id === privateId)!;
  assert.equal(original.privateNarration, true);
  assert.equal(original.publicTranscript, undefined);
  assert.equal(
    posts.find((post) => post.id === publicId)?.publicTranscript,
    "Explanation",
  );
  await changeDevicePost(original, "remove");
  assert.equal(await readNarrationHistory(item.id, "personal"), "private");
  await assert.rejects(
    addReadyDraftToFeed(await ready(item.id)),
    /Confirm public reuse/,
  );
});

test("older library recordings with incomplete history require consent even with rights and article approvals", async () => {
  const item = await addLibraryItem(new Blob(["audio"]), "older.wav", "audio");
  const db = await openStore();
  const tx = db.transaction(storeName, "readwrite");
  const { narrationHistory: unused, ...legacy } = item;
  tx.objectStore(storeName).put(legacy, narrationItemKey(item.id));
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  db.close();
  assert.equal(await readNarrationHistory(item.id, "personal"), "unknown");
  await assert.rejects(
    addReadyDraftToFeed(await ready(item.id, { transcript: "" })),
    /Confirm public reuse/,
  );
  const id = await addReadyDraftToFeed(
    await ready(item.id, { publicNarrationConsentFor: item.id }),
  );
  assert.ok(id);
});

test("a downgraded private draft stays private until the recording is deliberately released", async () => {
  await ready("", { plan: "Pro", privateNarration: true });
  await assert.rejects(
    addReadyDraftToFeed(await ready("", { plan: "Free" })),
    /Finish/,
  );
  await assert.rejects(
    addReadyDraftToFeed(await ready("", { privateNarration: false })),
    /Confirm public reuse/,
  );
  const id = await addReadyDraftToFeed(
    await ready("", { publicNarrationConsentFor: narrationConsentKey("") }),
  );
  assert.ok(id);
});

test("a deleted library selection cannot introduce a dangling draft reference", async () => {
  await assert.rejects(ready("deleted-recording"), /file was removed/);
  await assert.rejects(
    ready("", { mediaId: "deleted-photo" }),
    /file was removed/,
  );
  const previous = await readDraft();
  assert.equal(previous.revision, 0);
  assert.equal(previous.draft.ready, false);
});
