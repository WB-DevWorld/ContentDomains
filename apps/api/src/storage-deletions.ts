import { DeleteObjectCommand, type S3Client } from '@aws-sdk/client-s3';

type Query = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount?: number | null }>;
export type StoredObject = { Key: string; VersionId?: string };
/**
 * Where a queued delete goes. 'b2' is the private Backblaze bucket (the default, unchanged since
 * M-071); 'r2' is the public media copy (M-118), whose fixed address is also purged from the
 * Cloudflare cache once the object is gone.
 */
export type DeletionTarget = { provider: 'b2' | 'r2'; bucket: string | undefined; purge?: (url: string) => Promise<unknown> };
const B2: () => DeletionTarget = () => ({ provider: 'b2', bucket: process.env.B2_BUCKET });

/**
 * Deletes stored files now and, for any delete that fails (a B2 timeout, an outage),
 * records it so the worker retries until it succeeds (M-071). Deleting an object that
 * is already gone succeeds, so a retry is always safe.
 */
export async function deleteStoredObjects(db: { query: Query }, s3: Pick<S3Client, 'send'>, keys: readonly (StoredObject & { purgeUrl?: string })[], target: DeletionTarget = B2()): Promise<number> {
  let queued = 0;
  await Promise.all(keys.map(async ({ purgeUrl, ...key }) => {
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: target.bucket, ...key }), { abortSignal: AbortSignal.timeout(5000) });
      if (purgeUrl && target.purge) await target.purge(purgeUrl);
    } catch {
      queued++;
      await db.query(target.provider === 'b2'
        ? 'INSERT INTO storage_deletions(object_key,version_id,next_at) VALUES($1,$2,now()+interval \'1 minute\')'
        : 'INSERT INTO storage_deletions(object_key,version_id,next_at,provider,purge_url) VALUES($1,$2,now()+interval \'1 minute\',$3,$4)',
      target.provider === 'b2' ? [key.Key, key.VersionId ?? null] : [key.Key, key.VersionId ?? null, target.provider, purgeUrl ?? null])
        .catch(() => undefined);
    }
  }));
  return queued;
}

/** Worker sweep: retries recorded deletes with backoff (1 min doubling, at most a day). */
export async function retryStorageDeletions(db: { query: Query }, s3: Pick<S3Client, 'send'>, limit = 100, target: DeletionTarget = B2()): Promise<{ deleted: number; failed: number }> {
  const due = (await db.query(
    'SELECT id,object_key,version_id,attempts,purge_url FROM storage_deletions WHERE provider=$2 AND next_at<=now() ORDER BY next_at LIMIT $1', [limit, target.provider])).rows as
    { id: string; object_key: string; version_id: string | null; attempts: number; purge_url: string | null }[];
  let deleted = 0, failed = 0;
  for (const row of due) {
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: target.bucket, Key: row.object_key, ...(row.version_id ? { VersionId: row.version_id } : {}) }),
        { abortSignal: AbortSignal.timeout(10000) });
      if (row.purge_url && target.purge) await target.purge(row.purge_url);
      await db.query('DELETE FROM storage_deletions WHERE id=$1', [row.id]);
      deleted++;
    } catch {
      const minutes = Math.min(1440, 2 ** Math.min(row.attempts + 1, 11));
      await db.query("UPDATE storage_deletions SET attempts=attempts+1,next_at=now()+make_interval(mins => $2) WHERE id=$1", [row.id, minutes]);
      failed++;
    }
  }
  return { deleted, failed };
}
