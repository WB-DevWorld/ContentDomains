// Files another app shared to Matlao (M-078). The app worker keeps them in a short-lived
// handoff; Studio takes them once and the handoff is emptied straight away.
export const SHARE_CACHE = "matlao-share-v1";

export function sharedParam(search: string) {
  const value = new URLSearchParams(search).get("shared");
  if (value === "none") return "none" as const;
  return value && /^\d{10,16}$/.test(value) ? value : null;
}

export async function takeSharedFiles(stamp: string): Promise<File[]> {
  if (typeof caches === "undefined") return [];
  const cache = await caches.open(SHARE_CACHE);
  const files: File[] = [];
  for (const key of await cache.keys()) {
    if (!new URL(key.url).pathname.startsWith(`/__shared/${stamp}-`)) continue;
    const response = await cache.match(key);
    await cache.delete(key);
    if (!response) continue;
    const type = response.headers.get("content-type") || "";
    let name = "shared";
    try { name = decodeURIComponent(response.headers.get("x-shared-name") || "shared"); } catch { /* keep the plain name */ }
    files.push(new File([await response.blob()], name, { type }));
  }
  return files;
}
