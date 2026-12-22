import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ContentService } from '../dist/content/content.service.js';
import { ContentEngagementService } from '../dist/content/content.engagement.js';
import { purgeDueAccounts } from '../dist/content/account-data.js';
import { handlesIn } from '../dist/content/mentions.js';
import { groupOf } from '../dist/push/push-policy.js';

// M-146: @mentions in comments.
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
const engagement = new ContentEngagementService(database, content);
const actor = (handle: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Pro', displayName: `Name of ${handle}`, handle });
const owner = actor('owner_ama'), writer = actor('writer_esi'), kofi = actor('kofi_b'), yaw = actor('yaw_k'), adwoa = actor('adwoa_1');
const place = randomUUID(), collection = randomUUID();

before(async () => {
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()) await pg.exec(await readFile(new URL(file, migrations), 'utf8'));
  for (const person of [owner, writer, kofi, yaw, adwoa]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan,handle) VALUES($1,'personal',$2,'Pro',$3)", [person.accountId, person.displayName, person.handle]);
    await sql.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,'https://mention.example.test',$4,$2,$3)", [person.identityId, person.accountId, person.displayName, person.identityId]);
  }
  await sql.query("INSERT INTO places(id,name,country_code,kind,is_fine,status,source) VALUES($1,'Mention place','GH','neighbourhood',true,'approved','test-fixture')", [place]);
  await sql.query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'Mentions')", [collection, owner.accountId]);
});
after(async () => { await pg.close(); });

async function post(visibility = 'public') {
  const asset = randomUUID(), id = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,'audio','ready','fixture.m4a',$3,$4,'audio/mp4',500,61,now()+interval '1 hour')`, [asset, owner.accountId, 'original/' + asset, 'upload/' + asset]);
  await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,private_context,narration_asset_id,status,published_at,visibility)
    VALUES($1,$2,$3,'f',$4,$5,'Braids','',$6,'published',now(),$7)`, [id, owner.accountId, randomUUID(), collection, place, asset, visibility]);
  return id;
}
const say = async (postId: string, message: string, extra = {}, who = writer) => (await engagement.createComment(who as any, postId, { message, clientRequestId: randomUUID(), ...extra })).comment as any;
const heard = async (commentId: string) => (await sql.query("SELECT account_id,kind FROM notifications WHERE event_key LIKE '%'||$1||'%' ORDER BY kind", [commentId])).rows;
const names = (comment: any) => comment.mentions.map((mention: any) => mention.handle);

test('handles are read out of a text; addresses and links name nobody', () => {
  assert.deepEqual(handlesIn('@Kofi_b and (@yaw_k), @kofi_b again. me@kofi_b.com https://x.test/@yaw_k @ab @@yaw_k'), ['kofi_b', 'yaw_k']);
  assert.equal(handlesIn(Array.from({ length: 9 }, (_, i) => `@person${i}`).join(' ')).length, 5);
});

test('a mention links to the person, tells them once and follows them to a new handle', async () => {
  const id = await post();
  const comment = await say(id, 'Ask @Kofi_b, @nobody_here and @writer_esi. Thanks @owner_ama');
  assert.deepEqual(names(comment), ['kofi_b', 'owner_ama', 'writer_esi']);
  // The owner hears of the comment once; the writer is not told about themselves.
  assert.deepEqual(await heard(comment.id), [{ account_id: owner.accountId, kind: 'comment' }, { account_id: kofi.accountId, kind: 'mention' }]);
  assert.equal(groupOf('mention'), 'comments');
  const reply = await say(id, '@writer_esi and @yaw_k yes', { parentId: comment.id }, kofi);
  assert.deepEqual((await heard(reply.id)).map((row: any) => row.kind), ['comment', 'mention', 'reply']);
  await sql.query("UPDATE accounts SET handle='kofi_new' WHERE id=$1", [kofi.accountId]);
  await sql.query("UPDATE accounts SET handle='kofi_b' WHERE id=$1", [adwoa.accountId]);
  const again = (await engagement.comments(id, {})).items.find((item: any) => item.id === comment.id) as any;
  assert.equal(again.mentions.find((mention: any) => mention.handle === 'kofi_b').accountId, kofi.accountId);
  await sql.query("UPDATE accounts SET handle='adwoa_1' WHERE id=$1", [adwoa.accountId]);
  await sql.query("UPDATE accounts SET handle='kofi_b' WHERE id=$1", [kofi.accountId]);
});

test('no mention across a block, on a post the person cannot open, or of a closed profile', async () => {
  const id = await post(), hidden = await post('private');
  assert.deepEqual(await heard((await say(hidden, 'Look @kofi_b', {}, owner)).id), []);
  await engagement.block(kofi as any, writer.accountId);
  await engagement.block(owner as any, yaw.accountId);
  const comment = await say(id, '@kofi_b @yaw_k @adwoa_1');
  assert.deepEqual(names(comment), ['adwoa_1']);
  assert.deepEqual((await heard(comment.id)).map((row: any) => row.kind), ['comment', 'mention']);
  // Someone who blocks the person later no longer gets a link to them.
  await engagement.block(yaw as any, adwoa.accountId);
  await sql.query('DELETE FROM account_blocks WHERE blocker_account_id=$1', [owner.accountId]);
  assert.deepEqual((await engagement.comments(id, {}, yaw.accountId)).items.map(names), [[]]);
  assert.deepEqual((await engagement.comments(id, {})).items.map(names), [['adwoa_1']]);
  await sql.query("UPDATE accounts SET deactivated_at=now(),deactivated_by='owner' WHERE id=$1", [adwoa.accountId]);
  assert.deepEqual((await engagement.comments(id, {})).items.map(names), [[]]);
  assert.deepEqual((await content.findPeopleToShare(writer as any, { q: '@adwoa', handles: '1' })).items, []);
  await sql.query('UPDATE accounts SET deactivated_at=NULL,deactivated_by=NULL WHERE id=$1', [adwoa.accountId]);
  assert.deepEqual((await content.findPeopleToShare(writer as any, { q: '@adwoa', handles: '1' })).items.map((person: any) => person.handle), ['adwoa_1']);
});

test('the picker puts a handle that starts with the letters before a name that only contains them', async () => {
  await sql.query("UPDATE accounts SET display_name='A person with yaw inside' WHERE id=$1", [adwoa.accountId]);
  assert.deepEqual((await content.findPeopleToShare(writer as any, { q: 'yaw', handles: '1' })).items.map((person: any) => person.handle), ['yaw_k', 'adwoa_1']);
});

test('deleting an account removes the mentions of it', async () => {
  await sql.query("INSERT INTO account_deletions(id,account_id,requested_by,requested_at,due_at) VALUES($1,$2,$3,now()-interval '31 days',now()-interval '1 day')", [randomUUID(), adwoa.accountId, adwoa.identityId]);
  await purgeDueAccounts(database);
  assert.equal((await sql.query('SELECT 1 FROM comment_mentions WHERE account_id=$1', [adwoa.accountId])).rows.length, 0);
});
