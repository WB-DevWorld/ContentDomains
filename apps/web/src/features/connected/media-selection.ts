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

export function postPhotoPath(id: string, index: number): string {
  const path = postPath(id);
  return index > 0 ? path + "&photo=" + String(index + 1) : path;
}
