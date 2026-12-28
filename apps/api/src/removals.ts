import { pathToFileURL } from 'node:url';
import { GetObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { purgeDueAccounts, type StoredKey } from './content/account-data.js';
import { DatabaseService, type SqlClient } from './database.js';
import { storageClient, storageConfigured } from './media.js';
import { logEvent } from './observability.js';
import { HIDDEN_KINDS, applyHidden } from './removals-hidden.js';

/**
 * Removals survive a restored backup (M-166).
 *
 * A backup is a copy of an earlier moment. Put back, it shows posts, comments and accounts that
 * were removed after it was made, and forgets that a member cancelled the deletion of an account.
 * Migrations 0125 and 0126 note every removal in `removal_log`, and everything that was made private
 * or hidden (removals-hidden.ts applies those). Here the worker
 *   1. copies new rows to the private file storage, one small file for each UTC day, and
 *   2. notices a database that is older than those files, and removes the same things again.
 * The files hold ids, states and times only (and the product code of a hidden shop product, and whether
 * a deleted member gave up what was left in the wallet, never how much). They are read by name, never listed, so the storage
 * key needs no extra right.
 */

export type Removal = { id: string; kind: string; subject: string; other: string | null; state: string; detail: { requestedAt?: string; dueAt?: string; givesUpCredit?: boolean; what?: string; store?: string; target?: string; from?: string }; at: string };
type Database = Pick<DatabaseService, 'query' | 'transaction'>;
export type RemovalStore = { read(day: string): Promise<Removal[]>; write(day: string, items: Removal[]): Promise<void> };
export type CaughtUp = { missing: number; applied: number; alreadySo: number; failed: number };

const DAY = 86_400_000;
const EXPORT_BATCH = 2000;
/** Any fixed number: one worker at a time writes the files. */
const EXPORT_LOCK = 1835627166;
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
/** PostgreSQL's microseconds, in a form that sorts as text. A JavaScript date would drop them. */
const AT = `to_char(at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
const dayOf = (at: string) => at.slice(0, 10);

/** The files in the private bucket. The site's own address is in the name, so two sites never mix. */
export function removalStore(s3: Pick<S3Client, 'send'>, bucket: string, origin: string | undefined): RemovalStore {
  if (!origin) throw new Error('APP_ORIGIN is required for the removal files.');
  const key = (day: string) => `removals/${new URL(origin).host.replace(/[^a-z0-9.-]/gi, '-')}/${day}.json`;
  return {
    async read(day) {
      try {
        const found = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key(day) }), { abortSignal: AbortSignal.timeout(10_000) });
        const items = (JSON.parse(await found.Body!.transformToString()) as { removals?: unknown }).removals;
        if (!Array.isArray(items)) throw new Error(`The removal file of ${day} is damaged.`);
        return items as Removal[];
      } catch (error) {
        // Only a clear "not there" means an empty day. A refused or broken read must stop the check.
        if ((error as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode === 404) return [];
        throw error;
      }
    },
    async write(day, items) {
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key(day), Body: JSON.stringify({ format: 'matlao-removals-1', removals: items }), ContentType: 'application/json', CacheControl: 'private, no-store' }),
        { abortSignal: AbortSignal.timeout(10_000) });
    },
  };
}

/**
 * Copies new rows out. A day's file keeps the last state of each thing, which is all applyRemovals
 * uses, so it does not grow when someone changes one thing many times. An older database cannot
 * erase newer removals: the later note stays, whoever wrote it.
 */
export async function exportRemovals(db: Database, store: RemovalStore): Promise<number> {
  return db.transaction(async (client) => {
    if (!(await client.query<{ ok: boolean }>('SELECT pg_try_advisory_xact_lock($1) AS ok', [EXPORT_LOCK])).rows[0]?.ok) return 0;
    const rows = (await client.query<Removal>(
      `SELECT id,kind,subject_id AS subject,other_id AS other,state,detail,${AT} AS at FROM removal_log WHERE exported_at IS NULL ORDER BY removal_log.at LIMIT $1`, [EXPORT_BATCH])).rows;
    // A few days at most in one go, so the lock is never held for long.
    const days = [...new Set(rows.map((row) => dayOf(row.at)))].slice(0, 2);
    let written = 0;
    for (const day of days) {
      const fresh = rows.filter((row) => dayOf(row.at) === day);
      await store.write(day, [...lastStates([...await store.read(day), ...fresh]).values()]);
      await client.query('UPDATE removal_log SET exported_at=now() WHERE id=ANY($1::uuid[])', [fresh.map((row) => row.id)]);
      written += fresh.length;
    }
    return written;
  });
}

/** Rows in the files that this database has never seen: it is older than they are. */
export async function missingRemovals(db: Pick<Database, 'query'>, store: RemovalStore): Promise<Removal[]> {
  const span = (await db.query<{ from: Date | string; to: Date | string }>('SELECT checked_at AS "from",clock_timestamp() AS "to" FROM removal_log_state')).rows[0];
  if (!span) throw new Error('removal_log_state has no row.');
  const days: string[] = [];
  // One day of margin: a long transaction can note a time before the last check and finish after it.
  for (let at = Date.parse(dayOf(new Date(span.from).toISOString())) - DAY; at <= new Date(span.to).getTime() + DAY; at += DAY) days.push(new Date(at).toISOString().slice(0, 10));
  const found: Removal[] = [];
  for (let i = 0; i < days.length; i += 8) found.push(...(await Promise.all(days.slice(i, i + 8).map((day) => store.read(day)))).flat());
  const known = new Set<string>();
  for (let i = 0; i < found.length; i += 5000)
    for (const row of (await db.query<{ id: string }>('SELECT id FROM removal_log WHERE id=ANY($1::uuid[])', [found.slice(i, i + 5000).map((item) => item.id)])).rows) known.add(row.id);
  return found.filter((item) => !known.has(item.id));
}

/**
 * Compares the last 30 days this database copied removals out with the files that are there.
 * `gone`: none of them is there, so the storage is empty or another one and "nothing is missing"
 * would be wrong. `absent`: single days without a file. After a bucket was put back from the second
 * copy that is usual for the newest day, because that copy is made once a day.
 */
export async function removalFiles(db: Pick<Database, 'query'>, store: RemovalStore): Promise<{ gone: boolean; absent: string[] }> {
  const days = (await db.query<{ day: string }>(`SELECT DISTINCT to_char(at AT TIME ZONE 'UTC','YYYY-MM-DD') AS day FROM removal_log WHERE exported_at IS NOT NULL ORDER BY day DESC LIMIT 30`)).rows.map((row) => row.day);
  const absent: string[] = [];
  for (const day of days) if (!(await store.read(day)).length) absent.push(day);
  return { gone: days.length > 0 && absent.length === days.length, absent };
}

const subjectKey = (item: Pick<Removal, 'kind' | 'subject' | 'other'>) => `${item.kind}|${item.subject}|${item.other ?? ''}`;
/**
 * Cancelled deletions first, so that none is carried out and a new request finds no open one. Then
 * deleted accounts: that clears everything they wrote, which removing post by post does not. Then the
 * people taken off a share list: narrowing a setting empties the list, and those newer notes would make
 * theirs look outdated. Then the rest, with collections after the posts they held. Deactivated accounts
 * come after their posts, and suspensions after both. Their times say the same, except for what 0126
 * found: all of that has one time.
 */
const LAST = ['collection', 'account_deactivated', 'account_suspended'];
const rank = (item: Removal) => item.kind === 'account_deletion' ? ['cancelled', 'completed'].indexOf(item.state) + (item.state === 'requested' ? 3 : 0) : item.kind.endsWith('_share') ? 3 : 5 + LAST.indexOf(item.kind);
/** Two notes with the same time (everything noted when 0125 ran has one): the more final one counts. */
const FINAL = ['back', 'public', 'link', 'person', 'private', 'owner', 'moderation', 'blocked', 'requested', 'archived', 'returned', 'hidden', 'removed', 'cancelled', 'deleted', 'completed'];
const later = (a: Removal, b: Removal) => a.at !== b.at ? a.at > b.at : FINAL.indexOf(a.state) > FINAL.indexOf(b.state);

function lastStates(items: readonly Removal[]) {
  const last = new Map<string, Removal>();
  for (const item of items) {
    const seen = last.get(subjectKey(item));
    if (!seen || later(item, seen)) last.set(subjectKey(item), item);
  }
  return last;
}

/** Applies the last known state of each thing, then remembers the rows. Safe to run again. */
export async function applyRemovals(db: Database, missing: readonly Removal[]): Promise<CaughtUp> {
  const last = lastStates(missing);
  const result: CaughtUp = { missing: missing.length, applied: 0, alreadySo: 0, failed: 0 };
  const failed = new Set<string>();
  for (const item of [...last.values()].sort((a, b) => rank(a) - rank(b) || (a.at < b.at ? -1 : 1))) {
    try {
      // The member said "keep my account" after this note, perhaps on another request made on the
      // restored copy. Deleting cannot be undone, so that wins.
      const kept = item.kind === 'account_deletion' && item.state !== 'cancelled'
        && (await db.query('SELECT 1 FROM account_deletions WHERE account_id=$1 AND cancelled_at>$2::timestamptz LIMIT 1', [item.subject, item.at])).rows.length > 0;
      if (kept) { result.alreadySo++; continue; }
      const changed = await db.transaction(async (client) => {
        // Someone changed this after the restore, before the files were read: the newer choice stays.
        // Except a member who came back from their own deactivation, not knowing that staff had made one.
        const newer = await client.query(`SELECT 1 FROM (SELECT at,state,lag(state) OVER (ORDER BY at) AS was FROM removal_log WHERE kind=$1 AND subject_id=$2 AND other_id IS NOT DISTINCT FROM $3::uuid) known
          WHERE ${AT} > $4 AND ($5<>'moderation' OR state='moderation' OR was='moderation') LIMIT 1`, [item.kind, item.subject, item.other, item.at, item.state]);
        return newer.rows.length ? false : applyOne(client, item);
      });
      const purged = item.kind === 'account_deletion' && item.state === 'completed' ? await purgeAgain(db, item) : false;
      if (changed || purged) result.applied++; else result.alreadySo++;
    } catch (error) {
      // One thing that cannot be applied does not hold back the rest. It is tried again, and
      // the caller keeps saying that the database has not caught up.
      failed.add(subjectKey(item));
      result.failed++;
      logEvent({ level: 'error', event: 'removal_not_applied', kind: item.kind, id: item.subject, error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' });
    }
  }
  const done = missing.filter((item) => !failed.has(subjectKey(item)));
  for (let i = 0; i < done.length; i += 1000)
    await db.query(`INSERT INTO removal_log(id,kind,subject_id,other_id,state,detail,at,exported_at)
      SELECT id,kind,subject,other,state,detail,at,now() FROM jsonb_to_recordset($1::jsonb) AS x(id uuid,kind text,subject uuid,other uuid,state text,detail jsonb,at timestamptz)
      ON CONFLICT (id) DO NOTHING`, [JSON.stringify(done.slice(i, i + 1000))]);
  return result;
}

/** Tables that keep their state in "status". Fixed names, never input. */
const STATUS_TABLES: Record<string, { table: string; states: readonly string[]; touch: boolean }> = {
  post: { table: 'posts', states: ['deleted', 'removed', 'hidden', 'returned'], touch: true },
  offering: { table: 'content_offerings', states: ['removed', 'hidden', 'returned', 'archived'], touch: true },
  comment: { table: 'post_comments', states: ['deleted', 'removed', 'hidden'], touch: false },
  message: { table: 'enquiry_messages', states: ['removed', 'hidden'], touch: false },
  review: { table: 'offering_reviews', states: ['removed', 'hidden'], touch: false },
  product_review: { table: 'shop_product_reviews', states: ['removed', 'hidden'], touch: false },
};

/** True when something changed. What does not exist in this copy needs nothing. */
async function applyOne(client: SqlClient, item: Removal): Promise<boolean> {
  const { kind, subject: id, other, state } = item;
  if (![id, item.id, ...(other ? [other] : [])].every((value) => UUID.test(value))) throw new Error('Unexpected id in a removal file.');
  const run = async (sql: string, params: unknown[]) => ((await client.query(sql, params)).rowCount ?? 0) > 0;

  if (HIDDEN_KINDS.has(kind)) return applyHidden(client, item);
  if (kind === 'account_deletion') return applyAccountDeletion(client, item);
  if (kind === 'block') {
    if (state === 'back') return run('DELETE FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [id, other]);
    const added = await run(`INSERT INTO account_blocks(blocker_account_id,blocked_account_id) SELECT a.id,b.id FROM accounts a, accounts b WHERE a.id=$1 AND b.id=$2 ON CONFLICT DO NOTHING`, [id, other]);
    if (!added) return false;
    await client.query('DELETE FROM account_follows WHERE (follower_account_id=$1 AND followee_account_id=$2) OR (follower_account_id=$2 AND followee_account_id=$1)', [id, other]);
    await client.query(`UPDATE post_attachments pa SET status='inactive',updated_at=now() FROM posts p
      WHERE p.id=pa.post_id AND ((p.account_id=$1 AND pa.provider_account_id=$2) OR (p.account_id=$2 AND pa.provider_account_id=$1))`, [id, other]);
    return true;
  }
  // Put back after the backup. What the backup shows stays: if it is still hidden there, staff or
  // the owner can put it back again. Showing something by mistake could not be undone.
  if (state === 'back') return false;
  if (kind === 'collection') {
    // The backup can hold a live post in it that was moved elsewhere later. Its collection stays then.
    const gone = await run(`UPDATE collections SET deleted_at=now(),link_token=NULL WHERE id=$1 AND deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM posts WHERE collection_id=$1 AND status NOT IN ('failed','removed','deleted'))`, [id]);
    if (gone) await client.query('UPDATE post_drafts SET collection_id=NULL WHERE collection_id=$1', [id]);
    return gone;
  }
  if (kind === 'media') {
    const gone = (await client.query<{ object_key: string | null; original_version_id: string | null; upload_key: string | null; derivative_key: string | null; small_key: string | null; share_key: string | null }>(
      `UPDATE media_assets SET status='deleted',deleted_at=now(),link_token=NULL,updated_at=now() WHERE id=$1 AND status<>'deleted'
       RETURNING object_key,original_version_id,upload_key,derivative_key,small_key,share_key`, [id])).rows[0];
    if (!gone) return false;
    await client.query('UPDATE post_drafts SET narration_asset_id=CASE WHEN narration_asset_id=$1 THEN NULL ELSE narration_asset_id END,details=CASE WHEN narration_asset_id=$1 THEN details-\'transcript\' ELSE details END,media_ids=array_remove(media_ids,$1::uuid) WHERE narration_asset_id=$1 OR $1::uuid=ANY(media_ids)', [id]);
    await queueFiles(client, [
      ...(gone.object_key ? [{ Key: gone.object_key, ...(gone.original_version_id ? { VersionId: gone.original_version_id } : {}) }] : []),
      ...[gone.upload_key, gone.derivative_key, gone.small_key, gone.share_key].filter((key): key is string => Boolean(key)).map((Key) => ({ Key })),
    ]);
    return true;
  }
  if ((kind === 'review' || kind === 'product_review') && state === 'deleted') return run(`DELETE FROM ${STATUS_TABLES[kind]!.table} WHERE id=$1`, [id]);

  const target = STATUS_TABLES[kind];
  if (!target?.states.includes(state)) throw new Error(`Unknown removal: ${kind} ${state}.`);
  const extra = kind === 'post' && state === 'deleted' ? ",deleted_at=now(),narration_transcript=NULL,private_context='',processing_message=NULL"
    : kind === 'offering' && state === 'archived' ? ',archived_at=coalesce(archived_at,now())' : '';
  const changed = await run(`UPDATE ${target.table} SET status=$2,version=version+1${target.touch ? ',updated_at=now()' : ''}${extra} WHERE id=$1 AND status<>$2 AND status<>'deleted'`, [id, state]);
  if (!changed) return false;
  if (kind === 'post') {
    await client.query("UPDATE post_attachments SET status='inactive',updated_at=now() WHERE post_id=$1 AND $2 IN ('deleted','removed')", [id, state]);
    // It may still be waiting to be published in this copy.
    await client.query("UPDATE jobs SET status='completed',lease_token=NULL,locked_until=NULL,updated_at=now() WHERE kind='publish-post' AND payload->>'postId'=$1 AND status<>'completed'", [id]);
  }
  if (kind === 'offering' && (state === 'removed' || state === 'archived')) await client.query("UPDATE post_attachments SET status='inactive',updated_at=now() WHERE offering_id=$1", [id]);
  if (kind === 'comment' && state === 'deleted') await client.query("UPDATE member_reports SET status='resolved',resolved_by='author_deleted',resolved_at=now() WHERE target_kind='comment' AND target_id=$1 AND status='pending'", [id]);
  return true;
}

/** The request with its own dates, or its end. Completed ones are left open here for purgeAgain. */
async function applyAccountDeletion(client: SqlClient, item: Removal): Promise<boolean> {
  const { subject: account, other: request, state, at, detail } = item;
  const cancelledAt = state === 'cancelled' ? at : null;
  const row = (await client.query<{ cancelled: boolean; completed: boolean }>('SELECT cancelled_at IS NOT NULL AS cancelled,completed_at IS NOT NULL AS completed FROM account_deletions WHERE id=$1 FOR UPDATE', [request])).rows[0];
  if (row) {
    if (state !== 'cancelled' || row.cancelled || row.completed) return false;
    await client.query('UPDATE account_deletions SET cancelled_at=$2 WHERE id=$1', [request, cancelledAt]);
    return true;
  }
  // The member may have asked again on the restored copy; one open request is enough.
  const added = await client.query(`INSERT INTO account_deletions(id,account_id,requested_at,due_at,cancelled_at,gives_up_credit)
    SELECT $1::uuid,a.id,$3::timestamptz,$4::timestamptz,$5::timestamptz,$6::boolean FROM accounts a WHERE a.id=$2
      AND ($5::timestamptz IS NOT NULL OR NOT EXISTS (SELECT 1 FROM account_deletions o WHERE o.account_id=a.id AND o.cancelled_at IS NULL AND o.completed_at IS NULL))`, [request, account, detail.requestedAt, detail.dueAt, cancelledAt, detail.givesUpCredit === true]);
  return (added.rowCount ?? 0) > 0;
}

/** Deletes an account that was already deleted once. True when it was still there. */
async function purgeAgain(db: Database, item: Removal): Promise<boolean> {
  const open = await db.query(`SELECT 1 FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM account_deletions WHERE id=$2 AND (cancelled_at IS NOT NULL OR completed_at IS NOT NULL))`, [item.subject, item.other]);
  if (!open.rows.length) return false;
  const done = await purgeDueAccounts(db, 1, { accountId: item.subject, gaveUpCredit: item.detail.givesUpCredit === true });
  for (const { keys } of done) await db.transaction((client) => queueFiles(client, keys));
  if (!done.length) throw new Error('The account could not be deleted again.');
  return true;
}

/** The files are normally gone already; the worker makes sure (M-071). Deleting twice is harmless. */
async function queueFiles(client: SqlClient, keys: readonly StoredKey[]) {
  for (const key of keys) await client.query('INSERT INTO storage_deletions(object_key,version_id) VALUES($1,$2)', [key.Key, key.VersionId ?? null]);
}

/**
 * The worker's part. It remembers the time it last wrote to the database; when the database shows
 * another one, it is a different copy (a restore, or simply a new start), so the files are read again.
 */
export class RemovalKeeper {
  private mark: string | null = null;
  constructor(private readonly db: Database, private readonly store: RemovalStore, private readonly tell: (result: CaughtUp) => void = () => {}) {}

  /** Throws while the database may still be behind. Nothing that cannot be undone may run until it returns. */
  async tick(): Promise<void> {
    const now = (await this.db.query<{ mark: string }>('SELECT checked_at::text AS mark FROM removal_log_state')).rows[0]?.mark ?? null;
    let failed = 0;
    if (this.mark === null || now !== this.mark) {
      this.mark = null;
      const missing = await missingRemovals(this.db, this.store);
      if (missing.length) {
        const result = await applyRemovals(this.db, missing);
        this.tell(result);
        failed = result.failed;
      }
    }
    // New removals are still copied out when an old one could not be applied.
    for (let i = 0; i < 50 && await exportRemovals(this.db, this.store) > 0; i++);
    if (failed) throw new Error(`${failed} removals could not be applied.`);
    this.mark = (await this.db.query<{ mark: string }>('UPDATE removal_log_state SET checked_at=clock_timestamp() RETURNING checked_at::text AS mark')).rows[0]?.mark ?? null;
  }
}

/**
 * For the operator, after a restore and before the site is opened again:
 *   node dist/removals.js --check   says how many removals this database does not know
 *   node dist/removals.js           removes them again, then says so
 *   --accept-missing-files          goes on although no removal file is there: they are lost for good
 * Ends with an error when the storage cannot be read, when the files are not there, or when something could not be removed.
 */
async function main() {
  if (!storageConfigured()) throw new Error('The file storage is not set up here, so removals cannot be checked.');
  const db = new DatabaseService();
  try {
    const store = removalStore(storageClient(), process.env.B2_BUCKET!, process.env.APP_ORIGIN);
    const files = await removalFiles(db, store);
    if (files.gone && !process.argv.includes('--accept-missing-files')) throw new Error('The removal files are not in the file storage. Copy the files back first, then run this again. Only if they are lost for good: --accept-missing-files.');
    if (files.absent.length) process.stderr.write(`NO REMOVAL FILE FOR ${files.absent.join(', ')}: check by hand what was removed from ${files.absent.at(-1)} on.\n`);
    const missing = await missingRemovals(db, store);
    if (process.argv.includes('--check')) { process.stdout.write(`REMOVALS ${missing.length ? 'BEHIND' : 'UP TO DATE'} missing=${missing.length}\n`); return; }
    const result = await applyRemovals(db, missing);
    process.stdout.write(`REMOVALS ${result.failed ? 'INCOMPLETE' : 'UP TO DATE'} missing=${result.missing} applied=${result.applied} already=${result.alreadySo} failed=${result.failed}\n`);
    if (result.failed) process.exitCode = 1;
  } finally { await db.onModuleDestroy(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main().catch((error) => { process.stderr.write(`REMOVALS NOT CHECKED: ${error instanceof Error ? error.message : 'unknown error'}\n`); process.exitCode = 1; });
