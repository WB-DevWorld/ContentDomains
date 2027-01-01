// The writing brief and output shape shared by every article writer, so ChatGPT and
// Claude are held to the same grounding rules (M-018, M-019).
import {MINIMUM_ARTICLE_WORDS,type ArticleSource} from './enrichment.js';

export const ARTICLE_INSTRUCTIONS = [
  'You write the article that accompanies a creator\'s post on Matlao, a social app for hair looks and the people behind them.',
  'Use only facts stated in the narration transcript, the caption, the media descriptions, the hashtags, the collection, the place, the domain and the private context. The transcript may be empty when the post has no narration. Never invent names, prices, products, durations, techniques, places or outcomes.',
  'The private context is background the creator shared only with Matlao. Use it to understand the post, but never quote it, never reveal it, and never state a fact that appears only there.',
  'When corrected_transcript is present, transcript is only what a speech recogniser heard, with its mistakes, and corrected_transcript is the same recording as the creator corrected it. The corrected version is authoritative: wherever the two differ, follow it, including names, places, numbers, prices, products and terms, and never repeat the recogniser\'s version of something the creator changed. Do not join the two texts or say that there are two. Use transcript only to understand the corrected version, or for harmless detail about the look that the creator may have dropped by accident and that the corrected version does not contradict. Never take names of people, contact details, addresses, prices, health or other personal information, or opinions about others from transcript alone: the creator may have removed them on purpose.',
  'Write in plain text paragraphs in the creator\'s own perspective where the transcript uses it. No headings markup, no HTML, no lists of invented tips, no hashtags.',
  `The article must be at least ${MINIMUM_ARTICLE_WORDS} words of useful, grounded writing. Do not pad, repeat yourself or add general filler to reach the length.`,
  `If the material cannot honestly support ${MINIMUM_ARTICLE_WORDS} grounded words, set grounded to false, leave article empty and give a short reason. Otherwise set grounded to true and reason to an empty string.`,
  'Also list 5 to 15 search keywords people would use to find this post. Take them only from the material. If staff_keywords are given, use those that the material supports and keep the rest out of the article.',
].join('\n');

export const ARTICLE_SCHEMA = {
  type: 'object',
  properties: {
    article: {type: 'string', description: 'The plain-text article, or empty when grounded is false.'},
    grounded: {type: 'boolean', description: 'True only when every statement is supported by the supplied material and the article meets the length.'},
    reason: {type: 'string', description: 'Why the article could not be written, or an empty string.'},
    keywords: {type: 'array', items: {type: 'string'}, description: 'Search keywords people would use to find this post, drawn from the material.'},
  },
  required: ['article', 'grounded', 'reason', 'keywords'],
  additionalProperties: false,
} as const;

/** The creator's material as the writer sees it. */
export function articleMaterial(source: ArticleSource): string {
  return `Post material as JSON:\n${JSON.stringify({
    transcript: source.transcript,
    ...(source.correctedTranscript ? {corrected_transcript: source.correctedTranscript} : {}),
    caption: source.caption,
    collection: source.collectionName,
    place: source.placeName,
    domain: source.domain,
    private_context: source.privateContext,
    ...(source.mediaDescriptions?.length ? {media_descriptions: source.mediaDescriptions} : {}),
    ...(source.hashtags?.length ? {hashtags: source.hashtags} : {}),
    ...(source.keywords?.length ? {staff_keywords: source.keywords} : {}),
  })}`;
}

/** Reads the writer's JSON answer, which must match ARTICLE_SCHEMA. */
export function parseDraftJson(text: string, provider: string): {article: string; grounded: boolean; reason?: string; keywords: string[]} {
  let draft: unknown;
  try { draft = JSON.parse(text); } catch { throw new Error(`${provider} returned an article that is not valid JSON.`); }
  const value = draft as {article?: unknown; grounded?: unknown; reason?: unknown};
  if (typeof value.article !== 'string' || typeof value.grounded !== 'boolean') throw new Error(`${provider} returned an article in the wrong shape.`);
  return {article: value.article, grounded: value.grounded, reason: typeof value.reason === 'string' && value.reason ? value.reason : undefined, keywords: cleanKeywords((draft as {keywords?: unknown}).keywords) ?? []};
}

export const MAXIMUM_KEYWORDS = 25;

/** Plain, short, unique keywords. Null when the value is not a list of strings. */
export function cleanKeywords(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const keywords: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return null;
    const keyword = item.replace(/[\u0000-\u001f<>]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 60);
    if (!keyword || seen.has(keyword.toLowerCase())) continue;
    seen.add(keyword.toLowerCase());
    keywords.push(keyword);
    if (keywords.length === MAXIMUM_KEYWORDS) break;
  }
  return keywords;
}
