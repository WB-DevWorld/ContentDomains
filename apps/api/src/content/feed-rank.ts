export interface RankRow {
  id: string;
  accountId: string;
  publishedAt: number;
}

/** Same stable draw as the v10 Surprise me ordering. */
export function feedDraw(id: string, seed: number): number {
  let n = seed ^ 0x811c9dc5;
  for (const character of id) n = Math.imul(n ^ character.charCodeAt(0), 16777619);
  n ^= n >>> 16;
  n = Math.imul(n, 0x85ebca6b);
  n ^= n >>> 13;
  return n >>> 0;
}

export function captionTags(text: string): string[] {
  return Array.from(new Set(Array.from(
    text.matchAll(/(?:^|[^\p{L}\p{N}_])#([\p{L}\p{M}\p{N}_]+)/gu),
    (match) => match[1].toLocaleLowerCase(),
  )));
}

/**
 * For you currently applies the reference's follow weight (+2).
 * Style interests, saved-style weight and source-kind mixing need a style
 * field and more than one post source; they are not invented here.
 * Following is chronological. Surprise me keeps one seed's relative order.
 */
export function rankFeedRows<T extends RankRow>(
  rows: readonly T[],
  mode: 'discover' | 'following' | 'surprise',
  follows: ReadonlySet<string>,
  seed: number,
): T[] {
  const latest = (a: T, b: T) => b.publishedAt - a.publishedAt || a.id.localeCompare(b.id);
  const copy = [...rows];
  if (mode === 'following') return copy.sort(latest);
  if (mode === 'surprise') {
    return copy.sort((a, b) => feedDraw(a.id, seed) - feedDraw(b.id, seed) || a.id.localeCompare(b.id));
  }
  const score = (row: T) => (follows.has(row.accountId) ? 2 : 0);
  return copy.sort((a, b) => score(b) - score(a) || latest(a, b));
}

export interface RankAnchor {
  id: string;
  publishedAt: number;
  score: number;
  draw: number;
}

export function feedAnchor(
  row: RankRow,
  mode: 'discover' | 'following' | 'surprise',
  follows: ReadonlySet<string>,
  seed: number,
): RankAnchor {
  return {
    id: row.id,
    publishedAt: row.publishedAt,
    score: mode === 'discover' && follows.has(row.accountId) ? 2 : 0,
    draw: mode === 'surprise' ? feedDraw(row.id, seed) : 0,
  };
}

/**
 * Continuation stays strictly after the anchor key frozen when the cursor was
 * issued. A post that later sorts before that key waits for a new first page.
 * The anchor itself is never repeated.
 */
export function isAfterFeedAnchor(
  row: RankRow,
  anchor: RankAnchor,
  mode: 'discover' | 'following' | 'surprise',
  follows: ReadonlySet<string>,
  seed: number,
): boolean {
  if (row.id === anchor.id) return false;
  if (mode === 'surprise') {
    const draw = feedDraw(row.id, seed);
    return draw > anchor.draw || (draw === anchor.draw && row.id.localeCompare(anchor.id) > 0);
  }
  if (mode === 'discover') {
    const score = follows.has(row.accountId) ? 2 : 0;
    if (score !== anchor.score) return score < anchor.score;
  }
  return row.publishedAt < anchor.publishedAt
    || (row.publishedAt === anchor.publishedAt && row.id.localeCompare(anchor.id) > 0);
}
