import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { fileURLToPath } from 'node:url';
import { LOCK_WAIT_SECONDS, whenFree } from './migrate-locks.js';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000});
const c = await pool.connect();
let running = '';
try {
  await c.query("SELECT pg_advisory_lock(1835627631)");
  await c.query(`SET lock_timeout='${LOCK_WAIT_SECONDS}s'`);
  await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
  const dir = fileURLToPath(new URL('../migrations/', import.meta.url));
  for (const name of (await readdir(dir)).filter(n=>/^\d+.*\.sql$/.test(n)).sort()) {
    const sql = await readFile(dir+'/'+name,'utf8');
    const sha = createHash('sha256').update(sql).digest('hex');
    const existing = await c.query('SELECT sha256 FROM schema_migrations WHERE name=$1',[name]);
    if (existing.rows[0]) { if(existing.rows[0].sha256!==sha) throw new Error('Applied migration changed: '+name); continue; }
    running = name;
    await whenFree(name, async () => {
      await c.query('BEGIN');
      try {
        await c.query(sql);
        await c.query('INSERT INTO schema_migrations(name,sha256) VALUES($1,$2)',[name,sha]);
        await c.query('COMMIT');
        process.stdout.write('Applied '+name+'\n');
      } catch(e) { await c.query('ROLLBACK'); throw e; }
    });
  }
} catch(e) {
  // Node prints the whole error into the release's log. These two fields can hold a member's row, and
  // so can the message when a stored value doesn't fit (class 22).
  if (e instanceof pg.DatabaseError) {
    if (e.code?.startsWith('22')) throw new Error('A stored value does not fit the migration '+running+' ('+e.code+')');
    delete e.detail; delete e.where;
  }
  throw e;
} finally {
  await c.query('SELECT pg_advisory_unlock(1835627631)').catch(()=>{});
  c.release(); await pool.end();
}

