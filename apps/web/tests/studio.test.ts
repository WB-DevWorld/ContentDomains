import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { IDBFactory } from "fake-indexeddb";
import {
  DraftConflict,
  freshDraft,
  readDraft,
  writeDraft,
} from "../src/features/studio/draft-store.ts";
import { hasRequiredDuration } from "../src/features/studio/narration.ts";

beforeEach(() => {
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    value: new IDBFactory(),
  });
});

async function seedDraft() {
  const initial = await readDraft();
  const draft = {
    ...initial.draft,
    media: new Blob(["photo"], { type: "image/jpeg" }),
    narration: new Blob(["voice"], { type: "audio/webm" }),
    seconds: 61,
    collection: "Braids",
    collections: ["Braids"],
    country: "GH",
    rights: true,
    step: 3,
    ready: true,
  };
  return writeDraft(draft, initial);
}

test("reopening a draft restores both blobs and its ready state", async () => {
  const revision = await seedDraft();
  const saved = await readDraft();
  assert.equal(saved.revision, revision);
  assert.ok(saved.draft.media);
  assert.ok(saved.draft.narration);
  assert.equal(await saved.draft.media.text(), "photo");
  assert.equal(await saved.draft.narration.text(), "voice");
  assert.equal(saved.draft.media.type, "image/jpeg");
  assert.equal(saved.draft.narration.type, "audio/webm");
  assert.equal(saved.draft.seconds, 61);
  assert.equal(saved.draft.step, 3);
  assert.equal(saved.draft.ready, true);
  assert.equal(saved.draft.country, "GH");
  assert.equal(saved.draft.collection, "Braids");
  assert.equal(saved.draft.rights, true);
});

test("two concurrent writers produce one winning revision and an explicit conflict", async () => {
  const firstTab = await readDraft();
  const secondTab = await readDraft();
  const results = await Promise.allSettled([
    writeDraft({ ...firstTab.draft, title: "First title" }, firstTab),
    writeDraft({ ...secondTab.draft, title: "Second title" }, secondTab),
  ]);
  const successes = results.filter((result) => result.status === "fulfilled");
  assert.equal(successes.length, 1);
  const rejection = results.find((result) => result.status === "rejected");
  assert.ok(rejection && rejection.reason instanceof DraftConflict);
  const saved = await readDraft();
  assert.equal(saved.revision, firstTab.revision + 1);
  assert.equal(saved.draft.title, results[0].status === "fulfilled" ? "First title" : "Second title");
});

test("deleting a draft removes media and narration and retains the local collection", async () => {
  await seedDraft();
  const previous = await readDraft();
  await writeDraft({ ...freshDraft(), collections: previous.draft.collections }, previous);
  const result = await readDraft();
  assert.equal(result.draft.media, null);
  assert.equal(result.draft.narration, null);
  assert.equal(result.draft.seconds, 0);
  assert.equal(result.draft.ready, false);
  assert.deepEqual(result.draft.collections, ["Braids"]);
});

test("narration qualifies at sixty measured seconds and rejects missing duration", () => {
  for (const value of [0, 59.999, Infinity, NaN]) assert.equal(hasRequiredDuration(value), false);
  for (const value of [60, 60.001, 122]) assert.equal(hasRequiredDuration(value), true);
});
