import { getActorId, getActorPlan } from "../account/actor.ts";
import { isBlocked } from "../account/follows.ts";
import { atLeast } from "../matlao/policy.ts";
import { libraryBlobKey } from "../studio/library-store.ts";
import { openStore, storeName } from "../studio/local-db.ts";
import { readProfileListing } from "./storage.ts";

export function validateListingVideo(blob: Blob): Promise<void> {
  if (!blob.type.startsWith("video/"))
    return Promise.reject(new Error("Choose a video file."));
  return new Promise((resolve, reject) => {
    const el = document.createElement("video"),
      url = URL.createObjectURL(blob);
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      el.onloadedmetadata = null;
      el.onerror = null;
      el.removeAttribute("src");
      el.load();
      URL.revokeObjectURL(url);
      if (ok) resolve();
      else reject(new Error("Choose a playable clip of up to 60 seconds."));
    };
    const timer = setTimeout(() => finish(false), 12000);
    el.preload = "metadata";
    el.onloadedmetadata = () =>
      finish(el.videoWidth > 0 && el.duration > 0 && el.duration <= 60);
    el.onerror = () => finish(false);
    el.src = url;
  });
}
// Only the explicitly published video reference is resolved across account boundaries.
export async function listingVideo(id: string): Promise<Blob> {
  const listing = readProfileListing(id);
  if (
    !listing?.active ||
    !listing.videoId ||
    !atLeast(getActorPlan(listing.ownerId), "Pro") ||
    isBlocked(getActorId(), listing.ownerId)
  )
    throw new Error("This video is unavailable.");
  const db = await openStore(listing.ownerId);
  try {
    const videoId = listing.videoId;
    return await new Promise<Blob>((resolve, reject) => {
      const query = db
        .transaction(storeName)
        .objectStore(storeName)
        .get(libraryBlobKey(videoId));
      query.onsuccess = () =>
        query.result instanceof Blob && query.result.type.startsWith("video/")
          ? resolve(query.result)
          : reject(new Error("This clip is unavailable on this device."));
      query.onerror = () => reject(query.error);
    });
  } finally {
    db.close();
  }
}
