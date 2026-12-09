import { openStore, storeName } from "./local-db.ts";

export type LibraryItem = {
  id: string;
  name: string;
  kind: "image" | "video" | "audio";
  size: number;
  createdAt: number;
  archived?: boolean;
};

const prefix = "library-item:";
export const libraryBlobKey = (id: string) => "library-blob:" + id;

export async function addLibraryItem(
  blob: Blob,
  name: string,
  kind: LibraryItem["kind"],
) {
  const item: LibraryItem = {
    id: crypto.randomUUID(),
    name,
    kind,
    size: blob.size,
    createdAt: Date.now(),
  };
  const db = await openStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      store.add(item, prefix + item.id);
      store.add(blob, libraryBlobKey(item.id));
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    notifyLibraryChanged();
    return item;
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
