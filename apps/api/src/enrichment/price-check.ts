// Reads the providers' published price pages so an admin can update prices with one
// click, or let Matlao apply small changes daily (M-032). Neither OpenAI nor Anthropic
// offers a pricing API, so this reads the plain-text (Markdown) versions of their
// public pricing pages. If a page changes shape, a price is simply reported as not
// found and the stored price stays; nothing is ever guessed.
import { IMAGE_MODELS } from './images.js';
import { TRANSCRIPTION, WRITER_CATALOGUE, type ArticleSettings } from './settings.js';
import type { AiControls } from './ai-controls.js';

export const PRICE_SOURCES = {
  openai: 'https://developers.openai.com/api/docs/pricing.md',
  anthropic: 'https://platform.claude.com/docs/en/about-claude/pricing.md',
} as const;
export type PriceProvider = keyof typeof PRICE_SOURCES;

/** Changes bigger than this factor are never applied automatically; an admin reviews them. */
export const AUTO_APPLY_FACTOR = 3;

export type PriceField = 'inputPerMillion' | 'outputPerMillion' | 'perMinute' | 'textInputPerMillion' | 'imageOutputPerMillion';
export interface PriceItem {
  key: string;
  kind: 'writer' | 'transcription' | 'image';
  provider: PriceProvider;
  model: string;
  label: string;
  current: Partial<Record<PriceField, number>>;
  published: Partial<Record<PriceField, number>> | null;
  changed: boolean;
}
export interface PriceCheck {
  checkedAt: string;
  sources: { provider: PriceProvider; url: string; ok: boolean; error?: string }[];
  items: PriceItem[];
}

/** Table rows of a Markdown page, as trimmed cells without formatting. */
export function markdownRows(text: string): string[][] {
  const rows: string[][] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line.startsWith('|') || /^\|[\s:|-]+\|?$/.test(line)) continue;
    const cells = line.replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell
      .replace(/<sup>.*?<\/sup>/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '').replace(/\s+/g, ' ').trim());
    rows.push(cells);
  }
  return rows;
}

/** The dollar amount in a cell such as "$4 / MTok", "$0.0045 per minute" or "$8.00". */
export function dollars(cell: string | undefined): number | null {
  const match = cell?.match(/\$\s*([0-9]+(?:\.[0-9]+)?)/);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) && value >= 0 && value <= 10000 ? value : null;
}

function plain(name: string) { return name.toLowerCase().replace(/\s+/g, ' ').trim(); }

/** OpenAI text model: the first row naming the model, which is the Standard tier. */
export function openAIModelPrice(rows: string[][], model: string) {
  for (const row of rows) {
    if (plain(row[0] ?? '') !== model) continue;
    const input = dollars(row[1]), output = dollars(row[2]);
    if (input !== null && output !== null) return { inputPerMillion: input, outputPerMillion: output };
  }
  return null;
}

/** OpenAI image model: the "Image" row's output price and the "Text" row's input price. */
export function openAIImagePrice(rows: string[][], model: string) {
  let text: number | null = null, image: number | null = null;
  for (const row of rows) {
    if (plain(row[0] ?? '') !== model) continue;
    const modality = plain(row[1] ?? '');
    if (modality === 'image' && image === null) image = dollars(row[3]);
    if (modality === 'text' && text === null) text = dollars(row[2]);
  }
  return text !== null && image !== null ? { textInputPerMillion: text, imageOutputPerMillion: image } : null;
}

/** OpenAI transcription: the "$… per minute" figure on the model's row. */
export function openAIPerMinute(rows: string[][], model: string) {
  for (const row of rows) {
    if (plain(row[0] ?? '') !== model) continue;
    const cell = row.find(value => /per minute/i.test(value));
    const value = dollars(cell);
    if (value !== null) return { perMinute: value };
  }
  return null;
}

/** Anthropic: the first row whose name is the model's label (a note in brackets may follow). */
export function anthropicModelPrice(rows: string[][], label: string) {
  const wanted = plain(label);
  for (const row of rows) {
    const name = plain(row[0] ?? '');
    if (name !== wanted && !name.startsWith(wanted + ' (')) continue;
    const input = dollars(row[1]), output = dollars(row[5]);
    if (input !== null && output !== null && row.length >= 6) return { inputPerMillion: input, outputPerMillion: output };
  }
  return null;
}

function same(a: Partial<Record<PriceField, number>>, b: Partial<Record<PriceField, number>> | null) {
  if (!b) return true;
  return Object.entries(b).every(([field, value]) => Math.abs((a[field as PriceField] ?? NaN) - value) < 1e-9);
}

/** Compare published prices with the stored ones. Pages are passed in, already fetched. */
export function comparePrices(pages: Partial<Record<PriceProvider, string>>, articles: ArticleSettings, controls: AiControls, checkedAt = new Date()): Omit<PriceCheck, 'sources'> {
  const rows = { openai: pages.openai ? markdownRows(pages.openai) : null, anthropic: pages.anthropic ? markdownRows(pages.anthropic) : null };
  const items: PriceItem[] = [];
  const add = (item: Omit<PriceItem, 'changed'>) => items.push({ ...item, changed: !same(item.current, item.published) });
  for (const entry of WRITER_CATALOGUE.openai.models) add({ key: 'writer:' + entry.model, kind: 'writer', provider: 'openai', model: entry.model, label: entry.label,
    current: { ...articles.prices[entry.model] }, published: rows.openai ? openAIModelPrice(rows.openai, entry.model) : null });
  for (const entry of WRITER_CATALOGUE.anthropic.models) add({ key: 'writer:' + entry.model, kind: 'writer', provider: 'anthropic', model: entry.model, label: entry.label,
    current: { ...articles.prices[entry.model] }, published: rows.anthropic ? anthropicModelPrice(rows.anthropic, entry.label) : null });
  add({ key: 'transcription', kind: 'transcription', provider: 'openai', model: TRANSCRIPTION.model, label: TRANSCRIPTION.label,
    current: { perMinute: articles.transcriptionPerMinute }, published: rows.openai ? openAIPerMinute(rows.openai, TRANSCRIPTION.model) : null });
  for (const model of IMAGE_MODELS) add({ key: 'image:' + model, kind: 'image', provider: 'openai', model, label: model,
    current: { ...controls.imagePrices[model] }, published: rows.openai ? openAIImagePrice(rows.openai, model) : null });
  return { checkedAt: checkedAt.toISOString(), items };
}

/** Fetch both pages, at most 3 MB each, and compare. A failed page is reported, not fatal. */
export async function checkPrices(articles: ArticleSettings, controls: AiControls, request: typeof fetch = fetch): Promise<PriceCheck> {
  const pages: Partial<Record<PriceProvider, string>> = {};
  const sources: PriceCheck['sources'] = [];
  for (const provider of Object.keys(PRICE_SOURCES) as PriceProvider[]) {
    const url = PRICE_SOURCES[provider];
    try {
      const response = await request(url, { headers: { accept: 'text/markdown, text/plain' }, signal: AbortSignal.timeout(20_000), redirect: 'follow' });
      if (!response.ok) throw new Error(`The page answered ${response.status}.`);
      const text = await response.text();
      if (text.length > 3_000_000) throw new Error('The page is unexpectedly large.');
      pages[provider] = text;
      sources.push({ provider, url, ok: true });
    } catch (error) {
      sources.push({ provider, url, ok: false, error: error instanceof Error && error.name === 'TimeoutError' ? 'The page did not answer in time.' : error instanceof Error ? error.message.slice(0, 200) : 'The page could not be read.' });
    }
  }
  return { ...comparePrices(pages, articles, controls), sources };
}

function withinFactor(current: Partial<Record<PriceField, number>>, published: Partial<Record<PriceField, number>>) {
  return Object.entries(published).every(([field, value]) => {
    const before = current[field as PriceField];
    if (before === undefined || before === 0 || value === 0) return before === value;
    const ratio = value / before;
    return ratio <= AUTO_APPLY_FACTOR && ratio >= 1 / AUTO_APPLY_FACTOR;
  });
}

/**
 * Apply found prices to copies of the settings. With `automatic`, changes bigger than
 * AUTO_APPLY_FACTOR are left for an admin to review. Returns what was applied.
 */
export function applyPrices(check: Pick<PriceCheck, 'items'>, articles: ArticleSettings, controls: AiControls, options: { automatic: boolean; keys?: string[] }) {
  const nextArticles: ArticleSettings = { ...articles, prices: { ...articles.prices } };
  const nextControls: AiControls = { ...controls, imagePrices: { ...controls.imagePrices } };
  const applied: string[] = [], held: string[] = [];
  for (const item of check.items) {
    if (!item.changed || !item.published) continue;
    if (options.keys && !options.keys.includes(item.key)) continue;
    if (options.automatic && !withinFactor(item.current, item.published)) { held.push(item.key); continue; }
    const published = item.published;
    if (item.kind === 'writer' && published.inputPerMillion !== undefined && published.outputPerMillion !== undefined)
      nextArticles.prices[item.model] = { inputPerMillion: published.inputPerMillion, outputPerMillion: published.outputPerMillion };
    else if (item.kind === 'transcription' && published.perMinute !== undefined) nextArticles.transcriptionPerMinute = published.perMinute;
    else if (item.kind === 'image' && published.textInputPerMillion !== undefined && published.imageOutputPerMillion !== undefined)
      nextControls.imagePrices[item.model] = { textInputPerMillion: published.textInputPerMillion, imageOutputPerMillion: published.imageOutputPerMillion };
    else continue;
    applied.push(item.key);
  }
  return { articles: nextArticles, controls: nextControls, applied, held };
}

/** A stored check compared again with the current settings, after prices may have changed. */
export function refreshCheck<T extends Pick<PriceCheck, 'items'>>(check: T, articles: ArticleSettings, controls: AiControls): T {
  const items = check.items.map(item => {
    const current: Partial<Record<PriceField, number>> = item.kind === 'writer' ? { ...articles.prices[item.model] }
      : item.kind === 'transcription' ? { perMinute: articles.transcriptionPerMinute } : { ...controls.imagePrices[item.model] };
    return { ...item, current, changed: !same(current, item.published) };
  });
  return { ...check, items };
}
