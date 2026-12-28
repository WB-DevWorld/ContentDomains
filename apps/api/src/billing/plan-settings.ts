import { BadRequestException } from '@nestjs/common';
import type { SqlClient } from '../database.js';

// Plans, prices, allowances and renewal rules (M-052). The owner approved the
// 8 December blueprint proposals on 12 December 2026 and asked for every number to be
// admin-configurable, so these are defaults: the live values are the 'plans' and
// 'billing' keys of commercial_settings, which admins edit in Admin > Plans.
// Featured-member numbers live under the 'featured' key, owned by that feature.

// Plan ids are fixed internal ids, not admin data. Admin > Plans changes only each plan's
// prices, summary and allowances: parsePlanSettings requires exactly these six keys and
// keeps no others, and the database pins the same ids (CHECK on accounts.plan in 0001,
// on subscriptions and invoices in 0035). The id is also the name members see. So the
// SQL capability lists that name plans (who may show services and their media, attach
// services to others' posts, and keep private narration or listing video: media.ts,
// content.service.ts, content.engagement.ts, content.policy.ts) safely hard-code them.
// Renaming or removing a plan needs a migration and an update of those lists together.
export const PLANS = ['Free', 'Basic', 'Plus', 'Pro', 'Max', 'Ultra'] as const;
export type Plan = (typeof PLANS)[number];
export const PAID_PLANS = PLANS.filter((plan) => plan !== 'Free') as Exclude<Plan, 'Free'>[];
export const INTERVALS = ['monthly', 'quarterly', 'annual'] as const;
export type Interval = (typeof INTERVALS)[number];
export const INTERVAL_MONTHS: Record<Interval, number> = { monthly: 1, quarterly: 3, annual: 12 };

/** Allowance keys, their labels and whether Matlao enforces them yet. */
export const ALLOWANCES = [
  { key: 'storageGb', label: 'Storage (GB)', enforced: true },
  { key: 'articleGenerations', label: 'Article generations per month', enforced: true },
  { key: 'narrationMinutes', label: 'Narration minutes per month', enforced: true },
  { key: 'videoPublications', label: 'Video publications per month', enforced: true },
  { key: 'activeProducts', label: 'Active products', enforced: true },
  { key: 'activeServices', label: 'Active services', enforced: true },
  { key: 'attachmentsOnOthers', label: 'Services attached to others’ posts', enforced: true },
  { key: 'organizationSeats', label: 'Organisation team seats', enforced: true },
  { key: 'bioCharacters', label: 'Biography characters', enforced: true },
] as const;
export type AllowanceKey = (typeof ALLOWANCES)[number]['key'];

export type PlanEntry = { prices: Record<Interval, number>; summary: string; allowances: Record<AllowanceKey, number> };
export type PaidPlan = Exclude<Plan, 'Free'>;
/**
 * Hand-set prices in other currencies (M-129), per paid plan and interval. Members whose
 * currency has a book and a rate (Admin › Countries) see these prices; the GHS amount
 * charged is the price times the rate, so every invoice and provider stays in GHS.
 */
export type LocalPrices = Record<string, Record<PaidPlan, Record<Interval, number>>>;
export type PlanSettings = { currency: 'GHS'; termsVersion: number; plans: Record<Plan, PlanEntry>; localPrices: LocalPrices };
export type BillingSettings = {
  /** Days relative to the due date: negative before, positive after. */
  reminderDays: number[];
  graceDays: number;
  cleanupDays: number;
  intervals: Record<Interval, boolean>;
  /** Admin switch for member checkout. The server's MATLAO_BILLING_MODE must also allow it. */
  checkoutEnabled: boolean;
};

const row = (values: number[]) => Object.fromEntries(PLANS.map((plan, index) => [plan, values[index]])) as Record<Plan, number>;
const table: Record<AllowanceKey, Record<Plan, number>> = {
  storageGb: row([1, 3, 8, 20, 50, 100]),
  articleGenerations: row([20, 40, 80, 160, 320, 600]),
  narrationMinutes: row([40, 80, 160, 320, 640, 1200]),
  videoPublications: row([10, 10, 10, 30, 80, 160]),
  activeProducts: row([20, 40, 80, 160, 500, 1000]),
  activeServices: row([3, 10, 25, 50, 150, 300]),
  attachmentsOnOthers: row([0, 0, 30, 100, 300, 1000]),
  organizationSeats: row([1, 2, 3, 5, 10, 20]),
  bioCharacters: row([0, 0, 3000, 3000, 5000, 5000]),
};
const prices = { monthly: row([0, 40, 80, 150, 300, 600]), quarterly: row([0, 108, 216, 405, 810, 1620]), annual: row([0, 384, 768, 1440, 2880, 5760]) };
const summaries: Record<Plan, string> = {
  Free: 'Build collections, list a few services and attach your own product or service. Follow 20 eligible accounts to receive new followers.',
  Basic: 'List more services and products than on Free, and keep collections private.',
  Plus: 'Attach your service to relevant work in a different locality.',
  Pro: 'Choose private narration, add listing video and control service attachments.',
  Max: 'Offer relevant services in the same locality and activate Featured members.',
  Ultra: 'Publish with 30 seconds of narration and feature a pair of new posts.',
};

/** Proposed US dollar prices (M-129, owner to confirm): tidy figures, not a straight conversion. */
const USD_PRICES: Record<PaidPlan, Record<Interval, number>> = {
  Basic: { monthly: 4, quarterly: 11, annual: 38 },
  Plus: { monthly: 7, quarterly: 19, annual: 67 },
  Pro: { monthly: 12, quarterly: 32, annual: 115 },
  Max: { monthly: 24, quarterly: 65, annual: 230 },
  Ultra: { monthly: 48, quarterly: 130, annual: 460 },
};

export const DEFAULT_PLAN_SETTINGS: PlanSettings = {
  currency: 'GHS',
  termsVersion: 1,
  localPrices: { USD: USD_PRICES },
  plans: Object.fromEntries(PLANS.map((plan) => [plan, {
    prices: { monthly: prices.monthly[plan], quarterly: prices.quarterly[plan], annual: prices.annual[plan] },
    summary: summaries[plan],
    allowances: Object.fromEntries(ALLOWANCES.map(({ key }) => [key, table[key][plan]])) as Record<AllowanceKey, number>,
  }])) as Record<Plan, PlanEntry>,
};
export const DEFAULT_BILLING_SETTINGS: BillingSettings = {
  reminderDays: [-7, -3, -1, 0, 2, 3, 5, 7],
  graceDays: 7,
  cleanupDays: 30,
  intervals: { monthly: true, quarterly: true, annual: true },
  checkoutEnabled: false,
};

export function isPlan(value: unknown): value is Plan { return typeof value === 'string' && (PLANS as readonly string[]).includes(value); }
export function isInterval(value: unknown): value is Interval { return typeof value === 'string' && (INTERVALS as readonly string[]).includes(value); }
export function planRank(plan: string) { return PLANS.indexOf(plan as Plan); }

function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException(`${label} must be an object.`);
  return value as Record<string, unknown>;
}
function whole(value: unknown, label: string, max: number, min = 0): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) throw new BadRequestException(`${label} must be a whole number from ${min} to ${max}.`);
  return value;
}
/** A tolerance, because 19.99 * 100 is 1998.9999999999998 (M-196). */
function money(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1_000_000 || Math.abs(Math.round(value * 100) - value * 100) > 1e-6) {
    throw new BadRequestException(`${label} must be an amount from 0 to 1,000,000 with at most two decimals.`);
  }
  return value;
}

/** Validates an admin's plan settings. Free stays free; paid prices rise with the plan. */
export function parsePlanSettings(value: unknown, current: PlanSettings): PlanSettings {
  const body = object(value, 'Plan settings');
  const input = object(body.plans, 'Plans');
  const plans = {} as Record<Plan, PlanEntry>;
  for (const plan of PLANS) {
    const entry = object(input[plan], plan);
    const priceInput = object(entry.prices, `${plan} prices`);
    const entryPrices = {} as Record<Interval, number>;
    for (const interval of INTERVALS) entryPrices[interval] = money(priceInput[interval], `${plan} ${interval} price`);
    if (plan === 'Free' && INTERVALS.some((interval) => entryPrices[interval] !== 0)) throw new BadRequestException('Free must cost GHS 0.');
    if (plan !== 'Free' && INTERVALS.some((interval) => entryPrices[interval] <= 0)) throw new BadRequestException(`${plan} needs a price above zero for every interval.`);
    const summary = typeof entry.summary === 'string' ? entry.summary.trim() : '';
    if (!summary || summary.length > 300 || /<\/?[a-z!][^>]*>/iu.test(summary)) throw new BadRequestException(`${plan} needs a plain-text summary of up to 300 characters.`);
    const allowanceInput = object(entry.allowances, `${plan} allowances`);
    const allowances = {} as Record<AllowanceKey, number>;
    for (const { key, label } of ALLOWANCES) allowances[key] = whole(allowanceInput[key], `${plan} ${label.toLowerCase()}`, 1_000_000);
    plans[plan] = { prices: entryPrices, summary, allowances };
  }
  for (const interval of INTERVALS) {
    for (let index = 2; index < PLANS.length; index++) {
      if (plans[PLANS[index]].prices[interval] <= plans[PLANS[index - 1]].prices[interval]) {
        throw new BadRequestException(`${PLANS[index]} must cost more than ${PLANS[index - 1]} (${interval}).`);
      }
    }
  }
  const localPrices = body.localPrices === undefined ? current.localPrices : parseLocalPrices(body.localPrices);
  const changed = JSON.stringify(plans) !== JSON.stringify(current.plans) || JSON.stringify(localPrices) !== JSON.stringify(current.localPrices);
  return { currency: 'GHS', termsVersion: current.termsVersion + (changed ? 1 : 0), plans, localPrices };
}

/** Prices in other currencies: every paid plan and interval, above zero, rising with the plan. */
export function parseLocalPrices(value: unknown): LocalPrices {
  const input = object(value, 'Prices in other currencies');
  if (Object.keys(input).length > 11) throw new BadRequestException('Set prices for at most 11 other currencies.');
  const books: LocalPrices = {};
  for (const [code, raw] of Object.entries(input)) {
    if (!/^[A-Z]{3}$/.test(code) || code === 'GHS') throw new BadRequestException(`${code} is not another currency's three-letter code.`);
    const book = object(raw, `${code} prices`);
    const parsed = {} as Record<PaidPlan, Record<Interval, number>>;
    for (const plan of PAID_PLANS) {
      const entry = object(book[plan], `${code} ${plan}`);
      parsed[plan] = {} as Record<Interval, number>;
      for (const interval of INTERVALS) {
        const amount = money(entry[interval], `${code} ${plan} ${interval} price`);
        if (amount <= 0) throw new BadRequestException(`${code} ${plan} needs a price above zero for every interval.`);
        parsed[plan][interval] = amount;
      }
    }
    for (const interval of INTERVALS) {
      for (let index = 1; index < PAID_PLANS.length; index++) {
        if (parsed[PAID_PLANS[index]][interval] <= parsed[PAID_PLANS[index - 1]][interval]) {
          throw new BadRequestException(`${code}: ${PAID_PLANS[index]} must cost more than ${PAID_PLANS[index - 1]} (${interval}).`);
        }
      }
    }
    books[code] = parsed;
  }
  return books;
}

export function parseBillingSettings(value: unknown): BillingSettings {
  const body = object(value, 'Billing settings');
  if (!Array.isArray(body.reminderDays) || body.reminderDays.length > 20) throw new BadRequestException('Reminder days must be a list of up to 20 numbers.');
  const graceDays = whole(body.graceDays, 'Grace days', 60);
  const cleanupDays = whole(body.cleanupDays, 'Cleanup days', 365, 1);
  if (cleanupDays <= graceDays) throw new BadRequestException('Cleanup must come after the grace period ends.');
  const reminderDays = Array.from(new Set(body.reminderDays.map((day) => {
    if (typeof day !== 'number' || !Number.isSafeInteger(day) || day < -60 || day > graceDays) throw new BadRequestException(`Each reminder day must be a whole number from -60 to ${graceDays} (the grace period).`);
    return day;
  }))).sort((a, b) => a - b);
  const intervalInput = object(body.intervals, 'Intervals');
  const intervals = {} as Record<Interval, boolean>;
  for (const interval of INTERVALS) {
    if (typeof intervalInput[interval] !== 'boolean') throw new BadRequestException(`Say whether ${interval} billing is offered.`);
    intervals[interval] = intervalInput[interval] as boolean;
  }
  if (!INTERVALS.some((interval) => intervals[interval])) throw new BadRequestException('Offer at least one billing interval.');
  if (typeof body.checkoutEnabled !== 'boolean') throw new BadRequestException('Say whether member checkout is on.');
  return { reminderDays, graceDays, cleanupDays, intervals, checkoutEnabled: body.checkoutEnabled };
}

type Stored = { key: string; value: unknown; updated_by: string | null; updated_at: Date | string };
export type LoadedSettings = { plans: PlanSettings; billing: BillingSettings; updated: Record<'plans' | 'billing', { by: string | null; at: string } | null> };

/** Reads the live settings, falling back to the defaults key by key. */
export async function loadSettings(client: Pick<SqlClient, 'query'>): Promise<LoadedSettings> {
  const rows = await client.query<Stored>("SELECT key,value,updated_by,updated_at FROM commercial_settings WHERE key IN ('plans','billing')");
  const find = (key: string) => rows.rows.find((r) => r.key === key);
  const parse = (value: unknown) => (typeof value === 'string' ? JSON.parse(value) : value);
  const plansRow = find('plans');
  const billingRow = find('billing');
  let plans = DEFAULT_PLAN_SETTINGS;
  let billing = DEFAULT_BILLING_SETTINGS;
  try { if (plansRow) { const v = parse(plansRow.value); plans = { ...parsePlanSettings(v, { ...DEFAULT_PLAN_SETTINGS, termsVersion: 0 }), termsVersion: Number(v.termsVersion) || 1 }; } } catch { plans = DEFAULT_PLAN_SETTINGS; }
  try { if (billingRow) billing = parseBillingSettings(parse(billingRow.value)); } catch { billing = DEFAULT_BILLING_SETTINGS; }
  const stamp = (r?: Stored) => (r ? { by: r.updated_by, at: new Date(r.updated_at).toISOString() } : null);
  return { plans, billing, updated: { plans: stamp(plansRow), billing: stamp(billingRow) } };
}

export function allowance(settings: PlanSettings, plan: string, key: AllowanceKey): number {
  return isPlan(plan) ? settings.plans[plan].allowances[key] : settings.plans.Free.allowances[key];
}
export function price(settings: PlanSettings, plan: Plan, interval: Interval): number {
  return settings.plans[plan].prices[interval];
}
