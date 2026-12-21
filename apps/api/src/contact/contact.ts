import { randomInt, randomUUID } from 'node:crypto';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService, type SqlClient } from '../database.js';
import type { AccountContext } from '../auth/auth.service.js';

// Contact Matlao (M-137, migration 0100). The owner asked whether contact must be an email.
// Large platforms (Google, Meta, Jiji) put a help centre and an in-app form first and keep
// email as a fallback; Ghana's Electronic Transactions Act (s.47) and Data Protection Act
// still need a published email, so support@ and privacy@ stay on the Help page. The rules:
// - anyone can write: a member is answered in Matlao, a visitor leaves an email to answer;
// - every message gets a reference (MT-XXXXXX) to quote, shown at once and kept in "Your messages";
// - staff with a review or admin role answer from Admin > Contact, higher plans first (owner,
//   21 Dec 2026: "the higher the plans the faster the response should be"); a member's answer also
//   arrives in Activity > Updates;
// - messages leave with the account and are deleted 24 months after they were handled.

export const CONTACT_TOPICS = ['not_working', 'account', 'payments', 'orders', 'safety', 'privacy', 'business', 'other'] as const;
export type Topic = typeof CONTACT_TOPICS[number];
export const TOPIC_LABELS: Record<Topic, string> = {
  not_working: 'Something is not working',
  account: 'My account or signing in',
  payments: 'Plans, payments or refunds',
  orders: 'A shop order or booking',
  safety: 'Safety, or someone breaking the rules',
  privacy: 'Privacy or my data',
  business: 'Business, ads or partnerships',
  other: 'Something else',
};
export const STATUSES = ['open', 'answered', 'closed'] as const;
export const SORTS = ['plan', 'date'] as const;
type Sort = typeof SORTS[number];
export const WHO = ['all', 'first', 'returning'] as const;
type Who = typeof WHO[number];
export type Status = typeof STATUSES[number];
/** Months after a message was handled (or sent, if never handled) before it is deleted. */
export const KEEP_MONTHS = 24;
export const MESSAGE_MIN = 10;
export const MESSAGE_MAX = 4000;
const PAGE = 50;
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export type ContactInput = { topic: Topic; message: string; name: string | null; email: string | null; link: string | null };

const text = (value: unknown) => typeof value === 'string' ? value.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() : '';
const line = (value: unknown) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

/** A new reference such as MT-7KQ3XP: no 0/O, 1/I/L, so it reads well aloud and on a phone. */
export function newReference(pick: (max: number) => number = randomInt): string {
  let out = 'MT-';
  for (let i = 0; i < 6; i++) out += LETTERS[pick(LETTERS.length)];
  return out;
}

/** The form, checked. A visitor (no account) must leave an email so staff can answer. */
export function parseContact(value: unknown, signedIn: boolean): ContactInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Send the message as an object.');
  const body = value as Record<string, unknown>;
  if (!(CONTACT_TOPICS as readonly unknown[]).includes(body.topic)) throw new BadRequestException('Choose what your message is about.');
  const message = text(body.message);
  if (message.length < MESSAGE_MIN) throw new BadRequestException(`Tell us a little more: at least ${MESSAGE_MIN} characters.`);
  if (message.length > MESSAGE_MAX) throw new BadRequestException(`Keep your message under ${MESSAGE_MAX} characters.`);
  const name = line(body.name).slice(0, 80) || null;
  const emailRaw = line(body.email).toLowerCase();
  const email = emailRaw || null;
  if (email && (email.length > 254 || !EMAIL.test(email))) throw new BadRequestException('Check your email address.');
  if (!signedIn && !email) throw new BadRequestException('Add your email so we can answer you.');
  const linkRaw = line(body.link);
  let link: string | null = null;
  if (linkRaw) {
    if (linkRaw.length > 300) throw new BadRequestException('That link is too long.');
    // Only Matlao addresses: a link elsewhere is put in the message instead, never made clickable for staff.
    if (!/^(https:\/\/([a-z0-9-]+\.)*matlao\.com)?\/[^\s]*$/i.test(linkRaw)) throw new BadRequestException('Paste a link to a Matlao page, or leave it empty.');
    link = linkRaw;
  }
  return { topic: body.topic as Topic, message, name, email, link };
}

type Row = {
  id: string; reference: string; topic: string; message: string; account_id: string | null; name: string | null; email: string | null;
  link: string | null; status: Status; reply: string | null; handled_at: Date | null; created_at: Date;
};
const own = (r: Row) => ({
  reference: r.reference, topic: r.topic, topicLabel: TOPIC_LABELS[r.topic as Topic] ?? r.topic, message: r.message, link: r.link,
  status: r.status, reply: r.reply, answeredAt: r.handled_at, sentAt: r.created_at,
});

@Injectable()
export class ContactService {
  constructor(private readonly db: DatabaseService, private readonly reference: () => string = newReference) {}

  /** GET /api/contact/topics: the choices for the form, so the web and the API never disagree. */
  topics() {
    return { topics: CONTACT_TOPICS.map(key => ({ key, label: TOPIC_LABELS[key] })), messageMin: MESSAGE_MIN, messageMax: MESSAGE_MAX };
  }

  /** POST /api/contact: saves the message and returns its reference. */
  async send(account: AccountContext | null, value: unknown) {
    const input = parseContact(value, !!account);
    for (let attempt = 0; attempt < 5; attempt++) {
      const reference = this.reference();
      const saved = await this.db.query<{ reference: string }>(
        `INSERT INTO contact_messages(id,reference,topic,message,account_id,name,email,link)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (reference) DO NOTHING RETURNING reference`,
        [randomUUID(), reference, input.topic, input.message, account?.accountId ?? null, input.name, input.email, input.link]);
      if (saved.rows[0]) return { reference, answerIn: account ? 'matlao' : 'email' };
    }
    throw new Error('Could not pick a free contact reference.');
  }

  /** GET /api/contact/mine: a member's last messages and answers, newest first. */
  async mine(account: AccountContext) {
    const rows = (await this.db.query<Row>('SELECT * FROM contact_messages WHERE account_id=$1 ORDER BY created_at DESC LIMIT 20', [account.accountId])).rows;
    return { items: rows.map(own) };
  }

  /**
   * GET /api/admin/contact?status=open|answered|closed|all&sort=plan|date&who=all|first|returning&offset=N.
   * Owner, 21 Dec 2026: higher plans are answered faster, so "plan" (the default) puts Ultra
   * first and visitors last; every sort shows the oldest message first within its group.
   * "first" is a member's or visitor's first message to Matlao; "returning" has written before.
   */
  async inbox(account: AccountContext, statusValue?: string, sortValue?: string, whoValue?: string, offsetValue?: string) {
    await requireStaff(this.db, account);
    const status: Status | 'all' = statusValue === 'all' ? 'all' : (STATUSES as readonly unknown[]).includes(statusValue) ? statusValue as Status : 'open';
    const sort: Sort = (SORTS as readonly unknown[]).includes(sortValue) ? sortValue as Sort : 'plan';
    const who: Who = (WHO as readonly unknown[]).includes(whoValue) ? whoValue as Who : 'all';
    const offset = Math.min(Math.max(Number.parseInt(offsetValue ?? '0', 10) || 0, 0), 100000);
    const rank = `CASE a.plan WHEN 'Ultra' THEN 6 WHEN 'Max' THEN 5 WHEN 'Pro' THEN 4 WHEN 'Plus' THEN 3 WHEN 'Basic' THEN 2 WHEN 'Free' THEN 1 ELSE 0 END`;
    const earlier = `(SELECT count(*) FROM contact_messages o WHERE o.created_at < m.created_at AND
      ((m.account_id IS NOT NULL AND o.account_id=m.account_id) OR (m.account_id IS NULL AND o.account_id IS NULL AND o.email=m.email)))`;
    const rows = (await this.db.query<Row & { member: string | null; member_email: string | null; handler: string | null;
      handle: string | null; plan: string | null; kind: string | null; country: string | null; joined: Date | null; deactivated: Date | null;
      posts: number | null; messages: number | null; earlier: number }>(
      `SELECT m.*, a.display_name AS member, a.handle, a.plan, a.kind, a.country, a.created_at AS joined, a.deactivated_at AS deactivated,
         CASE WHEN m.account_id IS NULL THEN NULL ELSE (SELECT count(*)::int FROM posts p WHERE p.account_id=m.account_id AND p.status NOT IN ('failed','removed','deleted')) END AS posts,
         CASE WHEN m.account_id IS NULL THEN NULL ELSE (SELECT count(*)::int FROM contact_messages o WHERE o.account_id=m.account_id) END AS messages,
         ${earlier}::int AS earlier,
         (SELECT i.email FROM identities i WHERE i.account_id=m.account_id ORDER BY i.created_at LIMIT 1) AS member_email,
         h.display_name AS handler
       FROM contact_messages m
       LEFT JOIN accounts a ON a.id=m.account_id
       LEFT JOIN identities h ON h.id=m.handled_by
       WHERE ($1='all' OR m.status=$1)
         AND ($2='all' OR ($2='first' AND ${earlier}=0) OR ($2='returning' AND ${earlier}>0))
       ORDER BY ${sort === 'plan' ? rank + ' DESC, ' : ''}m.created_at ASC, m.id
       LIMIT ${PAGE + 1} OFFSET $3`, [status, who, offset])).rows;
    const counts = (await this.db.query<{ status: Status; n: number }>('SELECT status, count(*)::int AS n FROM contact_messages GROUP BY status')).rows;
    const page = rows.slice(0, PAGE);
    return {
      status,
      counts: Object.fromEntries(STATUSES.map(s => [s, Number(counts.find(c => c.status === s)?.n ?? 0)])),
      items: page.map(r => ({
        id: r.id, ...own(r), name: r.name, email: r.email ?? r.member_email, member: r.account_id ? {
          id: r.account_id, displayName: r.member, handle: r.handle, plan: r.plan, kind: r.kind, country: r.country,
          joinedAt: r.joined, deactivated: !!r.deactivated, posts: Number(r.posts ?? 0), messages: Number(r.messages ?? 0),
        } : null,
        handledBy: r.handler, firstMessage: Number(r.earlier) === 0,
      })),
      sort, who,
      next: rows.length > PAGE ? offset + PAGE : null,
      topics: CONTACT_TOPICS.map(key => ({ key, label: TOPIC_LABELS[key] })),
    };
  }

  /**
   * PUT /api/admin/contact/:id {status, reply?}. "answered" needs a reply; a member's reply
   * also goes to Activity > Updates. A visitor's reply is sent by staff from support@ (the
   * inbox shows their address) until Matlao's outgoing email sends it (M-120).
   */
  async handle(account: AccountContext, id: string, value: unknown) {
    if (!UUID.test(id)) throw new NotFoundException('This message does not exist.');
    const body = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    if (!(STATUSES as readonly unknown[]).includes(body.status)) throw new BadRequestException('Choose open, answered or closed.');
    const status = body.status as Status;
    const reply = text(body.reply) || null;
    if (reply && reply.length > MESSAGE_MAX) throw new BadRequestException(`Keep the answer under ${MESSAGE_MAX} characters.`);
    if (status === 'answered' && !reply) throw new BadRequestException('Write the answer before marking it answered.');
    return this.db.transaction(async (client) => {
      await requireStaff(client, account);
      const before = (await client.query<Row>('SELECT * FROM contact_messages WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!before) throw new NotFoundException('This message does not exist.');
      await client.query(
        `UPDATE contact_messages SET status=$2, reply=coalesce($3,reply), handled_by=CASE WHEN $2='open' THEN NULL ELSE $4::uuid END,
           handled_at=CASE WHEN $2='open' THEN NULL ELSE now() END WHERE id=$1`, [id, status, reply, account.identityId]);
      const notify = status === 'answered' && before.account_id && reply && reply !== before.reply;
      if (notify) {
        await client.query(
          `INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'contact',$4,$5) ON CONFLICT (event_key) DO NOTHING`,
          [randomUUID(), before.account_id, `contact:${before.reference}:${randomUUID()}`, `Matlao answered your message ${before.reference}`, reply!.slice(0, 1000)]);
      }
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'admin.contact_message', id, JSON.stringify({ reference: before.reference, from: before.status, to: status, replied: !!reply })]);
      return { id, status, notified: !!notify };
    });
  }

  prune(limit = 5000): Promise<number> { return pruneContactMessages(this.db, limit); }
}

/** The worker's hourly sweep: messages handled (or sent) more than KEEP_MONTHS ago. */
export async function pruneContactMessages(db: Pick<SqlClient, 'query'>, limit = 5000): Promise<number> {
  const result = await db.query(
    `DELETE FROM contact_messages WHERE id IN (SELECT id FROM contact_messages
       WHERE coalesce(handled_at, created_at) < now() - make_interval(months => $1::int) AND status<>'open' LIMIT $2::int)`,
    [KEEP_MONTHS, limit]);
  return result.rowCount ?? 0;
}

/** Admins and moderators answer; account managers do not see members' messages. */
async function requireStaff(client: Pick<SqlClient, 'query'>, account: AccountContext) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role IN ('admin','moderator')", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('A Matlao admin or moderator role is required.');
}
