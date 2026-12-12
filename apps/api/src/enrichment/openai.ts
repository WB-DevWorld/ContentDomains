// OpenAI services for automatic transcripts and articles (M-018, M-019). Speech goes
// to the transcription endpoint. When an admin chooses ChatGPT as the writer, the
// article is written through the Responses API with a strict JSON schema. Requests
// ask OpenAI not to store the response. Own-server transcription (B) and testing on
// Ghanaian voices (C) come later and can register as other transcribers.
//
// Operator settings, read only by the worker: OPENAI_API_KEY, optional
// MATLAO_TRANSCRIBE_MODEL and MATLAO_TRANSCRIBE_LANGUAGE (default en).
import {EnrichmentConfigurationError,ProviderLimitError,registerTranscriber,registerWriter,type ArticleDraft,type ArticleSource,type Transcriber,type Writer} from './enrichment.js';
import {ARTICLE_INSTRUCTIONS,ARTICLE_SCHEMA,articleMaterial,parseDraftJson} from './prompt.js';
import {TRANSCRIPTION} from './settings.js';

export const OPENAI_API = 'https://api.openai.com/v1';
export const DEFAULT_TRANSCRIBE_MODEL = TRANSCRIPTION.model;
export const DEFAULT_OPENAI_ARTICLE_MODEL = 'gpt-6.2-sol';

type Fetch = typeof fetch;

/** A provider error that never carries the key or the creator's words. */
/** 429 means a rate limit or, with insufficient_quota, an exhausted credit; 5xx overload resumes too. */
export async function openAIFailure(operation: string, response: Response): Promise<Error> {
  if (response.status === 429 || response.status === 503 || response.status === 529) {
    let code = '';
    try { code = String(((await response.json()) as {error?: {code?: unknown; type?: unknown}}).error?.code ?? ''); } catch { /* no body */ }
    const reason = code === 'insufficient_quota' ? 'credit' : response.status === 429 ? 'rate_limit' : 'overloaded';
    return new ProviderLimitError('openai', reason, `OpenAI ${operation} paused: ${reason === 'credit' ? 'the account has run out of credit or quota' : reason === 'rate_limit' ? 'rate limit reached' : 'the service is overloaded'}.`);
  }
  return new OpenAIRequestError(operation, response.status);
}

export class OpenAIRequestError extends Error {
  constructor(readonly operation: string, readonly status: number) { super(`OpenAI ${operation} failed with HTTP ${status}.`); }
}

const extensions: Record<string, string> = {'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/webm': 'webm', 'audio/ogg': 'ogg'};

export interface OpenAIOptions { apiKey: string; model?: string; language?: string; fetch?: Fetch; timeoutMs?: number }

export function openAITranscriber(options: OpenAIOptions): Transcriber {
  const request = options.fetch ?? fetch;
  const model = options.model ?? DEFAULT_TRANSCRIBE_MODEL;
  return {
    provider: 'openai', model,
    async transcribe(audio: Uint8Array, contentType: string) {
      const form = new FormData();
      form.append('file', new Blob([Uint8Array.from(audio)], {type: contentType}), `narration.${extensions[contentType] ?? 'mp3'}`);
      form.append('model', model);
      if (options.language) form.append('language', options.language);
      form.append('response_format', 'json');
      const response = await request(`${OPENAI_API}/audio/transcriptions`, {method: 'POST', headers: {Authorization: `Bearer ${options.apiKey}`}, body: form, signal: AbortSignal.timeout(options.timeoutMs ?? 120000)});
      if (!response.ok) throw await openAIFailure('transcription', response);
      const body = await response.json() as {text?: unknown};
      if (typeof body.text !== 'string') throw new Error('OpenAI transcription returned no text.');
      return body.text;
    },
  };
}

export function openAIWriter(options: OpenAIOptions): Writer {
  const request = options.fetch ?? fetch;
  const model = options.model ?? DEFAULT_OPENAI_ARTICLE_MODEL;
  return {
    provider: 'openai', model,
    async write(source: ArticleSource): Promise<ArticleDraft> {
      const response = await request(`${OPENAI_API}/responses`, {
        method: 'POST',
        headers: {Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json'},
        signal: AbortSignal.timeout(options.timeoutMs ?? 300000),
        body: JSON.stringify({
          model,
          store: false,
          max_output_tokens: 16000,
          input: [
            {role: 'system', content: ARTICLE_INSTRUCTIONS},
            {role: 'user', content: articleMaterial(source)},
          ],
          text: {format: {type: 'json_schema', name: 'matlao_article', strict: true, schema: ARTICLE_SCHEMA}},
        }),
      });
      if (!response.ok) throw await openAIFailure('article', response);
      return parseArticleResponse(await response.json());
    },
  };
}

/**
 * Reads a Responses API result. A refusal or a content-filter stop becomes an
 * ungrounded draft so the post goes to staff review; a truncated answer is an error
 * so the job retries.
 */
export function parseArticleResponse(body: unknown): ArticleDraft {
  const result = body as {status?: string; incomplete_details?: {reason?: string} | null; usage?: {input_tokens?: number; output_tokens?: number}; output?: Array<{type?: string; content?: Array<{type?: string; text?: string}>}>};
  const usage = {inputTokens: Number(result.usage?.input_tokens ?? 0), outputTokens: Number(result.usage?.output_tokens ?? 0)};
  if (result.status === 'incomplete') {
    if (result.incomplete_details?.reason === 'content_filter') return {article: '', grounded: false, reason: 'content_filter', usage};
    throw new Error('OpenAI stopped the article before it was complete.');
  }
  const content = (result.output ?? []).filter(item => item.type === 'message').flatMap(item => item.content ?? []);
  if (content.some(part => part.type === 'refusal')) return {article: '', grounded: false, reason: 'refusal', usage};
  const text = content.find(part => part.type === 'output_text')?.text;
  if (result.status !== 'completed' || typeof text !== 'string') throw new Error('OpenAI returned no article.');
  return {...parseDraftJson(text, 'OpenAI'), usage};
}

function key(env: NodeJS.ProcessEnv, purpose: string) {
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new EnrichmentConfigurationError(`OPENAI_API_KEY is required for ${purpose}.`);
  return apiKey;
}

registerTranscriber('openai', env => openAITranscriber({
  apiKey: key(env, 'transcription'),
  model: env.MATLAO_TRANSCRIBE_MODEL || undefined,
  language: env.MATLAO_TRANSCRIBE_LANGUAGE === undefined ? 'en' : env.MATLAO_TRANSCRIBE_LANGUAGE || undefined,
}));
registerWriter('openai', (env, model) => openAIWriter({apiKey: key(env, 'ChatGPT articles'), model: model || env.MATLAO_ARTICLE_MODEL || undefined}));
