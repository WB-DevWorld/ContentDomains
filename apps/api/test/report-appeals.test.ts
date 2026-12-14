import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { AdminService } from '../dist/admin/admin.service.js';
import { ContentService } from '../dist/content/content.service.js';
import { ContentEngagementService } from '../dist/content/content.engagement.js';
import { AccountDataService } from '../dist/content/account-data.js';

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
const admin = new AdminService(database as any);
const data = new AccountDataService(database as any);
const actor = (displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Pro', displayName });
const reporter = actor('Appeal reporter'), reported = actor('Reported member'), other = actor('Another member'), moderator = actor('Appeal moderator');

before(async () => {
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) await pg.exec(await readFile(new URL(file, migrations), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const person of [reporter, reported, other, moderator]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [person.accountId, person.displayName, person.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [person.identityId, 'https://appeal.example.test', person.identityId, person.accountId, person.displayName]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator')", [moderator.identityId]);
});
after(async () => { await pg.close(); });

const receipt = async (who = reporter) => ((await engagement.myReports(who)) as any).items.find((item: any) => item.targetId === reported.accountId);

test('a reporter asks once for another review of a reviewed report, and staff keep or change the decision (M-083)', async () => {
  await engagement.reportMember(reporter, 'profile', reported.accountId, { reason: 'spam', details: 'Copies my posts.' });
  const first = await receipt();
  assert.equal(first.state, 'received');
  assert.equal(first.canAppeal, false);
  // Not before the report is reviewed.
  await assert.rejects(engagement.appealReport(reporter, 'profile', first.id, { reason: 'Please look.' }), /once this report has been reviewed/);
  await admin.dismissMemberReports(moderator, 'profile', reported.accountId, { note: 'No breach found.' });
  const reviewed = await receipt();
  assert.deepEqual([reviewed.state, reviewed.canAppeal], ['reviewed', true]);
  // Only the reporter, only with the right kind, and a reason is required.
  await assert.rejects(engagement.appealReport(other, 'profile', first.id, { reason: 'Not mine.' }), /not found/);
  await assert.rejects(engagement.appealReport(reporter, 'comment', first.id, { reason: 'Wrong kind.' }), /not found/);
  await assert.rejects(engagement.appealReport(reporter, 'promo', first.id, { reason: 'Unknown.' }), /Choose a report/);
  await assert.rejects(engagement.appealReport(reporter, 'profile', first.id, { reason: '' }));
  await assert.rejects(engagement.appealReport(reporter, 'profile', first.id, { reason: 'x'.repeat(801) }));
  const { appeal } = await engagement.appealReport(reporter, 'profile', first.id, { reason: 'They are still copying my posts.' });
  await assert.rejects(engagement.appealReport(reporter, 'profile', first.id, { reason: 'Again.' }), /already asked/);
  const pending = await receipt();
  assert.deepEqual([pending.appeal.status, pending.appeal.note, pending.canAppeal], ['pending', null, false]);
  // Staff only.
  await assert.rejects(admin.reportAppeals(reporter), /review role/);
  const queue: any = await admin.reportAppeals(moderator);
  const row = queue.items.find((item: any) => item.id === appeal.id);
  assert.deepEqual([row.kind, row.targetId, row.member, row.reason, row.report.details], ['profile', reported.accountId, reporter.displayName, 'They are still copying my posts.', 'Copies my posts.']);
  await assert.rejects(admin.decideReportAppeal(reporter, appeal.id, { outcome: 'kept', note: 'x' }), /review role/);
  await assert.rejects(admin.decideReportAppeal(moderator, appeal.id, { outcome: 'maybe', note: 'x' }), /kept or changed/);
  await admin.decideReportAppeal(moderator, appeal.id, { outcome: 'changed', note: 'We hid the copied posts.' });
  await assert.rejects(admin.decideReportAppeal(moderator, appeal.id, { outcome: 'kept', note: 'Twice.' }), /already been decided/);
  assert.equal(((await admin.reportAppeals(moderator)) as any).items.some((item: any) => item.id === appeal.id), false);
  const decided = await receipt();
  assert.deepEqual([decided.appeal.status, decided.appeal.note], ['changed', 'We hid the copied posts.']);
  const notice = (await sql.query('SELECT title,body FROM notifications WHERE account_id=$1 AND event_key=$2', [reporter.accountId, `report-appeal:${appeal.id}`])).rows[0];
  assert.deepEqual([notice.title, notice.body], ['We changed our decision on your report', 'We hid the copied posts.']);
  // The request is part of the member's data download.
  const exported: any = await data.exportData(reporter);
  assert.equal((exported.reportAppeals ?? exported.data?.reportAppeals)[0].reason, 'They are still copying my posts.');
});

test('another review can be asked for only within 7 days of the decision', async () => {
  await engagement.reportMember(other, 'profile', reported.accountId, { reason: 'spam' });
  await admin.dismissMemberReports(moderator, 'profile', reported.accountId, {});
  await sql.query("UPDATE member_reports SET resolved_at=now()-interval '8 days' WHERE account_id=$1", [other.accountId]);
  const late = await receipt(other);
  assert.equal(late.canAppeal, false);
  await assert.rejects(engagement.appealReport(other, 'profile', late.id, { reason: 'Too late?' }), /within 7 days/);
});

test('post reports can be appealed too', async () => {
  const place = randomUUID(), collection = randomUUID(), asset = randomUUID(), post = randomUUID();
  await sql.query("INSERT INTO places(id,name,country_code,kind,is_fine,status,source) VALUES($1,'Appeal place','GH','neighbourhood',true,'approved','test-fixture')", [place]);
  await sql.query('INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3)', [collection, reported.accountId, 'Appeal collection']);
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,'audio','ready','fixture.m4a',$3,$4,'audio/mp4',500,61,now()+interval '1 hour')`, [asset, reported.accountId, 'original/' + asset, 'upload/' + asset]);
  await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,private_context,narration_asset_id,status,published_at)
    VALUES($1,$2,$3,'f',$4,$5,'Appeal caption','',$6,'published',now())`, [post, reported.accountId, randomUUID(), collection, place, asset]);
  const report = randomUUID();
  await sql.query("INSERT INTO content_reports(id,account_id,post_id,client_request_id,reason,status,resolved_at) VALUES($1,$2,$3,$4,'copyright','dismissed',now())", [report, reporter.accountId, post, randomUUID()]);
  await assert.rejects(engagement.appealReport(reporter, 'service', report, { reason: 'Wrong kind.' }), /not found/);
  const { appeal } = await engagement.appealReport(reporter, 'post', report, { reason: 'That is my photo.' });
  const row = ((await admin.reportAppeals(moderator)) as any).items.find((item: any) => item.id === appeal.id);
  assert.deepEqual([row.kind, row.postId], ['post', post]);
  await admin.decideReportAppeal(moderator, appeal.id, { outcome: 'kept', note: 'The poster showed permission.' });
  assert.equal(((await engagement.myReports(reporter)) as any).items.find((item: any) => item.id === report).appeal.status, 'kept');
});

test('the admin home counts what waits for staff and refuses members (M-101)', async () => {
  await assert.rejects(admin.attentionSummary(reporter), /review role/);
  const before: any = await admin.attentionSummary(moderator);
  assert.equal(typeof before.review.total, 'number');
  assert.equal(typeof before.moderation.total, 'number');
  await engagement.reportMember(other, 'profile', reporter.accountId, { reason: 'spam', details: 'Counted on the admin home.' });
  const after: any = await admin.attentionSummary(moderator);
  assert.equal(after.moderation.total, before.moderation.total + 1);
  assert.equal(after.review.total, after.review.posts + after.review.reports + after.review.places + after.review.articles + after.review.services + after.review.appeals);
});
