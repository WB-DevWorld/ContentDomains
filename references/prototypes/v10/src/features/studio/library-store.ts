import { getActorId } from "../account/actor.ts";
import { organizeLabels, sameLabels } from "./library-labels.ts";
import { openStore, storeName } from "./local-db.ts";

export type LibraryItem = {
  id: string;
  name: string;
  kind: "image" | "video" | "audio";
  size: number;
  createdAt: number;
  archived?: boolean;
  folder?: string;
  tags?: string[];
  narrationHistory?: "new" | "private";
};

const prefix = "library-item:";
export const libraryBlobKey = (id: string) => "library-blob:" + id;

export async function addLibraryItem(
  blob: Blob,
  name: string,
  kind: LibraryItem["kind"],
) {
  return (await addLibraryItems([{ blob, name, kind }]))[0];
}

export async function addLibraryItems(
  files: { blob: Blob; name: string; kind: LibraryItem["kind"] }[],
) {
  const items: LibraryItem[] = files.map(({ blob, name, kind }) => ({
    id: crypto.randomUUID(),
    name,
    kind,
    ...(kind === "audio" ? { narrationHistory: "new" as const } : {}),
    size: blob.size,
    createdAt: Date.now(),
  }));
  const db = await openStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      items.forEach((item, index) => {
        store.add(item, prefix + item.id);
        store.add(files[index].blob, libraryBlobKey(item.id));
      });
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    notifyLibraryChanged();
    return items;
  } finally {
    db.close();
  }
}

export async function listLibrary() {
  const db = await openStore();
  try {
    return await new Promise<LibraryItem[]>((resolve, reject) => {
      const query = db
        .transaction(storeName)
        .objectStore(storeName)
        .getAll(IDBKeyRange.bound(prefix, prefix + "\uffff"));
      query.onsuccess = () =>
        resolve(
          (query.result as LibraryItem[]).sort(
            (a, b) => b.createdAt - a.createdAt,
          ),
        );
      query.onerror = () => reject(query.error);
    });
  } finally {
    db.close();
  }
}

export async function readLibraryBlob(item: LibraryItem) {
  const db = await openStore();
  try {
    return await new Promise<Blob>((resolve, reject) => {
      const query = db
        .transaction(storeName)
        .objectStore(storeName)
        .get(libraryBlobKey(item.id));
      query.onsuccess = () =>
        query.result instanceof Blob
          ? resolve(query.result)
          : reject(new Error("This file is unavailable on this device."));
      query.onerror = () => reject(query.error);
    });
  } finally {
    db.close();
  }
}

export function notifyLibraryChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event("matlao-library-update"));
  try {
    const channel = new BroadcastChannel("matlao-library-update");
    channel.postMessage("changed");
    channel.close();
  } catch {}
}

export async function updateLibraryLabels(
  item: LibraryItem,
  folder: string,
  tags: string[],
  owner: string,
) {
  if (
    typeof window !== "undefined" &&
    (owner === "guest" || owner !== getActorId())
  )
    throw new Error("Switch back to the account that owns this file.");
  const changes = organizeLabels(folder, tags);
  const db = await openStore(owner);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      const key = prefix + item.id;
      const request = store.get(key);
      let message: string | undefined;
      request.onsuccess = () => {
        const existing = request.result as LibraryItem | undefined;
        if (
          !existing ||
          (!sameLabels(existing, item) && !sameLabels(existing, changes))
        ) {
          message = existing
            ? "The folder or tags changed. Close and reopen the editor to use the latest version."
            : "This file is unavailable in this account.";
          tx.abort();
          return;
        }
        store.put({ ...existing, ...changes }, key);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(message ? new Error(message) : tx.error);
    });
    notifyLibraryChanged();
  } finally {
    db.close();
  }
}
