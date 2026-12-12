import { getActorId } from "../account/actor.ts";

// Preserve the v1 database so device drafts survive this interface update.
export const storeName = "current-look";

export function openStore(actorId?: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error("Device storage is unavailable."));
      return;
    }
    // The original local prototype's single database belongs to the personal preview.
    const actor =
      actorId ?? (typeof window === "undefined" ? "personal" : getActorId());
    const name =
      actor === "personal"
        ? "mane-atlas-studio-v1"
        : "matlao-studio-v1:" + actor;
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () =>
      reject(new Error("Close other tabs using this device draft."));
  });
}
