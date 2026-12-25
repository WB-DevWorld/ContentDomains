/** The address of an Explore search. Filters that are off stay out of it. */
export type ExploreSearch = { q: string; area: string; domain: string; style?: string; maxPrice?: string; home?: boolean };

export function exploreHref(next: ExploreSearch) {
  const params = new URLSearchParams();
  if (next.q) params.set("q", next.q);
  if (next.area) params.set("area", next.area);
  if (next.domain && next.domain !== "hair") params.set("domain", next.domain);
  // Styles belong to Hair: another domain drops the choice.
  else if (next.style) params.set("style", next.style);
  if (next.maxPrice) params.set("maxPrice", next.maxPrice);
  if (next.home) params.set("home", "1");
  const query = params.toString();
  return query ? "/explore/?" + query : "/explore/";
}
