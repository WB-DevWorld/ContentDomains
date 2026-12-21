import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AdsSettings, Season } from './ads-settings.js';

// Matlao Ads pricing, capacity and tokens (M-132). Pure functions, integer only.
//
// A sponsor spot is sold by the day. Price of a guaranteed day =
//   forecast views × floor rate × season % × sell-through % × mode %
// where mode % is exclusivePercent for an exclusive booking, coSponsorPercent for each of
// several names on one band, and 100 for share of voice (which only buys its share of views).
// Best-effort bookings bid a rate per view at or above the floor; each view is charged the
// second price (just above the next bid, never below the floor, never above the own bid).

export type Mode = 'exclusive' | 'co' | 'sov';
export type Pricing = 'guaranteed' | 'best_effort';
export type Tab = 'everyone' | 'female' | 'male';

/** The highest season covering a day (YYYY-MM-DD). Seasons may wrap the year (12-20 to 01-05). */
export function seasonFor(day: string, seasons: Season[]): Season | null {
  const md = day.slice(5, 10);
  let best: Season | null = null;
  for (const season of seasons) {
    const inside = season.from <= season.to ? md >= season.from && md <= season.to : md >= season.from || md <= season.to;
    if (inside && (!best || season.percent > best.percent)) best = season;
  }
  return best;
}

export function modePercent(mode: Mode, settings: Pick<AdsSettings, 'exclusivePercent' | 'coSponsorPercent'>): number {
  return mode === 'exclusive' ? settings.exclusivePercent : mode === 'co' ? settings.coSponsorPercent : 100;
}

/** Rate per view in micro units, rounded up so a price never undercuts the admin's floor. */
export function dayRate(floorMicros: number, percents: number[]): number {
  let rate = BigInt(floorMicros);
  let divisor = 1n;
  for (const p of percents) { rate *= BigInt(p); divisor *= 100n; }
  return Number((rate + divisor - 1n) / divisor);
}

export type Booked = { mode: Mode; sharePercent: number; tab: Tab };
export type DayState = { exclusive: boolean; co: number; sovShare: number; soldPercent: number };

const tabsOverlap = (a: Tab, b: Tab) => a === 'everyone' || b === 'everyone' || a === b;

/** What is already sold of one day's slice, counting bookings whose audience tab overlaps. */
export function dayState(booked: Booked[], tab: Tab, maxSponsors: number): DayState {
  const overlapping = booked.filter((b) => tabsOverlap(b.tab, tab));
  const exclusive = overlapping.some((b) => b.mode === 'exclusive');
  const co = overlapping.filter((b) => b.mode === 'co').length;
  const sovShare = overlapping.filter((b) => b.mode === 'sov').reduce((sum, b) => sum + b.sharePercent, 0);
  const soldPercent = exclusive ? 100 : Math.min(100, Math.max(Math.round((co / maxSponsors) * 100), sovShare));
  return { exclusive, co, sovShare, soldPercent };
}

/** Why one more booking of this kind does not fit the day, or null when it does. */
export function capacityProblem(state: DayState, mode: Mode, sharePercent: number, maxSponsors: number): string | null {
  if (state.exclusive) return 'an exclusive sponsor already has it';
  if (mode === 'exclusive') return state.co || state.sovShare ? 'other sponsors already share it' : null;
  if (mode === 'co') {
    if (state.sovShare) return 'it is sold as share of voice that day';
    return state.co >= maxSponsors ? `it already has ${maxSponsors} sponsors` : null;
  }
  if (state.co) return 'it is sold to named co-sponsors that day';
  return state.sovShare + sharePercent > 100 ? `only ${100 - state.sovShare}% of its views are left` : null;
}

/**
 * Second-price charges for best-effort winners, highest bid first. A winner pays one micro
 * unit above the next bid (the first loser, or the next winner when nobody lost), never less
 * than the floor and never more than its own bid.
 */
export function secondPrices(bids: number[], room: number, floorMicros: number): number[] {
  const sorted = [...bids].sort((a, b) => b - a).filter((bid) => bid >= floorMicros);
  const winners = sorted.slice(0, room);
  return winners.map((bid, index) => {
    const next = sorted[index + 1];
    return Math.min(bid, Math.max(floorMicros, next === undefined ? floorMicros : next + 1));
  });
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Chosen days: real dates, from today on, sorted and without repeats. */
export function parseDays(value: unknown, today: string, minDays: number, maxDays: number): string[] {
  if (!Array.isArray(value)) throw new Error('Choose the days to sponsor.');
  const days = Array.from(new Set(value.map((item) => {
    if (typeof item !== 'string' || !DATE.test(item) || Number.isNaN(Date.parse(item + 'T00:00:00Z')) || new Date(item + 'T00:00:00Z').toISOString().slice(0, 10) !== item) throw new Error('Give each day as YYYY-MM-DD.');
    return item;
  }))).sort();
  if (days.length < minDays) throw new Error(`Choose at least ${minDays} ${minDays === 1 ? 'day' : 'days'}.`);
  if (days.length > maxDays) throw new Error(`Choose at most ${maxDays} days.`);
  if (days[0] < today) throw new Error('Days in the past cannot be booked.');
  if (Date.parse(days[days.length - 1]) - Date.parse(today) > 400 * 86_400_000) throw new Error('Book at most a year ahead.');
  return days;
}

/** Every day from start to end, both included, optionally only some weekdays (0 = Sunday). */
export function daysBetween(start: string, end: string, weekdays: number[] = []): string[] {
  const out: string[] = [];
  for (let at = Date.parse(start + 'T00:00:00Z'); at <= Date.parse(end + 'T00:00:00Z') && out.length <= 400; at += 86_400_000) {
    const day = new Date(at);
    if (!weekdays.length || weekdays.includes(day.getUTCDay())) out.push(day.toISOString().slice(0, 10));
  }
  return out;
}

// ---------- Sponsor view tokens ----------
// a1.<sponsorship>.<serve>.<issuedSeconds>.<viewer>.<chargeMicros>.<signature>: the price
// a view is charged is fixed when it is served and signed, so a beacon cannot change it.

export type SponsorToken = { sponsorshipId: string; serveId: string; issuedAt: number; viewer: string; chargeMicros: number };
const sign = (secret: string, body: string) => createHmac('sha256', secret).update('ads|' + body).digest('base64url');
export function issueSponsorToken(secret: string, token: SponsorToken): string {
  const body = ['a1', token.sponsorshipId, token.serveId, String(Math.floor(token.issuedAt / 1000)), token.viewer, String(token.chargeMicros)].join('.');
  return body + '.' + sign(secret, body);
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function readSponsorToken(secret: string, value: unknown): SponsorToken | null {
  if (typeof value !== 'string' || value.length > 320) return null;
  const parts = value.split('.');
  if (parts.length !== 7 || parts[0] !== 'a1' || !UUID.test(parts[1]) || !UUID.test(parts[2]) || !/^\d{1,12}$/.test(parts[3]) || !/^[A-Za-z0-9_-]{22}$/.test(parts[4]) || !/^\d{1,12}$/.test(parts[5])) return null;
  const body = parts.slice(0, 6).join('.');
  const expected = Buffer.from(sign(secret, body));
  const given = Buffer.from(parts[6]);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return { sponsorshipId: parts[1], serveId: parts[2], issuedAt: Number(parts[3]) * 1000, viewer: parts[4], chargeMicros: Number(parts[5]) };
}

/** The style categories interests are chosen from (posts.style_category, migration 0063). */
export const INTERESTS = ['Braids', 'Natural', 'Cuts', 'Locs', 'Silk press', 'Colour', 'Wigs', 'Hair care'] as const;
export const interestKey = (name: string) => name.toLowerCase().replace(/\s+/g, '-');

export function parseInterests(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error('Choose interests from the list.');
  const out = new Set<string>();
  for (const item of value) {
    const found = INTERESTS.find((name) => typeof item === 'string' && name.toLowerCase() === item.trim().toLowerCase());
    if (!found) throw new Error('Choose interests from the list.');
    out.add(found);
  }
  return Array.from(out);
}

export function parseHours(value: unknown): number[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((h) => typeof h !== 'number' || !Number.isInteger(h) || h < 0 || h > 23)) throw new Error('Hours are whole numbers from 0 to 23.');
  const hours = Array.from(new Set(value as number[])).sort((a, b) => a - b);
  return hours.length === 24 ? [] : hours;
}
