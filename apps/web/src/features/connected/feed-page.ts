/** Hide a post the server can return again after a follow change. The cursor still advances. */
export function dedupeById<T extends { id: string }>(items: readonly T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.id) && Boolean(seen.add(item.id)));
}

/** EA-049: posts that were on the first page before it refreshed. While later pages are loaded
 *  their cursor continues after them, so a post pushed off the refreshed first page (a follow
 *  re-ranks For you, a new post arrives at the top) would otherwise be unreachable. Kept until
 *  the viewer changes; nothing is carried when no later page is loaded, because then the new
 *  first page's own cursor reaches those posts. */
export function carryFirstPage<T extends { id: string }>(previousFirst: readonly T[], carried: readonly T[], laterPagesLoaded: boolean): T[] {
  return laterPagesLoaded ? dedupeById([...previousFirst, ...carried]) : [...carried];
}

/** The fresh first page wins, then posts carried from earlier first pages, then later pages. */
export function feedPosts<T extends { id: string }>(first: readonly T[], carried: readonly T[], later: readonly T[]): T[] {
  return dedupeById([...first, ...carried, ...later]);
}
