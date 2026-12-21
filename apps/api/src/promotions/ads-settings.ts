import { BadRequestException } from '@nestjs/common';
import type { SqlClient } from '../database.js';

// Matlao Ads (M-132). Every number is admin-set under commercial_settings key 'ads'
// (owner, M-050: "every number admin-configurable"); per-page floors and bidding are on the
// ad_spots rows. Prices are shown before payment and everything is prepaid.

export type Season = { name: string; from: string; to: string; percent: number };
export type AdsSettings = {
  enabled: boolean;
  /** An exclusive sponsorship costs this percent of the floor rate per view (doc: about 2x). */
  exclusivePercent: number;
  /** Each co-sponsor (several names on one band) pays this percent of the floor rate per view. */
  coSponsorPercent: number;
  /** A day already this percent sold costs sellThroughPercent of the rate. */
  sellThroughAtPercent: number;
  sellThroughPercent: number;
  /** Seasonal peaks: MM-DD to MM-DD (may wrap the year), percent of the rate. The highest match applies. */
  seasons: Season[];
  minDays: number;
  maxDays: number;
  /** Guaranteed runs that fall short are extended at most this many times (the no-refund, extend rule). */
  maxExtensions: number;
  /** A guaranteed run is complete once it delivered this percent of its forecast views. */
  deliveryShortfallPercent: number;
  defaultFrequencyCap: number;
  /** Reach estimates average the last this-many days of real traffic. */
  trafficDays: number;
  /** Native ads between Feed posts: one after every this-many posts, never first. 0 turns them off. */
  feedInlineEvery: number;
  feedInlineSlots: number;
  /** Native ads in Explore results and people lists: the first in second place, then every this-many items. */
  listEvery: number;
  peopleSlots: number;
};

export const DEFAULT_ADS_SETTINGS: AdsSettings = {
  enabled: true,
  exclusivePercent: 200,
  coSponsorPercent: 60,
  sellThroughAtPercent: 67,
  sellThroughPercent: 120,
  seasons: [
    { name: 'December festive season', from: '12-01', to: '12-31', percent: 130 },
    { name: 'Back to school (January)', from: '01-04', to: '01-15', percent: 110 },
    { name: 'Valentine’s week', from: '02-07', to: '02-14', percent: 120 },
    { name: 'Easter 2027', from: '03-22', to: '03-29', percent: 120 },
    { name: 'Back to school (September)', from: '09-01', to: '09-14', percent: 110 },
  ],
  minDays: 1,
  maxDays: 366,
  maxExtensions: 2,
  deliveryShortfallPercent: 90,
  defaultFrequencyCap: 3,
  trafficDays: 28,
  feedInlineEvery: 6,
  feedInlineSlots: 3,
  listEvery: 6,
  peopleSlots: 2,
};

function int(body: Record<string, unknown>, key: string, min: number, max: number): number {
  const value = body[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) throw new BadRequestException(`${key} must be a whole number from ${min} to ${max}.`);
  return value;
}

const MONTH_DAY = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

export function parseAdsSettings(value: unknown): AdsSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Ads settings must be an object.');
  const body = value as Record<string, unknown>;
  if (typeof body.enabled !== 'boolean') throw new BadRequestException('Say whether Matlao Ads are on.');
  if (!Array.isArray(body.seasons) || body.seasons.length > 30) throw new BadRequestException('List at most 30 seasons.');
  const seasons: Season[] = body.seasons.map((raw, index) => {
    const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const name = typeof s.name === 'string' ? s.name.trim() : '';
    if (!name || name.length > 60 || /[<>]/.test(name)) throw new BadRequestException(`Season ${index + 1} needs a plain name of 1–60 characters.`);
    if (typeof s.from !== 'string' || !MONTH_DAY.test(s.from) || typeof s.to !== 'string' || !MONTH_DAY.test(s.to)) throw new BadRequestException(`${name}: give the dates as MM-DD, for example 12-01.`);
    return { name, from: s.from, to: s.to, percent: int(s, 'percent', 50, 500) };
  });
  const minDays = int(body, 'minDays', 1, 366);
  const maxDays = int(body, 'maxDays', 1, 366);
  if (maxDays < minDays) throw new BadRequestException('The longest booking must be at least the shortest.');
  return {
    enabled: body.enabled,
    exclusivePercent: int(body, 'exclusivePercent', 100, 1000),
    coSponsorPercent: int(body, 'coSponsorPercent', 10, 100),
    sellThroughAtPercent: int(body, 'sellThroughAtPercent', 1, 100),
    sellThroughPercent: int(body, 'sellThroughPercent', 100, 500),
    seasons, minDays, maxDays,
    maxExtensions: int(body, 'maxExtensions', 0, 10),
    deliveryShortfallPercent: int(body, 'deliveryShortfallPercent', 50, 100),
    defaultFrequencyCap: int(body, 'defaultFrequencyCap', 1, 20),
    trafficDays: int(body, 'trafficDays', 7, 35),
    feedInlineEvery: int(body, 'feedInlineEvery', 0, 50),
    feedInlineSlots: int(body, 'feedInlineSlots', 0, 5),
    listEvery: int(body, 'listEvery', 3, 50),
    peopleSlots: int(body, 'peopleSlots', 0, 3),
  };
}

export async function loadAdsSettings(client: Pick<SqlClient, 'query'>): Promise<{ settings: AdsSettings; updated: { by: string | null; at: string } | null }> {
  const found = await client.query<{ value: unknown; updated_by: string | null; updated_at: Date | string }>("SELECT value,updated_by,updated_at FROM commercial_settings WHERE key='ads'");
  const row = found.rows[0];
  if (!row) return { settings: DEFAULT_ADS_SETTINGS, updated: null };
  let settings: AdsSettings;
  try { settings = parseAdsSettings({ ...DEFAULT_ADS_SETTINGS, ...(typeof row.value === 'string' ? JSON.parse(row.value) : row.value as object) }); }
  catch { settings = DEFAULT_ADS_SETTINGS; }
  return { settings, updated: row.updated_by === 'migration 0080' ? null : { by: row.updated_by, at: new Date(row.updated_at).toISOString() } };
}
