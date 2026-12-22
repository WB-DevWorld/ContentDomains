import type { FeedScore } from './content.policy.js';

export interface RankRow {
  id: string;
  accountId: string;
  publishedAt: number;
  /** The post's style is one the viewer said they like (M-146). */
  liked?: boolean;
}

/** v10's weights: a style you like 3, someone you follow 2. */
function feedScore(row: RankRow, follows: ReadonlySet<string>): FeedScore {
  return ((row.liked ? 3 : 0) + (follows.has(row.accountId) ? 2 : 0)) as FeedScore;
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
 * For you applies the reference's weights for a style the viewer likes (+3, M-146) and for
 * someone they follow (+2). Saved-style weight and source-kind mixing are not invented here.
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
  return copy.sort((a, b) => feedScore(b, follows) - feedScore(a, follows) || latest(a, b));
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
    score: mode === 'discover' ? feedScore(row, follows) : 0,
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
    const score = feedScore(row, follows);
    if (score !== anchor.score) return score < anchor.score;
  }
  return row.publishedAt < anchor.publishedAt
    || (row.publishedAt === anchor.publishedAt && row.id.localeCompare(anchor.id) > 0);
}
