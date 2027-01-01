// Switches, prices and a monthly budget for every AI feature that costs money (owner
// message, 11 December 2026, recorded as M-032). A Matlao admin can turn each feature
// off, correct its prices, check the providers' published prices with one click (or
// daily, automatically) and set a monthly spending limit. The operator's environment
// still decides whether a feature can run at all: these switches only narrow it.
import type { SqlClient } from '../database.js';
import { DEFAULT_IMAGE_MODEL, IMAGE_MODELS, IMAGE_PRICES } from './images.js';

export type AiFeature = 'articles' | 'rewrites' | 'images';
export const AI_FEATURES: AiFeature[] = ['articles', 'rewrites', 'images'];
export const AI_FEATURE_LABELS: Record<AiFeature, string> = {
  articles: 'Articles written automatically for new posts',
  rewrites: 'Staff rewrites and bulk article generation',
  images: 'Photos made with AI for curated accounts',
};

export interface ImagePrice { textInputPerMillion: number; imageOutputPerMillion: number }

export interface AiControls {
  features: Record<AiFeature, boolean>;
  imageModel: string;
  /** Per-million-token prices the admin confirmed, keyed by image model. */
  imagePrices: Record<string, ImagePrice>;
  /** Spending limit for one calendar month (UTC), in US dollars. Null means no limit. */
  monthlyBudgetUsd: number | null;
  /** Check the providers' published prices once a day and apply small changes. */
  autoUpdatePrices: boolean;
}

export function defaultAiControls(): AiControls {
  const imagePrices: Record<string, ImagePrice> = {};
  for (const model of IMAGE_MODELS) imagePrices[model] = { ...IMAGE_PRICES };
  return { features: { articles: true, rewrites: true, images: true }, imageModel: DEFAULT_IMAGE_MODEL, imagePrices, monthlyBudgetUsd: null, autoUpdatePrices: false };
}

export class AiControlsError extends Error {}

function amount(value: unknown, name: string, max = 10000): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) throw new AiControlsError(`${name} must be between 0 and ${max.toLocaleString('en-US')} US dollars.`);
  return Math.round(value * 1e6) / 1e6;
}

export function parseAiControls(value: unknown): AiControls {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new AiControlsError('Send the AI settings as an object.');
  const input = value as Record<string, unknown>;
  const defaults = defaultAiControls();
  const features = (input.features ?? {}) as Record<string, unknown>;
  const chosen = {} as Record<AiFeature, boolean>;
  for (const feature of AI_FEATURES) {
    const flag = features[feature] ?? defaults.features[feature];
    if (typeof flag !== 'boolean') throw new AiControlsError('Each AI feature is either on or off.');
    chosen[feature] = flag;
  }
  const imageModel = input.imageModel ?? defaults.imageModel;
  if (!(IMAGE_MODELS as readonly unknown[]).includes(imageModel)) throw new AiControlsError('Choose a listed image model.');
  const given = (input.imagePrices ?? {}) as Record<string, Partial<Record<keyof ImagePrice, unknown>> | undefined>;
  const imagePrices: Record<string, ImagePrice> = {};
  for (const [model, fallback] of Object.entries(defaults.imagePrices)) {
    const entry = given[model];
    imagePrices[model] = entry ? { textInputPerMillion: amount(entry.textInputPerMillion, `${model} text input`), imageOutputPerMillion: amount(entry.imageOutputPerMillion, `${model} image output`) } : fallback;
  }
  const budget = input.monthlyBudgetUsd === undefined || input.monthlyBudgetUsd === null ? null : amount(input.monthlyBudgetUsd, 'The monthly budget', 1_000_000);
  const auto = input.autoUpdatePrices ?? false;
  if (typeof auto !== 'boolean') throw new AiControlsError('Automatic price updates are either on or off.');
  return { features: chosen, imageModel: imageModel as string, imagePrices, monthlyBudgetUsd: budget, autoUpdatePrices: auto };
}

export function storedAiControls(value: unknown): AiControls {
  if (!value) return defaultAiControls();
  try { return parseAiControls(value); } catch { return defaultAiControls(); }
}

export function imageCostUsd(price: ImagePrice, inputTokens: number, outputTokens: number) {
  return Math.round((inputTokens * price.textInputPerMillion + outputTokens * price.imageOutputPerMillion)) / 1e6;
}

type Reader = Pick<SqlClient, 'query'>;

export async function loadAiControls(db: Reader): Promise<{ controls: AiControls; version: number; saved: boolean }> {
  const row = (await db.query<{ value: unknown; version: number }>("SELECT value,version FROM platform_settings WHERE key='ai_controls'")).rows[0];
  return { controls: storedAiControls(row?.value), version: row?.version ?? 0, saved: Boolean(row) };
}

/** Estimated AI spend since the start of this calendar month (UTC), by feature. */
export async function monthSpend(db: Reader) {
  const rows = await db.query<{ articles: string | null; rewrites: string | null; images: string | null }>(
    `SELECT (coalesce((SELECT sum(estimated_cost_usd) FROM article_runs WHERE transcribe_provider<>'none' AND created_at>=date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),0)
              -- Transcripts made in Studio, before there is a post (M-233).
              +coalesce((SELECT sum(estimated_cost_usd) FROM transcript_versions WHERE estimated_cost_usd IS NOT NULL AND created_at>=date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'),0))::text AS articles,
            (SELECT sum(estimated_cost_usd) FROM article_runs WHERE transcribe_provider='none' AND created_at>=date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')::text AS rewrites,
            (SELECT sum(generation_cost_usd) FROM media_assets WHERE generation_cost_usd IS NOT NULL AND updated_at>=date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')::text AS images`);
  const row = rows.rows[0];
  const byFeature = { articles: Number(row?.articles ?? 0), rewrites: Number(row?.rewrites ?? 0), images: Number(row?.images ?? 0) };
  return { byFeature, totalUsd: Math.round((byFeature.articles + byFeature.rewrites + byFeature.images) * 1e6) / 1e6 };
}

/**
 * Why a feature may not spend money now, or null when it may. Work that is refused
 * here waits and resumes by itself once the feature is on again, the budget is
 * raised or a new month starts.
 */
export async function aiBlock(db: Reader, feature: AiFeature): Promise<string | null> {
  const { controls } = await loadAiControls(db);
  if (!controls.features[feature]) return `${AI_FEATURE_LABELS[feature]} are turned off in admin AI settings.`;
  if (controls.monthlyBudgetUsd !== null) {
    const spend = await monthSpend(db);
    if (spend.totalUsd >= controls.monthlyBudgetUsd) return 'This month’s AI budget has been reached. Work resumes when an admin raises the budget or the new month starts.';
  }
  return null;
}
