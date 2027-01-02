import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import type { DatabaseService, SqlClient } from '../database.js';
import { COUNTRY_CODES, countryName, isCountryCode, networkCountry } from '../countries/country-settings.js';

// What Matlao sells in which country (M-235, owner 1 January 2027: "All four free, sales in Ghana
// first"). Plans, promotions and ads each have their own switch for every country, in
// commercial_settings key 'sales_countries'. They are apart from the Shop's switch (M-218), from who
// may join (M-129) and from the countries a promotion can be shown in: opening a country in one of
// those opens no sale here. The switches for all of Matlao ("Let members buy plans" and the others)
// still apply on top: a country can close a sale, never open one that is closed everywhere.
//
// The server refuses the payment itself, so this is never only a hidden button. What was paid or
// started before a country closed is honoured: running promotions, paid plans and open payment pages.

type Reader = Pick<SqlClient, 'query'>;

export const SALES = ['plans', 'promotions', 'ads'] as const;
export type Sale = (typeof SALES)[number];
export type SalesCountries = {
  /** The countries each is sold in. A country that is not listed does not sell. */
  open: Record<Sale, string[]>;
  /** Whether each is sold to somebody whose country cannot be told at all. */
  unknown: Record<Sale, boolean>;
};
/** Who is buying. `seenIn` is the country of this request (seenFrom below). */
export type Buyer = { accountId?: string; identityId?: string; seenIn?: string | null };
export type NotSold = { sale: Sale; reason: string; /** How to put it right, where only the account's country is in the way; part of reason too. */ hint: string | null; country: { code: string; name: string } | null };

const each = <T>(make: (sale: Sale) => T) => Object.fromEntries(SALES.map((sale) => [sale, make(sale)])) as Record<Sale, T>;

/** Until an admin saves: Ghana only. An unknown country counts as Ghana, as prices do (currencyFor). */
export const DEFAULT_SALES_COUNTRIES: SalesCountries = { open: each(() => ['GH']), unknown: each(() => true) };
const NOTHING_SOLD: SalesCountries = { open: each(() => []), unknown: each(() => false) };

const LABEL: Record<Sale, string> = { plans: 'Plans', promotions: 'Promotions', ads: 'Sponsored pages' };
/** Countries whose English name takes "the" in a sentence. */
const WITH_THE = new Set(['AE', 'BS', 'CD', 'CF', 'CG', 'DO', 'FK', 'GB', 'GM', 'KM', 'KY', 'MH', 'MV', 'NL', 'PH', 'SB', 'TC', 'US', 'VG', 'VI']);
const placeName = (code: string) => (WITH_THE.has(code) ? 'the ' : '') + countryName(code);

export function parseSalesCountries(value: unknown): SalesCountries {
  const body = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as { open?: Record<string, unknown>; unknown?: Record<string, unknown> };
  const open = each((sale) => {
    const list = body.open?.[sale];
    if (!Array.isArray(list) || list.length > COUNTRY_CODES.length * 2 || !list.every(isCountryCode)) throw new BadRequestException(`${LABEL[sale]}: list the countries by their two-letter codes.`);
    return [...new Set(list as string[])].sort();
  });
  const unknown = each((sale) => {
    const sold = body.unknown?.[sale];
    if (typeof sold !== 'boolean') throw new BadRequestException(`${LABEL[sale]}: say whether they are sold where the country is not known.`);
    return sold;
  });
  return { open, unknown };
}

/** No row means the start: Ghana only. A row that cannot be read sells nothing until an admin saves again. */
function readSalesCountries(row: { value: unknown } | undefined): SalesCountries {
  if (!row) return DEFAULT_SALES_COUNTRIES;
  try { return parseSalesCountries(row.value); } catch { return NOTHING_SOLD; }
}

export async function loadSalesCountries(client: Reader): Promise<{ settings: SalesCountries; updatedAt: string | null }> {
  const row = (await client.query<{ value: unknown; updated_at: Date | string }>("SELECT value,updated_at FROM commercial_settings WHERE key='sales_countries'")).rows[0];
  return { settings: readSalesCountries(row), updatedAt: row ? new Date(row.updated_at).toISOString() : null };
}

/** The one rule: it is sold only if every country we know for this buyer sells it. */
export function soldIn(settings: SalesCountries, sale: Sale, countries: (string | null | undefined)[]): { sold: boolean; closedIn: string | null } {
  const known = countries.filter((code): code is string => Boolean(code));
  const closedIn = known.find((code) => !settings.open[sale].includes(code)) ?? null;
  return { sold: known.length ? closedIn === null : settings.unknown[sale], closedIn };
}

/**
 * The buyer's countries: where this request comes from, and the account's own. An account without a
 * country, such as an organisation, goes by the person acting for it. Both must sell, so neither a
 * changed setting nor a trip opens a sale. A country that sign-in only guessed from the network, once
 * (M-129), says no more than this request's own, so it counts only when the request has none: one
 * sign-in abroad or through a VPN must not stop somebody's payments for good.
 * Null for accounts Matlao runs itself (M-020).
 */
async function buyerCountries(client: Reader, buyer: Buyer): Promise<(string | null)[] | null> {
  if (!buyer.accountId) return [buyer.seenIn ?? null];
  const row = (await client.query<{ country: string | null; source: string | null; managed: boolean | null }>(
    `SELECT coalesce(a.country,own.country) AS country,CASE WHEN a.country IS NULL THEN own.country_source ELSE a.country_source END AS source,a.managed FROM accounts a
     LEFT JOIN identities i ON i.id=$2 LEFT JOIN accounts own ON own.id=i.account_id WHERE a.id=$1`, [buyer.accountId, buyer.identityId ?? null])).rows[0];
  if (row?.managed) return null;
  return buyer.seenIn && row?.source === 'network' ? [buyer.seenIn] : [buyer.seenIn ?? null, row?.country ?? null];
}

/** Everything that is not sold to this buyer, in one read of the setting. */
export async function notSoldTo(client: Reader, buyer: Buyer): Promise<Partial<Record<Sale, NotSold>>> {
  const countries = await buyerCountries(client, buyer);
  if (!countries) return {};
  const { settings } = await loadSalesCountries(client);
  const closed: Partial<Record<Sale, NotSold>> = {};
  for (const sale of SALES) {
    const { sold, closedIn } = soldIn(settings, sale, countries);
    if (sold) continue;
    // Closed only by what the account says: the person may live elsewhere, and can correct it.
    const hint = closedIn && buyer.accountId && closedIn !== buyer.seenIn
      ? `Your account says ${placeName(closedIn)}. If that’s wrong, change it in Account, under Country and currency.` : null;
    closed[sale] = { sale, hint, country: closedIn ? { code: closedIn, name: countryName(closedIn) } : null,
      reason: `${LABEL[sale]} aren’t sold ${closedIn ? `in ${placeName(closedIn)}` : 'where you are'} yet. Everything free works as usual.${hint ? ` ${hint}` : ''}` };
  }
  return closed;
}

export async function notSold(client: Reader, buyer: Buyer, sale: Sale): Promise<NotSold | null> {
  return (await notSoldTo(client, buyer))[sale] ?? null;
}

/** Refuses a new payment where this is not sold. Call it after answering a repeated request and before any money moves. */
export async function requireSold(client: Reader, buyer: Buyer, sale: Sale): Promise<void> {
  const closed = await notSold(client, buyer, sale);
  if (closed) throw new ForbiddenException({ message: `${closed.reason} Nothing was charged.`, error: 'not_sold_here' });
}

/** The signed-in account with the country this request comes from, for the checks above. */
export function seenFrom<T extends object>(account: T, request: Pick<Request, 'headers'>): T & { seenIn: string | null } {
  return { ...account, seenIn: networkCountry(request) };
}

/** Saves the switches. `updatedAt` is when the page's copy was saved, so nobody overwrites a change they have not seen. */
export async function saveSalesCountries(db: DatabaseService, account: { identityId: string; accountId: string }, value: unknown) {
  const next = parseSalesCountries(value);
  const loaded = (value as { updatedAt?: unknown }).updatedAt ?? null;
  return db.transaction(async (client) => {
    const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
    // One at a time, also for the very first save, when there is no row to lock.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('matlao:sales_countries'))");
    const row = (await client.query<{ value: unknown; updated_at: Date | string }>("SELECT value,updated_at FROM commercial_settings WHERE key='sales_countries'")).rows[0];
    if (loaded !== (row ? new Date(row.updated_at).toISOString() : null)) throw new ConflictException('Somebody else changed this since you opened the page. Reload it, then make your change again.');
    const saved = (await client.query<{ updated_at: Date | string }>(
      `INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('sales_countries',$1::jsonb,$2,clock_timestamp())
       ON CONFLICT (key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=excluded.updated_at RETURNING updated_at`,
      [JSON.stringify(next), account.identityId])).rows[0]!;
    await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
      [randomUUID(), account.identityId, account.accountId, 'admin.sales_countries', null, JSON.stringify({ before: row ? readSalesCountries(row) : null, after: next })]);
    return { settings: next, updatedAt: new Date(saved.updated_at).toISOString() };
  });
}
