import { BadRequestException } from '@nestjs/common';
import type { SqlClient } from '../database.js';
import { escapeHtml, type MailSender } from '../mailer.js';
import { insertCode } from './invites.js';

/**
 * Waitlist invites by email (M-104). Owner, 13 December 2026: people who leave their email get
 * an invite at a random time 2 to 72 hours later, with a switch and settings in Admin › Invites.
 * Each entry gets its own time when it joins (or when an admin turns the switch on); changing the
 * range later does not move times already given. The worker sends due invites once a minute.
 */
/** Units only shape how the admin page shows the range; times are kept in hours. A month is 30 days, a year 365. */
export type DelayUnit = 'hour' | 'day' | 'week' | 'month' | 'year';
export const DELAY_UNIT_HOURS: Record<DelayUnit, number> = { hour: 1, day: 24, week: 168, month: 720, year: 8760 };
export type WaitlistSettings = { autoInvite: boolean; minHours: number; maxHours: number; minUnit: DelayUnit; maxUnit: DelayUnit };
export const WAITLIST_DEFAULTS: WaitlistSettings = { autoInvite: true, minHours: 2, maxHours: 72, minUnit: 'hour', maxUnit: 'hour' };
const MAX_HOURS = 8760;
const isUnit = (value: unknown): value is DelayUnit => typeof value === 'string' && Object.hasOwn(DELAY_UNIT_HOURS, value);
export const MAX_ATTEMPTS = 5;
/** True for an entry whose email is on its way to the provider right now, or whose sender died less than its waiting time ago. */
export const SENDING = '(send_attempts>0 AND last_error IS NULL AND invite_due_at>now())';
const BATCH = 50;

type Queryable = { query: SqlClient['query'] };

export function validWaitlistSettings(value: unknown): WaitlistSettings {
  const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  if (typeof body.autoInvite !== 'boolean') throw new BadRequestException('Choose whether the waitlist gets invites by email.');
  const whole = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_HOURS;
  if (!whole(body.minHours) || !whole(body.maxHours)) throw new BadRequestException('The earliest and latest times must be from 0 hours to 1 year.');
  if ((body.minHours as number) > (body.maxHours as number)) throw new BadRequestException('The earliest time must not be after the latest.');
  if ((body.minUnit !== undefined && !isUnit(body.minUnit)) || (body.maxUnit !== undefined && !isUnit(body.maxUnit))) throw new BadRequestException('Choose hours, days, weeks, months or years.');
  return { autoInvite: body.autoInvite, minHours: body.minHours as number, maxHours: body.maxHours as number,
    minUnit: (body.minUnit ?? 'hour') as DelayUnit, maxUnit: (body.maxUnit ?? 'hour') as DelayUnit };
}

export async function readWaitlistSettings(client: Queryable): Promise<WaitlistSettings> {
  const row = (await client.query<{ value: unknown }>("SELECT value FROM commercial_settings WHERE key='waitlist'")).rows[0]?.value;
  if (row === undefined) return { ...WAITLIST_DEFAULTS };
  try { return validWaitlistSettings(row); } catch { return { ...WAITLIST_DEFAULTS }; }
}

/** SQL for a random moment between min and max hours from now; the two arguments are placeholders. */
export function waitlistDueSql(minParam: string, maxParam: string): string {
  return `now() + make_interval(secs => ((${minParam})::float8 + random() * ((${maxParam})::float8 - (${minParam})::float8)) * 3600)`;
}

/** Gives everyone still waiting without a time their own random time. */
export async function scheduleWaiting(client: Queryable, settings: WaitlistSettings): Promise<number> {
  const done = await client.query(
    `UPDATE waitlist_entries SET invite_due_at=${waitlistDueSql('$1', '$2')}
      WHERE invite_due_at IS NULL AND invite_sent_at IS NULL AND invite_code_id IS NULL`, [settings.minHours, settings.maxHours]);
  return done.rowCount ?? 0;
}

export function waitlistInviteMail(origin: string, code: string): { subject: string; text: string; html: string } {
  const link = `${origin}/join/?code=${code}`;
  const subject = 'Your Matlao invite is here';
  const text = [
    'A place on Matlao is ready for you.',
    '',
    `Your invite code: ${code}`,
    `Join here: ${link}`,
    '',
    'The code lets one person join. Share the looks you love, keep your ideas together and follow the people behind them.',
    '',
    'You are getting this because you joined the Matlao waitlist. If that was not you, ignore this email and nothing will happen.',
  ].join('\n');
  const html = `<p>A place on Matlao is ready for you.</p>
<p>Your invite code: <strong style="font-size:18px;letter-spacing:2px">${escapeHtml(code)}</strong></p>
<p><a href="${escapeHtml(link)}">Join Matlao with this code</a></p>
<p>The code lets one person join. Share the looks you love, keep your ideas together and follow the people behind them.</p>
<p style="color:#666;font-size:13px">You are getting this because you joined the Matlao waitlist. If that was not you, ignore this email and nothing will happen.</p>`;
  return { subject, text, html };
}

type Db = Queryable & { transaction<T>(work: (client: SqlClient) => Promise<T>): Promise<T> };

/**
 * Sends invites whose time has come. Does nothing while the switch is off or mail is not set up,
 * so nobody is skipped: they go out once both are in place. A failed send is tried again later,
 * up to five times. Someone who has meanwhile become a member is marked done without mail.
 */
export async function sendDueWaitlistInvites(db: Db, options: { send: MailSender | null; origin: string | undefined }): Promise<number> {
  if (!options.send || !options.origin) return 0;
  const settings = await readWaitlistSettings(db);
  if (!settings.autoInvite) return 0;
  const due = (await db.query<{ id: string }>(
    `SELECT id FROM waitlist_entries WHERE invite_sent_at IS NULL AND invite_due_at <= now() AND send_attempts < $1
      ORDER BY invite_due_at LIMIT $2`, [MAX_ATTEMPTS, BATCH])).rows;
  let sent = 0;
  for (const { id } of due) if ((await deliverInvite(db, id, { send: options.send, origin: options.origin })).sent) sent++;
  return sent;
}

/**
 * Sends one due invite and says what happened. `sent` means the email provider took the message,
 * not that it arrived. While it is being sent an entry has a try counted, no error and a time ahead
 * (SENDING); a second sender leaves it alone until that time.
 */
export async function deliverInvite(db: Db, id: string, options: { send: MailSender; origin: string }): Promise<{ sent: boolean; issue: string | null }> {
  // Claim the entry and make (or reuse) its code; the claim pushes the time on, so a crash mid-send cannot loop.
  const claim = await db.transaction(async (client): Promise<{ email: string; code: string } | { issue: string; code?: undefined }> => {
    const entry = (await client.query<{ email: string; invite_code_id: string | null; send_attempts: number }>(
      `SELECT email,invite_code_id,send_attempts FROM waitlist_entries
        WHERE id=$1 AND invite_sent_at IS NULL AND invite_due_at <= now() FOR UPDATE SKIP LOCKED`, [id])).rows[0];
    if (!entry) return { issue: 'This invite is already being sent. Reload this page in a few minutes.' };
    const done = async (issue: string) => {
      await client.query('UPDATE waitlist_entries SET invite_sent_at=now(), last_error=$2 WHERE id=$1', [id, issue]);
      return { issue };
    };
    const member = await client.query("SELECT 1 FROM identities WHERE lower(email)=lower($1) LIMIT 1", [entry.email]);
    if (member.rows.length) return done('Already a member; no email sent.');
    let code: string;
    if (entry.invite_code_id) {
      const made = (await client.query<{ code: string; used_at: Date | null }>('SELECT code,used_at FROM invite_codes WHERE id=$1', [entry.invite_code_id])).rows[0]!;
      // Staff gave this person their code by hand and they joined with another address.
      if (made.used_at) return done('Their code was already used; no email sent.');
      code = made.code;
    } else {
      const made = await insertCode(client, null);
      await client.query('UPDATE waitlist_entries SET invite_code_id=$2 WHERE id=$1', [id, made.id]);
      code = made.code;
    }
    const attempt = entry.send_attempts + 1;
    await client.query(`UPDATE waitlist_entries SET send_attempts=$2, last_error=NULL, invite_due_at=now() + make_interval(mins => $2 * 15) WHERE id=$1`, [id, attempt]);
    return { email: entry.email, code };
  });
  if (claim.code === undefined) return { sent: false, issue: claim.issue };
  try {
    await options.send({ to: claim.email, ...waitlistInviteMail(options.origin, claim.code) });
  } catch (error) {
    const issue = sendIssue(error);
    await db.query('UPDATE waitlist_entries SET last_error=$2 WHERE id=$1 AND invite_sent_at IS NULL', [id, issue]);
    return { sent: false, issue };
  }
  await db.query('UPDATE waitlist_entries SET invite_sent_at=now(), last_error=NULL WHERE id=$1', [id]);
  return { sent: true, issue: null };
}

/** The provider's own reason, short enough to store and show to an admin. */
export function sendIssue(error: unknown): string {
  return (error instanceof Error ? error.message : 'Send failed').replace(/\s+/g, ' ').slice(0, 200);
}

/** The waitlist email as people get it, marked as a test and with a code that cannot exist (codes have no 0 or 1). */
export function waitlistTestMail(origin: string): { subject: string; text: string; html: string } {
  const mail = waitlistInviteMail(origin, '0000000000');
  const note = 'This is a test from Admin › Invites. It shows the waitlist email as people get it. The code below does not work.';
  return { subject: 'Test: ' + mail.subject, text: note + '\n\n' + mail.text, html: `<p><strong>${escapeHtml(note)}</strong></p>\n` + mail.html };
}
