import { actorStorageKey, getActorId } from "../account/actor.ts";

const baseKey = "mane-atlas:saved:v1";
export const savedChange = "mane-atlas:saved";
const temporary = new Map<string, string>();
export function savedSnapshot(actor = getActorId()) {
  const key = actorStorageKey(baseKey, actor);
  try {
    return temporary.get(key) ?? localStorage.getItem(key) ?? "[]";
  } catch {
    return temporary.get(key) ?? "[]";
  }
}
export function temporaryBookmarks() {
  return temporary.has(actorStorageKey(baseKey));
}
export function savedIds(raw: string): string[] {
  try {
    const values: unknown = JSON.parse(raw);
    return Array.isArray(values)
      ? [...new Set(values.filter((v): v is string => typeof v === "string"))]
      : [];
  } catch {
    return [];
  }
}
function update(actor: string, change: (current: string[]) => string[]) {
  if (actor === "guest" || actor !== getActorId()) return;
  const key = actorStorageKey(baseKey, actor);
  const previous = savedSnapshot(actor);
  const next = JSON.stringify(change(savedIds(previous)));
  if (next === previous) return;
  try {
    localStorage.setItem(key, next);
    temporary.delete(key);
  } catch {
    temporary.set(key, next);
  }
  window.dispatchEvent(new Event(savedChange));
}
export function toggleBookmark(id: string) {
  update(getActorId(), (current) =>
    current.includes(id)
      ? current.filter((key) => key !== id)
      : [...current, id],
  );
}
export function removeBookmarks(actor: string, ids: readonly string[]) {
  if (!ids.length) return;
  const remove = new Set(ids);
  update(actor, (current) => current.filter((id) => !remove.has(id)));
}
