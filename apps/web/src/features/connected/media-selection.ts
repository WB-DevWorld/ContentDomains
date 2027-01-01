import { postPath } from "./mode.ts";

export function visualMedia<T extends { kind: string }>(items: readonly T[]): T[] {
  return items.filter(item => item.kind === "image" || item.kind === "video");
}

/** Public photo links count from one. One photo or angle value is readable; conflicts and invalid values use the first item. */
export function selectedVisualIndex(query: string, total: number): number {
  if (total < 1) return 0;
  const params = new URLSearchParams(query.startsWith("?") ? query.slice(1) : query);
  const values = [...params.getAll("photo"), ...params.getAll("angle")];
  if (values.length !== 1 || !/^[1-9]\d*$/.test(values[0] ?? "")) return 0;
  const number = Number(values[0]);
  return Number.isSafeInteger(number) && number <= total ? number - 1 : 0;
}

export function visualItemLabel(kind: string, index: number): string {
  const number = index + 1;
  if (kind === "video") return "Video " + number;
  if (kind === "audio") return "Audio " + number;
  return "Photo " + number;
}

export function visualCountLabel(items: readonly { kind: string }[]): string {
  const photos = items.filter(item => item.kind === "image").length;
  const videos = items.filter(item => item.kind === "video").length;
  if (photos > 0 && videos > 0) return items.length + " photos and clips";
  if (videos > 1) return videos + " videos";
  if (photos > 1) return photos + " photos";
  return "";
}

export function mediaWaitCopy(status: string): string {
  return status === "failed" || status === "ready" ? "This file is unavailable." : "This file is being prepared.";
}

/** Ignore vertical scrolls, taps and ambiguous diagonal gestures. */
export function slideGesture(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) <= 50 || Math.abs(dx) <= Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}

export function slideIndex(current: number, step: number, total: number) {
  if (total < 2) return 0;
  return (((current + step) % total) + total) % total;
}

export function postPhotoPath(post: Parameters<typeof postPath>[0], index: number, key?: string): string {
  const path = postPath(post, key);
  return index > 0 ? path + (path.includes("?") ? "&" : "?") + "photo=" + String(index + 1) : path;
}

/**
 * The address for a small photo tile (Explore grid, feed thumbnails, related posts). Tiles are
 * at most a few hundred pixels wide, so they use the 720-pixel rendition whenever the server
 * made one, with or without Data Saver; otherwise the full photo.
 */
export function tileImageUrl(item: { url?: string | null; smallUrl?: string | null } | null | undefined): string | undefined {
  return item?.smallUrl || item?.url || undefined;
}

/**
 * How wide a post's photo counts when the browser picks a file. A phone is told 180 pixels, not its
 * real width, so it takes the 720-pixel WebP: counted at full width, a phone with a sharp screen takes
 * the 1600-pixel one, about eight times the data (M-180). Opening the photo still loads the full one.
 */
export const POST_PHOTO_SIZES = "(max-width: 480px) 180px, (max-width: 760px) 100vw, 680px";
