import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import type { ActingAccount } from './content.service.js';

// Text a member deleted is erased, not only hidden (M-177). Every text column of the database is
// either erased here or listed as kept, with the reason, in test/erase-text.test.ts: a new column
// that is in neither fails that test.

type Query = Pick<SqlClient, 'query'>;
type Database = Query & { transaction<T>(fn: (client: SqlClient) => Promise<T>): Promise<T> };

export const DELETED_NAME = 'Deleted account';
/** How long the text of something a member deleted is kept, for reports and mistakes. */
export const TEXT_KEPT_DAYS = 30;
/** One day more than APPEAL_DAYS, the time to ask for another review of a report. */
export const APPEAL_WAIT_DAYS = 8;
const BATCH = 200;

async function erasePosts(client: Query, ids: string[]) {
  if (!ids.length) return;
  await client.query(`UPDATE posts SET caption='',article=NULL,title=NULL,hashtags='{}',article_keywords='{}',private_context='',narration_transcript=NULL,
    creator_transcript=NULL,styling_credit=NULL,processing_message=NULL,article_regeneration_message=NULL,link_token=NULL,text_erased_at=now() WHERE id=ANY($1::uuid[])`, [ids]);
  await client.query('DELETE FROM article_versions WHERE post_id=ANY($1::uuid[])', [ids]);
  // M-233: what the AI heard hangs on the recording, which belongs to this post alone (M-015).
  await client.query("DELETE FROM transcript_versions v WHERE v.post_id=ANY($1::uuid[]) OR (v.post_id IS NULL AND EXISTS (SELECT 1 FROM posts p WHERE p.id=ANY($1::uuid[]) AND p.narration_asset_id=v.asset_id) AND NOT EXISTS (SELECT 1 FROM posts o WHERE o.narration_asset_id=v.asset_id AND o.status NOT IN ('failed','deleted')))", [ids]);
  await client.query("UPDATE post_reviews SET transcript='',article='' WHERE post_id=ANY($1::uuid[])", [ids]);
  await client.query("UPDATE post_media SET description='' WHERE post_id=ANY($1::uuid[]) AND description<>''", [ids]);
  await client.query("UPDATE post_attachments SET relevance_note='' WHERE post_id=ANY($1::uuid[]) AND relevance_note<>''", [ids]);
  // M-173: an ask about a look carries the title or first line of its caption.
  await client.query(`UPDATE enquiries SET offering_snapshot=jsonb_set(offering_snapshot,'{name}','"A look"') WHERE post_id=ANY($1::uuid[]) AND offering_snapshot->>'kind'='look'`, [ids]);
}

/** The comment's own text, and the copies of it in other people's notifications. */
async function eraseComments(client: Query, ids: string[]) {
  if (!ids.length) return;
  await client.query("UPDATE post_comments SET body='[deleted]',deleted_at=coalesce(deleted_at,now()),text_erased_at=now() WHERE id=ANY($1::uuid[])", [ids]);
  await client.query("DELETE FROM notifications WHERE kind IN ('comment','reply','mention') AND split_part(event_key,':',2)=ANY($1::text[])", [ids]);
}

async function eraseCollections(client: Query, ids: string[]) {
  if (ids.length) await client.query("UPDATE collections SET name='Deleted collection',link_token=NULL,text_erased_at=now() WHERE id=ANY($1::uuid[])", [ids]);
}

async function eraseFiles(client: Query, ids: string[]) {
  if (!ids.length) return;
  await client.query('DELETE FROM transcript_versions WHERE asset_id=ANY($1::uuid[])', [ids]);
  await client.query(`UPDATE media_assets SET file_name='',source_credit=NULL,source_licence=NULL,generation_prompt=NULL,generation_options=NULL,
    waveform=NULL,link_token=NULL,text_erased_at=now() WHERE id=ANY($1::uuid[])`, [ids]);
}

/**
 * Everything a deleted account wrote, wherever it is. Runs inside the deletion, after its posts,
 * comments, collections and files became 'deleted'; and once for accounts deleted before M-177.
 */
export async function eraseAccountText(client: Query, id: string) {
  const own = async (sql: string) => (await client.query<{ id: string }>(sql, [id])).rows.map((row) => row.id);
  const posts = await own("SELECT id FROM posts WHERE account_id=$1 AND status='deleted'");
  const comments = await own("SELECT id FROM post_comments WHERE account_id=$1 AND status='deleted'");
  const collections = await own('SELECT id FROM collections WHERE account_id=$1 AND deleted_at IS NOT NULL');
  const files = await own("SELECT id FROM media_assets WHERE account_id=$1 AND status='deleted'");
  await erasePosts(client, posts);
  await eraseComments(client, comments);
  await eraseCollections(client, collections);
  await eraseFiles(client, files);
  // Bookings and enquiries keep the name the other person saw, in their own copy (offering_snapshot).
  await client.query("UPDATE content_offerings SET name=CASE WHEN kind='service' THEN 'Deleted service' ELSE 'Deleted product' END,description='' WHERE account_id=$1", [id]);
  await client.query('UPDATE offering_reviews SET seller_reply=NULL,seller_replied_at=NULL WHERE seller_account_id=$1 AND seller_reply IS NOT NULL', [id]);
  await client.query("UPDATE post_attachments SET relevance_note='' WHERE provider_account_id=$1 AND relevance_note<>''", [id]);
  await client.query('UPDATE accounts SET billing_name=NULL,time_zone=NULL WHERE id=$1', [id]);
  // M-216: people it invited, who may not be members themselves.
  await client.query('DELETE FROM account_contacts WHERE account_id=$1', [id]);
  // The place stays for everyone; the exact spot the member stood on does not.
  await client.query('UPDATE place_requests SET pin_latitude=NULL,pin_longitude=NULL WHERE account_id=$1', [id]);
  await client.query("UPDATE staff_requests SET payload=payload-'displayName' WHERE account_id=$1 AND payload ? 'displayName'", [id]);
  // Other people's notifications that name this member or quote them.
  await client.query("DELETE FROM notifications WHERE kind IN ('follow','like') AND split_part(event_key,':',2)=$1", [id]);
  await client.query("DELETE FROM notifications WHERE kind='share' AND split_part(event_key,':',3)=ANY($1::text[])", [[...posts, ...collections, ...files]]);
  await client.query(`DELETE FROM notifications WHERE (kind='enquiry' AND split_part(event_key,':',2) IN (SELECT id::text FROM enquiries WHERE sender_account_id=$1))
    OR (kind='enquiry_reply' AND split_part(event_key,':',2) IN (SELECT id::text FROM enquiry_messages WHERE account_id=$1))`, [id]);
  // M-220: who recommended a service (the key names the post), and whose service left a post (it names the attachment).
  await client.query(`DELETE FROM notifications WHERE kind='service_attachment' AND (split_part(event_key,':',2)=ANY($2::text[])
    OR split_part(event_key,':',2) IN (SELECT id::text FROM post_attachments WHERE provider_account_id=$1))`, [id, posts]);
  // M-201: the two questions after a visit name the seller.
  await client.query("DELETE FROM notifications WHERE event_key IN (SELECT q.name||b.id FROM bookings b CROSS JOIN (VALUES ('booking:review:'),('booking:lasted:')) q(name) WHERE b.seller_account_id=$1)", [id]);
  await client.query('UPDATE account_deletions SET text_erased_at=now() WHERE account_id=$1 AND cancelled_at IS NULL', [id]);
}

/**
 * Worker, hourly. Erases the text of what members deleted more than 30 days ago, unless staff
 * still have an open report or appeal about it, or an appeal can still come, then the text of accounts deleted before M-177,
 * and the sign-in name and email of deleted accounts after the time staff set.
 */
export async function eraseOldText(db: Database) {
  const due = "now()-make_interval(days => $1)";
  const sweep = (erase: (client: Query, ids: string[]) => Promise<void>, select: string) => db.transaction(async (client) => {
    const ids = (await client.query<{ id: string }>(`${select} LIMIT ${BATCH} FOR UPDATE SKIP LOCKED`, [TEXT_KEPT_DAYS])).rows.map((row) => row.id);
    await erase(client, ids);
    return ids.length;
  });
  // Someone who reported it may ask for another review within APPEAL_DAYS of the decision.
  const open = (states: string) => `(r.status IN (${states}) OR r.resolved_at>now()-interval '${APPEAL_WAIT_DAYS} days')`;
  const undecided = (kind: string, row: string) => `NOT EXISTS (SELECT 1 FROM moderation_actions m JOIN moderation_reviews r ON r.action_id=m.id WHERE m.target_kind='${kind}' AND m.target_id=${row}.id AND r.status='pending')
    AND NOT EXISTS (SELECT 1 FROM member_reports r WHERE r.target_kind='${kind}' AND r.target_id=${row}.id AND ${open("'pending'")})
    AND NOT EXISTS (SELECT 1 FROM report_appeals ap JOIN member_reports r ON r.id=ap.report_id WHERE ap.source='member' AND ap.status='pending' AND r.target_kind='${kind}' AND r.target_id=${row}.id)`;
  await db.query("UPDATE post_comments SET deleted_at=now() WHERE status='deleted' AND deleted_at IS NULL AND text_erased_at IS NULL");
  const posts = await sweep(erasePosts, `SELECT p.id FROM posts p WHERE p.status='deleted' AND p.text_erased_at IS NULL AND p.deleted_at<${due}
    AND NOT EXISTS (SELECT 1 FROM content_reports r WHERE r.post_id=p.id AND ${open("'pending','reviewing'")})
    AND NOT EXISTS (SELECT 1 FROM report_appeals ap JOIN content_reports r ON r.id=ap.report_id WHERE ap.source='content' AND ap.status='pending' AND r.post_id=p.id) AND ${undecided('post', 'p')} ORDER BY p.deleted_at`);
  const comments = await sweep(eraseComments, `SELECT c.id FROM post_comments c WHERE c.status='deleted' AND c.text_erased_at IS NULL AND c.deleted_at<${due} AND ${undecided('comment', 'c')} ORDER BY c.deleted_at`);
  const collections = await sweep(eraseCollections, `SELECT id FROM collections WHERE deleted_at<${due} AND text_erased_at IS NULL ORDER BY deleted_at`);
  const files = await sweep(eraseFiles, `SELECT id FROM media_assets WHERE status='deleted' AND text_erased_at IS NULL AND deleted_at<${due} ORDER BY deleted_at`);
  let accounts = 0;
  for (const row of (await db.query<{ account_id: string }>('SELECT DISTINCT account_id FROM account_deletions WHERE completed_at IS NOT NULL AND text_erased_at IS NULL LIMIT 20')).rows) {
    await db.transaction((client) => eraseAccountText(client, row.account_id));
    accounts++;
  }
  // A freed @handle is held for 30 days (M-109). After that nobody needs to know whose it was.
  await db.query('DELETE FROM handle_holds WHERE held_until<now()');
  const signIns = await eraseSignIns(db);
  return { posts, comments, collections, files, accounts, signIns };
}

/**
 * The sign-in record itself stays without name and email, only with AccessLobby's own number, so
 * that the person can still sign in: they get a fresh profile, and AccessLobby gives the name again.
 */
async function eraseSignIns(db: Database): Promise<number> {
  const { signInKeptDays } = await loadDeletionSettings(db);
  if (signInKeptDays === null) return 0;
  return db.transaction(async (client) => {
    // Someone who came back has a new account, so their record no longer points at the deleted one.
    const rows = (await client.query<{ id: string; email: string | null }>(
      `SELECT i.id,i.email FROM identities i WHERE (i.email IS NOT NULL OR i.display_name<>$2)
         AND EXISTS (SELECT 1 FROM account_deletions d WHERE d.account_id=i.account_id AND d.completed_at<now()-make_interval(days => $1))
       LIMIT ${BATCH} FOR UPDATE OF i SKIP LOCKED`, [signInKeptDays, DELETED_NAME])).rows;
    for (const row of rows) {
      await client.query('UPDATE identities SET display_name=$2,email=NULL WHERE id=$1', [row.id, DELETED_NAME]);
      if (row.email) await client.query('DELETE FROM waitlist_entries WHERE lower(email)=lower($1)', [row.email]);
    }
    return rows.length;
  });
}

// ---------- Settings ----------

/** signInKeptDays: how long after a deletion the sign-in name and email stay. null erases nothing. */
export type DeletionSettings = { signInKeptDays: number | null };
/** 90 days: the owner's choice, 25 December 2026. The privacy notice, section 12, names it. */
export const DEFAULT_DELETION_SETTINGS: DeletionSettings = { signInKeptDays: 90 };

export function parseDeletionSettings(value: unknown): DeletionSettings {
  const days = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>).signInKeptDays : undefined;
  if (days === null) return { signInKeptDays: null };
  if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 3650) throw new BadRequestException('Use a whole number of days from 1 to 3,650, or leave it empty for no end.');
  return { signInKeptDays: days };
}

export async function loadDeletionSettings(client: Query): Promise<DeletionSettings> {
  const row = (await client.query<{ value: unknown }>("SELECT value FROM commercial_settings WHERE key='deletion'")).rows[0];
  // A stored value that cannot be read erases nothing.
  try { return row ? parseDeletionSettings(row.value) : DEFAULT_DELETION_SETTINGS; } catch { return { signInKeptDays: null }; }
}

@Injectable()
export class DeletionSettingsService {
  constructor(private readonly db: DatabaseService) {}

  private async requireStaff(account: ActingAccount, admin: boolean) {
    const row = (await this.db.query<{ role: string }>("SELECT role FROM staff_roles WHERE identity_id=$1 AND role IN ('admin','moderator')", [account.identityId])).rows;
    if (!row.length || (admin && !row.some((r) => r.role === 'admin'))) throw new ForbiddenException(admin ? 'Only admins can change this.' : 'This page is for Matlao staff.');
  }

  async view(account: ActingAccount) {
    await this.requireStaff(account, false);
    const waiting = (await this.db.query<{ n: number }>(`SELECT count(*)::int AS n FROM identities i WHERE (i.email IS NOT NULL OR i.display_name<>$1)
      AND EXISTS (SELECT 1 FROM account_deletions d WHERE d.account_id=i.account_id AND d.completed_at IS NOT NULL)`, [DELETED_NAME])).rows[0]?.n ?? 0;
    return { settings: await loadDeletionSettings(this.db), stillNamed: waiting };
  }

  async update(account: ActingAccount, value: unknown) {
    await this.requireStaff(account, true);
    const next = parseDeletionSettings(value);
    await this.db.transaction(async (client) => {
      const before = await loadDeletionSettings(client);
      await client.query("INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('deletion',$1::jsonb,$2,now()) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()",
        [JSON.stringify(next), account.identityId]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,NULL,$5::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'admin.deletion_settings', JSON.stringify({ before, after: next })]);
    });
    return this.view(account);
  }
}
