// Article writer settings chosen by a Matlao admin (M-019). The owner decided on
// 11 December 2026 that both Claude and ChatGPT are offered, that the operator or
// admin chooses, and that cost is shown where the choice is made.
//
// Prices are list prices in US dollars, checked on PRICES_CHECKED_ON against the
// providers' published pricing. They are estimates only: providers change prices,
// and the admin can correct any figure in settings. Real charges come from the
// provider's own bill.

export type WriterProvider = 'openai' | 'anthropic';
export const WRITER_PROVIDERS: WriterProvider[] = ['openai', 'anthropic'];

export interface ModelPrice { model: string; label: string; inputPerMillion: number; outputPerMillion: number }
export const PRICES_CHECKED_ON = '2026-12-11';

/** Models offered in settings, with list prices per million tokens. */
export const WRITER_CATALOGUE: Record<WriterProvider, { name: string; keyVariable: string; models: ModelPrice[] }> = {
  openai: {
    name: 'ChatGPT (OpenAI)', keyVariable: 'OPENAI_API_KEY',
    models: [
      { model: 'gpt-6.2-astra', label: 'GPT-6.2 Astra', inputPerMillion: 8, outputPerMillion: 40 },
      { model: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', inputPerMillion: 2, outputPerMillion: 10 },
      { model: 'gpt-6.1-terra', label: 'GPT-6.1 Terra', inputPerMillion: 1, outputPerMillion: 5 },
      { model: 'gpt-6-luna', label: 'GPT-6 Luna', inputPerMillion: 0.1, outputPerMillion: 0.5 },
    ],
  },
  anthropic: {
    name: 'Claude (Anthropic)', keyVariable: 'ANTHROPIC_API_KEY',
    models: [
      { model: 'claude-opus-5-5', label: 'Claude Opus 5.5', inputPerMillion: 4, outputPerMillion: 20 },
      { model: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', inputPerMillion: 2, outputPerMillion: 10 },
      { model: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', inputPerMillion: 0.1, outputPerMillion: 0.5 },
    ],
  },
};

/** Claude has no speech-to-text, so transcription uses OpenAI whichever writer is chosen. */
export const TRANSCRIPTION = { provider: 'openai', model: 'gpt-transcribe', label: 'GPT Transcribe', perMinute: 0.0045 };

/** Assumed size of one article job, used only for the estimate shown before any real runs. */
export const TYPICAL_ARTICLE = { audioMinutes: 2, inputTokens: 3000, outputTokens: 6000 };

export interface ArticleSettings {
  writer: WriterProvider;
  models: Record<WriterProvider, string>;
  /** Per-million-token prices the admin confirmed, keyed by model. */
  prices: Record<string, { inputPerMillion: number; outputPerMillion: number }>;
  transcriptionPerMinute: number;
}

export function defaultArticleSettings(): ArticleSettings {
  const prices: ArticleSettings['prices'] = {};
  for (const provider of WRITER_PROVIDERS) for (const entry of WRITER_CATALOGUE[provider].models) prices[entry.model] = { inputPerMillion: entry.inputPerMillion, outputPerMillion: entry.outputPerMillion };
  return { writer: 'openai', models: { openai: 'gpt-6.2-sol', anthropic: 'claude-opus-5-5' }, prices, transcriptionPerMinute: TRANSCRIPTION.perMinute };
}

export class ArticleSettingsError extends Error {}

function price(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 10000) throw new ArticleSettingsError(`${name} must be a price between 0 and 10,000 US dollars.`);
  return Math.round(value * 1e6) / 1e6;
}

/** Validates an admin's settings. Only catalogue models can be chosen. */
export function parseArticleSettings(value: unknown): ArticleSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ArticleSettingsError('Send the article settings as an object.');
  const input = value as Record<string, unknown>;
  const defaults = defaultArticleSettings();
  if (!WRITER_PROVIDERS.includes(input.writer as WriterProvider)) throw new ArticleSettingsError('Choose ChatGPT or Claude as the article writer.');
  const models = (input.models ?? {}) as Record<string, unknown>;
  const chosen = {} as Record<WriterProvider, string>;
  for (const provider of WRITER_PROVIDERS) {
    const model = models[provider] ?? defaults.models[provider];
    if (!WRITER_CATALOGUE[provider].models.some(entry => entry.model === model)) throw new ArticleSettingsError(`Choose a listed ${WRITER_CATALOGUE[provider].name} model.`);
    chosen[provider] = model as string;
  }
  const given = (input.prices ?? {}) as Record<string, { inputPerMillion?: unknown; outputPerMillion?: unknown } | undefined>;
  const prices: ArticleSettings['prices'] = {};
  for (const [model, fallback] of Object.entries(defaults.prices)) {
    const entry = given[model];
    prices[model] = entry ? { inputPerMillion: price(entry.inputPerMillion, `${model} input`), outputPerMillion: price(entry.outputPerMillion, `${model} output`) } : fallback;
  }
  const transcriptionPerMinute = input.transcriptionPerMinute === undefined ? defaults.transcriptionPerMinute : price(input.transcriptionPerMinute, 'Transcription');
  return { writer: input.writer as WriterProvider, models: chosen, prices, transcriptionPerMinute };
}

/** Stored settings, falling back to defaults for anything missing or no longer offered. */
export function storedArticleSettings(value: unknown): ArticleSettings {
  if (!value) return defaultArticleSettings();
  try { return parseArticleSettings(value); } catch { return defaultArticleSettings(); }
}

export interface ArticleUsage { audioSeconds: number; inputTokens: number; outputTokens: number }

export function articleCost(settings: ArticleSettings, model: string, usage: ArticleUsage): number {
  const rate = settings.prices[model] ?? { inputPerMillion: 0, outputPerMillion: 0 };
  const cost = usage.audioSeconds / 60 * settings.transcriptionPerMinute
    + usage.inputTokens / 1e6 * rate.inputPerMillion
    + usage.outputTokens / 1e6 * rate.outputPerMillion;
  return Math.round(cost * 1e6) / 1e6;
}

/** Estimated cost of one typical article for every offered model. */
export function articleEstimates(settings: ArticleSettings) {
  return WRITER_PROVIDERS.map(provider => ({
    provider,
    name: WRITER_CATALOGUE[provider].name,
    keyVariable: WRITER_CATALOGUE[provider].keyVariable,
    models: WRITER_CATALOGUE[provider].models.map(entry => ({
      model: entry.model, label: entry.label,
      listPrice: { inputPerMillion: entry.inputPerMillion, outputPerMillion: entry.outputPerMillion },
      price: settings.prices[entry.model],
      estimatePerArticle: articleCost(settings, entry.model, { audioSeconds: TYPICAL_ARTICLE.audioMinutes * 60, inputTokens: TYPICAL_ARTICLE.inputTokens, outputTokens: TYPICAL_ARTICLE.outputTokens }),
    })),
  }));
}
