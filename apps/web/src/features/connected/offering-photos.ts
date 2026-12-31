import type { MediaItem } from "./contracts";
import { safeMediaUrl } from "./mode.ts";
import { withNewUploads } from "./studio-start.ts";

/** The photos of a product or service: which ones to offer, and what to say about each. */

export const MAX_OFFERING_PHOTOS = 8;

/** The library's photos, with the ones just sent and those the offering already shows. `leftOut` drops doubles of a running upload. */
export function photosToShow(library: MediaItem[], sent: MediaItem[], saved: MediaItem[], leftOut: (item: MediaItem) => boolean = () => false): MediaItem[] {
  return withNewUploads(library, withNewUploads(saved, sent)).filter(item => item.kind === "image" && !leftOut(item));
}

/** A tile is small, so it asks for the 720-pixel copy. The server sends the full one when there is none. */
export function photoAddress(item: MediaItem): string | undefined {
  const url = safeMediaUrl(item.smallUrl || item.url);
  return url?.startsWith("/api/media/") && !url.includes("?") ? url + "?size=small" : url;
}

/** The photo's own setting keeps it from visitors, also inside a public product or service. */
export function hiddenFromVisitors(item: MediaItem): boolean {
  return Boolean(item.privacy && item.privacy.visibility !== "public" && item.privacy.follows !== "post");
}

/** `order` is the photo's place among the chosen ones, or -1. */
export function photoLine(item: MediaItem, order: number): string {
  if (item.status === "failed") return "Couldn’t be used";
  if (item.status === "pending") return "Upload not finished";
  if (item.status !== "ready") return "Getting ready…";
  if (order === 0) return "Photo 1, shown first";
  if (order > 0) return "Photo " + (order + 1);
  if (hiddenFromVisitors(item)) return item.privacy!.visibility === "private" ? "Private" : "Not public";
  return "";
}

/** Why the form has to wait for its photos, or nothing. */
export function photoWait({ sending, asking, preparing }: { sending: number; asking: number; preparing: number }): string {
  if (sending) return sending === 1 ? "A photo is still uploading." : sending + " photos are still uploading.";
  if (asking) return "One of your photos isn’t public yet. Make it public or leave it out.";
  if (preparing) return (preparing === 1 ? "A photo is" : preparing + " photos are") + " still getting ready. You can go on as soon as " + (preparing === 1 ? "it is." : "they are.");
  return "";
}

export function listed(words: string[]): string {
  return words.length < 2 ? words.join("") : words.slice(0, -1).join(", ") + " and " + words.at(-1);
}

/** What the form still needs before it can be sent, said beside its button. */
export function stillNeeded(has: { name: boolean; description: boolean; price: boolean; photo: boolean; place: boolean; permission: boolean }, wait: string): string {
  const missing = [
    !has.name && "a name",
    !has.description && "a description",
    !has.price && "a price",
    // A photo on its way is not missing.
    !has.photo && !wait && "a photo",
    !has.place && "a place",
    !has.permission && "your permission, in the last box above",
  ].filter((word): word is string => Boolean(word));
  return [missing.length ? "Still needed: " + listed(missing) + "." : "", wait].filter(Boolean).join(" ");
}
