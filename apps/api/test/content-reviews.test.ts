import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { AdminService } from '../dist/admin/admin.service.js';
import { ContentReviewsService } from '../dist/admin/content-reviews.js';
import { AccountDataService } from '../dist/content/account-data.js';

// M-146: the owner of content staff took down asks once for another look.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const admin = new AdminService(database);
const reviews = new ContentReviewsService(database);
const data = new AccountDataService(database);
const actor = (displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Pro', displayName });
const ama = actor('Ama Creator'), other = actor('Another member'), moderator = actor('Review moderator'), second = actor('Second moderator');
const place = randomUUID(), collection = randomUUID();

before(async () => {
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) await pg.exec(await readFile(new URL(file, migrations), 'utf8'));
  for (const person of [ama, other, moderator, second]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [person.accountId, person.displayName, person.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [person.identityId, 'https://review.example.test', person.identityId, person.accountId, person.displayName]);
  }
  for (const person of [moderator, second]) await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator')", [person.identityId]);
  await sql.query("INSERT INTO places(id,name,country_code,kind,is_fine,status,source) VALUES($1,'Review place','GH','neighbourhood',true,'approved','test-fixture')", [place]);
  await sql.query('INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3)', [collection, ama.accountId, 'Review collection']);
});
after(async () => { await pg.close(); });

async function post(caption: string, status = 'published') {
  const asset = randomUUID(), id = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,'audio','ready','fixture.m4a',$3,$4,'audio/mp4',500,61,now()+interval '1 hour')`, [asset, ama.accountId, 'original/' + asset, 'upload/' + asset]);
  await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,private_context,narration_asset_id,status,published_at)
    VALUES($1,$2,$3,'f',$4,$5,$6,'',$7,$8,CASE WHEN $8='published' THEN now() END)`, [id, ama.accountId, randomUUID(), collection, place, caption, asset, status]);
  return { id, asset };
}
const version = async (id: string) => (await sql.query('SELECT version FROM posts WHERE id=$1', [id])).rows[0].version;
const state = async (id: string) => (await sql.query('SELECT status FROM posts WHERE id=$1', [id])).rows[0].status;
const decision = async (id: string, who = ama) => (await reviews.decisions(who)).items.find((item: any) => item.postId === id) as any;
const waiting = async () => (await reviews.queue(second)).items as any[];
const notice = async () => (await sql.query("SELECT title,body FROM notifications WHERE account_id=$1 AND kind='content_review' ORDER BY created_at DESC LIMIT 1", [ama.accountId])).rows[0];

test('a removed post can be asked about once, and a changed decision puts it back', async () => {
  const { id } = await post('Knotless braids in Osu');
  await admin.moderate(moderator, 'post', id, { action: 'delete', reason: 'spam', note: 'Looks copied.', version: await version(id) });
  const item = await decision(id);
  assert.deepEqual([item.action, item.reason, item.note, item.label, item.canAsk, item.stands], ['delete', 'Spam or repetitive content', 'Looks copied.', 'Knotless braids in Osu', true, true]);
  await assert.rejects(reviews.ask(other, item.id, { reason: 'Not mine.' }), /not found/);
  await assert.rejects(reviews.ask(ama, item.id, { reason: ' ' }), /1–800/);
  await assert.rejects(reviews.ask(ama, item.id, { reason: 'x'.repeat(801) }), /1–800/);
  const before = (await admin.attentionSummary(moderator) as any).review.appeals;
  const { review } = await reviews.ask(ama, item.id, { reason: 'These are my own photos.' });
  assert.equal((await admin.attentionSummary(moderator) as any).review.appeals, before + 1);
  await assert.rejects(reviews.ask(ama, item.id, { reason: 'Again.' }), /already asked/);
  assert.equal((await decision(id)).canAsk, false);
  await assert.rejects(reviews.queue(ama), /review role/);
  await assert.rejects(reviews.decide(ama, review.id, { outcome: 'changed', note: 'x' }), /review role/);
  const row = (await waiting()).find(entry => entry.id === review.id);
  assert.deepEqual([row.member, row.asked, row.before, row.stands, row.decision.staff, row.decision.own], ['Ama Creator', 'These are my own photos.', 'published', true, 'Review moderator', false]);
  await assert.rejects(reviews.decide(second, review.id, { outcome: 'maybe', note: 'x' }), /kept or changed/);
  await assert.rejects(reviews.decide(second, review.id, { outcome: 'changed', note: '' }), /Note to the member/);
  assert.equal((await reviews.decide(second, review.id, { outcome: 'changed', note: 'Sorry, we were wrong.' })).putBack, true);
  assert.equal(await state(id), 'published');
  assert.deepEqual(await notice(), { title: 'We changed our decision on your post', body: 'It is back where it was. Sorry, we were wrong.' });
  await assert.rejects(reviews.decide(second, review.id, { outcome: 'kept', note: 'x' }), /already been decided/);
  const after = await decision(id);
  assert.deepEqual([after.review.status, after.review.note, after.stands], ['changed', 'Sorry, we were wrong.', false]);
  const exported: any = await data.exportData(ama);
  assert.ok((exported.contentDecisions ?? exported.data?.contentDecisions).some((entry: any) => entry.reviewRequest === 'These are my own photos.'));
});

test('a kept decision changes nothing, and a second decision can be asked about again', async () => {
  const { id } = await post('Kept hidden');
  await admin.moderate(moderator, 'post', id, { action: 'hide', reason: 'misleading', note: '', version: await version(id) });
  const first = await reviews.ask(ama, (await decision(id)).id, { reason: 'Please look.' });
  assert.equal((await reviews.decide(second, first.review.id, { outcome: 'kept', note: 'It names the wrong salon.' })).putBack, false);
  assert.equal(await state(id), 'hidden');
  assert.deepEqual(await notice(), { title: 'We looked at your post again and kept the decision', body: 'It names the wrong salon.' });
  // Removing it afterwards is a new decision; putting that back returns it to hidden, not to the public.
  await admin.moderate(moderator, 'post', id, { action: 'delete', reason: 'misleading', note: '', version: await version(id) });
  const again = await decision(id);
  assert.equal(again.canAsk, true);
  const asked = await reviews.ask(ama, again.id, { reason: 'Removing is too much.' });
  await reviews.decide(second, asked.review.id, { outcome: 'changed', note: 'Fair.' });
  assert.equal(await state(id), 'hidden');
  assert.match((await notice()).body, /still hidden from public view/);
});

test('too late, already restored, or files gone', async () => {
  const late = await post('Too late');
  await admin.moderate(moderator, 'post', late.id, { action: 'hide', reason: 'spam', note: '', version: await version(late.id) });
  await sql.query("UPDATE moderation_actions SET created_at=now()-interval '8 days' WHERE target_id=$1", [late.id]);
  const old = await decision(late.id);
  assert.equal(old.canAsk, false);
  await assert.rejects(reviews.ask(ama, old.id, { reason: 'Hello?' }), /within 7 days/);
  const back = await post('Restored by staff');
  await admin.moderate(moderator, 'post', back.id, { action: 'hide', reason: 'spam', note: '', version: await version(back.id) });
  const hidden = await decision(back.id);
  await admin.moderate(moderator, 'post', back.id, { action: 'restore', reason: 'other', note: 'Mistake.', version: await version(back.id) });
  assert.equal((await decision(back.id)).canAsk, false);
  await assert.rejects(reviews.ask(ama, hidden.id, { reason: 'Hello?' }), /changed since/);
  const gone = await post('Recording gone');
  await admin.moderate(moderator, 'post', gone.id, { action: 'delete', reason: 'spam', note: '', version: await version(gone.id) });
  const asked = await reviews.ask(ama, (await decision(gone.id)).id, { reason: 'Mine.' });
  await sql.query("UPDATE media_assets SET status='deleted' WHERE id=$1", [gone.asset]);
  assert.equal((await reviews.decide(second, asked.review.id, { outcome: 'changed', note: 'Sorry.' })).putBack, false);
  assert.equal(await state(gone.id), 'removed');
  assert.match((await notice()).body, /photos or recording were deleted since/);
});

test('a post removed from the review queue can be asked about, and goes back to the queue', async () => {
  const { id } = await post('Never went live', 'processing');
  await admin.removePost(moderator, id, { version: await version(id), reason: 'The recording is empty.' });
  const item = await decision(id);
  assert.deepEqual([item.note, item.canAsk], ['The recording is empty.', true]);
  const asked = await reviews.ask(ama, item.id, { reason: 'It plays for me.' });
  await reviews.decide(second, asked.review.id, { outcome: 'changed', note: 'We will check it again.' });
  assert.equal(await state(id), 'needs_review');
});

test('a profile put back during a deactivation stays hidden until the account returns', async () => {
  const v = (await sql.query('SELECT profile_version FROM accounts WHERE id=$1', [ama.accountId])).rows[0].profile_version;
  await admin.moderate(moderator, 'profile', ama.accountId, { action: 'hide', reason: 'inappropriate', note: '', version: v });
  const item = (await reviews.decisions(ama)).items.find((entry: any) => entry.kind === 'profile') as any;
  const asked = await reviews.ask(ama, item.id, { reason: 'It is a drawing.' });
  await sql.query("UPDATE accounts SET deactivated_at=now(),deactivated_by='owner',deactivated_profile_status='hidden' WHERE id=$1", [ama.accountId]);
  await reviews.decide(second, asked.review.id, { outcome: 'changed', note: 'Agreed.' });
  assert.deepEqual((await sql.query('SELECT profile_status,deactivated_profile_status FROM accounts WHERE id=$1', [ama.accountId])).rows[0], { profile_status: 'hidden', deactivated_profile_status: 'visible' });
});
