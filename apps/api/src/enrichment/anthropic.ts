// Claude as the article writer (M-019). An admin chooses ChatGPT or Claude in
// settings; transcription still uses OpenAI because Claude does not accept audio.
// The article is returned as strict JSON matching ARTICLE_SCHEMA.
//
// Operator setting, read only by the worker: ANTHROPIC_API_KEY.
import Anthropic from '@anthropic-ai/sdk';
import {EnrichmentConfigurationError,ProviderLimitError,registerWriter,type ArticleDraft,type ArticleSource,type Writer} from './enrichment.js';
import {ARTICLE_INSTRUCTIONS,ARTICLE_SCHEMA,articleMaterial,parseDraftJson} from './prompt.js';

export const DEFAULT_CLAUDE_ARTICLE_MODEL = 'claude-opus-5-5';
/** Models whose policy declines can be rerun on another Claude model by the API itself. */
const SERVER_FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-sonnet-5-5']);

/** The part of the SDK this writer uses, so tests can supply a stand-in. */
export interface ClaudeMessages {
  stream(params: Record<string, unknown>): { finalMessage(): Promise<{ stop_reason: string | null; content: Array<{ type: string; text?: string }>; usage: { input_tokens: number; output_tokens: number } }> };
}

export interface ClaudeOptions { apiKey: string; model?: string; messages?: ClaudeMessages }

export function claudeWriter(options: ClaudeOptions): Writer {
  const model = options.model ?? DEFAULT_CLAUDE_ARTICLE_MODEL;
  const messages = options.messages ?? (new Anthropic({apiKey: options.apiKey, timeout: 300000, maxRetries: 2}).beta.messages as unknown as ClaudeMessages);
  return {
    provider: 'anthropic', model,
    async write(source: ArticleSource): Promise<ArticleDraft> {
      const fallback = SERVER_FALLBACK_MODELS.has(model);
      const message = await limitAware(() => messages.stream({
        model,
        max_tokens: 16000,
        system: ARTICLE_INSTRUCTIONS,
        messages: [{role: 'user', content: articleMaterial(source)}],
        output_config: {format: {type: 'json_schema', schema: ARTICLE_SCHEMA}},
        ...(fallback ? {betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default'} : {}),
      }).finalMessage());
      const usage = {inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens};
      // A declined request goes to a person, never to a retry loop.
      if (message.stop_reason === 'refusal') return {article: '', grounded: false, reason: 'refusal', usage};
      if (message.stop_reason === 'max_tokens') throw new Error('Claude stopped the article before it was complete.');
      const text = message.content.filter(block => block.type === 'text').map(block => block.text ?? '').join('');
      if (!text) throw new Error('Claude returned no article.');
      return {...parseDraftJson(text, 'Claude'), usage};
    },
  };
}

/** Rate limits, overload and a too-low credit balance pause the job instead of failing it. */
async function limitAware<T>(call: () => Promise<T>): Promise<T> {
  try { return await call(); }
  catch (error) {
    const status = (error as {status?: unknown}).status;
    const text = error instanceof Error ? error.message : '';
    if (status === 429) throw new ProviderLimitError('anthropic', 'rate_limit', 'Claude paused: rate limit reached.');
    if (status === 529 || status === 503) throw new ProviderLimitError('anthropic', 'overloaded', 'Claude paused: the service is overloaded.');
    if ((status === 400 || status === 402) && /credit balance|billing|quota/i.test(text)) throw new ProviderLimitError('anthropic', 'credit', 'Claude paused: the account has run out of credit.');
    throw error;
  }
}

registerWriter('anthropic', (env, model) => {
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) throw new EnrichmentConfigurationError('ANTHROPIC_API_KEY is required for Claude articles.');
  return claudeWriter({apiKey, model: model || undefined});
});
