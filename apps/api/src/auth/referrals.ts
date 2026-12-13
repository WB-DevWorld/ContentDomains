import { BadRequestException, Controller, ForbiddenException, Get, HttpException, Injectable, Param, Req } from '@nestjs/common';
import type { Request } from 'express';
import { randomInt } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import { AuthService } from './auth.service.js';
import { INVITE, KEY, KEY_ALPHABET } from './signup-source.js';

/** Member referral links and the Admin › Invites report (M-090). Sign-up sources are recorded in signup-source.ts. */

async function requireAdmin(client: SqlClient, identityId: string) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}

const count = (value: unknown) => Number(value ?? 0);

@Injectable()
export class ReferralsService {
  constructor(private readonly db: DatabaseService) {}

  /** The account's personal link key, made the first time it is needed. Curated (managed) accounts have none. */
  async key(accountId: string): Promise<string | null> {
    const account = (await this.db.query<{ managed: boolean }>('SELECT managed FROM accounts WHERE id=$1', [accountId])).rows[0];
    if (!account || account.managed) return null;
    const have = (await this.db.query<{ key: string }>('SELECT key FROM referral_keys WHERE account_id=$1', [accountId])).rows[0];
    if (have) return have.key;
    for (let attempt = 0; attempt < 5; attempt++) {
      let key = '';
      for (let i = 0; i < 8; i++) key += KEY_ALPHABET[randomInt(KEY_ALPHABET.length)];
      await this.db.query('INSERT INTO referral_keys(account_id,key) VALUES($1,$2) ON CONFLICT DO NOTHING', [accountId, key]);
      const row = (await this.db.query<{ key: string }>('SELECT key FROM referral_keys WHERE account_id=$1', [accountId])).rows[0];
      if (row) return row.key;
    }
    throw new HttpException('Could not make your invite link. Try again.', 503);
  }

  /** How many people this account has brought in so far. */
  async brought(accountId: string): Promise<number> {
    return count((await this.db.query<{ n: number }>('SELECT count(*)::int AS n FROM signup_sources WHERE referrer_account_id=$1', [accountId])).rows[0]?.n);
  }

  /**
   * Public: the display name behind an invite code or member link, for the join page and its
   * link preview ("Ama invited you"). Only a name a guest could already see on a profile; deleted
   * and curated accounts, and spent or withdrawn codes, answer null.
   */
  async inviter(token: string): Promise<{ inviterName: string | null }> {
    const value = token.toUpperCase().replace(/[\s-]/g, '');
    let row: { display_name: string } | undefined;
    if (INVITE.test(value)) {
      row = (await this.db.query<{ display_name: string }>(
        `SELECT a.display_name FROM invite_codes c JOIN identities i ON i.id=c.inviter_identity_id JOIN accounts a ON a.id=i.account_id
         WHERE c.code=$1 AND c.used_at IS NULL AND c.revoked_at IS NULL AND NOT a.managed
           AND NOT EXISTS(SELECT 1 FROM account_deletions d WHERE d.account_id=a.id AND d.completed_at IS NOT NULL)
           AND NOT EXISTS(SELECT 1 FROM staff_roles r WHERE r.identity_id=i.id)`, [value])).rows[0];
    } else if (KEY.test(value)) {
      row = (await this.db.query<{ display_name: string }>(
        `SELECT a.display_name FROM referral_keys k JOIN accounts a ON a.id=k.account_id
         WHERE k.key=$1 AND NOT a.managed AND NOT EXISTS(SELECT 1 FROM account_deletions d WHERE d.account_id=a.id AND d.completed_at IS NOT NULL)`, [value])).rows[0];
    } else throw new BadRequestException('Unknown invite.');
    return { inviterName: row?.display_name ?? null };
  }

  /** Admin › Invites: where new members came from and who brought them. Counts only; nothing is paid. */
  async report(identityId: string, days: number) {
    return this.db.transaction(async (client) => {
      await requireAdmin(client, identityId);
      const since = `now() - make_interval(days => ${days})`;
      const via = (await client.query<{ via: string; n: number }>(
        `SELECT via, count(*)::int AS n FROM signup_sources WHERE created_at >= ${since} GROUP BY via`)).rows;
      const campaigns = (await client.query<{ utm_source: string; utm_medium: string | null; utm_campaign: string | null; n: number; active: number }>(
        `SELECT s.utm_source, s.utm_medium, s.utm_campaign, count(*)::int AS n,
                count(*) FILTER (WHERE EXISTS(SELECT 1 FROM posts p WHERE p.account_id=s.account_id AND p.status='published'))::int AS active
         FROM signup_sources s WHERE s.utm_source IS NOT NULL AND s.created_at >= ${since}
         GROUP BY 1,2,3 ORDER BY n DESC LIMIT 50`)).rows;
      const inviters = (await client.query<{ account_id: string; display_name: string; codes: number; used: number; brought: number; active: number; via_link: number }>(
        `WITH codes AS (
           SELECT i.account_id, count(*)::int AS codes, count(c.used_at)::int AS used
           FROM invite_codes c JOIN identities i ON i.id=c.inviter_identity_id GROUP BY i.account_id),
         brought AS (
           SELECT s.referrer_account_id AS account_id, count(*)::int AS brought,
                  count(*) FILTER (WHERE s.via='member_link')::int AS via_link,
                  count(*) FILTER (WHERE EXISTS(SELECT 1 FROM posts p WHERE p.account_id=s.account_id AND p.status='published'))::int AS active
           FROM signup_sources s WHERE s.referrer_account_id IS NOT NULL AND s.created_at >= ${since} GROUP BY 1)
         SELECT a.id AS account_id, a.display_name, coalesce(c.codes,0) AS codes, coalesce(c.used,0) AS used,
                coalesce(b.brought,0) AS brought, coalesce(b.active,0) AS active, coalesce(b.via_link,0) AS via_link
         FROM accounts a LEFT JOIN codes c ON c.account_id=a.id LEFT JOIN brought b ON b.account_id=a.id
         WHERE coalesce(c.codes,0) > 0 OR coalesce(b.brought,0) > 0
         ORDER BY coalesce(b.brought,0) DESC, coalesce(c.used,0) DESC, a.display_name LIMIT 100`)).rows;
      const recent = (await client.query<{ created_at: Date; display_name: string | null; via: string; referrer: string | null; utm_source: string | null; utm_campaign: string | null; landing_path: string | null }>(
        `SELECT s.created_at, a.display_name, s.via, r.display_name AS referrer, s.utm_source, s.utm_campaign, s.landing_path
         FROM signup_sources s LEFT JOIN accounts a ON a.id=s.account_id LEFT JOIN accounts r ON r.id=s.referrer_account_id
         WHERE s.created_at >= ${since} ORDER BY s.created_at DESC LIMIT 100`)).rows;
      const totals = { invite: 0, member_link: 0, campaign: 0, direct: 0 } as Record<string, number>;
      for (const row of via) totals[row.via] = count(row.n);
      return {
        days,
        totals: { invite: totals.invite, memberLink: totals.member_link, campaign: totals.campaign, direct: totals.direct },
        campaigns: campaigns.map((c) => ({ source: c.utm_source, medium: c.utm_medium, campaign: c.utm_campaign, joined: count(c.n), posted: count(c.active) })),
        inviters: inviters.map((r) => ({ accountId: r.account_id, displayName: r.display_name, codes: count(r.codes), codesUsed: count(r.used), brought: count(r.brought), viaLink: count(r.via_link), posted: count(r.active) })),
        recent: recent.map((r) => ({ createdAt: r.created_at, displayName: r.display_name ?? 'Deleted account', via: r.via, referrer: r.referrer, source: r.utm_source, campaign: r.utm_campaign, landingPath: r.landing_path })),
      };
    });
  }
}

@Controller()
export class ReferralsController {
  constructor(private readonly referrals: ReferralsService, private readonly auth: AuthService) {}

  @Get('invites/from/:token')
  from(@Param('token') token: string) {
    if (typeof token !== 'string' || token.length > 20) throw new BadRequestException('Unknown invite.');
    return this.referrals.inviter(token);
  }

  @Get('admin/referrals')
  async report(@Req() request: Request) {
    const raw = Number((request.query as Record<string, unknown>).days ?? 30);
    const days = [7, 30, 90, 365].includes(raw) ? raw : 30;
    return this.referrals.report((await this.auth.requireAccount(request)).identityId, days);
  }
}
