import { HeadObjectCommand, type HeadObjectCommandOutput, type S3Client } from '@aws-sdk/client-s3';
import { pathToFileURL } from 'node:url';
import { Pool } from 'pg';
import { storageClient, storageConfigured } from './media.js';

// Uploads that were started and never finished (M-242). This only looks: it changes nothing in the
// database and nothing in the file storage, and no part of Matlao starts it by itself.
//
// The upload address takes a whole file or nothing, so a file found here arrived completely and only
// its last step is missing. Until it is removed its owner can still press Resume and keep it.

type Query = (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>;
type Row = { id: string; upload_key: string; object_key: string; bytes: string; ended: string; in_use: boolean };
export type Unfinished = {
  days: number;
  /** The file is waiting in the storage and nothing uses it: what a clean-up would remove. */
  waiting: { id: string; bytes: number; ended: string }[];
  /** Nothing ever arrived: only the place kept for it, which still counts in the member's storage. */
  empty: number; emptyBytes: number;
  /** Left alone, with the reason. */
  kept: { inUse: number; originalSaved: number; unclear: number };
  /** There were more than one run looks at. */
  more: boolean;
};

/** The same test as `recoverable` in media.ts: the owner could still resume it, and it was never checked. */
const UNFINISHED = `m.status='failed' AND m.derivative_key IS NULL AND m.duration_seconds IS NULL
  AND NOT EXISTS(SELECT 1 FROM jobs j WHERE j.kind='process-media' AND j.payload->>'assetId'=m.id::text)`;
/** Any place that names the file, also a failed or deleted post: unknown means protected. */
const IN_USE = `EXISTS(SELECT 1 FROM posts p WHERE p.narration_asset_id=m.id)
  OR EXISTS(SELECT 1 FROM post_media pm WHERE pm.asset_id=m.id)
  OR EXISTS(SELECT 1 FROM offering_media om WHERE om.asset_id=m.id)
  OR EXISTS(SELECT 1 FROM accounts a WHERE a.portrait_asset_id=m.id)
  OR EXISTS(SELECT 1 FROM post_drafts d WHERE d.narration_asset_id=m.id OR m.id=ANY(d.media_ids))
  OR EXISTS(SELECT 1 FROM media_shares s WHERE s.asset_id=m.id)
  OR EXISTS(SELECT 1 FROM transcript_versions v WHERE v.asset_id=m.id)`;

export const MIN_DAYS = 3;
export const DEFAULT_DAYS = 7;

/** What the storage holds at this address; null when it says for certain that nothing is there. */
async function head(s3: Pick<S3Client, 'send'>, key: string): Promise<HeadObjectCommandOutput | null> {
  try {
    return await s3.send(new HeadObjectCommand({ Bucket: process.env.B2_BUCKET, Key: key }), { abortSignal: AbortSignal.timeout(10000) }) as HeadObjectCommandOutput;
  } catch (error) {
    if ((error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode === 404) return null;
    throw error;
  }
}

export async function listUnfinishedUploads(db: { query: Query }, s3: Pick<S3Client, 'send'>, days = DEFAULT_DAYS, limit = 1000): Promise<Unfinished> {
  if (!Number.isInteger(days) || days < MIN_DAYS || days > 3650) throw new Error(`The number of days must be a whole number of at least ${MIN_DAYS}.`);
  const rows = (await db.query(`SELECT m.id,m.upload_key,m.object_key,m.byte_length::text AS bytes,
      to_char(m.upload_expires_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS ended,(${IN_USE}) AS in_use
    FROM media_assets m WHERE ${UNFINISHED} AND m.upload_expires_at<now()-make_interval(days=>$1)
    ORDER BY m.upload_expires_at,m.id LIMIT $2`, [days, limit + 1])).rows as Row[];
  const found: Unfinished = { days, waiting: [], empty: 0, emptyBytes: 0, kept: { inUse: 0, originalSaved: 0, unclear: 0 }, more: rows.length > limit };
  const queue = rows.slice(0, limit);
  const look = async (row: Row) => {
    if (row.in_use) { found.kept.inUse++; return; }
    try {
      // The copy to the permanent place can succeed although its answer was lost. Such a file is saved.
      if (await head(s3, row.object_key)) { found.kept.originalSaved++; return; }
      const file = await head(s3, row.upload_key);
      if (!file) { found.empty++; found.emptyBytes += Number(row.bytes); return; }
      if (typeof file.ContentLength !== 'number') { found.kept.unclear++; return; }
      found.waiting.push({ id: row.id, bytes: file.ContentLength, ended: row.ended });
    } catch { found.kept.unclear++; }
  };
  await Promise.all(Array.from({ length: 5 }, async () => { for (let row = queue.shift(); row; row = queue.shift()) await look(row); }));
  found.waiting.sort((a, b) => a.ended.localeCompare(b.ended) || a.id.localeCompare(b.id));
  return found;
}

const mb = (bytes: number) => `${(bytes / 1e6).toFixed(1)} MB`;
export function describeUnfinished(r: Unfinished): string {
  const total = r.waiting.reduce((sum, f) => sum + f.bytes, 0);
  return [
    `UNFINISHED UPLOADS older than ${r.days} days. This is a list only: nothing was changed or removed.`,
    `Files waiting in the storage that a clean-up would remove: ${r.waiting.length}, ${mb(total)}`,
    ...r.waiting.slice(0, 200).map(f => `  ${f.ended}  ${mb(f.bytes).padStart(10)}  ${f.id}`),
    ...(r.waiting.length > 200 ? [`  and ${r.waiting.length - 200} more`] : []),
    ...(r.waiting.length ? ['  Their owners can still press Resume and keep them.'] : []),
    `Places kept for a file that never arrived: ${r.empty}. They use no storage, but count ${mb(r.emptyBytes)} against their members' limits.`,
    `Left alone: ${r.kept.inUse} named by a post, draft, service or profile; ${r.kept.originalSaved} already saved for good; ${r.kept.unclear} the storage gave no clear answer about.`,
    ...(r.more ? ['There are more than one run looks at, so the numbers above are the oldest ones only.'] : []),
  ].join('\n') + '\n';
}

/** For the operator, in the worker's container: node dist/unfinished-uploads.js [--days 7] */
async function main() {
  const args = process.argv.slice(2);
  const known = args.length === 0 || args.length === 2 && args[0] === '--days' && /^\d{1,4}$/.test(args[1]);
  if (!known) throw new Error('Use: unfinished-uploads.js [--days <number>]');
  if (!storageConfigured()) throw new Error('The file storage is not set up here.');
  if (!process.env.DATABASE_URL) throw new Error('There is no database address here.');
  // The database itself refuses any change on this connection.
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1, connectionTimeoutMillis: 5000, statement_timeout: 30000, options: '-c default_transaction_read_only=on' });
  try { process.stdout.write(describeUnfinished(await listUnfinishedUploads(db, storageClient(), args.length ? Number(args[1]) : DEFAULT_DAYS))); }
  finally { await db.end(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main().catch((error) => { process.stderr.write(`UNFINISHED UPLOADS NOT LISTED: ${error instanceof Error ? error.message : 'unknown error'}\n`); process.exitCode = 1; });
