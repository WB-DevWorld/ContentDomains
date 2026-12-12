import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import type { ActingAccount } from './content.service.js';

// App install (M-053, M-060). Admins switch each part of the install offer on or off and
// set the hide period; the app reports anonymous daily counts of install steps.

export type InstallSettings = { bar: boolean; moments: boolean; menu: boolean; phoneCode: boolean; hideDays: number };
export const DEFAULT_INSTALL_SETTINGS: InstallSettings = { bar: true, moments: true, menu: true, phoneCode: true, hideDays: 7 };
export const INSTALL_EVENTS = ['shown', 'tapped', 'accepted', 'declined', 'hidden', 'installed', 'launched', 'guide', 'phone_code'] as const;
export const INSTALL_ROUTES = ['prompt', 'ios-safari', 'ios-browser', 'in-app-android', 'in-app-ios', 'samsung', 'firefox-android', 'firefox-windows', 'mac-safari', 'browser-menu'] as const;
export const INSTALL_PLACES = ['bar', 'moment', 'menu', 'guide', 'app'] as const;

export function parseInstallSettings(value: unknown): InstallSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Send the install settings as an object.');
  const record = value as Record<string, unknown>;
  const out = { ...DEFAULT_INSTALL_SETTINGS };
  for (const key of ['bar', 'moments', 'menu', 'phoneCode'] as const) {
    if (record[key] === undefined) continue;
    if (typeof record[key] !== 'boolean') throw new BadRequestException(`${key} must be true or false.`);
    out[key] = record[key] as boolean;
  }
  if (record.hideDays !== undefined) {
    if (!Number.isInteger(record.hideDays) || (record.hideDays as number) < 1 || (record.hideDays as number) > 30) throw new BadRequestException('The hide period must be a whole number of days from 1 to 30.');
    out.hideDays = record.hideDays as number;
  }
  return out;
}

function stored(value: unknown): InstallSettings {
  try { return parseInstallSettings(value); } catch { return { ...DEFAULT_INSTALL_SETTINGS }; }
}

export function parseInstallEvent(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Send the install step as an object.');
  const { event, route, place } = value as Record<string, unknown>;
  if (!INSTALL_EVENTS.includes(event as never)) throw new BadRequestException('Unknown install step.');
  if (!INSTALL_ROUTES.includes(route as never)) throw new BadRequestException('Unknown browser route.');
  if (!INSTALL_PLACES.includes(place as never)) throw new BadRequestException('Unknown place.');
  return { event: event as string, route: route as string, place: place as string };
}

/** A small per-address budget so one browser cannot flood the tally. Kept in memory only. */
export class CountBudget {
  private readonly seen = new Map<string, { start: number; used: number }>();
  constructor(private readonly limit = 120, private readonly windowMs = 60 * 60 * 1000) {}
  allow(key: string, now = Date.now()) {
    const entry = this.seen.get(key);
    if (!entry || now - entry.start >= this.windowMs) {
      if (this.seen.size > 50_000) this.seen.clear();
      this.seen.set(key, { start: now, used: 1 });
      return true;
    }
    if (entry.used >= this.limit) return false;
    entry.used += 1;
    return true;
  }
}

@Injectable()
export class InstallService {
  private readonly budget = new CountBudget();
  constructor(private readonly db: DatabaseService) {}

  async settings(client: SqlClient = this.db): Promise<InstallSettings> {
    const row = (await client.query<{ value: unknown }>("SELECT value FROM commercial_settings WHERE key='install'")).rows[0];
    return stored(row?.value);
  }

  /** Counts one anonymous install step for today (UTC). Over budget, the step is dropped quietly. */
  async count(value: unknown, sourceKey: string) {
    const step = parseInstallEvent(value);
    if (!this.budget.allow(sourceKey)) return { counted: false };
    await this.db.query(
      `INSERT INTO install_counts(day,event,route,place,count) VALUES((now() AT TIME ZONE 'UTC')::date,$1,$2,$3,1)
       ON CONFLICT (day,event,route,place) DO UPDATE SET count=install_counts.count+1`,
      [step.event, step.route, step.place]);
    return { counted: true };
  }

  async overview(account: ActingAccount, daysValue: unknown) {
    const days = daysValue === undefined ? 28 : Number(daysValue);
    if (!Number.isInteger(days) || days < 1 || days > 365) throw new BadRequestException('Days must be a whole number from 1 to 365.');
    return this.db.transaction(async (client) => {
      await this.requireStaff(client, account);
      const rows = await client.query<{ event: string; route: string; place: string; count: string }>(
        `SELECT event,route,place,sum(count)::text AS count FROM install_counts
         WHERE day > (now() AT TIME ZONE 'UTC')::date - $1::int GROUP BY event,route,place ORDER BY event,route,place`, [days]);
      const weekly = await client.query<{ week: string; event: string; count: string }>(
        `SELECT to_char(date_trunc('week',day),'YYYY-MM-DD') AS week,event,sum(count)::text AS count FROM install_counts
         WHERE day > (now() AT TIME ZONE 'UTC')::date - $1::int GROUP BY 1,2 ORDER BY 1 DESC,2`, [days]);
      return {
        days,
        settings: await this.settings(client),
        totals: rows.rows.map(row => ({ event: row.event, route: row.route, place: row.place, count: Number(row.count) })),
        weekly: weekly.rows.map(row => ({ week: row.week, event: row.event, count: Number(row.count) })),
      };
    });
  }

  async updateSettings(account: ActingAccount, value: unknown) {
    const settings = parseInstallSettings(value);
    return this.db.transaction(async (client) => {
      const role = await client.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
      if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
      const before = await this.settings(client);
      await client.query(
        `INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('install',$1::jsonb,$2,now())
         ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=now()`,
        [JSON.stringify(settings), account.identityId]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'admin.install_settings', null, JSON.stringify({ before, after: settings })]);
      return { settings };
    });
  }

  private async requireStaff(client: SqlClient, account: ActingAccount) {
    const role = await client.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role IN ('admin','moderator')", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao review role is required.');
  }
}
