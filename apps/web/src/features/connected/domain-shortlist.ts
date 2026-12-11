import { contentDomains, normalizeDomainShortlist } from "./domain-registry.ts";

const prefix = "matlao:domain-shortlist:v1:";
export const domainShortlistChange = "matlao:domain-shortlist";
const temporary = new Map<string, string>();

export function domainStorageKey(accountId: string) {
  const scope = accountId.trim() || "guest";
  return prefix + scope;
}

export function nextDomainShortlist(raw: string, id: string) {
  const current = normalizeDomainShortlist(raw);
  if (!contentDomains.some(domain => domain.id === id)) return JSON.stringify(current);
  const next = current.includes(id) ? current.filter(item => item !== id) : [...current, id];
  return JSON.stringify(next);
}

export function domainShortlistSnapshot(accountId: string) {
  const key = domainStorageKey(accountId);
  try {
    return temporary.get(key) ?? localStorage.getItem(key) ?? "[]";
  } catch {
    return temporary.get(key) ?? "[]";
  }
}

export function domainShortlistIsTemporary(accountId: string) {
  return temporary.has(domainStorageKey(accountId));
}

export function toggleDomainShortlist(accountId: string, id: string) {
  if (!contentDomains.some(domain => domain.id === id)) return "ignored" as const;
  const key = domainStorageKey(accountId);
  const next = nextDomainShortlist(domainShortlistSnapshot(accountId), id);
  try {
    localStorage.setItem(key, next);
    temporary.delete(key);
    window.dispatchEvent(new Event(domainShortlistChange));
    return "stored" as const;
  } catch {
    temporary.set(key, next);
    window.dispatchEvent(new Event(domainShortlistChange));
    return "temporary" as const;
  }
}
