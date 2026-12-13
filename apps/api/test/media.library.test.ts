import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { MediaService, libraryFilters } from '../dist/media.js';

test('library organisation filters by type, use and file name, in either order, across pages', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) await db.exec(await readFile(new URL(file, migrations), 'utf8'));
  const database = { query: async (sql: string, params: unknown[] = []) => { const r = await db.query(sql, params); return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }; } };
  const owner = randomUUID(), other = randomUUID();
  for (const id of [owner, other]) await db.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','Library member','Pro')", [id]);
  const auth = { requireAccount: async (req: any) => ({ accountId: req.accountId, identityId: randomUUID(), plan: 'Pro', displayName: 'Library member' }) };
  const media = new MediaService(database as any, auth as any);
  const req = (accountId: string) => ({ accountId, headers: {} } as any);
  let minute = 0;
  async function asset(account: string, kind: string, name: string) {
    const id = randomUUID();
    await db.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at,created_at)
      VALUES($1,$2,$3,'ready',$4,$5,$6,$7,10,90,now()+interval '1 hour',$8)`,
      [id, account, kind, name, 'o/' + id, 'u/' + id, kind === 'audio' ? 'audio/mpeg' : kind === 'video' ? 'video/mp4' : 'image/webp', new Date(Date.UTC(2026, 11, 1, 0, minute++))]);
    return id;
  }
  const braids = await asset(owner, 'image', 'Braids_front.jpg');
  const twists = await asset(owner, 'image', 'twists 100%.jpg');
  const clip = await asset(owner, 'video', 'braids clip.mp4');
  const voice = await asset(owner, 'audio', 'voice note.m4a');
  await asset(other, 'image', 'braids elsewhere.jpg');
  const collection = randomUUID(), place = randomUUID(), postId = randomUUID();
  await db.query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'Library test')", [collection, owner]);
  await db.query("INSERT INTO places(id,name,country_code,is_fine,status) VALUES($1,'Fixture','GH',true,'approved')", [place]);
  await db.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,narration_asset_id,status,narration_visibility)
    VALUES($1,$2,$6,'fixture',$3,$4,$5,'published','public')`, [postId, owner, collection, place, voice, postId]);
  await db.query('INSERT INTO post_media(post_id,asset_id,position) VALUES($1,$2,0)', [postId, braids]);
  const ids = async (query: Record<string, unknown>) => (await media.list(req(owner), undefined, query)).items.map((item: any) => item.id);
  assert.deepEqual(await ids({}), [voice, clip, twists, braids]);
  assert.deepEqual(await ids({ sort: 'oldest' }), [braids, twists, clip, voice]);
  assert.deepEqual(await ids({ kind: 'image' }), [twists, braids]);
  assert.deepEqual(await ids({ use: 'used' }), [voice, braids]);
  assert.deepEqual(await ids({ use: 'unused', kind: 'all' }), [clip, twists]);
  assert.deepEqual(await ids({ q: 'BRAIDS' }), [clip, braids]);
  assert.deepEqual(await ids({ q: '100%' }), [twists]);
  assert.deepEqual(await ids({ q: '_' }), [braids]);
  assert.throws(() => libraryFilters({ kind: 'document' }), /File type/);
  assert.throws(() => libraryFilters({ q: ['x'] }), /Search must be text/);
  // The oldest-first cursor continues forwards.
  const first = await db.query<{ created_at: Date }>('SELECT created_at FROM media_assets WHERE id=$1', [twists]);
  const { encodeCursor } = await import('../dist/content/content.policy.js');
  const after = (await media.list(req(owner), encodeCursor(first.rows[0].created_at, twists), { sort: 'oldest' })).items.map((item: any) => item.id);
  assert.deepEqual(after, [clip, voice]);
  // M-095: the library meter reads storage used against the plan's allowance.
  const usage: any = await media.usage(req(owner));
  assert.equal(usage.plan, 'Pro');
  assert.equal(usage.usedBytes, 40);
  assert.ok(usage.allowanceBytes > 0);
  assert.equal((await media.usage(req(other)) as any).usedBytes, 10);
});
