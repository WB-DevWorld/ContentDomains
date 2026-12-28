import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, HttpException, Injectable, Param, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { trustCloudflareClientIp } from '../content/client-address.js';
import { installSourceKey } from '../content/install.controller.js';
import { CountBudget } from '../content/install.service.js';
import { randomInt, randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import { AuthService } from './auth.service.js';
import { ReferralsService } from './referrals.js';
import { isInvitePeriod, type InvitePeriod } from './invite-period.js';
import { readWaitlistSettings, scheduleWaiting, validWaitlistSettings, waitlistDueSql, type WaitlistSettings } from './waitlist.js';

/** Invite codes and the waitlist for an invite-only opening (M-066). */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const WAITLIST_PER_HOUR = 500;
/** From one address: enough for a shop or a phone network that shares one, not for a script. */
export const WAITLIST_PER_ADDRESS = 60;
/** ama+one@ and ama+two@ reach the same mailbox, so they are one person on the list. */
const MAILBOX = (value: string) => `regexp_replace(lower(${value}),'\\+[^@]*@','@')`;

export function newInviteCode(): string {
  let code = '';
  for (let i = 0; i < 10; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

export function waitlistEmail(value: unknown): string {
  const email = typeof value === 'string' ? value.trim() : '';
  if (email.length < 3 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('Enter a valid email address.');
  return email;
}

async function requireAdmin(client: SqlClient, identityId: string) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}

export async function insertCode(client: SqlClient, inviter: string | null): Promise<{ id: string; code: string }> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = randomUUID();
    const code = newInviteCode();
    const made = await client.query('INSERT INTO invite_codes(id,code,inviter_identity_id) VALUES($1,$2,$3) ON CONFLICT(code) DO NOTHING RETURNING id', [id, code, inviter]);
    if (made.rows.length) return { id, code };
  }
  throw new HttpException('Could not make an invite code. Try again.', 503);
}

@Injectable()
export class InvitesService {
  constructor(private readonly db: DatabaseService) {}

  /**
   * A member's own codes (M-066, M-090, M-106). Each period (day, week or month, set by an admin)
   * a member gets up to the allowance in new codes, but never holds more unused codes than the
   * allowance: unused codes stay valid and count towards it, so they do not pile up. The list
   * shows every unused code plus the period's used and withdrawn ones. Periods are UTC.
   */
  async mine(identityId: string, settings: { inviteOnly: boolean; invitesPerMember: number; period?: InvitePeriod }) {
    const period = settings.period ?? 'month';
    if (!settings.inviteOnly) return { inviteOnly: false, codes: [], perMonth: settings.invitesPerMember, period, nextInvitesAt: null };
    return this.db.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', ['invites\n' + identityId]);
      const start = "date_trunc($2, now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'";
      const counts = (await client.query<{ made: number; unused: number }>(
        `SELECT count(*) FILTER (WHERE created_at >= ${start})::int AS made,
                count(*) FILTER (WHERE used_at IS NULL AND revoked_at IS NULL)::int AS unused
           FROM invite_codes WHERE inviter_identity_id=$1`, [identityId, period])).rows[0]!;
      // An account Matlao deactivated brings in nobody new while the decision stands (M-193).
      const held = (await client.query("SELECT 1 FROM identities i JOIN accounts a ON a.id=i.account_id WHERE i.id=$1 AND a.deactivated_by='moderation'", [identityId])).rows.length > 0;
      const add = held ? 0 : Math.max(0, Math.min(settings.invitesPerMember - counts.made, settings.invitesPerMember - counts.unused));
      for (let i = 0; i < add; i++) await insertCode(client, identityId);
      const codes = (await client.query<{ code: string; used_at: Date | null; revoked_at: Date | null }>(
        `SELECT code,used_at,revoked_at FROM invite_codes WHERE inviter_identity_id=$1
           AND ((used_at IS NULL AND revoked_at IS NULL) OR created_at >= ${start})
         ORDER BY created_at,code`, [identityId, period])).rows;
      const next = (await client.query<{ at: Date }>(`SELECT (date_trunc($1, now() AT TIME ZONE 'UTC') + ('1 ' || $1)::interval) AT TIME ZONE 'UTC' AS at`, [period])).rows[0]!.at;
      return {
        inviteOnly: true, perMonth: settings.invitesPerMember, period, nextInvitesAt: new Date(next).toISOString(),
        codes: codes.map((c) => ({ code: c.code, status: c.revoked_at ? 'revoked' : c.used_at ? 'used' : 'available' })),
      };
    });
  }

  /** Admin › Invites settings (M-090): what is in force and where each value comes from. */
  async settings(identityId: string, current: { inviteOnly: boolean; invitesPerMember: number; period?: InvitePeriod; fromAdmin: { inviteOnly: boolean; perMonth: boolean } }) {
    return this.db.transaction(async (client) => {
      await requireAdmin(client, identityId);
      const row = (await client.query<{ updated_at: Date }>("SELECT updated_at FROM commercial_settings WHERE key='invites'")).rows[0];
      const waitlist = await readWaitlistSettings(client);
      const mailer = (await client.query<{ value: { ready?: boolean; reportedAt?: string } }>("SELECT value FROM platform_settings WHERE key='mailer'")).rows[0]?.value ?? null;
      return {
        inviteOnly: current.inviteOnly, perMonth: current.invitesPerMember, period: current.period ?? 'month', fromAdmin: current.fromAdmin, updatedAt: row?.updated_at ?? null,
        waitlist, mailReady: mailer?.ready === true, mailCheckedAt: mailer?.reportedAt ?? null,
      };
    });
  }

  /** Saves the sign-up switch and monthly allowance. Takes effect at once; existing members are never affected. */
  async saveSettings(account: { identityId: string; accountId: string }, value: unknown) {
    const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    if (typeof body.inviteOnly !== 'boolean') throw new BadRequestException('Choose whether new people need an invite.');
    const perMonth = body.perMonth;
    if (typeof perMonth !== 'number' || !Number.isInteger(perMonth) || perMonth < 0 || perMonth > 50) throw new BadRequestException('Invites per member must be a whole number from 0 to 50.');
    if (body.period !== undefined && !isInvitePeriod(body.period)) throw new BadRequestException('Choose day, week, month or year.');
    const next = { inviteOnly: body.inviteOnly, perMonth, period: (body.period ?? 'month') as InvitePeriod };
    const waitlist: WaitlistSettings | null = body.waitlist === undefined ? null : validWaitlistSettings(body.waitlist);
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account.identityId);
      if (waitlist) {
        const was = await readWaitlistSettings(client);
        await client.query(
          `INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('waitlist',$1::jsonb,$2,now())
           ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=now()`,
          [JSON.stringify(waitlist), account.identityId]);
        // Turning automatic invites on schedules everyone still waiting, each at their own random time.
        if (waitlist.autoInvite) await scheduleWaiting(client, waitlist);
        if (JSON.stringify(was) !== JSON.stringify(waitlist)) await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
          [randomUUID(), account.identityId, account.accountId, 'admin.waitlist_settings', null, JSON.stringify({ before: was, after: waitlist })]);
      }
      const before = (await client.query<{ value: unknown }>("SELECT value FROM commercial_settings WHERE key='invites' FOR UPDATE")).rows[0]?.value ?? null;
      await client.query(
        `INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('invites',$1::jsonb,$2,now())
         ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=now()`,
        [JSON.stringify(next), account.identityId]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'admin.invite_settings', null, JSON.stringify({ before, after: next })]);
      return waitlist ? { ...next, waitlist } : next;
    });
  }

  /** Public. Always the same answer, so it never reveals who is already listed. */
  async joinWaitlist(value: unknown) {
    const email = waitlistEmail((value as { email?: unknown } | null)?.email);
    const recent = (await this.db.query<{ count: number }>("SELECT count(*)::int AS count FROM waitlist_entries WHERE created_at > now()-interval '1 hour'")).rows[0]!.count;
    if (recent >= WAITLIST_PER_HOUR) throw new HttpException('The waitlist is busy. Try again later.', 429);
    const settings = await readWaitlistSettings(this.db);
    // M-104: when automatic invites are on, each person gets their own random time in the admin's range.
    await this.db.query(`INSERT INTO waitlist_entries(id,email,invite_due_at) SELECT $1,$2,${settings.autoInvite ? waitlistDueSql('$3', '$4') : 'NULL'}
      WHERE NOT EXISTS (SELECT 1 FROM waitlist_entries WHERE ${MAILBOX('email')}=${MAILBOX('$2')}) ON CONFLICT DO NOTHING`,
      settings.autoInvite ? [randomUUID(), email, settings.minHours, settings.maxHours] : [randomUUID(), email]);
    return { listed: true };
  }

  async waitlist(identityId: string) {
    return this.db.transaction(async (client) => {
      await requireAdmin(client, identityId);
      const rows = (await client.query<{ id: string; email: string; created_at: Date; code: string | null; used_at: Date | null; invite_due_at: Date | null; invite_sent_at: Date | null; last_error: string | null }>(
        `SELECT w.id,w.email,w.created_at,c.code,c.used_at,w.invite_due_at,w.invite_sent_at,w.last_error FROM waitlist_entries w
           LEFT JOIN invite_codes c ON c.id=w.invite_code_id ORDER BY w.created_at DESC LIMIT 500`)).rows;
      return { entries: rows.map((r) => ({ id: r.id, email: r.email, createdAt: r.created_at, code: r.code, joined: !!r.used_at, dueAt: r.invite_due_at, sentAt: r.invite_sent_at, issue: r.last_error })) };
    });
  }

  /** An admin makes a code for one waitlist entry; they send it themselves. */
  async inviteFromWaitlist(identityId: string, entryId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(entryId)) throw new BadRequestException('Unknown waitlist entry.');
    return this.db.transaction(async (client) => {
      await requireAdmin(client, identityId);
      const entry = (await client.query<{ invite_code_id: string | null }>('SELECT invite_code_id FROM waitlist_entries WHERE id=$1 FOR UPDATE', [entryId])).rows[0];
      if (!entry) throw new BadRequestException('Unknown waitlist entry.');
      if (entry.invite_code_id) {
        const code = (await client.query<{ code: string }>('SELECT code FROM invite_codes WHERE id=$1', [entry.invite_code_id])).rows[0]!.code;
        return { code };
      }
      const made = await insertCode(client, identityId);
      await client.query('UPDATE waitlist_entries SET invite_code_id=$2 WHERE id=$1', [entryId, made.id]);
      await client.query('INSERT INTO audit_events(actor_id,action,resource_id) VALUES($1,$2,$3)', [identityId, 'waitlist.invited', entryId]);
      return { code: made.code };
    });
  }

  /** Moves one person's emailed invite to now; the worker sends it within a minute (M-104). */
  async sendNow(account: { identityId: string; accountId: string }, entryId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(entryId)) throw new BadRequestException('Unknown waitlist entry.');
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account.identityId);
      const moved = await client.query<{ invite_due_at: Date }>(
        'UPDATE waitlist_entries SET invite_due_at=now(), send_attempts=0, last_error=NULL WHERE id=$1 AND invite_sent_at IS NULL RETURNING invite_due_at', [entryId]);
      if (!moved.rows[0]) throw new BadRequestException('This person was already sent an invite, or is not on the waitlist.');
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id) VALUES($1,$2,$3,$4,$5)',
        [randomUUID(), account.identityId, account.accountId, 'waitlist.send_now', entryId]);
      return { dueAt: moved.rows[0].invite_due_at };
    });
  }
}

@Controller()
export class InvitesController {
  private readonly waitlistBudget = new CountBudget(WAITLIST_PER_ADDRESS);
  constructor(private readonly invites: InvitesService, private readonly auth: AuthService, private readonly referrals: ReferralsService) {}

  /**
   * The member's invites (M-066) plus their personal link key and how many people they have
   * brought in (M-090). While invite-only, the codes are what lets someone join; the key only
   * tags shared links so a new member's source is known.
   */
  @Get('invites')
  async mine(@Req() request: Request) {
    const account = await this.auth.requireAccount(request);
    const [invites, referralKey, brought] = await Promise.all([
      this.auth.currentSignupSettings().then((settings) => this.invites.mine(account.identityId, settings)),
      this.referrals.key(account.accountId),
      this.referrals.brought(account.accountId),
    ]);
    return { ...invites, referralKey, brought };
  }

  /** M-129: the answer for the visitor's own country, when the network gives one. */
  @Get('signup-mode')
  async mode(@Req() request: Request) {
    const { rule } = await this.auth.signupRuleFor(request);
    return { inviteOnly: rule !== 'open', closed: rule === 'closed' };
  }

  @Get('admin/invite-settings')
  async adminSettings(@Req() request: Request) {
    const account = await this.auth.requireAccount(request);
    return this.invites.settings(account.identityId, await this.auth.currentSignupSettings());
  }

  /** Changing who can sign up needs a recent password check, like Admin › Limits. */
  @Put('admin/invite-settings')
  async saveSettings(@Req() request: Request, @Body() body: unknown) {
    return this.invites.saveSettings(await this.auth.assertRecentPassword(request), body);
  }

  @Post('waitlist')
  @HttpCode(202)
  async join(@Req() request: Request, @Body() body: unknown) {
    await this.auth.spendSignInBudget(request, 'Too many tries. Please wait a minute and try again.', 'waitlist');
    if (trustCloudflareClientIp() && !this.waitlistBudget.allow(installSourceKey(request))) throw new HttpException('Too many people joined from this connection. Please try again in an hour.', 429);
    return this.invites.joinWaitlist(body);
  }

  @Get('admin/waitlist')
  async list(@Req() request: Request) { return this.invites.waitlist((await this.auth.requireAccount(request)).identityId); }

  @Post('admin/waitlist/:id/send-now')
  async sendNow(@Req() request: Request, @Param('id') id: string) {
    return this.invites.sendNow(await this.auth.assertMutation(request), id);
  }

  @Post('admin/waitlist/:id/invite')
  async invite(@Req() request: Request, @Param('id') id: string) {
    return this.invites.inviteFromWaitlist((await this.auth.assertMutation(request)).identityId, id);
  }
}
