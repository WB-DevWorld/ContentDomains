// Automatic transcripts and articles (M-018). A post whose narration and media pass
// validation is transcribed, an article is written only from what the creator
// supplied, and the post publishes automatically. The creator is told to review it.
//
// Providers are pluggable. Transcription uses OpenAI; the article writer is ChatGPT or
// Claude, chosen by a Matlao admin in settings (M-019). Nothing runs until the operator
// sets MATLAO_AUTO_ARTICLES=true with the keys; until then posts keep staff review.

/** What the writer may use. Private context informs the article but is never shown. */
export interface ArticleSource {
  /** What the AI heard, or the only words there are. */
  transcript: string;
  /** The words the creator corrected, when they differ from what the AI heard (M-233). They win wherever the two differ. */
  correctedTranscript?: string;
  caption: string;
  privateContext: string;
  collectionName: string;
  placeName: string;
  domain: string;
  /** Staff-edited keywords to steer a regenerated article (M-020). */
  keywords?: string[];
  /** What the photos and videos show, in post order, and the creator's hashtags (M-020). */
  mediaDescriptions?: string[];
  hashtags?: string[];
}

/** grounded=false means the source cannot honestly support a 300-word article. */
export interface ArticleDraft { article: string; grounded: boolean; reason?: string; keywords?: string[]; usage?: { inputTokens: number; outputTokens: number } }

export interface Transcriber { provider: string; model: string; transcribe(audio: Uint8Array, contentType: string): Promise<string> }
export interface Writer { provider: string; model: string; write(source: ArticleSource): Promise<ArticleDraft> }

/** One transcriber and one writer. They can come from different providers (M-019). */
export interface Enrichment {
  transcribe(audio: Uint8Array, contentType: string): Promise<string>;
  write(source: ArticleSource): Promise<ArticleDraft>;
  /** Which services ran, for the cost ledger. */
  labels?: { transcribeProvider: string; transcribeModel: string; writerProvider: string; writerModel: string };
}

export type TranscriberFactory = (env: NodeJS.ProcessEnv) => Transcriber;
export type WriterFactory = (env: NodeJS.ProcessEnv, model?: string) => Writer;
const transcribers = new Map<string, TranscriberFactory>();
const writers = new Map<string, WriterFactory>();

/** Providers register by name. Transcription and writing are chosen separately. */
export function registerTranscriber(name: string, factory: TranscriberFactory) { transcribers.set(name, factory); }
export function registerWriter(name: string, factory: WriterFactory) { writers.set(name, factory); }

export class EnrichmentConfigurationError extends Error {}

/**
 * A provider refused because of a rate limit, an overload or an exhausted credit or
 * quota. The work is not wrong: the worker waits and resumes it on its own once the
 * provider accepts requests again, without using up the job's attempts.
 */
export class ProviderLimitError extends Error {
  constructor(readonly provider: string, readonly reason: 'rate_limit' | 'credit' | 'overloaded', message: string) { super(message); this.name = 'ProviderLimitError'; }
}

/** The writer an admin chose in settings. Without one, the operator's environment decides. */
export interface WriterChoice { writer: string; model?: string }

/** Null means automatic articles are off and posts go to staff review. */
export function loadEnrichment(env: NodeJS.ProcessEnv = process.env, choice?: WriterChoice): Enrichment | null {
  if (env.MATLAO_AUTO_ARTICLES === undefined || env.MATLAO_AUTO_ARTICLES === 'false') return null;
  if (env.MATLAO_AUTO_ARTICLES !== 'true') throw new EnrichmentConfigurationError('MATLAO_AUTO_ARTICLES must be true or false.');
  const transcriberName = env.MATLAO_TRANSCRIBE_PROVIDER || 'openai';
  const makeTranscriber = transcribers.get(transcriberName);
  if (!makeTranscriber) throw new EnrichmentConfigurationError(`No transcription provider named "${transcriberName}" is available.`);
  const writerName = choice?.writer ?? (env.MATLAO_ARTICLE_PROVIDER || 'openai');
  const makeWriter = writers.get(writerName);
  if (!makeWriter) throw new EnrichmentConfigurationError(`No article provider named "${writerName}" is available.`);
  const transcriber = makeTranscriber(env);
  const writer = makeWriter(env, choice ? choice.model : undefined);
  return {
    transcribe: (audio, contentType) => transcriber.transcribe(audio, contentType),
    write: source => writer.write(source),
    labels: { transcribeProvider: transcriber.provider, transcribeModel: transcriber.model, writerProvider: writer.provider, writerModel: writer.model },
  };
}

export const MINIMUM_ARTICLE_WORDS = 300;
export const MAXIMUM_ARTICLE_CHARACTERS = 50000;

export function wordCount(text: string): number {
  const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
  let count = 0;
  for (const segment of segmenter.segment(text)) if (segment.isWordLike) count++;
  return count;
}

/** Plain text only, the same rule staff review and creator edits follow. */
export function cleanArticle(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\r\n?/g, '\n').trim();
  if (!text || text.length > MAXIMUM_ARTICLE_CHARACTERS) return null;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text) || /<\/?[a-z!][^>]*>/iu.test(text)) return null;
  return text;
}

export type EnrichmentResult =
  | { kind: 'publish'; transcript: string; article: string; words: number; keywords: string[]; usage: { inputTokens: number; outputTokens: number } }
  | { kind: 'review'; transcript: string | null; message: string; /** Nobody speaks in the recording: silence, or music alone. */ noSpeech?: true; usage: { inputTokens: number; outputTokens: number } };

/**
 * A narration lasts at least half a minute, so four words or fewer are not somebody talking: for
 * silence and music a transcriber answers with nothing, a note such as [Music], or a stray phrase.
 */
export function hasSpeech(transcript: string): boolean {
  return wordCount(transcript.replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*/gu, ' ')) > 4;
}

export const nobodySpeaks = (): EnrichmentResult => ({ kind: 'review', transcript: null, noSpeech: true, message: 'Nobody could be heard speaking in this voice note. Its author was asked for a new recording.', usage: { inputTokens: 0, outputTokens: 0 } });

/**
 * Runs one post through transcription and writing. It never pads: an article that is
 * short, ungrounded or malformed sends the post to staff review instead.
 */
export async function enrich(enrichment: Enrichment, audio: Uint8Array, contentType: string, source: Omit<ArticleSource, 'transcript'>, /** Told the words before the article is written; answers with the creator's own, as they stand at that moment. */ heard?: (transcript: string) => Promise<string | undefined | void>): Promise<EnrichmentResult> {
  const transcript = (await enrichment.transcribe(audio, contentType)).trim();
  if (!hasSpeech(transcript)) return nobodySpeaks();
  const correctedTranscript = await heard?.(transcript);
  return writeArticle(enrichment, transcript, { ...source, ...(correctedTranscript ? { correctedTranscript } : {}) });
}

/** Writes from a known transcript. Used after transcription and when staff regenerate. */
export async function writeArticle(enrichment: Pick<Enrichment, 'write'>, transcript: string, source: Omit<ArticleSource, 'transcript'>): Promise<EnrichmentResult> {
  const draft = await enrichment.write({ ...source, transcript });
  const usage = draft.usage ?? { inputTokens: 0, outputTokens: 0 };
  const article = cleanArticle(draft.article);
  const words = article ? wordCount(article) : 0;
  if (!draft.grounded || !article || words < MINIMUM_ARTICLE_WORDS) {
    return { kind: 'review', transcript, message: 'Your post did not give enough detail for a 300-word article without guessing. The Matlao team will add the article.', usage };
  }
  return { kind: 'publish', transcript, article, words, keywords: draft.keywords ?? [], usage };
}
