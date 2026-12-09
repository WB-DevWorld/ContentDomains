import { openStore, storeName } from "./local-db.ts";
import {
  libraryBlobKey,
  type LibraryItem,
  notifyLibraryChanged,
} from "./library-store.ts";
import {
  notifyPostsChanged,
  removePostRecords,
  type DevicePost,
} from "../local-posts/post-store.ts";
import type { Draft } from "./draft-store.ts";

export type Usage = { id: string; label: string; revision: number };
type DraftRow = Omit<Draft, "media" | "narration"> & { revision: number };
const postRange = () =>
  IDBKeyRange.bound("post-details:", "post-details:\uffff");
function usages(id: string, draft: DraftRow | undefined, posts: DevicePost[]) {
  const affected: Usage[] = posts
    .filter((p) => p.mediaId === id || p.narrationId === id)
    .map((p) => ({
      id: p.id,
      label: p.title || p.collection + " · " + p.locality,
      revision: p.revision,
    }));
  if (draft && (draft.mediaId === id || draft.narrationId === id))
    affected.push({
      id: "draft",
      label: "Current draft",
      revision: draft.revision,
    });
  return affected.sort((a, b) => a.id.localeCompare(b.id));
}
export async function inspectUses(item: LibraryItem): Promise<Usage[]> {
  const db = await openStore();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName),
        store = tx.objectStore(storeName);
      const posts = store.getAll(postRange()),
        draft = store.get("details");
      tx.oncomplete = () =>
        resolve(usages(item.id, draft.result, posts.result));
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function manageLibraryFile(
  item: LibraryItem,
  action: "archive" | "restore" | "delete",
  confirmed?: Usage[],
) {
  const db = await openStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite"),
        store = tx.objectStore(storeName);
      const file = store.get("library-item:" + item.id);
      let problem: Error | undefined;
      file.onsuccess = () => {
        if (!file.result) {
          problem = new Error("This file was already removed.");
          tx.abort();
          return;
        }
        if (action !== "delete") {
          store.put(
            { ...file.result, archived: action === "archive" },
            "library-item:" + item.id,
          );
          return;
        }
        const posts = store.getAll(postRange()),
          draft = store.get("details");
        draft.onsuccess = () => {
          const affected = usages(item.id, draft.result, posts.result);
          if (
            !confirmed ||
            JSON.stringify(affected) !== JSON.stringify(confirmed)
          ) {
            problem = new Error(
              "File usage changed. Review its uses again before deleting.",
            );
            tx.abort();
            return;
          }
          for (const post of posts.result as DevicePost[]) {
            if (post.mediaId === item.id || post.narrationId === item.id)
              removePostRecords(store, post);
          }
          const current: DraftRow | undefined = draft.result;
          if (
            current &&
            (current.mediaId === item.id || current.narrationId === item.id)
          ) {
            const visual = current.mediaId === item.id;
            store.put(
              {
                ...current,
                ready: false,
                step: visual ? 0 : 1,
                revision: current.revision + 1,
                ...(visual
                  ? { mediaId: "", mediaName: "", rights: false }
                  : {
                      narrationId: "",
                      narrationName: "",
                      seconds: 0,
                      transcript: "",
                      privateNarration: false,
                    }),
              },
              "details",
            );
            store.delete(visual ? "media" : "narration");
          }
          store.delete("library-item:" + item.id);
          store.delete(libraryBlobKey(item.id));
        };
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(problem ?? tx.error);
    });
    notifyLibraryChanged();
    notifyPostsChanged();
  } finally {
    db.close();
  }
}
