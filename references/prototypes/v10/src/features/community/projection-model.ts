import { findBrief, seedAccount, type EditorialAccount } from "./seed.ts";
import type { SeedWork } from "./review.ts";

export type CuratedFilters = {
  mode?: string;
  style?: string;
  creator?: string;
  area?: string;
  domain?: string;
  query?: string;
  surpriseSeed?: number | string;
};
export type CuratedItem = { work: SeedWork; account: EditorialAccount };
const normalize = (value: string) =>
  value.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLocaleLowerCase();
const any = (value: string, labels: string[]) =>
  !value || labels.includes(normalize(value));
function shuffledKey(id: string, seed: string | number) {
  let key = 2166136261;
  for (const c of seed + "|" + id)
    key = Math.imul(key ^ c.charCodeAt(0), 16777619);
  return key >>> 0;
}
export function curatedProjection(
  works: SeedWork[],
  filters: CuratedFilters,
  follows: string[],
  actorId: string,
  blocked: (actor: string, to: string) => boolean,
): CuratedItem[] {
  if (!any(filters.domain || "", ["all", "all domains", "hair"])) return [];
  const terms = normalize(filters.query || "")
    .split(/\s+/u)
    .filter(Boolean);
  const items: CuratedItem[] = [];
  for (const work of works) {
    const brief = findBrief(work.briefId);
    const account = brief && seedAccount(brief.accountId);
    if (!account || blocked(actorId, account.id)) continue;
    if (
      filters.mode === "following" &&
      (actorId === "guest" || !follows.includes(account.id))
    )
      continue;
    if (filters.creator && account.id !== filters.creator) continue;
    if (
      !any(filters.style || "", [
        "all",
        "all looks",
        "all styles",
        "all hair",
      ]) &&
      normalize(filters.style!) !== normalize(account.focus)
    )
      continue;
    if (
      !any(filters.area || "", ["all", "all areas", "everywhere"]) &&
      normalize(filters.area!) !== normalize(account.area)
    )
      continue;
    const words = normalize(
      [
        work.title,
        work.alt,
        work.transcript,
        work.article,
        account.name,
        account.area,
        "Ghana",
        account.focus,
        account.collection,
      ].join(" "),
    );
    if (terms.every((term) => words.includes(term)))
      items.push({ work, account });
  }
  if (filters.mode === "surprise")
    return items.sort(
      (a, b) =>
        shuffledKey(a.work.briefId, filters.surpriseSeed || "matlao") -
        shuffledKey(b.work.briefId, filters.surpriseSeed || "matlao"),
    );
  return items.sort(
    (a, b) =>
      b.work.reviewedAt - a.work.reviewedAt ||
      a.work.briefId.localeCompare(b.work.briefId),
  );
}
