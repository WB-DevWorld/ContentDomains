import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ContentService } from '../dist/content/content.service.js';
import { ContentEngagementService } from '../dist/content/content.engagement.js';
import { AccountDataService, purgeDueAccounts, DELETED_NAME } from '../dist/content/account-data.js';

const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const content = new ContentService(database as any);
const engagement = new ContentEngagementService(database as any, content);
const data = new AccountDataService(database as any);
const actor = (plan: string, displayName: string, kind = 'personal') => ({ identityId: randomUUID(), accountId: randomUUID(), plan, displayName, kind });
const member = actor('Pro', 'Leaving member'), friend = actor('Pro', 'Staying friend'), org = actor('Pro', 'A studio', 'organization');
const placeId = randomUUID();
let friendPost = '', ownPost = '', ownAsset = '';

before(async () => {
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) await pg.exec(await readFile(new URL(file, migrations), 'utf8'));
  for (const person of [member, friend, org]) {
    await sql.query('INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,$2,$3,$4)', [person.accountId, person.kind, person.displayName, person.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [person.identityId, 'https://data.example.test', person.identityId, person.accountId, person.displayName]);
  }
  await sql.query("INSERT INTO places(id,name,country_code,kind,is_fine,status,source) VALUES($1,'Data test neighbourhood','GH','neighbourhood',true,'approved','test-fixture')", [placeId]);
  const post = async (owner: typeof member) => {
    const collection = randomUUID(), asset = randomUUID(), id = randomUUID();
    await sql.query('INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3)', [collection, owner.accountId, 'Collection ' + id.slice(0, 6)]);
    await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at)
      VALUES($1,$2,'audio','ready','fixture.m4a',$3,$4,'audio/mp4',500,61,now()+interval '1 hour')`, [asset, owner.accountId, 'original/' + asset, 'upload/' + asset]);
    await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,private_context,narration_asset_id,status,published_at)
      VALUES($1,$2,$3,'f',$4,$5,'A caption','PRIVATE NOTES',$6,'published',now())`, [id, owner.accountId, randomUUID(), collection, placeId, asset]);
    return { id, asset };
  };
  friendPost = (await post(friend)).id;
  const mine = await post(member); ownPost = mine.id; ownAsset = mine.asset;
  await sql.query("UPDATE accounts SET handle='leaving_member',bio='About me' WHERE id=$1", [member.accountId]);
});
after(async () => { await pg.close(); });

test('members download their own data', async () => {
  await engagement.createComment(member, friendPost, { message: 'A comment I wrote.', clientRequestId: randomUUID() });
  await engagement.setFollow(member, friend.accountId, true);
  await engagement.setFollow(friend, member.accountId, true);
  await engagement.setSave(member, friendPost, true);
  const exported: any = await data.exportData(member);
  assert.equal(exported.format, 'matlao-export-1');
  assert.equal(exported.account.handle, 'leaving_member');
  assert.deepEqual(exported.posts.map((p: any) => [p.id, p.privateContext]), [[ownPost, 'PRIVATE NOTES']]);
  assert.deepEqual(exported.media.map((m: any) => m.id), [ownAsset]);
  assert.deepEqual(exported.comments.map((c: any) => c.body), ['A comment I wrote.']);
  assert.deepEqual(exported.following.map((f: any) => f.displayName), [friend.displayName]);
  assert.equal(exported.followerCount, 1);
  assert.deepEqual(exported.saved.map((s: any) => s.postId), [friendPost]);
  // Another member's private notes and identity never appear.
  const text = JSON.stringify(exported);
  assert.equal(text.includes(friend.identityId), false);
  assert.equal(exported.posts.some((p: any) => p.id === friendPost), false);
});

test('deleting waits 30 days, can be cancelled, then removes the member and nothing else (M-062)', async () => {
  await assert.rejects(data.requestDeletion(member, { confirm: 'delete' }), /Type DELETE/);
  await assert.rejects(data.requestDeletion(org, { confirm: 'DELETE' }), /Organisation accounts/);
  const asked: any = await data.requestDeletion(member, { confirm: 'DELETE' });
  assert.equal(Math.round((Date.parse(asked.deletion.dueAt) - Date.parse(asked.deletion.requestedAt)) / 86400000), 30);
  assert.equal((await data.requestDeletion(member, { confirm: 'DELETE' }) as any).deletion.dueAt, asked.deletion.dueAt);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM notifications WHERE account_id=$1 AND kind='account'", [member.accountId])).rows[0].n, 1);
  await data.cancelDeletion(member);
  assert.equal(await data.deletion(member), null);
  await assert.rejects(data.cancelDeletion(member), /no deletion/);
  await data.requestDeletion(member, { confirm: 'DELETE' });

  // Nothing happens before the 30 days pass.
  assert.deepEqual(await purgeDueAccounts(database as any), []);
  assert.equal((await sql.query("SELECT status FROM posts WHERE id=$1", [ownPost])).rows[0].status, 'published');
  await sql.query("UPDATE account_deletions SET requested_at=requested_at-interval '31 days',due_at=due_at-interval '31 days' WHERE account_id=$1 AND completed_at IS NULL AND cancelled_at IS NULL", [member.accountId]);
  const done = await purgeDueAccounts(database as any);
  assert.deepEqual(done.map((d) => d.accountId), [member.accountId]);
  assert.deepEqual(done[0].keys.map((k) => k.Key).sort(), ['original/' + ownAsset, 'upload/' + ownAsset]);
  assert.deepEqual((await sql.query('SELECT display_name,handle,bio FROM accounts WHERE id=$1', [member.accountId])).rows[0], { display_name: DELETED_NAME, handle: null, bio: '' });
  assert.deepEqual((await sql.query('SELECT status,private_context,caption FROM posts WHERE id=$1', [ownPost])).rows[0], { status: 'deleted', private_context: '', caption: '' });
  assert.equal((await sql.query('SELECT status FROM media_assets WHERE id=$1', [ownAsset])).rows[0].status, 'deleted');
  const count = async (q: string) => (await sql.query(q, [member.accountId])).rows[0].n;
  assert.equal(await count("SELECT count(*)::int AS n FROM post_comments WHERE account_id=$1 AND status<>'deleted'"), 0);
  assert.equal(await count('SELECT count(*)::int AS n FROM account_follows WHERE follower_account_id=$1 OR followee_account_id=$1'), 0);
  assert.equal(await count('SELECT count(*)::int AS n FROM post_saves WHERE account_id=$1'), 0);
  assert.equal(await count('SELECT count(*)::int AS n FROM collections WHERE account_id=$1 AND deleted_at IS NULL'), 0);
  // The other member, their post and the audit trail stay; a second run does nothing.
  assert.equal((await sql.query('SELECT display_name FROM accounts WHERE id=$1', [friend.accountId])).rows[0].display_name, friend.displayName);
  assert.equal((await sql.query('SELECT status FROM posts WHERE id=$1', [friendPost])).rows[0].status, 'published');
  assert.equal(await count("SELECT count(*)::int AS n FROM audit_events WHERE account_id=$1 AND action='account.deleted_after_grace'"), 1);
  assert.deepEqual(await purgeDueAccounts(database as any), []);
});

test('the purge ends the deleted account\'s Matlao sessions only', async () => {
  const leaving = actor('Free', 'Session member'), staying = actor('Free', 'Session friend');
  for (const person of [leaving, staying]) {
    await sql.query('INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,$2,$3,$4)', [person.accountId, person.kind, person.displayName, person.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [person.identityId, 'https://data.example.test', person.identityId, person.accountId, person.displayName]);
  }
  const columns = (await sql.query("SELECT column_name,is_nullable,column_default,data_type FROM information_schema.columns WHERE table_name='auth_sessions'")).rows as any[];
  const session = async (person: typeof leaving) => {
    const values: Record<string, unknown> = { id: randomUUID(), token_hash: randomUUID(), identity_id: person.identityId, active_account_id: person.accountId, issuer: 'https://data.example.test', client_id: 'matlao', subject: person.identityId, provider_sid: randomUUID() };
    for (const c of columns) if (!(c.column_name in values) && c.is_nullable === 'NO' && c.column_default === null)
      values[c.column_name] = c.data_type.includes('timestamp') ? new Date(Date.now() + 3600e3) : c.data_type === 'uuid' ? randomUUID() : c.data_type.includes('int') ? 1 : c.data_type === 'boolean' ? false : 'fixture';
    const keys = Object.keys(values);
    await sql.query(`INSERT INTO auth_sessions(${keys.join(',')}) VALUES(${keys.map((_, i) => '$' + (i + 1)).join(',')})`, keys.map((k) => values[k]));
    return values.id as string;
  };
  const gone = await session(leaving), kept = await session(staying);
  await data.requestDeletion(leaving, { confirm: 'DELETE' });
  await sql.query("UPDATE account_deletions SET requested_at=requested_at-interval '31 days',due_at=due_at-interval '31 days' WHERE account_id=$1", [leaving.accountId]);
  await purgeDueAccounts(database as any);
  const revoked = async (id: string) => (await sql.query('SELECT revoked_at FROM auth_sessions WHERE id=$1', [id])).rows[0].revoked_at;
  assert.ok(await revoked(gone));
  assert.equal(await revoked(kept), null);
});
