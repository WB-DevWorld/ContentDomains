import type { LibraryItem } from "./library-store.ts";

type Labels = Pick<LibraryItem, "folder" | "tags">;
const clean = (value: string) =>
  value.trim().normalize("NFC").replace(/\s+/gu, " ");
const fold = (value: string) =>
  clean(value).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function organizeLabels(folder: string, tags: string[]): Labels {
  const name = clean(folder);
  const unique = new Map<string, string>();
  for (const entry of tags) {
    const tag = clean(entry).replace(/^#+/u, "").trim();
    if (tag && !unique.has(fold(tag))) unique.set(fold(tag), tag);
  }
  if (name.length > 80)
    throw new Error("Keep the folder name within 80 characters.");
  if (unique.size > 24 || [...unique.values()].some((tag) => tag.length > 48))
    throw new Error("Use up to 24 tags, each within 48 characters.");
  return { folder: name || undefined, tags: [...unique.values()] };
}

export function sameLabels(one: Labels, two: Labels) {
  return (
    (one.folder ?? "") === (two.folder ?? "") &&
    JSON.stringify(one.tags ?? []) === JSON.stringify(two.tags ?? [])
  );
}

export function matchesLibraryFile(
  item: LibraryItem,
  query: string,
  folder = "",
) {
  if (folder && fold(item.folder ?? "") !== fold(folder)) return false;
  const tags = (item.tags ?? []).map(fold);
  const fields = [fold(item.name), fold(item.folder ?? ""), ...tags];
  return fold(query)
    .split(/\s+/u)
    .filter(Boolean)
    .every((word) =>
      word.startsWith("#")
        ? tags.includes(word.slice(1))
        : fields.some((value) => value.includes(word)),
    );
}

export function libraryFolders(items: LibraryItem[] = []) {
  const folders = new Map<string, string>();
  for (const item of items)
    if (item.folder) folders.set(fold(item.folder), item.folder);
  return [...folders.values()].sort((a, b) => a.localeCompare(b));
}
