import { exploreHref } from "./explore-href.ts";

/** The same look in the whole country, when a town has nothing in or near it (EA-239). */
export type WiderSearch = { place: string; look: string; q: string };

/** "See “knotless” in all of Ghana": the words without the place, or the chosen style. */
export function widerLabel(wider: Pick<WiderSearch, "place" | "look">, style: string) {
  return wider.look ? `See “${wider.look}” in all of ${wider.place}` : style ? `See ${style} in all of ${wider.place}` : `Look in all of ${wider.place}`;
}

/** Keeps the style, the subject, and the price and visit in force, also when they were read from the words. The place goes. */
export function widerHref(wider: WiderSearch, { style, domain, filters }: { style: string; domain: string; filters?: { maxPrice: number | null; homeVisits: boolean } }) {
  return exploreHref({ q: wider.q, area: "", domain, style, maxPrice: filters?.maxPrice ? String(filters.maxPrice) : "", home: Boolean(filters?.homeVisits) });
}
