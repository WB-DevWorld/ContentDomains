import { BadRequestException, ForbiddenException, HttpException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';

// Per-account write limits (M-065). Each kind of write has fixed windows (minute, hour,
// UTC day). Accounts younger than `newAccountHours` get the stricter `newAccount`
// numbers; staff (any staff role, including account managers working as a curated
// account) are exempt. Admins change the numbers at /admin/limits/ (commercial_settings
// key 'limits'). Members never see the numbers: over a limit they get HTTP 429 with the
// fixed code 'rate_limited' and one calm message.

export const WRITE_ACTIONS = ['post', 'comment', 'report', 'enquiry', 'reply', 'follow', 'upload', 'offering', 'reaction',
  'place_request', 'collection', 'draft', 'review', 'push_device', 'checkout', 'attachment'] as const;
export type WriteAction = typeof WRITE_ACTIONS[number];
export const WRITE_PERIODS = ['minute', 'hour', 'day'] as const;
export type WritePeriod = typeof WRITE_PERIODS[number];
export type WindowLimits = Record<WritePeriod, number | null>;
export type LimitTable = Record<WriteAction, WindowLimits>;
export interface WriteLimitSettings {
  /** Accounts younger than this many hours use the newAccount numbers. 0 turns that off. */
  newAccountHours: number;
  /** Automatic AI articles per account and UTC day. Null means no daily cap. */
  aiArticlesPerDay: number | null;
  standard: LimitTable;
  newAccount: LimitTable;
}

export const RATE_LIMITED_MESSAGE = 'You’re doing that a lot. Please try again in a few minutes.';
/** Over a daily limit, minutes don't help: the count starts again at midnight UTC, which is midnight in Ghana. */
export const DAY_LIMITED_MESSAGE = 'You’ve reached the most you can do of this in one day. Please try again tomorrow.';
const MAX_LIMIT = 100_000;

const w = (minute: number | null, hour: number | null, day: number | null): WindowLimits => ({ minute, hour, day });
/**
 * Agent defaults (M-065), open to change by an admin. The first nine match migration 0043;
 * place_request, collection, draft, review and push_device came later (M-072) and fall back
 * to these numbers until an admin saves the limits page.
 */
export const DEFAULT_WRITE_LIMITS: WriteLimitSettings = {
  newAccountHours: 24,
  aiArticlesPerDay: 5,
  standard: {
    post: w(null, null, 20), comment: w(10, null, 200), report: w(null, null, 20), enquiry: w(null, null, 20),
    reply: w(10, null, 200), follow: w(null, 60, 300), upload: w(null, 60, 300), offering: w(null, null, 20), reaction: w(120, null, 2000),
    place_request: w(null, null, 10), collection: w(null, null, 50), draft: w(60, null, 3000), review: w(null, null, 20), push_device: w(null, 10, 20),
    // Plan and shop checkout each create a real WooCommerce order (billing, M-052/M-057).
    checkout: w(5, 30, 60),
    // Somebody else's service on one's post, or one's own on somebody else's: each tells a person (M-220).
    attachment: w(null, 10, 20),
  },
  newAccount: {
    post: w(null, null, 5), comment: w(5, null, 50), report: w(null, null, 10), enquiry: w(null, null, 5),
    reply: w(5, null, 50), follow: w(null, 30, 100), upload: w(null, 30, 100), offering: w(null, null, 3), reaction: w(60, null, 500),
    place_request: w(null, null, 3), collection: w(null, null, 10), draft: w(60, null, 1500), review: w(null, null, 5), push_device: w(null, 5, 10),
    checkout: w(3, 15, 30), attachment: w(null, 5, 5),
  },
};

export class RateLimitedException extends HttpException {
  constructor(period: WritePeriod = 'minute') { super({ error: 'rate_limited', message: period === 'day' ? DAY_LIMITED_MESSAGE : RATE_LIMITED_MESSAGE, ...(period === 'day' ? { period } : {}) }, 429); }
}

function limitValue(value: unknown, label: string): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > MAX_LIMIT) throw new BadRequestException(`${label} must be empty (no limit) or a whole number from 1 to ${MAX_LIMIT.toLocaleString('en-US')}.`);
  return value as number;
}

function parseTable(value: unknown, fallback: LimitTable, name: string): LimitTable {
  if (value === undefined) return structuredClone(fallback);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException(`Send the ${name} limits as an object.`);
  const record = value as Record<string, unknown>;
  const out = {} as LimitTable;
  for (const action of WRITE_ACTIONS) {
    const entry = record[action];
    if (entry === undefined) { out[action] = { ...fallback[action] }; continue; }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new BadRequestException(`Send the ${action} limits as an object.`);
    const windows = entry as Record<string, unknown>;
    out[action] = { minute: limitValue(windows.minute, `${action} per minute`), hour: limitValue(windows.hour, `${action} per hour`), day: limitValue(windows.day, `${action} per day`) };
  }
  return out;
}

export function parseWriteLimits(value: unknown): WriteLimitSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Send the limits as an object.');
  const record = value as Record<string, unknown>;
  const hours = record.newAccountHours ?? DEFAULT_WRITE_LIMITS.newAccountHours;
  if (!Number.isInteger(hours) || (hours as number) < 0 || (hours as number) > 720) throw new BadRequestException('The new-account period must be a whole number of hours from 0 to 720.');
  const ai = record.aiArticlesPerDay === undefined ? DEFAULT_WRITE_LIMITS.aiArticlesPerDay : limitValue(record.aiArticlesPerDay, 'AI articles per day');
  if (ai !== null && ai > 1000) throw new BadRequestException('AI articles per day must be empty (no limit) or a whole number from 1 to 1,000.');
  return {
    newAccountHours: hours as number,
    aiArticlesPerDay: ai,
    standard: parseTable(record.standard, DEFAULT_WRITE_LIMITS.standard, 'standard'),
    newAccount: parseTable(record.newAccount, DEFAULT_WRITE_LIMITS.newAccount, 'new-account'),
  };
}

export function storedWriteLimits(value: unknown): WriteLimitSettings {
  if (!value) return structuredClone(DEFAULT_WRITE_LIMITS);
  try { return parseWriteLimits(value); } catch { return structuredClone(DEFAULT_WRITE_LIMITS); }
}

/** A new account never gets a looser window than an established one. */
export function effectiveLimits(settings: WriteLimitSettings, action: WriteAction, isNew: boolean): WindowLimits {
  const standard = settings.standard[action];
  if (!isNew) return standard;
  const strict = settings.newAccount[action];
  const pick = (a: number | null, b: number | null) => a === null ? b : b === null ? a : Math.min(a, b);
  return { minute: pick(standard.minute, strict.minute), hour: pick(standard.hour, strict.hour), day: pick(standard.day, strict.day) };
}

const PERIOD_MS: Record<WritePeriod, number> = { minute: 60_000, hour: 3_600_000, day: 86_400_000 };
/** Fixed windows in UTC (Accra time). */
export function windowStart(period: WritePeriod, now: Date): Date {
  return new Date(Math.floor(now.getTime() / PERIOD_MS[period]) * PERIOD_MS[period]);
}

type Reader = Pick<SqlClient, 'query'>;

export async function loadWriteLimits(db: Reader): Promise<WriteLimitSettings> {
  const row = (await db.query<{ value: unknown }>("SELECT value FROM commercial_settings WHERE key='limits'")).rows[0];
  return storedWriteLimits(row?.value);
}

async function countHit(client: Reader, accountId: string, action: string, period: WritePeriod, now: Date): Promise<number> {
  const start = windowStart(period, now);
  const expires = new Date(start.getTime() + PERIOD_MS[period]);
  const result = await client.query<{ hits: number }>(
    `INSERT INTO write_limit_counts(account_id,action,period,window_start,hits,expires_at) VALUES($1,$2,$3,$4,1,$5)
     ON CONFLICT (account_id,action,period,window_start) DO UPDATE SET hits=write_limit_counts.hits+1 RETURNING hits`,
    [accountId, action, period, start.toISOString(), expires.toISOString()]);
  return Number(result.rows[0]?.hits ?? 0);
}

export interface WriteActor { identityId: string; accountId: string }

/**
 * Counts one write and refuses it with 429 when any window is over its limit. Call it
 * inside the write's own transaction, after idempotent retries have returned, so a
 * refused or failed write rolls its count back and a retry is never counted twice.
 */
export async function enforceWriteLimit(client: Reader, actor: WriteActor, action: WriteAction, now: Date = new Date()): Promise<void> {
  const facts = (await client.query<{ created_at: Date | string | null; staff: boolean; settings: unknown }>(
    `SELECT (SELECT created_at FROM accounts WHERE id=$1) AS created_at,
            EXISTS(SELECT 1 FROM staff_roles WHERE identity_id=$2) AS staff,
            (SELECT value FROM commercial_settings WHERE key='limits') AS settings`, [actor.accountId, actor.identityId])).rows[0];
  if (!facts || facts.staff) return;
  const settings = storedWriteLimits(facts.settings);
  const created = facts.created_at ? new Date(facts.created_at).getTime() : now.getTime();
  const isNew = settings.newAccountHours > 0 && now.getTime() - created < settings.newAccountHours * 3_600_000;
  const limits = effectiveLimits(settings, action, isNew);
  for (const period of WRITE_PERIODS) {
    const limit = limits[period];
    if (limit === null) continue;
    if (await countHit(client, actor.accountId, action, period, now) > limit) throw new RateLimitedException(period);
  }
}

/** Runs enforceWriteLimit in its own transaction, for writes that have none. */
export async function enforceWriteLimitAlone(db: Pick<DatabaseService, 'transaction'>, actor: WriteActor, action: WriteAction, now?: Date) {
  await db.transaction(client => enforceWriteLimit(client, actor, action, now));
}

/**
 * Reserves one automatic AI article for the account today (UTC). Returns false when
 * the account has used its daily cap; the write-article job then waits until the next
 * UTC day. Curated accounts and accounts with a staff identity are exempt.
 */
export async function reserveAiArticle(client: Reader, accountId: string, now: Date = new Date(), /** M-233: transcripts made in Studio have a count of their own, with the same cap. */ action: 'ai_article' | 'ai_transcript' = 'ai_article'): Promise<boolean> {
  const facts = (await client.query<{ exempt: boolean; settings: unknown }>(
    `SELECT (coalesce((SELECT managed FROM accounts WHERE id=$1),false)
             OR EXISTS(SELECT 1 FROM identities i JOIN staff_roles r ON r.identity_id=i.id WHERE i.account_id=$1)) AS exempt,
            (SELECT value FROM commercial_settings WHERE key='limits') AS settings`, [accountId])).rows[0];
  if (!facts || facts.exempt) return true;
  const cap = storedWriteLimits(facts.settings).aiArticlesPerDay;
  if (cap === null) return true;
  const start = windowStart('day', now);
  const result = await client.query<{ hits: number }>(
    `INSERT INTO write_limit_counts(account_id,action,period,window_start,hits,expires_at) VALUES($1,$5,'day',$2,1,$3)
     ON CONFLICT (account_id,action,period,window_start) DO UPDATE SET hits=write_limit_counts.hits+1
     WHERE write_limit_counts.hits < $4 RETURNING hits`,
    [accountId, start.toISOString(), new Date(start.getTime() + PERIOD_MS.day).toISOString(), cap, action]);
  return result.rows.length > 0 && Number(result.rows[0]!.hits) <= cap;
}

/** The start of the next UTC day, when a waiting AI article may be written. */
export function nextUtcDay(now: Date = new Date()): Date {
  return new Date(windowStart('day', now).getTime() + PERIOD_MS.day);
}

/** Deletes counts whose window has passed. The worker calls this once a minute. */
export async function pruneWriteLimits(db: Reader): Promise<number> {
  const result = await db.query(
    `DELETE FROM write_limit_counts WHERE (account_id,action,period,window_start) IN
     (SELECT account_id,action,period,window_start FROM write_limit_counts WHERE expires_at < now() LIMIT 5000)`);
  return result.rowCount ?? 0;
}

@Injectable()
export class WriteLimitsService {
  constructor(private readonly db: DatabaseService) {}

  async overview(account: WriteActor) {
    return this.db.transaction(async (client) => {
      const role = await client.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role IN ('admin','moderator')", [account.identityId]);
      if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao review role is required.');
      const busiest = await client.query<{ action: string; accounts: string }>(
        `SELECT action, count(DISTINCT account_id)::text AS accounts FROM write_limit_counts
         WHERE period='day' AND window_start=$1 GROUP BY action ORDER BY action`, [windowStart('day', new Date()).toISOString()]);
      return {
        settings: await loadWriteLimits(client),
        defaults: DEFAULT_WRITE_LIMITS,
        today: busiest.rows.map(row => ({ action: row.action, accounts: Number(row.accounts) })),
      };
    });
  }

  async updateSettings(account: WriteActor, value: unknown) {
    const settings = parseWriteLimits(value);
    return this.db.transaction(async (client) => {
      const role = await client.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
      if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
      const before = await loadWriteLimits(client);
      await client.query(
        `INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('limits',$1::jsonb,$2,now())
         ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=now()`,
        [JSON.stringify(settings), account.identityId]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'admin.limits_settings', null, JSON.stringify({ before, after: settings })]);
      return { settings };
    });
  }
}

/** Settings with every limit off, for fixtures and tests that write in bulk. */
export function unlimitedWrites(): WriteLimitSettings {
  const none = Object.fromEntries(WRITE_ACTIONS.map(action => [action, { minute: null, hour: null, day: null }])) as LimitTable;
  return { newAccountHours: 0, aiArticlesPerDay: null, standard: none, newAccount: structuredClone(none) };
}
