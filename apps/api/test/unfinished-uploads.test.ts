import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { describeUnfinished, listUnfinishedUploads } from '../dist/unfinished-uploads.js';

const DAY = 86_400_000;

test('unfinished uploads are listed, and nothing else is', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) await db.exec(await readFile(new URL(file, migrations), 'utf8'));
  const owner = randomUUID();
  await db.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','Fixture member','Pro')", [owner]);
  const stored = new Map<string, number | 'broken'>();
  async function upload(o: { status?: string; days?: number; file?: number | 'broken'; original?: boolean; checked?: boolean; length?: number | null } = {}) {
    const id = randomUUID();
    await db.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at)
      VALUES($1,$2,'image',$3,'My private name.jpg',$4,$5,'image/jpeg',2000000,$6,$7)`,
    [id, owner, o.status ?? 'failed', `originals/${owner}/${id}`, `incoming/${owner}/${id}`, o.length ?? null, new Date(Date.now() - (o.days ?? 10) * DAY)]);
    if (o.file !== undefined) stored.set(`incoming/${owner}/${id}`, o.file);
    if (o.original) stored.set(`originals/${owner}/${id}`, 2000000);
    if (o.checked) await db.query("INSERT INTO jobs(kind,payload,status) VALUES('process-media',$1,'failed')", [JSON.stringify({ assetId: id })]);
    return id;
  }
  const commands: string[] = [];
  const s3 = { send: async (command: any) => {
    commands.push(command.constructor.name);
    const size = stored.get(command.input.Key);
    if (size === undefined) throw Object.assign(new Error('not there'), { $metadata: { httpStatusCode: 404 } });
    if (size === 'broken') throw Object.assign(new Error('denied'), { $metadata: { httpStatusCode: 403 } });
    return { ContentLength: size };
  } } as any;
  // Every query of the list runs where the database refuses changes, as in the command itself.
  const queries = { query: async (sql: string, params: unknown[] = []) => db.transaction(async tx => { await tx.exec('SET TRANSACTION READ ONLY'); return tx.query(sql, params); }) } as any;

  const old = await upload({ days: 20, file: 2000000 }), newer = await upload({ days: 8, file: 2000000 });
  await upload({ days: 5, file: 2000000 });                                      // not old enough
  for (const status of ['pending', 'uploaded', 'processing', 'ready', 'deleted']) await upload({ status, file: 2000000 });
  await upload({ file: 2000000, checked: true });                                // refused after its check
  await upload({ file: 2000000, length: 12 });                                   // was read once
  await upload({ file: 2000000, original: true });                               // saved, only the answer was lost
  await upload({ file: 'broken' });                                              // no clear answer
  await upload(); await upload();                                                // nothing ever arrived
  const drafted = await upload({ file: 2000000 }), portrait = await upload({ file: 2000000 });
  await db.query('INSERT INTO post_drafts(account_id,generation,version,media_ids) VALUES($1,gen_random_uuid(),1,ARRAY[$2::uuid])', [owner, drafted]);
  await db.query('UPDATE accounts SET portrait_asset_id=$2 WHERE id=$1', [owner, portrait]);

  const before = (await db.query('SELECT * FROM media_assets ORDER BY id')).rows;
  const found = await listUnfinishedUploads(queries, s3);
  assert.deepEqual(found.waiting.map(f => f.id), [old, newer]);
  assert.deepEqual(found.kept, { inUse: 2, originalSaved: 1, unclear: 1 });
  assert.equal(found.empty, 2); assert.equal(found.emptyBytes, 4000000); assert.equal(found.more, false);
  assert.deepEqual([...new Set(commands)], ['HeadObjectCommand'], 'the storage is only asked');
  assert.deepEqual((await db.query('SELECT * FROM media_assets ORDER BY id')).rows, before);

  const text = describeUnfinished(found);
  assert.match(text, /list only: nothing was changed or removed/);
  assert.match(text, /would remove: 2, 4\.0 MB/);
  assert.ok(!text.includes('My private name') && !text.includes(owner), 'no file name and no member');

  assert.equal((await listUnfinishedUploads(queries, s3, 7, 1)).more, true);
  assert.deepEqual((await listUnfinishedUploads(queries, s3, 15)).waiting.map(f => f.id), [old]);
  for (const days of [0, 2, 2.5, Number.NaN]) await assert.rejects(listUnfinishedUploads(queries, s3, days), /at least 3/);
});
