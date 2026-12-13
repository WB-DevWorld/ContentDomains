import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { deleteStoredObjects, retryStorageDeletions } from '../dist/storage-deletions.js';

test('failed stored-file deletes are recorded and retried with backoff until they succeed (M-071)', async () => {
  const pg = new PGlite();
  await pg.exec(`CREATE TABLE jobs(id uuid, kind text, payload jsonb, status text, updated_at timestamptz);
    CREATE TABLE media_assets(id uuid, kind text, status text, waveform jsonb, created_at timestamptz);`);
  await pg.exec(await readFile(new URL('../migrations/0046_reliability.sql', import.meta.url), 'utf8'));
  const db = { query: async (sql: string, params: unknown[] = []) => { const r = await pg.query(sql, params); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; } };
  let failing = new Set(['b', 'c']);
  const deleted: string[] = [];
  const s3 = { send: async (command: any) => { const key = command.input.Key; if (failing.has(key)) throw new Error('B2 timeout'); deleted.push(key); return {}; } };
  assert.equal(await deleteStoredObjects(db, s3 as any, [{ Key: 'a' }, { Key: 'b' }, { Key: 'c', VersionId: 'v1' }]), 2);
  assert.deepEqual(deleted, ['a']);
  // Not due yet: nothing is retried before a minute has passed.
  assert.deepEqual(await retryStorageDeletions(db, s3 as any), { deleted: 0, failed: 0 });
  await db.query("UPDATE storage_deletions SET next_at=now()-interval '1 second'");
  failing = new Set(['c']);
  assert.deepEqual(await retryStorageDeletions(db, s3 as any), { deleted: 1, failed: 1 });
  const left = (await db.query('SELECT object_key,version_id,attempts,next_at>now() AS later FROM storage_deletions')).rows;
  assert.deepEqual(left.map(r => [r.object_key, r.version_id, r.attempts, r.later]), [['c', 'v1', 1, true]]);
  await db.query("UPDATE storage_deletions SET next_at=now()-interval '1 second'");
  failing = new Set();
  assert.deepEqual(await retryStorageDeletions(db, s3 as any), { deleted: 1, failed: 0 });
  assert.equal((await db.query('SELECT count(*)::int AS n FROM storage_deletions')).rows[0].n, 0);
  await pg.close();
});
