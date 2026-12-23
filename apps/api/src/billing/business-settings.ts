import { BadRequestException } from '@nestjs/common';
import type { SqlClient } from '../database.js';

// Business ladder (M-131, owner 21 December 2026). Admin-set under commercial_settings key
// 'business' (M-050: every number admin-configurable).
// - promoteCreditMinor: monthly Promote credit per plan, in pesewas. It is not wallet money:
//   it pays for Promote only, is never cashed out and lapses at the end of each calendar month.
//   Only plans that are paid for (an active or grace subscription) receive it.
// - extraSeatMinor: monthly price of one extra team seat. Shown on the plans page; not charged
//   until extra seats are sold (the plan's own seats are enforced, M-146).

export const CREDIT_PLANS = ['Pro', 'Max', 'Ultra'] as const;
export type CreditPlan = (typeof CREDIT_PLANS)[number];

export type BusinessSettings = {
  currency: 'GHS';
  promoteCreditMinor: Record<CreditPlan, number>;
  extraSeatMinor: number;
};

export const DEFAULT_BUSINESS_SETTINGS: BusinessSettings = {
  currency: 'GHS',
  promoteCreditMinor: { Pro: 3000, Max: 10000, Ultra: 25000 },
  extraSeatMinor: 2000,
};

const MAX_MINOR = 10_000_000;

function minor(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > MAX_MINOR) {
    throw new BadRequestException(`${label} must be a whole number of pesewas from 0 to ${MAX_MINOR}.`);
  }
  return value;
}

export function parseBusinessSettings(value: unknown): BusinessSettings {
  const body = (value && typeof value === 'object' && !Array.isArray(value) ? value : null) as Record<string, unknown> | null;
  if (!body) throw new BadRequestException('Business settings must be an object.');
  const credit = (body.promoteCreditMinor && typeof body.promoteCreditMinor === 'object' ? body.promoteCreditMinor : null) as Record<string, unknown> | null;
  if (!credit) throw new BadRequestException('Give the monthly Promote credit for Pro, Max and Ultra.');
  const promoteCreditMinor = {} as Record<CreditPlan, number>;
  for (const plan of CREDIT_PLANS) promoteCreditMinor[plan] = minor(credit[plan], `${plan} Promote credit`);
  return { currency: 'GHS', promoteCreditMinor, extraSeatMinor: minor(body.extraSeatMinor, 'Extra seat price') };
}

export type LoadedBusinessSettings = { settings: BusinessSettings; updated: { by: string | null; at: string } | null };

/** Reads the live settings; a missing or unreadable row gives the defaults. */
export async function loadBusinessSettings(client: Pick<SqlClient, 'query'>): Promise<LoadedBusinessSettings> {
  const rows = await client.query<{ value: unknown; updated_by: string | null; updated_at: Date | string }>("SELECT value,updated_by,updated_at FROM commercial_settings WHERE key='business'");
  const row = rows.rows[0];
  if (!row) return { settings: DEFAULT_BUSINESS_SETTINGS, updated: null };
  try {
    const value = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
    return { settings: parseBusinessSettings(value), updated: { by: row.updated_by, at: new Date(row.updated_at).toISOString() } };
  } catch {
    return { settings: DEFAULT_BUSINESS_SETTINGS, updated: null };
  }
}

export function isCreditPlan(plan: string): plan is CreditPlan {
  return (CREDIT_PLANS as readonly string[]).includes(plan);
}
