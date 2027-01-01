import { BadRequestException } from '@nestjs/common';
import type { SqlClient } from '../database.js';

// Promote (M-058). Every number is admin-set under commercial_settings key 'promotion'
// (owner, M-050: "every number admin-configurable"). The GHS base impression price ships
// as a placeholder (basePriceApproved=false) and real checkout stays closed until an
// admin records the owner's approved price. Simulated staging checkout works regardless.

export type PromotionSettings = {
  enabled: boolean;
  currency: string;
  /** b, in micro units (millionths of one GHS). 15000 = GHS 0.015. */
  baseImpressionMicros: number;
  basePriceApproved: boolean;
  /** Total cost, in multiples of b, of an impression followed by a qualifying click. */
  clickMultiplier: number;
  /** Total cost, in multiples of b, of an impression followed by a qualifying enquiry. */
  enquiryMultiplier: number;
  minimumBudgetMinor: number;
  maximumBudgetMinor: number;
  deliveryDays: number;
  attributionHours: number;
  settleWithinHours: number;
  viewabilityPercent: number;
  viewabilityMs: number;
  extensionsAllowed: number;
  maxSponsoredSlots: number;
  /** Sponsored cards in the Feed's right-hand column on wide screens (owner, 14 Dec). 0 turns them off. */
  feedRailSlots: number;
  requireMeasuredAudience: boolean;
  minimumWeeklyViewers: number;
  /** Used when neither the network edge nor the searched place gives the viewer's country. '' for none. */
  fallbackCountry: string;
  countries: Record<string, string>;
};

export const DEFAULT_PROMOTION_SETTINGS: PromotionSettings = {
  enabled: true,
  currency: 'GHS',
  // Owner-approved 21 December 2026 (M-131): GHS 0.025 a view, GHS 25 per 1,000.
  baseImpressionMicros: 25000,
  basePriceApproved: true,
  clickMultiplier: 4,
  enquiryMultiplier: 6,
  minimumBudgetMinor: 1500,
  maximumBudgetMinor: 1000000,
  deliveryDays: 7,
  attributionHours: 24,
  settleWithinHours: 24,
  viewabilityPercent: 50,
  viewabilityMs: 1000,
  extensionsAllowed: 52,
  maxSponsoredSlots: 3,
  feedRailSlots: 2,
  requireMeasuredAudience: true,
  minimumWeeklyViewers: 20,
  fallbackCountry: 'GH',
  countries: { GH: 'Ghana', NG: 'Nigeria', KE: 'Kenya', ZA: 'South Africa', US: 'United States' },
};

function int(body: Record<string, unknown>, key: string, min: number, max: number): number {
  const value = body[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) throw new BadRequestException(`${key} must be a whole number from ${min} to ${max}.`);
  return value;
}
function bool(body: Record<string, unknown>, key: string): boolean {
  if (typeof body[key] !== 'boolean') throw new BadRequestException(`Say whether ${key} is on.`);
  return body[key] as boolean;
}

export function parsePromotionSettings(value: unknown): PromotionSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Promotion settings must be an object.');
  const body = value as Record<string, unknown>;
  const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : '';
  if (!/^[A-Z]{3}$/.test(currency)) throw new BadRequestException('Currency must be a three-letter code, for example GHS.');
  const countriesInput = body.countries;
  if (!countriesInput || typeof countriesInput !== 'object' || Array.isArray(countriesInput)) throw new BadRequestException('Countries must map a two-letter code to a name.');
  const countries: Record<string, string> = {};
  for (const [code, name] of Object.entries(countriesInput as Record<string, unknown>)) {
    if (!/^[A-Z]{2}$/.test(code)) throw new BadRequestException(`${code} is not a two-letter country code.`);
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 60 || /[<>]/.test(name)) throw new BadRequestException(`The name for ${code} must be plain text of 1–60 characters.`);
    countries[code] = name.trim();
  }
  if (!Object.keys(countries).length || Object.keys(countries).length > 60) throw new BadRequestException('List 1–60 countries.');
  const fallback = typeof body.fallbackCountry === 'string' ? body.fallbackCountry.trim().toUpperCase() : '';
  if (fallback && !countries[fallback]) throw new BadRequestException('The fallback country must be one of the listed countries, or empty.');
  const clickMultiplier = int(body, 'clickMultiplier', 1, 100);
  const enquiryMultiplier = int(body, 'enquiryMultiplier', 1, 100);
  if (enquiryMultiplier < clickMultiplier) throw new BadRequestException('An enquiry must cost at least as much as a click.');
  const minimumBudgetMinor = int(body, 'minimumBudgetMinor', 1, 100_000_000);
  const maximumBudgetMinor = int(body, 'maximumBudgetMinor', 1, 100_000_000);
  if (maximumBudgetMinor < minimumBudgetMinor) throw new BadRequestException('The maximum budget must be at least the minimum.');
  return {
    enabled: bool(body, 'enabled'),
    currency,
    baseImpressionMicros: int(body, 'baseImpressionMicros', 1, 100_000_000),
    basePriceApproved: bool(body, 'basePriceApproved'),
    clickMultiplier, enquiryMultiplier, minimumBudgetMinor, maximumBudgetMinor,
    deliveryDays: int(body, 'deliveryDays', 1, 60),
    attributionHours: int(body, 'attributionHours', 1, 168),
    settleWithinHours: int(body, 'settleWithinHours', 1, 168),
    viewabilityPercent: int(body, 'viewabilityPercent', 1, 100),
    viewabilityMs: int(body, 'viewabilityMs', 100, 10_000),
    extensionsAllowed: int(body, 'extensionsAllowed', 0, 104),
    maxSponsoredSlots: int(body, 'maxSponsoredSlots', 0, 3),
    // Settings saved before the Feed column existed have no value: they keep the default.
    feedRailSlots: body.feedRailSlots === undefined ? DEFAULT_PROMOTION_SETTINGS.feedRailSlots : int(body, 'feedRailSlots', 0, 2),
    requireMeasuredAudience: bool(body, 'requireMeasuredAudience'),
    minimumWeeklyViewers: int(body, 'minimumWeeklyViewers', 0, 10_000_000),
    fallbackCountry: fallback,
    countries,
  };
}

export async function loadPromotionSettings(client: Pick<SqlClient, 'query'>): Promise<{ settings: PromotionSettings; updated: { by: string | null; at: string } | null }> {
  const found = await client.query<{ value: unknown; updated_by: string | null; updated_at: Date | string }>("SELECT value,updated_by,updated_at FROM commercial_settings WHERE key='promotion'");
  const row = found.rows[0];
  if (!row) return { settings: DEFAULT_PROMOTION_SETTINGS, updated: null };
  let settings: PromotionSettings;
  try { settings = parsePromotionSettings({ ...DEFAULT_PROMOTION_SETTINGS, ...(typeof row.value === 'string' ? JSON.parse(row.value) : row.value as object) }); }
  catch { settings = DEFAULT_PROMOTION_SETTINGS; }
  return { settings, updated: row.updated_by === 'migration 0037' ? null : { by: row.updated_by, at: new Date(row.updated_at).toISOString() } };
}
