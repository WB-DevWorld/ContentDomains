/**
 * Pictures for ranking entries (M-096). A ranking entry is a style name typed by staff;
 * it has no photo of its own. To show what each style looks like, the public ranking
 * borrows the cover of a public, published Matlao post that names the style. Nothing
 * about the ranking itself changes: positions and evidence still come from its sources.
 *
 * Matching is deliberately strict, so a picture is never a guess:
 *   3  the caption contains the whole style name ("knotless braids"),
 *   3  a hashtag is the style name without spaces (#twistout for "Twist-out"),
 *   2  every meaningful word of the name appears in the caption or hashtags
 *      ("Mid fade with design" matches "Mid fade with a design", #hairdesign).
 * A one-word name ("Locs") needs the whole word in the caption or an equal hashtag.
 * Bracketed alternatives count too: "Didi (cornrows)" matches "didi" or "cornrows".
 * When no post names the style, a post of the same style family may stand in (score 1,
 * shown as "Similar look"): "Frontal wig" can borrow a wig photo, "Low taper fade" a fade.
 * Families are listed in FAMILIES; one shared word such as "Ghana" never counts.
 * Anything else scores 0 and the entry shows a lettered tile instead of a photo.
 */
const FAMILIES: Record<string, string[]> = {
  braids: ['braid', 'braids', 'braided', 'braiding', 'plait', 'plaits', 'plaiting', 'boxbraids', 'knotless', 'fulani'],
  cornrows: ['cornrow', 'cornrows', 'didi', 'allback'],
  locs: ['loc', 'locs', 'dreadlocks', 'dreads', 'sisterlocks'],
  twists: ['twist', 'twists', 'twistout', 'senegalese'],
  fade: ['fade', 'fades', 'taper', 'midfade', 'lowfade'],
  wig: ['wig', 'wigs', 'frontal'],
  weave: ['weave', 'weaving', 'sewin'],
  afro: ['afro', 'fro'],
  cut: ['lowcut', 'buzz', 'freshcut', 'haircut'],
  waves: ['waves', '360waves'],
  knots: ['knots', 'bantu'],
  threading: ['threading', 'threaded'],
};
// Words that may sit inside a longer hashtag (#midfade, #fulanibraids). "afro" is left out: #afrocomb is a comb.
const INSIDE_TAGS = ['braid', 'braids', 'cornrows', 'locs', 'twists', 'fade', 'taper', 'wig', 'weave', 'waves', 'threading'];
const FAMILY_OF = new Map(Object.entries(FAMILIES).flatMap(([family, list]) => list.map((word) => [word, family] as const)));
function families(texts: string[]): Set<string> {
  const found = new Set<string>();
  for (const text of texts) for (const word of words(text)) {
    const family = FAMILY_OF.get(word);
    if (family) found.add(family);
  }
  return found;
}
const STOP = new Set(['a', 'an', 'and', 'the', 'with', 'for', 'of', 'in', 'on', 'or', 'to', 'all']);

const fold = (value: string) => value.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/gu, '');
const compact = (value: string) => fold(value).replace(/[^a-z0-9]/gu, '');
const words = (value: string) => fold(value).split(/[^a-z0-9]+/u).filter(Boolean);
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');

/** The style name and any bracketed alternative, each as a phrase to look for. */
export function stylePhrases(styleName: string): string[] {
  const phrases: string[] = [];
  const main = styleName.replace(/\([^)]*\)/gu, ' ').trim();
  if (main) phrases.push(main);
  for (const match of styleName.matchAll(/\(([^)]*)\)/gu)) if (match[1].trim()) phrases.push(match[1].trim());
  return phrases;
}

function phraseScore(phrase: string, caption: string, tags: string[]): number {
  const all = words(phrase);
  if (!all.length) return 0;
  const joined = all.join(' ');
  const glued = compact(phrase);
  const text = words(caption).join(' ');
  if (glued.length >= 3 && tags.includes(glued)) return 3;
  if (new RegExp(`(^| )${escape(joined)}($| )`, 'u').test(text)) return 3;
  const meaningful = all.filter((word) => !STOP.has(word) && word.length >= 2);
  if (meaningful.length < 2) return 0;
  const textWords = new Set(text.split(' '));
  const found = meaningful.every((word) => textWords.has(word) || textWords.has(word + 's') || (word.endsWith('s') && textWords.has(word.slice(0, -1)))
    || tags.some((tag) => word.length >= 3 && tag.includes(word)));
  return found ? 2 : 0;
}

/** How strongly a post's caption and hashtags name a style; 0 means no match. */
export function styleMatchScore(styleName: string, caption: string, hashtags: readonly string[]): number {
  const tags = hashtags.map(compact).filter(Boolean);
  const text = caption.replace(/#([\p{L}\p{N}_]+)/gu, (_, tag: string) => { tags.push(compact(tag)); return ' '; });
  const exact = Math.max(0, ...stylePhrases(styleName).map((phrase) => phraseScore(phrase, text, tags)));
  if (exact) return exact;
  const wanted = families(stylePhrases(styleName));
  // "Ghana weaving (all-back)": the tag "allback" counts, as does "weaving".
  for (const phrase of stylePhrases(styleName)) { const family = FAMILY_OF.get(compact(phrase)); if (family) wanted.add(family); }
  if (!wanted.size) return 0;
  const have = families([text, ...tags]);
  for (const tag of tags) for (const word of INSIDE_TAGS) if (tag.includes(word)) have.add(FAMILY_OF.get(word)!);
  return [...wanted].some((family) => have.has(family)) ? 1 : 0;
}

export type RankingPostCandidate = { postId: string; caption: string; hashtags: string[]; likes: number; publishedAt: number;
  image: { url: string; smallUrl?: string; width?: number; height?: number } | null };

/**
 * For each style, the posts that name it and the best one to show. A post's picture is
 * used once per list, so two neighbouring styles never show the same photo. Styles a
 * post names exactly choose first; "Similar look" stand-ins take what is left.
 * postCount counts only posts that name the style (score 2 or more).
 */
export function pickRankingImages(styleNames: string[], posts: RankingPostCandidate[]) {
  const scored = styleNames.map((name) => posts.map((post) => ({ post, score: styleMatchScore(name, post.caption, post.hashtags) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || b.post.likes - a.post.likes || b.post.publishedAt - a.post.publishedAt));
  const used = new Set<string>();
  const picks: ({ post: RankingPostCandidate; similar: boolean } | null)[] = styleNames.map(() => null);
  for (const similar of [false, true]) scored.forEach((rows, index) => {
    if (picks[index]) return;
    const row = rows.find((candidate) => (similar ? candidate.score === 1 : candidate.score >= 2) && candidate.post.image && !used.has(candidate.post.postId));
    if (row) { used.add(row.post.postId); picks[index] = { post: row.post, similar }; }
  });
  return scored.map((rows, index) => {
    const pick = picks[index];
    return { postCount: rows.filter((row) => row.score >= 2).length,
      image: pick?.post.image ? { ...pick.post.image, postId: pick.post.postId, ...(pick.similar ? { match: 'similar' as const } : {}) } : null };
  });
}
