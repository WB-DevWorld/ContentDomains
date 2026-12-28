import { randomUUID } from 'node:crypto';
import type { SqlClient } from '../database.js';
import { loadCountrySettings, staleRates, type CountrySettings } from './country-settings.js';

// Daily exchange rates (M-214). Paystack Ghana charges only cedis, so a member who sees dollars
// pays the dollar price times the admin's rate (M-129). A rate typed once and forgotten would
// undercharge as the cedi moves. With "daily" on, the worker reads the day's rates once a day
// from ExchangeRate-API's open endpoint (free, no key, commercial use allowed with a link to
// them), adds the admin's margin and applies them; a move larger than the admin's limit waits
// for staff. Rates older than the admin's limit are never used (country-settings rateIsFresh).

export const RATE_SOURCE_URL = 'https://open.er-api.com/v6/latest/USD';
export const RATE_SOURCE_NAME = 'Rates By Exchange Rate API';
export const RATE_SOURCE_LINK = 'https://www.exchangerate-api.com';
const DAY = 86_400_000;
/** After a failed read, the worker tries again an hour later (the source limits callers). */
const RETRY = 3_600_000;

type Database = { query: SqlClient['query']; transaction<T>(work: (client: SqlClient) => Promise<T>): Promise<T> };

export type HeldRate = { code: string; from: number; to: number };
export type RateCheck = {
  checkedAt: string;
  /** When the source last updated its rates. */
  sourceUpdatedAt: string | null;
  /** Cedis for one unit, with the margin, for each listed currency the source has. */
  proposed: Record<string, number>;
  applied: string[];
  held: HeldRate[];
  automatic: boolean;
  error?: string;
  /** When the current run of failed reads began. */
  failingSince?: string | null;
};
/** Days without a working read before staff hear that the source is away. */
const SOURCE_AWAY_DAYS = 2;

/** A problem the watch tells staff about; its name is the sentence (alerts/watch.ts shows error.name). */
export class RateProblem extends Error {
  constructor(sentence: string) { super(sentence); this.name = sentence; }
}

/** Six decimals, as staff may type: small units such as the naira need them. */
const rounded = (value: number) => Math.round(value * 1_000_000) / 1_000_000;

/** Cedis for one unit of each listed non-GHS currency, from the source's USD table. */
export async function readRates(currencies: string[], request: typeof fetch = fetch): Promise<{ updatedAt: string | null; cedisPer: Record<string, number> }> {
  let response: Response;
  try {
    response = await request(RATE_SOURCE_URL, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
  } catch { throw new RateProblem('the rate source did not answer'); }
  if (!response.ok) throw new RateProblem(`the rate source answered ${response.status}`);
  const body = await response.json().catch(() => null) as { result?: unknown; base_code?: unknown; time_last_update_unix?: unknown; rates?: Record<string, unknown> } | null;
  const ghs = Number(body?.rates?.GHS);
  if (body?.result !== 'success' || body.base_code !== 'USD' || !Number.isFinite(ghs) || ghs <= 0) {
    throw new RateProblem('the rate source sent no cedi rate');
  }
  const cedisPer: Record<string, number> = {};
  for (const code of currencies) {
    if (code === 'GHS') continue;
    const perUsd = Number(body.rates?.[code]);
    if (Number.isFinite(perUsd) && perUsd > 0) cedisPer[code] = ghs / perUsd;
  }
  const at = Number(body.time_last_update_unix);
  return { updatedAt: Number.isFinite(at) && at > 0 ? new Date(at * 1000).toISOString() : null, cedisPer };
}

/** The rates to apply: margin added; a move beyond the hold limit waits for staff. */
export function proposeRates(settings: CountrySettings, cedisPer: Record<string, number>) {
  const proposed: Record<string, number> = {};
  const applied: string[] = [];
  const held: HeldRate[] = [];
  for (const [code, value] of Object.entries(cedisPer)) {
    const to = rounded(value * (1 + settings.rateMarginPercent / 100));
    if (!(to > 0)) continue;
    proposed[code] = to;
    const from = settings.rates[code];
    if (from && Math.abs(to / from - 1) * 100 > settings.rateHoldPercent) held.push({ code, from, to });
    else applied.push(code);
  }
  return { proposed, applied: applied.sort(), held };
}

export async function storedRateCheck(db: Pick<SqlClient, 'query'>): Promise<RateCheck | null> {
  const row = (await db.query<{ value: RateCheck }>("SELECT value FROM platform_settings WHERE key='exchange_rate_check'")).rows[0];
  return row?.value ?? null;
}

async function saveCheck(db: Pick<SqlClient, 'query'>, check: RateCheck, actor: string | null) {
  await db.query(`INSERT INTO platform_settings(key,value,version,updated_by,updated_at) VALUES('exchange_rate_check',$1::jsonb,1,$2,now())
    ON CONFLICT(key) DO UPDATE SET value=excluded.value,version=platform_settings.version+1,updated_by=excluded.updated_by,updated_at=now()`,
  [JSON.stringify(check), actor]);
}

/**
 * Reads the day's rates and, when daily updates are on, applies them. Without `force` it runs
 * only when daily updates are on and the last read is a day old (an hour after a failure).
 * Staff's "Check now" (force) with updates on manual only shows what the source says.
 */
export async function runRateCheck(db: Database, options: { force?: boolean; actor?: string | null; request?: typeof fetch; now?: Date } = {}): Promise<RateCheck | null> {
  const now = options.now ?? new Date();
  const settings = await loadCountrySettings(db);
  const automatic = settings.rateUpdates === 'daily';
  if (!options.force) {
    if (!automatic) return null;
    const last = await storedRateCheck(db);
    if (last && now.getTime() - Date.parse(last.checkedAt) < (last.error ? RETRY : DAY)) return null;
  }
  const foreign = settings.currencies.filter((code) => code !== 'GHS');
  if (!foreign.length) return null;
  let read: Awaited<ReturnType<typeof readRates>>;
  try { read = await readRates(foreign, options.request); }
  catch (error) {
    const previous = await storedRateCheck(db);
    const failingSince = previous?.error && previous.failingSince ? previous.failingSince : now.toISOString();
    await saveCheck(db, { checkedAt: now.toISOString(), sourceUpdatedAt: null, proposed: {}, applied: [], held: [], automatic, error: error instanceof Error ? error.message : 'Error', failingSince }, options.actor ?? null);
    throw error;
  }
  return db.transaction(async (client) => {
    await client.query("SELECT key FROM commercial_settings WHERE key='countries' FOR UPDATE");
    const current = await loadCountrySettings(client);
    const { proposed, applied, held } = proposeRates(current, read.cedisPer);
    const check: RateCheck = { checkedAt: now.toISOString(), sourceUpdatedAt: read.updatedAt, proposed, applied: current.rateUpdates === 'daily' ? applied : [], held, automatic: current.rateUpdates === 'daily' };
    if (check.applied.length) {
      const next: CountrySettings = { ...current, rates: { ...current.rates }, rateSetAt: { ...current.rateSetAt } };
      for (const code of check.applied) { next.rates[code] = proposed[code]!; next.rateSetAt[code] = now.toISOString(); }
      await client.query(
        `INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('countries',$1::jsonb,$2,now())
         ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=now()`,
        [JSON.stringify(next), options.actor ?? null]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,NULL,$3,NULL,$4::jsonb)',
        [randomUUID(), options.actor ?? null, 'admin.exchange_rates', JSON.stringify({ before: current.rates, after: next.rates, source: RATE_SOURCE_URL, held })]);
    }
    await saveCheck(client, check, options.actor ?? null);
    return check;
  });
}

/**
 * The worker's round: the daily read when due, then a word to staff (through the watch) when a
 * rate is too old to use or a move waits for them, because members then see cedi prices.
 */
export async function dailyRateCheck(db: Database, request?: typeof fetch, now = new Date()) {
  await runRateCheck(db, { request, now });
  const settings = await loadCountrySettings(db);
  const stale = staleRates(settings, now.getTime());
  if (stale.length) throw new RateProblem(`the ${stale.join(', ')} rate is older than ${settings.rateMaxAgeDays} days, so those members see cedi prices; set it in Admin › Countries`);
  const last = await storedRateCheck(db);
  if (!last || settings.rateUpdates !== 'daily') return;
  // A held move counts only while staff have not set that rate since.
  const waiting = last.automatic ? waitingRates(settings, last) : [];
  if (waiting.length) throw new RateProblem(`the ${waiting.map((item) => item.code).join(', ')} rate moved more than ${settings.rateHoldPercent}% and waits in Admin › Countries`);
  if (last.error && now.getTime() - Date.parse(last.failingSince ?? last.checkedAt) > SOURCE_AWAY_DAYS * DAY) {
    throw new RateProblem(`the daily rates could not be read for more than ${SOURCE_AWAY_DAYS} days (${last.error})`);
  }
}

/** Held moves that still wait: the rate is still the one the move was held from. */
export function waitingRates(settings: CountrySettings, check: RateCheck | null): HeldRate[] {
  if (!check) return [];
  return check.held.filter((item) => settings.rates[item.code] === item.from && Date.parse(settings.rateSetAt[item.code] ?? '') <= Date.parse(check.checkedAt));
}
