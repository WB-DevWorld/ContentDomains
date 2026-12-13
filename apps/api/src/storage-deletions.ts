import { DeleteObjectCommand, type S3Client } from '@aws-sdk/client-s3';

type Query = (sql: string, params?: unknown[]) => Promise<{ rows: any[]; rowCount?: number | null }>;
export type StoredObject = { Key: string; VersionId?: string };

/**
 * Deletes stored files now and, for any delete that fails (a B2 timeout, an outage),
 * records it so the worker retries until it succeeds (M-071). Deleting an object that
 * is already gone succeeds, so a retry is always safe.
 */
export async function deleteStoredObjects(db: { query: Query }, s3: Pick<S3Client, 'send'>, keys: readonly StoredObject[]): Promise<number> {
  let queued = 0;
  await Promise.all(keys.map(async (key) => {
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: process.env.B2_BUCKET, ...key }), { abortSignal: AbortSignal.timeout(5000) });
    } catch {
      queued++;
      await db.query('INSERT INTO storage_deletions(object_key,version_id,next_at) VALUES($1,$2,now()+interval \'1 minute\')', [key.Key, key.VersionId ?? null])
        .catch(() => undefined);
    }
  }));
  return queued;
}

/** Worker sweep: retries recorded deletes with backoff (1 min doubling, at most a day). */
export async function retryStorageDeletions(db: { query: Query }, s3: Pick<S3Client, 'send'>, limit = 100): Promise<{ deleted: number; failed: number }> {
  const due = (await db.query(
    'SELECT id,object_key,version_id,attempts FROM storage_deletions WHERE next_at<=now() ORDER BY next_at LIMIT $1', [limit])).rows as
    { id: string; object_key: string; version_id: string | null; attempts: number }[];
  let deleted = 0, failed = 0;
  for (const row of due) {
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: process.env.B2_BUCKET, Key: row.object_key, ...(row.version_id ? { VersionId: row.version_id } : {}) }),
        { abortSignal: AbortSignal.timeout(10000) });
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
