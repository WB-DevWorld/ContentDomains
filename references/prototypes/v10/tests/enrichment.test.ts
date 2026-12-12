import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import { openStore, storeName } from "../src/features/studio/local-db.ts";
import { emptyWriting } from "../src/features/local-posts/writing-model.ts";
import { type DevicePost } from "../src/features/local-posts/post-store.ts";
import {
  enrichmentKey,
  newEnrichmentJob,
  evaluateEnrichment,
  sufficientlyDetailed,
} from "../src/features/enrichment/model.ts";
import {
  runJob,
  readJob,
  drainEnrichment,
} from "../src/features/enrichment/runner.ts";
const sample: DevicePost = {
  id: "sample",
  ownerId: "personal",
  deviceVisible: true,
  title: "Rounded coils",
  category: "Coils",
  collection: "Coil journal",
  locality: "Osu",
  country: "GH",
  caption: "",
  alt: "Coils",
  mediaKind: "image",
  seconds: 70,
  createdAt: 1,
  updatedAt: 1,
  revision: 1,
  sourceRevision: 1,
};
const transcript = `I made this collection to show the same rounded set from several angles. The front photograph shows where the fringe meets the eyebrow. The side view makes the shape of the crown easier to see. The final frame shows the outline at the back, where the longer lengths curl under the layered section. My client wanted a finish that she could describe again when she returned to the salon, so we took each photograph from a marked spot beside the mirror.

We began by looking at pictures together and identifying the details she wanted to keep. She liked the volume above the ears and wanted a softer outline along the temples. We agreed to keep the front section separate until the rest of the shape was visible. That decision gave us a chance to change the direction of the fringe before settling on the final silhouette. The photographs record the result of that conversation as much as the styling itself.

In the first close view, notice the spacing between the sections around the crown. I kept my camera at the same distance for the second angle so the change in perspective would be easier to understand. A tighter crop would have hidden the transition behind the ear. The wide frame includes that transition and shows why the outline looks round from the front even though the layers are arranged differently at the back.

The last image is the one we selected for the collection cover. It shows the line we discussed without the bright reflection that appears in the earlier frame. When someone asks for this look, I ask which of these photographs caught their attention and what they would like to change. Their answer helps us talk about the actual shape in the reference. Anyone saving this post can open the collection and compare the other views before bringing it to a consultation.`;
async function seed(
  post: DevicePost,
  allowed = true,
  writing = emptyWriting(),
) {
  const db = await openStore("personal");
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, "readwrite"),
      s = tx.objectStore(storeName);
    s.put(post, "post-details:" + post.id);
    s.put(writing, "post-writing:" + post.id);
    s.put("private-only marker", "post-private-context:" + post.id);
    s.put(newEnrichmentJob(post, allowed), enrichmentKey(post.id));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
async function read<T>(key: string): Promise<T> {
  const db = await openStore("personal");
  try {
    return await new Promise((resolve, reject) => {
      const r = db.transaction(storeName).objectStore(storeName).get(key);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  } finally {
    db.close();
  }
}
test("private, unapproved, repeated and human-edited sources stay out of automatic editions", () => {
  assert.equal(sufficientlyDetailed(transcript), true);
  for (const [post, allowed] of [
    [{ ...sample, privateNarration: true, publicTranscript: transcript }, true],
    [{ ...sample, publicTranscript: transcript }, false],
    [{ ...sample, publicTranscript: "repeat ".repeat(310) }, true],
  ] as const) {
    const checked = evaluateEnrichment(
      post,
      emptyWriting(),
      newEnrichmentJob({ id: post.id, ownerId: post.ownerId }, allowed),
      1,
    );
    assert.equal(checked.job.status, "Needs review");
    assert.equal(checked.edition, undefined);
    assert.ok(!checked.job.terms.join(" ").includes("repeat"));
  }
  const edited = evaluateEnrichment(
    { ...sample, publicTranscript: transcript },
    { ...emptyWriting(), revision: 1, draft: "Human work" },
    newEnrichmentJob(sample, true),
    1,
  );
  assert.equal(edited.job.status, "Creator editing");
  assert.equal(edited.edition, undefined);
});
test("concurrent workers publish once, keep one history record, and resume a durable notice on the next session", async () => {
  const post = { ...sample, id: "concurrent", publicTranscript: transcript };
  await seed(post);
  assert.equal(
    (await read<DevicePost>("post-details:" + post.id)).publishedArticle,
    undefined,
  );
  await Promise.all([runJob("personal", post.id), runJob("personal", post.id)]);
  const published = await read<DevicePost>("post-details:" + post.id);
  assert.equal(published.publishedArticle, transcript);
  assert.equal(published.revision, 2);
  assert.equal(
    (await read<{ history: unknown[] }>("post-writing:" + post.id)).history
      .length,
    1,
  );
  const saved = await readJob("personal", post.id);
  assert.equal(saved?.noticeRevision, 1);
  assert.equal(saved?.deliveredRevision, 0);
  const notices = new Map<string, string>();
  const stub = Object.assign(new EventTarget(), {
    sessionStorage: { getItem: () => "personal" },
    localStorage: { setItem: (k: string, v: string) => notices.set(k, v) },
  });
  Object.defineProperty(globalThis, "window", {
    value: stub,
    configurable: true,
  });
  try {
    await drainEnrichment("personal");
    await drainEnrichment("personal");
    assert.equal(notices.size, 1);
    assert.equal((await readJob("personal", post.id))?.deliveredRevision, 1);
    assert.ok([...notices.values()][0].includes("transcript edition"));
    assert.ok(!JSON.stringify(saved).includes("private-only"));
  } finally {
    Reflect.deleteProperty(globalThis, "window");
  }
});
test("normal Studio publication queues before the article and post deletion removes pending work", async () => {
  const { readDraft, writeDraft } = await import(
    "../src/features/studio/draft-store.ts"
  );
  const { addReadyDraftToFeed, changeDevicePost } = await import(
    "../src/features/local-posts/post-store.ts"
  );
  const draft = await readDraft();
  const rev = await writeDraft(
    {
      ...draft.draft,
      title: "Sectioning the crown",
      category: "Natural",
      media: new Blob(["photo"], { type: "image/png" }),
      narration: new Blob(["voice"], { type: "audio/wav" }),
      seconds: 65,
      transcript,
      autoPublishTranscript: true,
      context: "private notes are separate",
      country: "GH",
      locality: "Osu",
      collection: draft.draft.collections[0],
      rights: true,
      ready: true,
      step: 3,
    },
    draft,
  );
  const id = await addReadyDraftToFeed(rev);
  assert.equal((await readJob("personal", id))?.status, "Queued");
  assert.equal(
    (await read<DevicePost>("post-details:" + id)).publishedArticle,
    undefined,
  );
  await drainEnrichment("personal");
  const post = await read<DevicePost>("post-details:" + id);
  assert.equal(post.publishedArticle, transcript);
  assert.equal(post.articleOrigin, "transcript");
  assert.ok(!(post.publishedArticle ?? "").includes("private notes"));
  await changeDevicePost(post, "remove");
  assert.equal(await readJob("personal", id), undefined);
});
