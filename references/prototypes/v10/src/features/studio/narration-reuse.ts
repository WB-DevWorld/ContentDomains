import { openStore, storeName } from "./local-db.ts";
import type { LibraryItem } from "./library-store.ts";

export type NarrationHistory = "clear" | "private" | "unknown";
export const narrationConsentKey = (id: string) =>
  id || "legacy-draft-recording";
export const narrationItemKey = (id: string) => "library-item:" + id;

// Older files may have lost references through post deletion. Missing history
// cannot be interpreted as permission to release the recording.
export function narrationHistory(
  id: string,
  item: LibraryItem | undefined,
  posts: { narrationId?: string; privateNarration?: boolean }[],
): NarrationHistory {
  if (!id) return "clear";
  if (
    item?.narrationHistory === "private" ||
    posts.some((post) => post.narrationId === id && post.privateNarration)
  )
    return "private";
  return item?.narrationHistory === "new" ? "clear" : "unknown";
}

export async function readNarrationHistory(
  id: string,
  actor: string,
): Promise<NarrationHistory> {
  const db = await openStore(actor);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName);
      const store = tx.objectStore(storeName);
      const item = store.get(narrationItemKey(id));
      const posts = store.getAll(
        IDBKeyRange.bound("post-details:", "post-details:\uffff"),
      );
      tx.oncomplete = () =>
        resolve(narrationHistory(id, item.result, posts.result));
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
