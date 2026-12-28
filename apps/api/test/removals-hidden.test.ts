import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ContentService } from '../dist/content/content.service.js';
import { AccountDataService, restoreAccount } from '../dist/content/account-data.js';
import { holdSuspended, liftSuspension } from '../dist/auth/suspension.js';
import { REASON_LOST } from '../dist/removals-hidden.js';
import { RemovalKeeper, missingRemovals, removalStore } from '../dist/removals.js';

// As in removals.test.ts: copy the database, carry on, and go back to the copy (M-166, 0126).

const client = (connection: any) => ({ query: async (statement: string, params: unknown[] = []) => {
  const result = await connection.query(statement, params);
  return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
} });
const open = (pg: any) => ({ pg, ...client(pg), transaction: (fn: any) => pg.transaction((tx: any) => fn(client(tx))) }) as any;
const backup = async (db: any) => open(await db.pg.clone());

const migrations = new URL('../migrations/', import.meta.url);
const files = (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort();
const migrate = async (pg: PGlite, names: string[]) => { for (const file of names) await pg.exec(await readFile(new URL(file, migrations), 'utf8')); };
const base = new PGlite();
await migrate(base, files.filter(name => name < '0126'));
const firstPartOnly = await base.clone() as PGlite;
const second = files.filter(name => name >= '0126');
await migrate(base, second);

const ISSUER = 'https://removals.example.test';
type Person = { identityId: string; accountId: string; plan: string; displayName: string; kind: string };
async function person(db: any, displayName: string): Promise<Person> {
  const made = { identityId: randomUUID(), accountId: randomUUID(), plan: 'Pro', displayName, kind: 'personal' };
  await db.query("INSERT INTO accounts(id,kind,display_name,plan,bio) VALUES($1,'personal',$2,'Pro','MY BIO')", [made.accountId, displayName]);
  await db.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [made.identityId, ISSUER, made.identityId, made.accountId, displayName]);
  await db.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner') ON CONFLICT DO NOTHING", [made.identityId, made.accountId]);
  return made;
}
async function post(db: any, owner: Person, into?: string) {
  const place = randomUUID(), collection = into ?? randomUUID(), asset = randomUUID(), id = randomUUID();
  await db.query("INSERT INTO places(id,name,country_code,kind,is_fine,status,source) VALUES($1,$2,'GH','neighbourhood',true,'approved','test-fixture')", [place, 'Place ' + place]);
  if (!into) await db.query('INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3)', [collection, owner.accountId, 'Collection ' + id]);
  await db.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,'audio','ready','fixture.m4a',$3,$4,'audio/mp4',500,61,now()+interval '1 hour')`, [asset, owner.accountId, 'original/' + asset, 'upload/' + asset]);
  await db.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,private_context,narration_asset_id,status,published_at)
    VALUES($1,$2,$3,'f',$4,$5,'A caption','PRIVATE NOTES',$6,'published',now())`, [id, owner.accountId, randomUUID(), collection, place, asset]);
  return { id, collection, asset };
}
function storage() {
  const objects = new Map<string, string>();
  const s3 = { send: async (command: any) => {
    const { Key, Body } = command.input;
    if (command.constructor.name === 'PutObjectCommand') { objects.set(Key, String(Body)); return {}; }
    if (!objects.has(Key)) throw Object.assign(new Error('NoSuchKey'), { $metadata: { httpStatusCode: 404 } });
    return { Body: { transformToString: async () => objects.get(Key)! } };
  } };
  return { objects, store: removalStore(s3 as any, 'private-bucket', 'https://matlao.example.test') };
}
const tick = (db: any, store: any) => new RemovalKeeper(db, store).tick();
const one = async (db: any, sql: string, id: string) => (await db.query(sql, [id])).rows[0];
const seen = async (db: any, id: string, table = 'posts') => (await one(db, `SELECT visibility FROM ${table} WHERE id=$1`, id)).visibility;
const token = async (db: any, id: string, table = 'posts') => (await one(db, `SELECT link_token FROM ${table} WHERE id=$1`, id)).link_token;
const shares = async (db: any, id: string) => (await db.query('SELECT account_id FROM post_shares WHERE post_id=$1 ORDER BY 1', [id])).rows.map((row: any) => row.account_id);
const account = (db: any, who: Person) => one(db, 'SELECT profile_status,deactivated_by,deactivation_reason,bio,(accesslobby_suspended_at IS NOT NULL) AS held FROM accounts WHERE id=$1', who.accountId);

test('what was made private after a backup is private again when it is put back (M-166)', async () => {
  const db = await backup({ pg: base }), { store, objects } = storage(), content = new ContentService(db);
  const [ama, kofi, esi] = [await person(db, 'Ama'), await person(db, 'Kofi'), await person(db, 'Esi')];
  const people = (...who: Person[]) => ({ visibility: 'person', sharedWithAccountIds: who.map(p => p.accountId) });
  const [closed, opened, wasClosed, toFew, fewer, more, newLink, again, untouched] = await Promise.all(Array.from({ length: 9 }, () => post(db, ama)));
  const followed = await post(db, ama), follower = await post(db, ama, followed.collection);
  await content.setPostVisibility(ama, wasClosed.id, { visibility: 'private' });
  for (const p of [fewer, again]) await content.setPostVisibility(ama, p.id, people(kofi, esi));
  await content.setPostVisibility(ama, more.id, people(kofi));
  await content.setPostVisibility(ama, newLink.id, { visibility: 'link' });
  await content.setPostVisibility(ama, untouched.id, { visibility: 'link' });
  await content.setCollectionVisibility(ama, followed.collection, { visibility: 'link', applyTo: 'everything' });
  await tick(db, store);
  const old = await backup(db);

  await content.setPostVisibility(ama, closed.id, { visibility: 'private' });
  await content.setPostVisibility(ama, opened.id, { visibility: 'private' });
  await content.setPostVisibility(ama, opened.id, { visibility: 'public' });
  await content.setPostVisibility(ama, wasClosed.id, { visibility: 'public' });
  await content.setPostVisibility(ama, toFew.id, people(kofi));
  await content.setPostVisibility(ama, fewer.id, people(kofi));
  await content.setPostVisibility(ama, more.id, people(kofi, esi));
  await content.setPostVisibility(ama, newLink.id, { visibility: 'link', newLink: true });
  await content.setPostVisibility(ama, again.id, { visibility: 'public' });
  await content.setPostVisibility(ama, again.id, people(kofi));
  await content.setCollectionVisibility(ama, followed.collection, { visibility: 'private' });
  await db.query("UPDATE media_assets SET visibility='private' WHERE id=$1", [closed.asset]);
  await tick(db, store);
  const oldLink = await token(old, newLink.id), keptLink = await token(old, untouched.id);
  await tick(old, store);

  assert.equal(await seen(old, closed.id), 'private');
  assert.equal(await seen(old, closed.asset, 'media_assets'), 'private');
  assert.equal(await seen(old, opened.id), 'public');
  assert.equal(await seen(old, wasClosed.id), 'private', 'opening is left to the member');
  assert.equal(await seen(old, toFew.id), 'person');
  assert.deepEqual(await shares(old, toFew.id), [], 'the list is not in the files, so it starts empty');
  assert.deepEqual(await shares(old, fewer.id), [kofi.accountId]);
  assert.deepEqual(await shares(old, more.id), [kofi.accountId], 'adding someone takes nobody off');
  assert.deepEqual(await shares(old, again.id), [], 'it was open in between, so the old list no longer counts');
  assert.equal(await seen(old, newLink.id), 'link');
  assert.notEqual(await token(old, newLink.id), oldLink);
  assert.equal(await token(old, untouched.id), keptLink);
  assert.equal(await seen(old, followed.collection, 'collections'), 'private');
  assert.equal(await token(old, followed.collection, 'collections'), null);
  for (const p of [followed, follower]) assert.equal(await seen(old, p.id), 'private');
  assert.deepEqual(await missingRemovals(old, store), []);
  // No link, name or text leaves the database.
  const outside = [...objects.values()].join('');
  for (const word of ['Ama', 'Kofi', 'A caption', 'MY BIO', oldLink, keptLink, await token(db, newLink.id)]) assert.equal(outside.includes(word), false, word);
});

test('a shared collection keeps its people when one is added, and drops the one taken off (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage(), content = new ContentService(db);
  const [ama, kofi, esi] = [await person(db, 'Ama'), await person(db, 'Kofi'), await person(db, 'Esi')];
  const first = await post(db, ama);
  const share = (...who: Person[]) => content.setCollectionVisibility(ama, first.collection, { visibility: 'person', sharedWithAccountIds: who.map(p => p.accountId), applyTo: 'everything' });
  await share(kofi, esi);
  await tick(db, store);
  const old = await backup(db);
  await share(kofi);
  assert.deepEqual(await shares(db, first.id), [kofi.accountId]);
  await tick(db, store);
  await tick(old, store);
  assert.deepEqual(await shares(old, first.id), [kofi.accountId]);
  assert.deepEqual((await old.query('SELECT account_id FROM collection_shares')).rows.map((r: any) => r.account_id), [kofi.accountId]);
  await share(kofi, esi);
  assert.equal((await shares(db, first.id)).length, 2);
});

test('deactivated, suspended and hidden accounts stay hidden, and come back in the usual way (M-166)', async () => {
  const db = await backup({ pg: base }), { store, objects } = storage(), data = new AccountDataService(db);
  const [own, staff, held, both, profile, cleared, back] = [await person(db, 'Own choice'), await person(db, 'By staff'), await person(db, 'Held'), await person(db, 'Both'), await person(db, 'Profile hidden'), await person(db, 'Profile cleared'), await person(db, 'Back again')];
  const shown = await post(db, own), closedFirst = await post(db, own), heldPost = await post(db, held);
  const session = randomUUID();
  await db.query(`INSERT INTO auth_sessions(id,token_hash,identity_id,active_account_id,issuer,client_id,subject,provider_sid,provider_issued_at,receipt_ciphertext,
    access_token_ciphertext,id_token_ciphertext,receipt_expires_at,expires_at,last_verified_at,check_after_seconds,offline_grace_seconds)
    VALUES($1,'hash',$2,$3,$4,'client',$5,'sid',now(),'x','x','x',now()+interval '1 day',now()+interval '1 day',now(),30,60)`, [session, held.identityId, held.accountId, ISSUER, held.identityId]);
  await tick(db, store);
  const old = await backup(db);

  await new ContentService(db).setPostVisibility(own, closedFirst.id, { visibility: 'private' });
  await data.deactivate(own);
  const byStaff = (who: Person) => db.query("UPDATE accounts SET deactivated_profile_status=profile_status,deactivated_at=now(),deactivated_by='moderation',deactivation_reason='SECRET REASON',profile_status='hidden' WHERE id=$1", [who.accountId]);
  await byStaff(staff); await byStaff(both);
  for (const who of [held, both]) await holdSuspended(db, ISSUER, who.identityId, new Date());
  await db.query("UPDATE accounts SET profile_status='hidden',profile_version=profile_version+1 WHERE id=$1", [profile.accountId]);
  await db.query("UPDATE accounts SET bio='',portrait_asset_id=NULL WHERE id=$1", [cleared.accountId]);
  await db.query("UPDATE accounts SET bio='A new bio' WHERE id=$1", [cleared.accountId]);
  await data.deactivate(back);
  await data.reactivate(back);
  await tick(db, store);
  await tick(old, store);

  const plain = { profile_status: 'hidden', deactivation_reason: null, bio: 'MY BIO', held: false };
  assert.deepEqual(await account(old, own), { ...plain, deactivated_by: 'owner' });
  assert.deepEqual(await account(old, staff), { ...plain, deactivated_by: 'moderation', deactivation_reason: REASON_LOST });
  assert.deepEqual(await account(old, held), { ...plain, deactivated_by: 'accesslobby', held: true });
  assert.deepEqual(await account(old, both), { ...plain, deactivated_by: 'moderation', deactivation_reason: REASON_LOST, held: true });
  assert.deepEqual(await account(old, profile), { ...plain, deactivated_by: null });
  assert.deepEqual(await account(old, cleared), { ...plain, profile_status: 'visible', deactivated_by: null, bio: '' });
  assert.deepEqual(await account(old, back), { ...plain, profile_status: 'visible', deactivated_by: null });
  for (const p of [shown, closedFirst, heldPost]) assert.equal(await seen(old, p.id), 'private');
  assert.ok((await one(old, 'SELECT revoked_at FROM auth_sessions WHERE id=$1', session)).revoked_at, 'the old sign-in does not work again');
  assert.equal([...objects.values()].join('').includes('SECRET REASON'), false);

  // The member comes back: the post they had closed themselves stays closed.
  await new AccountDataService(old).reactivate(own);
  assert.equal(await seen(old, shown.id), 'public');
  assert.equal(await seen(old, closedFirst.id), 'private');
  assert.equal((await account(old, own)).profile_status, 'visible');
  // AccessLobby admits the person; staff lift their own decision.
  assert.equal(await liftSuspension(old, held.accountId, new Date(Date.now() + 1000)), true);
  assert.equal(await seen(old, heldPost.id), 'public');
  await restoreAccount(old, staff.accountId);
  assert.equal((await account(old, staff)).profile_status, 'visible');
});

test('a product hidden from the shop after the backup is hidden again (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage();
  const hide = async (target: string) => { const id = randomUUID(); await db.query("INSERT INTO shop_hides(id,kind,store,target,label,reason) VALUES($1,'product','medusa',$2,'A NAME','SECRET REASON')", [id, target]); return id; };
  await tick(db, store);
  const old = await backup(db);
  await hide('product-1');
  const lifted = await hide('product-2');
  // The test database's clock knows whole milliseconds only. Two notes in the same one count as "hidden", the safer of the two.
  await new Promise(resolve => setTimeout(resolve, 5));
  await db.query('UPDATE shop_hides SET lifted_at=now() WHERE id=$1', [lifted]);
  await tick(db, store);
  await tick(old, store);
  const rows = (await old.query('SELECT target,label,reason FROM shop_hides WHERE lifted_at IS NULL')).rows;
  assert.deepEqual(rows, [{ target: 'product-1', label: '', reason: 'Hidden before a backup was restored. The first reason is not known.' }]);
});

test('a post the member closed after coming back is not opened by an older deactivation (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage(), data = new AccountDataService(db), owner = await person(db, 'Owner');
  const p = await post(db, owner);
  await data.deactivate(owner);
  await tick(db, store);
  const old = await backup(db);
  await data.reactivate(owner);
  await new ContentService(db).setPostVisibility(owner, p.id, { visibility: 'private' });
  await tick(db, store);
  await tick(old, store);
  await new AccountDataService(old).reactivate(owner);
  assert.equal(await seen(old, p.id), 'private');
});

test('a backup made between the two migrations is covered, and unchanged lists and links stay (M-166)', async () => {
  const db = open(await firstPartOnly.clone()), { store } = storage(), content = new ContentService(db);
  const [ama, kofi] = [await person(db, 'Ama'), await person(db, 'Kofi')];
  const closed = await post(db, ama), shared = await post(db, ama), linked = await post(db, ama);
  await content.setPostVisibility(ama, shared.id, { visibility: 'person', sharedWithAccountIds: [kofi.accountId] });
  await content.setPostVisibility(ama, linked.id, { visibility: 'link' });
  await db.query("UPDATE removal_log_state SET checked_at='2026-12-30T00:00:00Z'");
  const old = await backup(db), link = await token(old, linked.id);
  await content.setPostVisibility(ama, closed.id, { visibility: 'private' });
  await db.query("UPDATE accounts SET profile_status='hidden' WHERE id=$1", [kofi.accountId]);
  await migrate(db.pg, second);
  const count = (await db.query('SELECT count(*)::int AS n FROM removal_log')).rows[0].n;
  await migrate(db.pg, second);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM removal_log')).rows[0].n, count, 'running it twice adds nothing');
  await tick(db, store);
  await migrate(old.pg, second);
  await tick(old, store);
  assert.equal(await seen(old, closed.id), 'private');
  assert.equal((await account(old, kofi)).profile_status, 'hidden');
  assert.deepEqual(await shares(old, shared.id), [kofi.accountId]);
  assert.equal(await token(old, linked.id), link);
});

test('coming back on the restored copy before the files are read does not open a closed post (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage(), data = new AccountDataService(db);
  const [own, held] = [await person(db, 'Own choice'), await person(db, 'Held')], [mine, theirs] = [await post(db, own), await post(db, held)];
  await data.deactivate(own);
  await holdSuspended(db, ISSUER, held.identityId, new Date(Date.now() - 1000));
  await tick(db, store);
  const old = await backup(db);
  const admitted = (copy: any) => liftSuspension(copy, held.accountId, new Date());
  await data.reactivate(own); await admitted(db);
  for (const [who, p] of [[own, mine], [held, theirs]] as const) await new ContentService(db).setPostVisibility(who, p.id, { visibility: 'private' });
  await tick(db, store);
  await new AccountDataService(old).reactivate(own); await admitted(old);
  assert.equal(await seen(old, mine.id), 'public');
  await tick(old, store);
  for (const p of [mine, theirs]) assert.equal(await seen(old, p.id), 'private');
});

test('posts go on following their collection, whose list needs one note a person (M-166)', async () => {
  const db = await backup({ pg: base }), { store, objects } = storage(), content = new ContentService(db);
  const [ama, kofi, esi] = [await person(db, 'Ama'), await person(db, 'Kofi'), await person(db, 'Esi')];
  const list = (...who: Person[]) => ({ visibility: 'person', sharedWithAccountIds: who.map(p => p.accountId) });
  const [listed, later, opened, linked] = [await post(db, ama), await post(db, ama), await post(db, ama), await post(db, ama)];
  const second = await post(db, ama, listed.collection), leaves = await post(db, ama, linked.collection);
  await content.setCollectionVisibility(ama, listed.collection, { ...list(kofi, esi), applyTo: 'everything' });
  await content.setCollectionVisibility(ama, later.collection, list(kofi));
  await content.setPostVisibility(ama, later.id, list(kofi, esi));
  await content.setCollectionVisibility(ama, opened.collection, { visibility: 'public', applyTo: 'everything' });
  await content.setCollectionVisibility(ama, linked.collection, { visibility: 'link', applyTo: 'everything' });
  await db.query("UPDATE media_assets SET visibility='person' WHERE id=$1", [listed.asset]);
  for (const who of [kofi, esi]) await db.query('INSERT INTO media_shares(asset_id,account_id) VALUES($1,$2)', [listed.asset, who.accountId]);
  await tick(db, store);
  const old = await backup(db), collectionLink = await token(old, linked.collection, 'collections'), postLink = await token(old, leaves.id);

  await content.setCollectionVisibility(ama, listed.collection, list(kofi));
  await content.setCollectionVisibility(ama, later.collection, { ...list(kofi), applyTo: 'everything' });
  await content.setCollectionVisibility(ama, opened.collection, list(kofi));
  await content.setPostVisibility(ama, leaves.id, { visibility: 'link' });
  await content.setCollectionVisibility(ama, linked.collection, { visibility: 'link', newLink: true });
  await db.query('DELETE FROM media_shares WHERE asset_id=$1 AND account_id=$2', [listed.asset, esi.accountId]);
  const notes = (await db.query("SELECT kind FROM removal_log WHERE exported_at IS NULL AND state='removed' ORDER BY kind")).rows.map((r: any) => r.kind);
  assert.deepEqual(notes, ['collection_share', 'media_share']);
  await tick(db, store);
  await tick(old, store);

  for (const p of [listed, second]) assert.deepEqual(await shares(old, p.id), [kofi.accountId]);
  assert.deepEqual(await shares(old, later.id), [], 'its own longer list no longer counts');
  assert.equal(await seen(old, opened.id), 'person');
  assert.deepEqual((await old.query('SELECT account_id FROM media_shares')).rows.map((r: any) => r.account_id), [kofi.accountId]);
  assert.notEqual(await token(old, linked.collection, 'collections'), collectionLink);
  assert.notEqual(await token(old, leaves.id), postLink);
  assert.equal((await one(old, 'SELECT privacy_from FROM posts WHERE id=$1', leaves.id)).privacy_from, 'own');
  // Sharing the collection again reaches its posts, as before.
  await new ContentService(old).setCollectionVisibility(ama, opened.collection, list(kofi));
  assert.deepEqual(await shares(old, opened.id), [kofi.accountId]);
  // Changing one thing many times does not make the file longer.
  for (const visibility of ['public', 'private', 'public', 'private']) await content.setPostVisibility(ama, leaves.id, { visibility });
  await tick(db, store);
  const kept = [...objects.values()].flatMap(file => JSON.parse(file).removals).filter((item: any) => item.subject === leaves.id && item.kind === 'post_privacy');
  assert.deepEqual(kept.map((item: any) => item.state), ['private']);
});

test('a choice about hidden things made after the restore wins over the older note (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage(), owner = await person(db, 'Owner'), p = await post(db, owner);
  await tick(db, store);
  const old = await backup(db);
  await new ContentService(db).setPostVisibility(owner, p.id, { visibility: 'private' });
  await tick(db, store);
  for (const visibility of ['private', 'public']) await new ContentService(old).setPostVisibility(owner, p.id, { visibility });
  await tick(old, store);
  assert.equal(await seen(old, p.id), 'public');
});

test('a post taken out of its collection does not open with it on the restored copy (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage(), content = new ContentService(db), data = new AccountDataService(db);
  const [ama, away] = [await person(db, 'Ama'), await person(db, 'Away')], [wasPublic, wasPrivate, hidden] = [await post(db, ama), await post(db, ama), await post(db, away)];
  await content.setCollectionVisibility(ama, wasPublic.collection, { visibility: 'public', applyTo: 'everything' });
  await content.setCollectionVisibility(ama, wasPrivate.collection, { visibility: 'private', applyTo: 'everything' });
  await content.setCollectionVisibility(away, hidden.collection, { visibility: 'public', applyTo: 'everything' });
  await data.deactivate(away);
  await tick(db, store);
  const old = await backup(db), copy = new ContentService(old);
  await content.setCollectionVisibility(ama, wasPublic.collection, { visibility: 'private' });
  for (const p of [wasPublic, wasPrivate]) await content.setPostVisibility(ama, p.id, { visibility: 'private' });
  for (const p of [wasPublic, wasPrivate]) await content.setCollectionVisibility(ama, p.collection, { visibility: 'public' });
  await data.reactivate(away);
  await content.setPostVisibility(away, hidden.id, { visibility: 'private' });
  await tick(db, store);
  await tick(old, store);
  await new AccountDataService(old).reactivate(away);
  for (const [who, p] of [[ama, wasPublic], [ama, wasPrivate], [away, hidden]] as const) {
    await copy.setCollectionVisibility(who, p.collection, { visibility: 'public' });
    assert.equal(await seen(old, p.id), 'private');
  }
});

test('someone taken off a collection is taken off its posts, whatever else changed (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage(), content = new ContentService(db);
  const [ama, kofi, esi] = [await person(db, 'Ama'), await person(db, 'Kofi'), await person(db, 'Esi')], p = await post(db, ama);
  const list = (...who: Person[]) => ({ visibility: 'person', sharedWithAccountIds: who.map(w => w.accountId) });
  await content.setCollectionVisibility(ama, p.collection, { ...list(kofi, esi), applyTo: 'everything' });
  await tick(db, store);
  const old = await backup(db);
  await content.setCollectionVisibility(ama, p.collection, list(kofi));
  await content.setPostVisibility(ama, p.id, list(kofi));
  await content.setCollectionVisibility(ama, p.collection, { visibility: 'public' });
  await content.setCollectionVisibility(ama, p.collection, list(kofi, esi));
  await content.setCollectionVisibility(ama, p.collection, list(kofi));
  await tick(db, store);
  await tick(old, store);
  assert.equal((await shares(old, p.id)).includes(esi.accountId), false);
  assert.deepEqual((await old.query('SELECT account_id FROM collection_shares WHERE account_id=$1', [esi.accountId])).rows, []);
});

test('a member cannot undo a staff decision that the restored copy did not know yet (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage(), data = new AccountDataService(db);
  const [unknown, known] = [await person(db, 'Unknown'), await person(db, 'Known')];
  const byStaff = (copy: any, who: Person) => copy.query("UPDATE accounts SET deactivated_profile_status=coalesce(deactivated_profile_status,profile_status),deactivated_at=now(),deactivated_by='moderation',profile_status='hidden' WHERE id=$1", [who.accountId]);
  await data.deactivate(unknown);
  await byStaff(db, known);
  await tick(db, store);
  const old = await backup(db);
  await byStaff(db, unknown);
  await restoreAccount(db, known.accountId);
  await byStaff(db, known);
  await tick(db, store);
  await new AccountDataService(old).reactivate(unknown);
  await restoreAccount(old, known.accountId);
  await tick(old, store);
  assert.equal((await account(old, unknown)).deactivated_by, 'moderation');
  assert.equal((await account(old, known)).deactivated_by, null, 'staff lifted it on the copy, and they decide');
});

test('a post closed during a deactivation stays closed when the restored copy ends it (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage(), data = new AccountDataService(db), owner = await person(db, 'Owner'), p = await post(db, owner);
  await data.deactivate(owner);
  await tick(db, store);
  const old = await backup(db);
  await db.query("UPDATE posts SET visibility='private',privacy_from='own',hidden_by_deactivation=false WHERE id=$1", [p.id]);
  await tick(db, store);
  await tick(old, store);
  await new AccountDataService(old).reactivate(owner);
  assert.equal(await seen(old, p.id), 'private');
});
