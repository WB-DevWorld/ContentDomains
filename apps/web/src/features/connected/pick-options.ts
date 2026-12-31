/** What a type-to-search field can choose (M-223). */
export type PickOption = { id: string; name: string; detail?: string };

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The known choices whose name, or a word of it, starts with what was typed. All of them before anything is. */
export function pickMatches(options: readonly PickOption[], typed: string): PickOption[] {
  const wanted = fold(typed.trim());
  if (!wanted) return [...options];
  const starts = options.filter(option => fold(option.name).startsWith(wanted));
  return [...starts, ...options.filter(option => !starts.includes(option) && fold(option.name).split(/[\s'’-]+/).some(word => word.startsWith(wanted)))];
}

/**
 * What the list offers: "no choice" (null) before anything is typed, then the known matches and the server's.
 * A name typed out in full stands first; `whole` is that one, unless several share it and only a press can tell.
 */
export function pickOptions(known: readonly PickOption[], answered: readonly PickOption[], typed: string): { options: (PickOption | null)[]; whole: PickOption | null } {
  const here = pickMatches(known, typed);
  const all = [...here, ...answered.filter(option => !here.some(item => item.id === option.id))];
  if (!typed.trim()) return { options: [null, ...all], whole: null };
  const same = all.filter(option => fold(option.name) === fold(typed.trim()));
  return { options: [...same, ...all.filter(option => !same.includes(option))], whole: same.length === 1 ? same[0] : null };
}

/** Where a place lies, to tell it from its namesakes. */
export function placeDetail(place: { name: string; parentName?: string | null; regionName?: string | null; countryCode: string }): string {
  let country = place.countryCode;
  try { country = new Intl.DisplayNames(["en"], { type: "region" }).of(place.countryCode) ?? country; } catch { /* the code says enough */ }
  return [...new Set([place.parentName, place.regionName, country])].filter(part => part && part !== place.name).join(", ");
}

/** The parts of Explore's answer in the order they are shown: people lead only when the words are somebody's name. */
export function resultOrder(peopleFirst: boolean): ("people" | "services" | "posts")[] {
  return peopleFirst ? ["people", "services", "posts"] : ["services", "posts", "people"];
}

/** The most people and services one answer of the search holds. */
const MOST = { people: 20, services: 12 };
/** "20+" when there are, or may be, more than those shown. */
export const countText = (kind: "people" | "services" | "posts", count: number, morePosts = false) => count + ((kind === "posts" ? morePosts : count >= MOST[kind]) ? "+" : "");

/** "2 people · 1 service · 24+ posts": what was found, in the order it is shown. Empty kinds are left out, unless all are. */
export function resultCounts(counts: { people: number; services: number; posts: number; /** There are more posts than those shown. */ morePosts: boolean }, order: ("people" | "services" | "posts")[]): string {
  const words = { people: ["person", "people"], services: ["service", "services"], posts: ["post", "posts"] };
  const parts = order.filter(kind => counts[kind] > 0).map(kind => countText(kind, counts[kind], counts.morePosts) + " " + words[kind][countText(kind, counts[kind], counts.morePosts) === "1" ? 0 : 1]);
  return parts.length ? parts.join(" · ") : "0 posts";
}
