import { openStore, storeName } from "../studio/local-db.ts";
import { getActorId } from "../account/actor.ts";
import { notifyActor } from "../activity/activity-store.ts";
import { emptyWriting, wordCount, type Writing } from "./writing-model.ts";
import { notifyPostsChanged, type DevicePost } from "./post-store.ts";

export type SourceBundle = {
  notes: string;
  transcript: string;
  writing: Writing;
};
export async function readSource(id: string): Promise<SourceBundle> {
  const db = await openStore();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName),
        store = tx.objectStore(storeName);
      const notes = store.get("post-private-context:" + id),
        transcript = store.get("post-source-transcript:" + id),
        writing = store.get("post-writing:" + id);
      tx.oncomplete = () =>
        resolve({
          notes: notes.result ?? "",
          transcript: transcript.result ?? "",
          writing: writing.result ?? emptyWriting(),
        });
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function reviseWriting(
  post: DevicePost,
  previous: number,
  input: SourceBundle,
  publish: boolean,
) {
  const actor = typeof window === "undefined" ? "personal" : getActorId();
  if (actor !== (post.ownerId || "personal"))
    throw new Error("Only the creator can edit these sources.");
  const text = input.writing.draft.trim();
  if (
    text.length > 16000 ||
    input.notes.length > 12000 ||
    input.transcript.length > 16000
  )
    throw new Error("This text exceeds the editor limit.");
  if (publish && wordCount(text) < 300)
    throw new Error(
      "Add enough grounded detail to reach 300 words before publishing.",
    );
  const db = await openStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite"),
        store = tx.objectStore(storeName);
      const meta = store.get("post-details:" + post.id),
        record = store.get("post-writing:" + post.id);
      let problem: Error | undefined;
      record.onsuccess = () => {
        const current: DevicePost | undefined = meta.result;
        const writing: Writing = record.result ?? emptyWriting();
        if (!current || writing.revision !== previous) {
          problem = new Error(
            "This writing changed in another tab. Reopen the editor to load the saved version.",
          );
          tx.abort();
          return;
        }
        const at = Date.now(),
          history = [...writing.history];
        if (
          publish &&
          (text !== history.at(-1)?.text ||
            history.at(-1)?.origin !== "creator")
        )
          history.push({ text, at, origin: "creator" });
        const state: Writing["state"] = publish
          ? "Published"
          : text
            ? "Review needed"
            : input.transcript
              ? "Needs detail"
              : "Awaiting transcript";
        store.put(
          {
            draft: text,
            revision: previous + 1,
            state,
            history,
          } satisfies Writing,
          "post-writing:" + post.id,
        );
        store.put(input.notes, "post-private-context:" + post.id);
        store.put(input.transcript.trim(), "post-source-transcript:" + post.id);
        store.put(
          {
            ...current,
            revision: current.revision + 1,
            updatedAt: at,
            publicTranscript: current.privateNarration
              ? undefined
              : input.transcript.trim(),
            articleOrigin: publish ? "creator" : current.articleOrigin,
            publishedArticle: publish ? text : current.publishedArticle,
          },
          "post-details:" + post.id,
        );
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(problem ?? tx.error);
    });
  } finally {
    db.close();
  }
  notifyPostsChanged();
  if (publish && typeof window !== "undefined") {
    try {
      notifyActor(
        actor,
        "article:" + post.id + ":" + previous,
        "Your article is published on this device.",
        "/post/?owner=" +
          encodeURIComponent(actor) +
          "&id=" +
          encodeURIComponent(post.id),
      );
    } catch {
      /* Article is durable even if notifications storage is full. */
    }
  }
}
