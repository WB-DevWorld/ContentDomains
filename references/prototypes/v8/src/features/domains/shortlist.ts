import { actorStorageKey, getActorId } from "../account/actor.ts";
import { contentDomains, normalizeDomainShortlist } from "./registry.ts";

const key = "matlao:domain-shortlist:v1";
export const domainShortlistChange = "matlao:domain-shortlist";
const temporary = new Map<string, string>();

export function domainShortlistSnapshot(actor = getActorId()) {
  const scoped = actorStorageKey(key, actor);
  try {
    return temporary.get(scoped) ?? localStorage.getItem(scoped) ?? "[]";
  } catch {
    return temporary.get(scoped) ?? "[]";
  }
}

export function isTemporaryDomainShortlist(actor = getActorId()) {
  return temporary.has(actorStorageKey(key, actor));
}

export function toggleDomainShortlist(id: string, actor: string) {
  if (actor !== getActorId() || !contentDomains.some((domain) => domain.id === id)) return false;
  const scoped = actorStorageKey(key, actor);
  const current = normalizeDomainShortlist(domainShortlistSnapshot(actor));
  const next = JSON.stringify(current.includes(id)
    ? current.filter((item) => item !== id)
    : [...current, id]);
  try {
    localStorage.setItem(scoped, next);
    temporary.delete(scoped);
  } catch {
    temporary.set(scoped, next);
  }
  window.dispatchEvent(new Event(domainShortlistChange));
  return true;
}
