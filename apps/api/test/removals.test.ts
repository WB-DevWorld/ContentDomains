import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ContentService } from '../dist/content/content.service.js';
import { ContentEngagementService } from '../dist/content/content.engagement.js';
import { AccountDataService, purgeDueAccounts, DELETED_NAME } from '../dist/content/account-data.js';
import { RemovalKeeper, applyRemovals, exportRemovals, missingRemovals, removalFiles, removalStore } from '../dist/removals.js';

// A backup is a copy of the whole database, so these tests copy it, carry on, and go back to the copy.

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
await migrate(base, files.filter(name => name < '0125'));
const beforeLog = await base.clone() as PGlite;
await migrate(base, files.filter(name => name >= '0125'));

type Person = { identityId: string; accountId: string; plan: string; displayName: string; kind: string };
async function person(db: any, displayName: string): Promise<Person> {
  const made = { identityId: randomUUID(), accountId: randomUUID(), plan: 'Pro', displayName, kind: 'personal' };
  await db.query('INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,$2,$3,$4)', [made.accountId, made.kind, displayName, made.plan]);
  await db.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [made.identityId, 'https://removals.example.test', made.identityId, made.accountId, displayName]);
  return made;
}
async function post(db: any, owner: Person) {
  const place = randomUUID(), collection = randomUUID(), asset = randomUUID(), id = randomUUID();
  await db.query("INSERT INTO places(id,name,country_code,kind,is_fine,status,source) VALUES($1,$2,'GH','neighbourhood',true,'approved','test-fixture')", [place, 'Place ' + place]);
  await db.query('INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3)', [collection, owner.accountId, 'Collection ' + id]);
  await db.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,'audio','ready','fixture.m4a',$3,$4,'audio/mp4',500,61,now()+interval '1 hour')`, [asset, owner.accountId, 'original/' + asset, 'upload/' + asset]);
  await db.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,private_context,narration_asset_id,status,published_at)
    VALUES($1,$2,$3,'f',$4,$5,'A caption','PRIVATE NOTES',$6,'published',now())`, [id, owner.accountId, randomUUID(), collection, place, asset]);
  return { id, collection, asset };
}
/** Storage in memory, through the same S3 calls the worker makes. */
function storage() {
  const objects = new Map<string, string>();
  const state = { status: 0 };
  const s3 = { send: async (command: any) => {
    if (state.status) throw Object.assign(new Error('Storage refused'), { $metadata: { httpStatusCode: state.status } });
    const { Key, Body } = command.input;
    if (command.constructor.name === 'PutObjectCommand') { objects.set(Key, String(Body)); return {}; }
    if (!objects.has(Key)) throw Object.assign(new Error('NoSuchKey'), { $metadata: { httpStatusCode: 404 } });
    return { Body: { transformToString: async () => objects.get(Key)! } };
  } };
  return { objects, state, store: removalStore(s3 as any, 'private-bucket', 'https://matlao.example.test') };
}
const status = async (db: any, table: string, id: string) => (await db.query(`SELECT status FROM ${table} WHERE id=$1`, [id])).rows[0]?.status;
const makeDue = (db: any, who: Person) => db.query("UPDATE account_deletions SET requested_at=now()-interval '31 days',due_at=now()-interval '1 day' WHERE account_id=$1", [who.accountId]);

test('what members and staff removed after a backup is removed again when it is put back (M-166)', async () => {
  const db = await backup({ pg: base }), { store, objects } = storage();
  const content = new ContentService(db), engagement = new ContentEngagementService(db, content);
  const [ama, kofi] = [await person(db, 'Ama'), await person(db, 'Kofi')];
  const deleted = await post(db, ama), removed = await post(db, ama), kept = await post(db, ama), putBack = await post(db, ama);
  const comment = (await engagement.createComment(kofi, kept.id, { message: 'I take this back.', clientRequestId: randomUUID() }) as any).comment.id;
  await engagement.setFollow(kofi, ama.accountId, true);
  await new RemovalKeeper(db, store).tick();
  const old = await backup(db);

  await content.deletePost(ama, deleted.id);
  await db.query("UPDATE media_assets SET status='deleted',deleted_at=now() WHERE id=$1", [deleted.asset]);
  await content.deleteCollection(ama, deleted.collection);
  await db.query("UPDATE posts SET status='removed',version=version+1 WHERE id=$1", [removed.id]);
  await db.query("UPDATE posts SET status='hidden' WHERE id=$1", [putBack.id]);
  await db.query("UPDATE posts SET status='published' WHERE id=$1", [putBack.id]);
  await engagement.deleteComment(kofi, comment);
  await engagement.block(ama, kofi.accountId);
  await new RemovalKeeper(db, store).tick();

  // The backup shows everything again.
  assert.equal(await status(old, 'posts', deleted.id), 'published');
  const told: any[] = [];
  await new RemovalKeeper(old, store, (result: any) => told.push(result)).tick();
  assert.equal(await status(old, 'posts', deleted.id), 'deleted');
  assert.equal(await status(old, 'posts', removed.id), 'removed');
  assert.equal(await status(old, 'posts', kept.id), 'published');
  assert.equal(await status(old, 'posts', putBack.id), 'published');
  assert.equal(await status(old, 'post_comments', comment), 'deleted');
  assert.equal(await status(old, 'media_assets', deleted.asset), 'deleted');
  assert.equal((await old.query('SELECT private_context FROM posts WHERE id=$1', [deleted.id])).rows[0].private_context, '');
  assert.ok((await old.query('SELECT deleted_at FROM collections WHERE id=$1', [deleted.collection])).rows[0].deleted_at);
  assert.equal((await old.query('SELECT 1 FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [ama.accountId, kofi.accountId])).rows.length, 1);
  assert.equal((await old.query('SELECT 1 FROM account_follows')).rows.length, 0);
  assert.deepEqual((await old.query('SELECT object_key FROM storage_deletions ORDER BY 1')).rows.map((r: any) => r.object_key), ['original/' + deleted.asset, 'upload/' + deleted.asset]);
  assert.equal(told.length, 1);
  assert.equal(told[0].failed, 0);

  // Once is enough: nothing is missing now, and a new start finds nothing to do.
  assert.deepEqual(await missingRemovals(old, store), []);
  await new RemovalKeeper(old, store, (result: any) => told.push(result)).tick();
  assert.equal(told.length, 1);
  // The files hold ids, states and times, never what people wrote or who they are.
  const outside = [...objects.values()].join('');
  for (const word of ['Ama', 'Kofi', 'A caption', 'PRIVATE NOTES', 'take this back', 'fixture.m4a']) assert.equal(outside.includes(word), false, word);
  assert.ok([...objects.keys()].every(key => /^removals\/matlao\.example\.test\/\d{4}-\d\d-\d\d\.json$/.test(key)));
});

test('an account deleted after the backup is deleted again, even if its old wallet shows money (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage();
  const data = new AccountDataService(db);
  const leaving = await person(db, 'Leaving member'), staying = await person(db, 'Staying member');
  const theirs = await post(db, leaving), other = await post(db, staying);
  await db.query("UPDATE posts SET article='MY ARTICLE' WHERE id=$1", [theirs.id]);
  const comment = (await new ContentEngagementService(db, new ContentService(db)).createComment(leaving, other.id, { message: 'MY COMMENT', clientRequestId: randomUUID() }) as any).comment.id;
  await new RemovalKeeper(db, store).tick();
  const beforeRequest = await backup(db);
  await data.requestDeletion(leaving, { confirm: 'DELETE' });
  await makeDue(db, leaving);
  await new RemovalKeeper(db, store).tick();
  const beforeDeletion = await backup(db);
  for (const copy of [beforeRequest, beforeDeletion]) await copy.query("INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id,simulated,note) VALUES($1,$2,'top_up',500,'GHS','test',$3,false,'')", [randomUUID(), leaving.accountId, randomUUID()]);
  assert.equal((await purgeDueAccounts(db)).length, 1);
  await new RemovalKeeper(db, store).tick();

  for (const copy of [beforeRequest, beforeDeletion]) {
    assert.equal((await copy.query('SELECT display_name FROM accounts WHERE id=$1', [leaving.accountId])).rows[0].display_name, 'Leaving member');
    await new RemovalKeeper(copy, store).tick();
    const after = (await copy.query('SELECT display_name,deactivated_at FROM accounts WHERE id=$1', [leaving.accountId])).rows[0];
    assert.deepEqual(after, { display_name: DELETED_NAME, deactivated_at: null });
    assert.equal(await status(copy, 'posts', theirs.id), 'deleted');
    assert.equal(await status(copy, 'posts', other.id), 'published');
    assert.deepEqual((await copy.query('SELECT caption,article,private_context FROM posts WHERE id=$1', [theirs.id])).rows[0], { caption: '', article: null, private_context: '' });
    assert.equal((await copy.query('SELECT body FROM post_comments WHERE id=$1', [comment])).rows[0].body, '[deleted]');
    assert.equal((await copy.query('SELECT 1 FROM account_deletions WHERE account_id=$1 AND completed_at IS NOT NULL', [leaving.accountId])).rows.length, 1);
    assert.deepEqual(await purgeDueAccounts(copy), []);
  }
});

test('money a member gave up stays given up after an older backup is put back (M-203)', async () => {
  const db = await backup({ pg: base }), { store, objects } = storage();
  const data = new AccountDataService(db), leaving = await person(db, 'Gave it up'), waiting = await person(db, 'Still has 30 days'), kept = await person(db, 'Had none');
  const allow = (copy: any, on: boolean) => copy.query("UPDATE commercial_settings SET value=jsonb_set(value,'{giveUpToDelete}',to_jsonb($1::boolean)) WHERE key='wallet'", [on]);
  const credit = (copy: any, who: Person, minor: number) => copy.query("INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id,simulated,note) VALUES($1,$2,'top_up',$3,'GHS','test',$4,false,'')", [randomUUID(), who.accountId, minor, randomUUID()]);
  const left = async (copy: any, who: Person) => Number((await copy.query('SELECT coalesce(sum(amount_minor),0) AS n FROM wallet_entries WHERE account_id=$1', [who.accountId])).rows[0].n);
  await allow(db, true);
  for (const who of [leaving, waiting]) await credit(db, who, 2500);
  await new RemovalKeeper(db, store).tick();
  const beforeRequest = await backup(db);
  await data.requestDeletion(leaving, { confirm: 'DELETE', giveUpCredit: true });
  await data.requestDeletion(waiting, { confirm: 'DELETE', giveUpCredit: true });
  await data.requestDeletion(kept, { confirm: 'DELETE' });
  await makeDue(db, leaving);
  await makeDue(db, kept);
  await new RemovalKeeper(db, store).tick();
  const beforeDeletion = await backup(db);
  assert.equal((await purgeDueAccounts(db)).length, 2);
  await new RemovalKeeper(db, store).tick();
  assert.ok([...objects.values()].join('').includes('"givesUpCredit":true'));
  // By field, not by looking for the digits: ids and times hold any four digits now and then.
  const notes = [...objects.values()].flatMap(text => JSON.parse(text).removals).filter((item: any) => item.kind === 'account_deletion');
  assert.ok(notes.length > 0);
  for (const note of notes) assert.deepEqual(Object.keys(note.detail).filter(key => !['requestedAt', 'dueAt'].includes(key)), note.subject === kept.accountId ? [] : ['givesUpCredit'], 'the files never say how much');

  for (const copy of [beforeRequest, beforeDeletion]) {
    // It already happened, so the setting of today does not bring the money back.
    await allow(copy, false);
    await credit(copy, kept, 700);
    await new RemovalKeeper(copy, store).tick();
    assert.equal((await copy.query('SELECT display_name FROM accounts WHERE id=$1', [leaving.accountId])).rows[0].display_name, DELETED_NAME);
    assert.equal(await left(copy, leaving), 0);
    assert.equal((await copy.query("SELECT count(*)::int AS n FROM wallet_entries WHERE account_id=$1 AND kind='forfeit' AND amount_minor=-2500", [leaving.accountId])).rows[0].n, 1);
    // Nobody agreed to this one: the account goes as before, and nothing is booked in the member's name.
    assert.equal(await left(copy, kept), 700);
    // A request that still runs keeps what the member agreed to, with the money untouched until its day.
    assert.equal((await new AccountDataService(copy).deletion(waiting))!.givesUpCredit, true);
    assert.equal(await left(copy, waiting), 2500);
    await allow(copy, true);
    await makeDue(copy, waiting);
    assert.equal((await purgeDueAccounts(copy)).length, 1);
    assert.equal(await left(copy, waiting), 0);
  }
});

test('a member who kept their account does not lose it to an older backup (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage();
  const data = new AccountDataService(db), member = await person(db, 'Changed my mind');
  await data.requestDeletion(member, { confirm: 'DELETE' });
  await makeDue(db, member);
  await new RemovalKeeper(db, store).tick();
  const old = await backup(db), unguarded = await backup(db);
  await data.cancelDeletion(member);
  await new RemovalKeeper(db, store).tick();

  // Without the record, the worker would delete it in its first minute.
  assert.equal((await purgeDueAccounts(unguarded)).length, 1);
  await new RemovalKeeper(old, store).tick();
  assert.deepEqual(await purgeDueAccounts(old), []);
  assert.equal(await data.deletion.call({ db: old }, member), null);
});

test('a backup from before the record existed is covered too (M-166)', async () => {
  const db = open(await beforeLog.clone()), { store } = storage();
  const content = new ContentService(db), owner = await person(db, 'Early member');
  const early = await post(db, owner), kept = await post(db, owner);
  const old = await backup(db);
  await content.deletePost(owner, early.id);
  const later = files.filter(name => name >= '0125');
  await migrate(db.pg, later);
  await migrate(db.pg, later.filter(name => name.startsWith('0125')));
  assert.equal((await db.query('SELECT count(*)::int AS n FROM removal_log')).rows[0].n, 1, 'running it twice adds nothing');
  await new RemovalKeeper(db, store).tick();
  await migrate(old.pg, later);
  await new RemovalKeeper(old, store).tick();
  assert.equal(await status(old, 'posts', early.id), 'deleted');
  assert.equal(await status(old, 'posts', kept.id), 'published');
});

test('an empty file storage is noticed, one missing day is only named (M-172)', async () => {
  const db = await backup({ pg: base }), { store, objects } = storage();
  assert.deepEqual(await removalFiles(db, store), { gone: false, absent: [] }, 'nothing was ever copied out');
  const owner = await person(db, 'Owner');
  await new ContentService(db).deletePost(owner, (await post(db, owner)).id);
  await db.query("UPDATE removal_log SET at=at-interval '2 days'");
  await new ContentService(db).deletePost(owner, (await post(db, owner)).id);
  await exportRemovals(db, store);
  const old = await backup(db), names = [...objects.keys()].sort();
  assert.equal(names.length, 2);
  assert.deepEqual(await removalFiles(old, store), { gone: false, absent: [] });
  // The second copy is made once a day, so the newest file is often not in it.
  objects.delete(names[1]!);
  assert.deepEqual(await removalFiles(old, store), { gone: false, absent: [names[1]!.slice(-15, -5)] });
  objects.clear();
  assert.equal((await removalFiles(old, store)).gone, true);
});

test('while the files cannot be read the check fails, and nothing already copied is lost (M-166)', async () => {
  const db = await backup({ pg: base }), { store, state, objects } = storage();
  const content = new ContentService(db), owner = await person(db, 'Owner');
  const first = await post(db, owner), second = await post(db, owner);
  const keeper = new RemovalKeeper(db, store);
  await keeper.tick();
  const old = await backup(db);
  await content.deletePost(owner, first.id);
  for (const refused of [403, 503]) {
    state.status = refused;
    await assert.rejects(new RemovalKeeper(old, store).tick(), /refused/);
    await assert.rejects(keeper.tick(), /refused/);
  }
  assert.equal((await db.query('SELECT count(*)::int AS n FROM removal_log WHERE exported_at IS NULL')).rows[0].n, 1);
  state.status = 0;
  await keeper.tick();
  // The old copy writes to the same file. It adds its own removal and keeps the one it did not know.
  await content.deletePost.call(new ContentService(old), owner, second.id);
  await exportRemovals(old, store);
  const written = JSON.parse([...objects.values()].at(-1)!).removals.map((item: any) => item.subject);
  assert.deepEqual(new Set(written), new Set([first.id, second.id]));
  assert.deepEqual((await missingRemovals(old, store)).map((item: any) => item.subject), [first.id]);
});

test('a database put back under a running worker is noticed (M-166)', async () => {
  let current = await backup({ pg: base });
  const { store } = storage(), owner = await person(current, 'Owner'), one = await post(current, owner);
  const database = { query: (...a: [any, any]) => current.query(...a), transaction: (fn: any) => current.transaction(fn) };
  const keeper = new RemovalKeeper(database as any, store);
  await keeper.tick();
  const old = await backup(current);
  await new ContentService(current).deletePost(owner, one.id);
  await keeper.tick();
  current = old;
  await keeper.tick();
  assert.equal(await status(current, 'posts', one.id), 'deleted');
});

test('one removal that cannot be applied does not hold back the others, and is tried again (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage();
  const owner = await person(db, 'Owner'), one = await post(db, owner);
  const at = '2026-12-24T10:00:00.000001Z';
  const good = { id: randomUUID(), kind: 'post', subject: one.id, other: null, state: 'hidden', detail: {}, at };
  const unknown = { id: randomUUID(), kind: 'something new', subject: randomUUID(), other: null, state: 'deleted', detail: {}, at };
  await store.write('2026-12-24', [good, unknown]);
  assert.deepEqual(await applyRemovals(db, await missingRemovals(db, store)), { missing: 2, applied: 1, alreadySo: 0, failed: 1 });
  assert.equal(await status(db, 'posts', one.id), 'hidden');
  assert.deepEqual((await missingRemovals(db, store)).map((item: any) => item.id), [unknown.id]);
  await assert.rejects(new RemovalKeeper(db, store).tick(), /could not be applied/);
});

test('a choice made after the restore wins over the older record (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage();
  const owner = await person(db, 'Owner'), one = await post(db, owner);
  await store.write('2026-12-24', [{ id: randomUUID(), kind: 'post', subject: one.id, other: null, state: 'hidden', detail: {}, at: '2026-12-24T10:00:00.000000Z' }]);
  await db.query("UPDATE posts SET status='hidden' WHERE id=$1", [one.id]);
  await db.query("UPDATE posts SET status='published' WHERE id=$1", [one.id]);
  await new RemovalKeeper(db, store).tick();
  assert.equal(await status(db, 'posts', one.id), 'published');
});

test('an old state noted by the migration never looks newer than the files (M-166)', async () => {
  const db = open(await beforeLog.clone()), { store } = storage();
  const data = new AccountDataService(db), content = new ContentService(db), later = files.filter(name => name >= '0125');
  const [before, after] = [await person(db, 'Cancels before the migration'), await person(db, 'Cancels after it')];
  const hidden = await post(db, before);
  await db.query("UPDATE posts SET status='hidden' WHERE id=$1", [hidden.id]);
  // Plain SQL: today's code asks for columns that this older database does not have yet.
  for (const who of [before, after]) { await db.query("INSERT INTO account_deletions(id,account_id,due_at) VALUES($1,$2,now()+interval '30 days')", [randomUUID(), who.accountId]); await makeDue(db, who); }
  const old = await backup(db);
  await db.query('UPDATE account_deletions SET cancelled_at=now() WHERE account_id=$1', [before.accountId]);
  await migrate(db.pg, later);
  await data.cancelDeletion(after);
  await content.deletePost(before, hidden.id);
  await new RemovalKeeper(db, store).tick();
  // Put back twice: the first copy also writes its own old notes to the files.
  for (const copy of [old, await backup(old)]) {
    await migrate(copy.pg, later);
    await new RemovalKeeper(copy, store).tick();
    assert.deepEqual(await purgeDueAccounts(copy), []);
    assert.deepEqual((await copy.query('SELECT status,private_context FROM posts WHERE id=$1', [hidden.id])).rows[0], { status: 'deleted', private_context: '' });
  }
});

test('a member who asks again on the restored copy does not block the check (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage();
  const data = new AccountDataService(db), [waiting, gone] = [await person(db, 'Still waiting'), await person(db, 'Already gone')];
  await new RemovalKeeper(db, store).tick();
  const old = await backup(db);
  for (const who of [waiting, gone]) await data.requestDeletion(who, { confirm: 'DELETE' });
  await makeDue(db, gone);
  assert.equal((await purgeDueAccounts(db)).length, 1);
  await new RemovalKeeper(db, store).tick();
  for (const who of [waiting, gone]) await new AccountDataService(old).requestDeletion(who, { confirm: 'DELETE' });
  await new RemovalKeeper(old, store).tick();
  const names = (await old.query('SELECT id,display_name FROM accounts')).rows;
  assert.equal(names.find((row: any) => row.id === waiting.accountId).display_name, 'Still waiting');
  assert.equal(names.find((row: any) => row.id === gone.accountId).display_name, DELETED_NAME);
});

test('a member who chose to keep the account after the restore keeps it (M-166)', async () => {
  const db = await backup({ pg: base }), { store } = storage();
  const data = new AccountDataService(db), [gone, waiting] = [await person(db, 'Stays after all'), await person(db, 'Stays too')];
  await new RemovalKeeper(db, store).tick();
  const old = await backup(db), again = new AccountDataService(old);
  for (const who of [gone, waiting]) await data.requestDeletion(who, { confirm: 'DELETE' });
  await makeDue(db, gone);
  assert.equal((await purgeDueAccounts(db)).length, 1);
  await new RemovalKeeper(db, store).tick();
  // The site was opened too early: they ask on the restored copy, then change their mind.
  for (const who of [gone, waiting]) { await again.requestDeletion(who, { confirm: 'DELETE' }); await again.cancelDeletion(who); }
  await new RemovalKeeper(old, store).tick();
  assert.equal((await old.query('SELECT display_name FROM accounts WHERE id=$1', [gone.accountId])).rows[0].display_name, 'Stays after all');
  for (const who of [gone, waiting]) assert.equal(await again.deletion(who), null);
});
