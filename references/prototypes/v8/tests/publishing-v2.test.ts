import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import {
  readDraft,
  writeDraft,
  type Draft,
} from "../src/features/studio/draft-store.ts";
import {
  addReadyDraftToFeed,
  changeDevicePost,
  listDevicePosts,
  loadDeviceAsset,
  readDevicePost,
} from "../src/features/local-posts/post-store.ts";
import {
  readSource,
  reviseWriting,
} from "../src/features/local-posts/writing-store.ts";
import {
  addLibraryItem,
  listLibrary,
  readLibraryBlob,
} from "../src/features/studio/library-store.ts";
import {
  inspectUses,
  manageLibraryFile,
} from "../src/features/studio/library-management.ts";
import { resolvePlace } from "../src/features/studio/places.ts";
import { videoPeriod } from "../src/features/studio/quota.ts";
import { assessTranscript } from "../src/features/local-posts/writing-model.ts";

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
async function ready(patch: Partial<Draft> = {}) {
  const prev = await readDraft();
  return writeDraft(
    {
      ...prev.draft,
      title: "Collection study",
      media: new Blob(["visual"]),
      narration: new Blob(["audio"]),
      seconds: 60,
      country: "GH",
      locality: "Osu",
      collection: "Studies",
      collections: ["Studies"],
      rights: true,
      ready: true,
      ...patch,
    },
    prev,
  );
}
test("only a catalogue place or a provisional named settlement with a separate parent qualifies", () => {
  assert.equal(
    resolvePlace("US", "Bed-Stuy")?.id,
    resolvePlace("US", "Bedford-Stuyvesant")?.id,
  );
  assert.equal(resolvePlace("GH", "Unlisted Hamlet"), undefined);
  assert.equal(
    resolvePlace("GH", "Unlisted Hamlet", "Akatsi South")?.status,
    "provisional",
  );
  for (const area of [
    "Akra",
    "Greater Accra",
    "Accra Metropolitan",
    "Ghana",
    "25 Elgin Road",
    "Volta Region",
  ])
    assert.equal(resolvePlace("GH", area, "Greater Accra"), undefined);
});
test("deleting a video or retrying its receipt does not reset a monthly publication use", async () => {
  for (let i = 0; i < 10; i++) {
    const rev = await ready({ mediaKind: "video" });
    const id = await addReadyDraftToFeed(rev);
    assert.equal(await addReadyDraftToFeed(rev), id);
    const [post] = await listDevicePosts();
    await changeDevicePost(post, "remove");
  }
  const next = await ready({ mediaKind: "video" });
  await assert.rejects(addReadyDraftToFeed(next), /monthly video/);
  assert.equal((await readDraft()).draft.ready, true);
  const now = Date.UTC(2026, 1, 28, 13),
    anchor = Date.UTC(2026, 0, 31, 12);
  assert.equal(videoPeriod(anchor, now), Date.UTC(2026, 1, 28, 12));
  assert.equal(
    videoPeriod(anchor, Date.UTC(2026, 2, 30, 13)),
    Date.UTC(2026, 1, 28, 12),
  );
});
test("delete everywhere detects stale consent, removes dependent posts and clears draft atomically", async () => {
  const blob = new Blob(["same visual"], { type: "image/png" });
  const item = await addLibraryItem(blob, "look.png", "image");
  await addReadyDraftToFeed(await ready({ mediaId: item.id, media: blob }));
  const uses = await inspectUses(item);
  assert.equal(uses.length, 1);
  const revision = await ready({ mediaId: item.id, media: blob });
  await manageLibraryFile(item, "archive");
  assert.equal((await listLibrary())[0].archived, true);
  assert.equal((await readLibraryBlob(item)).size, blob.size);
  await assert.rejects(
    manageLibraryFile(item, "delete", uses),
    /usage changed/,
  );
  const current = await inspectUses(item);
  assert.equal(current.length, 2);
  await manageLibraryFile(item, "delete", current);
  const draft = await readDraft();
  assert.ok(draft.revision > revision);
  assert.equal(draft.draft.media, null);
  assert.equal(draft.draft.ready, false);
  assert.equal((await listDevicePosts()).length, 0);
  assert.equal((await listLibrary()).length, 0);
});
test("a private recording, its source transcript and working article remain separate from public post data", async () => {
  const rev = await ready({
    plan: "Pro",
    privateNarration: true,
    transcript: "Client approved private voice",
    context: "Private source notes",
  });
  const id = await addReadyDraftToFeed(rev),
    [post] = await listDevicePosts();
  assert.equal(post.publicTranscript, undefined);
  const initial = await readSource(id);
  assert.equal(initial.notes, "Private source notes");
  assert.equal(initial.transcript, "Client approved private voice");
  await assert.rejects(reviseWriting(post, 0, initial, true), /300 words/);
  const approved = Array.from({ length: 300 }, (_, i) => "detail" + i).join(
    " ",
  );
  await reviseWriting(
    post,
    0,
    { ...initial, writing: { ...initial.writing, draft: approved } },
    true,
  );
  const source = await readSource(id);
  assert.equal(source.notes, initial.notes);
  assert.equal(source.transcript, initial.transcript);
  assert.equal(source.writing.history.length, 1);
  assert.equal((await listDevicePosts())[0].publishedArticle, approved);
  await assert.rejects(
    reviseWriting(post, 0, initial, false),
    /changed in another tab/,
  );
  await reviseWriting(
    post,
    1,
    { ...source, writing: { ...source.writing, draft: "Unfinished revision" } },
    false,
  );
  assert.equal((await listDevicePosts())[0].publishedArticle, approved);
  assert.equal(assessTranscript(approved, true, true).draft, "");
  assert.equal(assessTranscript(approved, false, true).draft, approved);
});
test("another account can open a shared device post but cannot read audio without a public transcript", async () => {
  const id = await addReadyDraftToFeed(
    await ready({
      plan: "Pro",
      privateNarration: true,
      context: "notes",
      transcript: "source",
    }),
  );
  const fakeWindow = {
    sessionStorage: { getItem: () => "salon" },
    localStorage: { getItem: () => null, length: 0, key: () => null },
  };
  Object.defineProperty(globalThis, "window", {
    value: fakeWindow,
    configurable: true,
  });
  try {
    const post = await readDevicePost("personal", id);
    assert.ok(post);
    assert.equal(post.publicTranscript, undefined);
    assert.equal(post.narrationId, undefined);
    assert.equal(await loadDeviceAsset(id, "narration", "personal"), undefined);
    assert.equal(
      await (await loadDeviceAsset(id, "media", "personal"))?.text(),
      "visual",
    );
    assert.equal((await readSource(id)).notes, "");
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
});

test("styling attribution belongs to the post and never changes its publisher or the rights gate", async () => {
  const { creditName } =
    await import("../src/features/studio/styling-credit.ts");
  const missingName = await ready({
    stylingCredit: { kind: "other", name: " " },
  });
  await assert.rejects(
    addReadyDraftToFeed(missingName),
    /stylist or salon name/,
  );
  const withoutConsent = await ready({
    rights: false,
    stylingCredit: { kind: "other", name: "Example Salon" },
  });
  await assert.rejects(addReadyDraftToFeed(withoutConsent), /Finish/);
  const id = await addReadyDraftToFeed(
    await ready({ stylingCredit: { kind: "other", name: "Example Salon" } }),
  );
  const [post] = await listDevicePosts();
  assert.equal(post.id, id);
  assert.equal(post.ownerId, "personal");
  assert.equal(creditName(post.stylingCredit, "Sena Addo"), "Example Salon");
  const basicEdit = {
    title: "A new title",
    caption: "Updated",
    alt: "Hair close-up",
  };
  await changeDevicePost(post, basicEdit);
  const [updated] = await listDevicePosts();
  assert.deepEqual(updated.stylingCredit, post.stylingCredit);
  await changeDevicePost(updated, {
    ...basicEdit,
    stylingCredit: { kind: "self" },
  });
  const [self] = await listDevicePosts();
  assert.equal(creditName(self.stylingCredit, "Sena Addo"), "Sena Addo");
  await changeDevicePost(self, { ...basicEdit, stylingCredit: undefined });
  assert.equal(
    creditName((await listDevicePosts())[0].stylingCredit, "Sena Addo"),
    "",
  );
});
