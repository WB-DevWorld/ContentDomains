import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ContentService } from '../dist/content/content.service.js';
import { AccountDataService } from '../dist/content/account-data.js';

// M-146: the styles a member likes, asked once, put first in For you.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const content = new ContentService(database);
const actor = (handle: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Pro', displayName: `Name of ${handle}`, handle });
const owner = actor('owner_ama'), reader = actor('reader_esi');
const place = randomUUID(), collection = randomUUID();

before(async () => {
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()) await pg.exec(await readFile(new URL(file, migrations), 'utf8'));
  for (const person of [owner, reader]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan,handle) VALUES($1,'personal',$2,'Pro',$3)", [person.accountId, person.displayName, person.handle]);
    await sql.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,'https://interest.example.test',$4,$2,$3)", [person.identityId, person.accountId, person.displayName, person.identityId]);
  }
  await sql.query("INSERT INTO places(id,name,country_code,kind,is_fine,status,source) VALUES($1,'Interest place','GH','neighbourhood',true,'approved','test-fixture')", [place]);
  await sql.query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'Interests')", [collection, owner.accountId]);
});
after(async () => { await pg.close(); });


async function post(style: string | null, daysAgo: number) {
  const asset = randomUUID(), id = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,'audio','ready','fixture.m4a',$3,$4,'audio/mp4',500,61,now()+interval '1 hour')`, [asset, owner.accountId, 'original/' + asset, 'upload/' + asset]);
  await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,private_context,narration_asset_id,status,published_at,style_category)
    VALUES($1,$2,$3,'f',$4,$5,'Hair','',$6,'published',now()-make_interval(days=>$7),$8)`, [id, owner.accountId, randomUUID(), collection, place, asset, daysAgo, style]);
  return id;
}

test('a member is asked once; what they like comes first on every page, for them only', async () => {
  const [wigs, plain, braidsOld, locs] = [await post('Wigs', 1), await post(null, 2), await post('Braids', 9), await post('Locs', 5)];
  const feed = async (query = {}, viewer: string | null = reader.accountId) => content.listPosts({ mode: 'discover', ...query }, undefined, viewer ?? undefined) as any;
  const ids = (page: any) => page.items.map((item: any) => item.id);
  let page = await feed();
  assert.deepEqual([page.interestsAsked, ids(page)], [false, [wigs, plain, locs, braidsOld]]);
  assert.equal('interestsAsked' in await feed({}, null), false);
  assert.equal('interestsAsked' in (await content.listPosts({ mode: 'surprise', seed: '4' }, undefined, reader.accountId) as any), false);
  await assert.rejects(content.setInterests(reader as any, { interests: ['Nails'] }), /from the styles/);
  await assert.rejects(content.setInterests(reader as any, {}), /from the styles/);
  assert.deepEqual(await content.setInterests(reader as any, { interests: ['Locs', 'Braids', 'Locs'] }), { interests: ['Braids', 'Locs'] });
  page = await feed({ limit: '1' });
  const seen = [...ids(page)];
  assert.equal(page.interestsAsked, true);
  while (page.nextCursor) { page = await feed({ limit: '1', cursor: page.nextCursor }); seen.push(...ids(page)); }
  assert.deepEqual(seen, [locs, braidsOld, wigs, plain]);
  assert.deepEqual(ids(await feed({}, null)), [wigs, plain, locs, braidsOld]);
  const copy = await new AccountDataService(database).exportData(reader as any) as any;
  assert.deepEqual(copy.account.interests, ['Braids', 'Locs']);
  // Skipping counts as an answer.
  await content.setInterests(reader as any, { interests: [] });
  page = await feed();
  assert.deepEqual([page.interestsAsked, ids(page)], [true, [wigs, plain, locs, braidsOld]]);
});
