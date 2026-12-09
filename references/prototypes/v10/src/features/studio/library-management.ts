import { openStore, storeName } from "./local-db.ts";
import {
  libraryBlobKey,
  type LibraryItem,
  readLibraryBlob,
  notifyLibraryChanged,
} from "./library-store.ts";
import {
  notifyPostsChanged,
  removePostRecords,
  type DevicePost,
} from "../local-posts/post-store.ts";
import type { Draft } from "./draft-store.ts";

import { getActorId } from "../account/actor.ts";
import { listProfileListings } from "../listings/storage.ts";
import { photoThumbnail } from "../listings/thumbnail.ts";

export type Usage = {
  id: string;
  label: string;
  revision: number;
  listingId?: string;
  needsReview?: boolean;
  preview?: string;
};
const ownerOnDevice = () =>
  typeof window === "undefined" ? "personal" : getActorId();
const olderPhoto = (row: { image: string; imageId?: string }) =>
  !row.imageId && row.image.startsWith("data:image/");
async function legacyThumbnail(owner: string, item: LibraryItem) {
  if (item.kind === "image" && listProfileListings(owner).some(olderPhoto)) {
    try {
      return await photoThumbnail(await readLibraryBlob(item));
    } catch {
      /* The older listing is still shown for explicit review. */
    }
  }
}

type DraftRow = Omit<Draft, "media" | "narration"> & { revision: number };
const postRange = () =>
  IDBKeyRange.bound("post-details:", "post-details:\uffff");
function usages(
  item: LibraryItem,
  draft: DraftRow | undefined,
  posts: DevicePost[],
  owner: string,
  thumbnail?: string,
) {
  const id = item.id;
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
  for (const listing of listProfileListings(owner)) {
    const legacy = item.kind === "image" && olderPhoto(listing);
    if (listing.imageId !== id && listing.videoId !== id && !legacy) continue;
    const needsReview = legacy && listing.image !== thumbnail;
    const reason = legacy
      ? needsReview
        ? "Earlier photo · original file unknown"
        : "Matching earlier photo"
      : listing.videoId === id
        ? "Listing video"
        : "Listing photo";
    affected.push({
      id: "listing:" + listing.id,
      listingId: listing.id,
      label:
        reason + " · " + listing.name + (listing.active ? "" : " (archived)"),
      revision: listing.revision ?? 0,
      ...(legacy ? { preview: listing.image, needsReview } : {}),
    });
  }
  return affected.sort((a, b) => a.id.localeCompare(b.id));
}
export async function inspectUses(item: LibraryItem): Promise<Usage[]> {
  const owner = ownerOnDevice();
  const thumbnail = await legacyThumbnail(owner, item);
  const db = await openStore(owner);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName),
        store = tx.objectStore(storeName);
      const posts = store.getAll(postRange()),
        draft = store.get("details");
      tx.oncomplete = () =>
        resolve(usages(item, draft.result, posts.result, owner, thumbnail));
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
  reviewedOlderPhotos = false,
) {
  const owner = ownerOnDevice();
  const thumbnail =
    action === "delete" ? await legacyThumbnail(owner, item) : undefined;
  const db = await openStore(owner);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite"),
        store = tx.objectStore(storeName);
      const file = store.get("library-item:" + item.id);
      let problem: Error | undefined;
      file.onsuccess = () => {
        if (owner !== ownerOnDevice()) {
          problem = new Error("The active account changed. Reopen your file.");
          tx.abort();
          return;
        }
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
          const affected = usages(
            item,
            draft.result,
            posts.result,
            owner,
            thumbnail,
          );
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
          if (affected.some((use) => use.listingId && !use.needsReview)) {
            problem = new Error(
              "An offering uses this file. Replace or remove its photo or video before deleting.",
            );
            tx.abort();
            return;
          }
          if (affected.some((use) => use.needsReview) && !reviewedOlderPhotos) {
            problem = new Error(
              "Review the earlier listing photos before deleting this file.",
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
                      narrationMarkedPrivate: undefined,
                      publicNarrationConsentFor: undefined,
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
