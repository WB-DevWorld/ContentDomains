// The writing brief and output shape shared by every article writer, so ChatGPT and
// Claude are held to the same grounding rules (M-018, M-019).
import {MINIMUM_ARTICLE_WORDS,type ArticleSource} from './enrichment.js';

export const ARTICLE_INSTRUCTIONS = [
  'You write the article that accompanies a creator\'s post on Matlao, a social app for hair looks and the people behind them.',
  'Use only facts stated in the narration transcript, the caption, the collection, the place, the domain and the private context. Never invent names, prices, products, durations, techniques, places or outcomes.',
  'The private context is background the creator shared only with Matlao. Use it to understand the post, but never quote it, never reveal it, and never state a fact that appears only there.',
  'Write in plain text paragraphs in the creator\'s own perspective where the transcript uses it. No headings markup, no HTML, no lists of invented tips, no hashtags.',
  `The article must be at least ${MINIMUM_ARTICLE_WORDS} words of useful, grounded writing. Do not pad, repeat yourself or add general filler to reach the length.`,
  `If the material cannot honestly support ${MINIMUM_ARTICLE_WORDS} grounded words, set grounded to false, leave article empty and give a short reason. Otherwise set grounded to true and reason to an empty string.`,
].join('\n');

export const ARTICLE_SCHEMA = {
  type: 'object',
  properties: {
    article: {type: 'string', description: 'The plain-text article, or empty when grounded is false.'},
    grounded: {type: 'boolean', description: 'True only when every statement is supported by the supplied material and the article meets the length.'},
    reason: {type: 'string', description: 'Why the article could not be written, or an empty string.'},
  },
  required: ['article', 'grounded', 'reason'],
  additionalProperties: false,
} as const;

/** The creator's material as the writer sees it. */
export function articleMaterial(source: ArticleSource): string {
  return `Post material as JSON:\n${JSON.stringify({
    transcript: source.transcript,
    caption: source.caption,
    collection: source.collectionName,
    place: source.placeName,
    domain: source.domain,
    private_context: source.privateContext,
  })}`;
}

/** Reads the writer's JSON answer, which must match ARTICLE_SCHEMA. */
export function parseDraftJson(text: string, provider: string): {article: string; grounded: boolean; reason?: string} {
  let draft: unknown;
  try { draft = JSON.parse(text); } catch { throw new Error(`${provider} returned an article that is not valid JSON.`); }
  const value = draft as {article?: unknown; grounded?: unknown; reason?: unknown};
  if (typeof value.article !== 'string' || typeof value.grounded !== 'boolean') throw new Error(`${provider} returned an article in the wrong shape.`);
  return {article: value.article, grounded: value.grounded, reason: typeof value.reason === 'string' && value.reason ? value.reason : undefined};
}
