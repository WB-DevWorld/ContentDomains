import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, HttpException, Injectable, Param, Post, Put, Req } from '@nestjs/common';
import type { Request } from 'express';
import { trustCloudflareClientIp } from '../content/client-address.js';
import { installSourceKey } from '../content/install.controller.js';
import { CountBudget } from '../content/install.service.js';
import { randomInt, randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import { onlyLooks } from '../content/whatsapp.js';
import { AuthService } from './auth.service.js';
import { ReferralsService } from './referrals.js';
import { isInvitePeriod, type InvitePeriod } from './invite-period.js';
import { smtpSender, type MailSender } from '../mailer.js';
import { deliverInvite, MAX_ATTEMPTS, SENDING, readWaitlistSettings, scheduleWaiting, sendIssue, validWaitlistSettings, waitlistDueSql, waitlistTestMail, type WaitlistSettings } from './waitlist.js';

/** Invite codes and the waitlist for an invite-only opening (M-066). */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const WAITLIST_PER_HOUR = 500;
/** From one address: enough for a shop or a phone network that shares one, not for a script. */
export const WAITLIST_PER_ADDRESS = 60;
/** ama+one@ and ama+two@ reach the same mailbox, so they are one person on the list. */
const MAILBOX = (value: string) => `regexp_replace(lower(${value}),'\\+[^@]*@','@')`;
/** Codes staff make themselves (M-212): at most this many at once, and this many waiting unused. */
const STAFF_CODES_AT_ONCE = 20;
const STAFF_CODES_UNUSED = 100;
const NO_MAIL = 'Email isn’t set up on the server yet, so nothing was sent. Make a code and send it yourself.';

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

/** M-216: who the asking account sent an unused code to, from its own contacts ($1 = that account). */
const SENT_TO = `CASE WHEN c.used_at IS NULL AND c.revoked_at IS NULL THEN (SELECT k.name FROM account_contacts k WHERE k.account_id=$1 AND k.invite_codes @> ARRAY[c.code] ORDER BY k.last_invited_at DESC LIMIT 1) END`;
/** Sent to a contact of any account: the same person acting for another one, or another admin. Whom is not told. */
const SENT = 'c.used_at IS NULL AND c.revoked_at IS NULL AND EXISTS(SELECT 1 FROM account_contacts k WHERE k.invite_codes @> ARRAY[c.code])';

@Injectable()
export class InvitesService {
  constructor(private readonly db: DatabaseService) {}

  /** Set by tests; otherwise this server's own mail settings, read once. */
  mail: MailSender | null | undefined;
  origin: string | undefined = process.env.APP_ORIGIN;
  private outgoing(): { send: MailSender; origin: string } {
    if (this.mail === undefined) this.mail = smtpSender();
    if (!this.mail || !this.origin) throw new ConflictException(NO_MAIL);
    return { send: this.mail, origin: this.origin };
  }

  /**
   * A member's own codes (M-066, M-090, M-106). Each period (day, week or month, set by an admin)
   * a member gets up to the allowance in new codes, but never holds more unused codes than the
   * allowance: unused codes stay valid and count towards it, so they do not pile up. The list
   * shows every unused code plus the period's used and withdrawn ones. Periods are UTC.
   * `accountId` is the account whose contacts may be named beside a code it sent (M-216).
   */
  async mine(identityId: string, settings: { inviteOnly: boolean; invitesPerMember: number; period?: InvitePeriod }, accountId: string | null = null) {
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
      const codes = (await client.query<{ code: string; used_at: Date | null; revoked_at: Date | null; sent_to: string | null; sent: boolean }>(
        `SELECT c.code,c.used_at,c.revoked_at,${SENT_TO} AS sent_to,${SENT} AS sent FROM invite_codes c WHERE c.inviter_identity_id=$3
           AND ((c.used_at IS NULL AND c.revoked_at IS NULL) OR c.created_at >= ${start})
         ORDER BY c.created_at,c.code`, [accountId, period, identityId])).rows;
      const next = (await client.query<{ at: Date }>(`SELECT (date_trunc($1, now() AT TIME ZONE 'UTC') + ('1 ' || $1)::interval) AT TIME ZONE 'UTC' AS at`, [period])).rows[0]!.at;
      return {
        inviteOnly: true, perMonth: settings.invitesPerMember, period, nextInvitesAt: new Date(next).toISOString(),
        codes: codes.map((c) => ({ code: c.code, status: c.revoked_at ? 'revoked' : c.used_at ? 'used' : 'available', sent: c.sent, sentTo: c.sent_to })),
      };
    });
  }

  /** Contacts are named to those who may read them, not to someone who only looks at an organisation. */
  async namesContacts(account: { identityId: string; accountId: string }) { return !(await onlyLooks(this.db, account)); }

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
      const rows = (await client.query<{ id: string; email: string; created_at: Date; code: string | null; used_at: Date | null; invite_due_at: Date | null; invite_sent_at: Date | null; last_error: string | null; send_attempts: number; sending: boolean }>(
        `SELECT w.id,w.email,w.created_at,c.code,c.used_at,w.invite_due_at,w.invite_sent_at,w.last_error,w.send_attempts,coalesce(${SENDING},false) AS sending FROM waitlist_entries w
           LEFT JOIN invite_codes c ON c.id=w.invite_code_id ORDER BY w.created_at DESC LIMIT 500`)).rows;
      return { entries: rows.map((r) => ({ id: r.id, email: r.email, createdAt: r.created_at, code: r.code, joined: !!r.used_at, dueAt: r.invite_due_at, sentAt: r.invite_sent_at, issue: r.last_error, stopped: !r.invite_sent_at && !r.sending && r.send_attempts >= MAX_ATTEMPTS })) };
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

  /**
   * Emails one person their invite now and answers with what happened (M-104, M-212). It does not
   * wait for the worker or for the automatic switch: an admin asked for this one.
   */
  async sendNow(account: { identityId: string; accountId: string }, entryId: string) {
    if (!/^[0-9a-f-]{36}$/i.test(entryId)) throw new BadRequestException('Unknown waitlist entry.');
    await this.db.transaction((client) => requireAdmin(client, account.identityId));
    const outgoing = this.outgoing();
    await this.db.transaction(async (client) => {
      const entry = (await client.query<{ sending: boolean }>(
        `SELECT coalesce(${SENDING},false) AS sending FROM waitlist_entries WHERE id=$1 AND invite_sent_at IS NULL FOR UPDATE`, [entryId])).rows[0];
      if (entry?.sending) throw new ConflictException('This invite is being sent right now. Reload this page in a few minutes, and press Send now again if it still isn’t sent.');
      if (entry) await client.query('UPDATE waitlist_entries SET invite_due_at=now(), send_attempts=0, last_error=NULL WHERE id=$1', [entryId]);
      else throw new BadRequestException('This person was already sent an invite, or is not on the waitlist.');
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id) VALUES($1,$2,$3,$4,$5)',
        [randomUUID(), account.identityId, account.accountId, 'waitlist.send_now', entryId]);
    });
    return deliverInvite(this.db, entryId, outgoing);
  }

  /** Sends the waitlist email, marked as a test, to the admin's own address: the way to see that mail arrives (M-212). */
  async sendTest(identityId: string) {
    const email = await this.db.transaction(async (client) => {
      await requireAdmin(client, identityId);
      return (await client.query<{ email: string | null }>('SELECT email FROM identities WHERE id=$1', [identityId])).rows[0]?.email ?? null;
    });
    if (!email) throw new ConflictException('Your account has no email address, so there is nowhere to send a test.');
    const { send, origin } = this.outgoing();
    try { await send({ to: email, ...waitlistTestMail(origin) }); }
    catch (error) { return { sent: false, to: email, issue: sendIssue(error) }; }
    return { sent: true, to: email, issue: null };
  }

  /**
   * Codes staff made to invite people themselves (M-212). They belong to no member, so they leave
   * everyone's own allowance alone and the Join page names nobody. The staff record says which they are.
   */
  async staffCodes(account: { identityId: string; accountId: string }) {
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account.identityId);
      type Row = { code: string; created_at: Date; used_at: Date | null; account_id: string | null; display_name: string | null; posted: boolean; deleted: boolean; sent_to: string | null; sent: boolean; made: number; joined: number; have_posted: number };
      const rows = (await client.query<Row>(
        `SELECT x.*,(count(*) OVER ())::int AS made,(count(x.used_at) OVER ())::int AS joined,(count(*) FILTER (WHERE x.posted) OVER ())::int AS have_posted FROM (
         SELECT c.code,c.created_at,c.used_at,${SENT_TO} AS sent_to,${SENT} AS sent,a.id AS account_id,a.display_name,
                EXISTS(SELECT 1 FROM posts p WHERE p.account_id=a.id AND p.published_at IS NOT NULL) AS posted,
                EXISTS(SELECT 1 FROM account_deletions d WHERE d.account_id=a.id AND d.completed_at IS NOT NULL) AS deleted
           FROM audit_events e JOIN invite_codes c ON c.id::text=e.resource_id
           LEFT JOIN signup_sources s ON s.invite_code_id=c.id LEFT JOIN accounts a ON a.id=s.account_id
          WHERE e.action='invite.staff_made') x ORDER BY (x.used_at IS NOT NULL),x.created_at DESC,x.code LIMIT 200`, [await onlyLooks(client, account) ? null : account.accountId])).rows;
      return { made: rows[0]?.made ?? 0, joined: rows[0]?.joined ?? 0, posted: rows[0]?.have_posted ?? 0, codes: rows.map((r) => ({ code: r.code, createdAt: r.created_at, usedAt: r.used_at, sent: r.sent, sentTo: r.sent_to, member: r.account_id && !r.deleted ? { accountId: r.account_id, displayName: r.display_name ?? 'Member' } : null, deleted: r.deleted, posted: r.posted })) };
    });
  }

  async makeStaffCodes(account: { identityId: string; accountId: string }, value: unknown) {
    const count = (value as { count?: unknown } | null)?.count;
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > STAFF_CODES_AT_ONCE) throw new BadRequestException(`Make from 1 to ${STAFF_CODES_AT_ONCE} codes at a time.`);
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account.identityId);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', ['staff-invites']);
      const unused = (await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM audit_events e JOIN invite_codes c ON c.id::text=e.resource_id
          WHERE e.action='invite.staff_made' AND c.used_at IS NULL AND c.revoked_at IS NULL`)).rows[0]!.n;
      if (unused + count > STAFF_CODES_UNUSED) throw new ConflictException(`There are already ${unused} unused codes, sent or not, and at most ${STAFF_CODES_UNUSED} can wait. Pass on one that nobody has used.`);
      const codes: string[] = [];
      for (let i = 0; i < count; i++) {
        const made = await insertCode(client, null);
        await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id) VALUES($1,$2,$3,$4,$5)',
          [randomUUID(), account.identityId, account.accountId, 'invite.staff_made', made.id]);
        codes.push(made.code);
      }
      return { codes };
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
    const shown = await this.invites.namesContacts(account) ? account.accountId : null;
    const [invites, referralKey, brought] = await Promise.all([
      this.auth.currentSignupSettings().then((settings) => this.invites.mine(account.identityId, settings, shown)),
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

  /** Sends the caller a test of the waitlist email. */
  @Post('admin/waitlist/test-email')
  @HttpCode(200)
  async test(@Req() request: Request) { return this.invites.sendTest((await this.auth.assertMutation(request)).identityId); }

  @Get('admin/invite-codes')
  async staffCodes(@Req() request: Request) { return this.invites.staffCodes(await this.auth.requireAccount(request)); }

  @Post('admin/invite-codes')
  async makeStaffCodes(@Req() request: Request, @Body() body: unknown) { return this.invites.makeStaffCodes(await this.auth.assertMutation(request), body); }

  @Post('admin/waitlist/:id/send-now')
  async sendNow(@Req() request: Request, @Param('id') id: string) {
    return this.invites.sendNow(await this.auth.assertMutation(request), id);
  }

  @Post('admin/waitlist/:id/invite')
  async invite(@Req() request: Request, @Param('id') id: string) {
    return this.invites.inviteFromWaitlist((await this.auth.assertMutation(request)).identityId, id);
  }
}
