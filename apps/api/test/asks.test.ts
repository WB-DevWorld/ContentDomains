import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { ContentService } from '../dist/content/content.service.js';
import { BookingService } from '../dist/bookings/booking.service.js';
import { AccountDataService, purgeDueAccounts } from '../dist/content/account-data.js';
import { ContentEngagementService } from '../dist/content/content.engagement.js';
import { ContentReviewService } from '../dist/content/content.reviews.js';
import { lookName } from '../dist/content/asks.js';

// M-173: "Ask for this look", and home visits on a service.
const pg = new PGlite();
const client = (connection: any) => ({ query: async (statement: string, params: unknown[] = []) => {
  const result = await connection.query(statement, params);
  return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
} });
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const content = new ContentService(database as any);
const actor = (displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Pro', displayName });
const maker = actor('Esi Maker'), asker = actor('Ama Asker'), curated = actor('Matlao picks'), leaving = actor('Leaving Maker');
const osu = randomUUID();
let look: string; let withService: string; let service: string; let picked: string;

async function asset(owner: typeof maker, kind: string) {
  const id = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,$3,'ready',$4,$5,$6,$7,$8,500,$9,now()+interval '1 hour')`,
  [id, owner.accountId, kind, `f-${id}`, `o/${id}`, `u/${id}`, `r/${id}`, kind === 'audio' ? 'audio/mp4' : 'image/webp', kind === 'audio' ? 61 : null]);
  return id;
}
async function post(owner: typeof maker, caption: string) {
  const collection = (await content.createCollection(owner, { name: `Looks ${randomUUID()}` })).collection;
  const made = await content.createPost(owner, { clientRequestId: randomUUID(), collectionId: collection.id, domainId: 'hair', placeId: osu,
    mediaIds: [await asset(owner, 'image')], narrationId: await asset(owner, 'audio'), narrationVisibility: 'public', caption, privateContext: '', rightsConfirmed: true });
  await sql.query("UPDATE posts SET status='published',published_at=now() WHERE id=$1", [made.post.id]);
  return made.post.id as string;
}
const ask = (extra: Record<string, unknown>, who = asker) => content.createEnquiry(who, { clientRequestId: randomUUID(), message: 'How much, and when are you free?', ...extra }) as Promise<any>;
const limits = (value: unknown) => sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(value)]);

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  // Repeatable: running it again changes nothing.
  await pg.exec(await readFile(new URL('0133_home_visits_and_asks.sql', dir), 'utf8'));
  await limits(unlimitedWrites());
  for (const one of [maker, asker, curated, leaving]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Pro')", [one.accountId, one.displayName]);
    await sql.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,'https://asks.example.test',$4,$2,$3)", [one.identityId, one.accountId, one.displayName, one.identityId]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [one.identityId, one.accountId]);
  }
  await sql.query("INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source) VALUES($1,'Asktown','Accra','GH','neighbourhood',true,'approved','test-fixture')", [osu]);
  look = await post(maker, 'Fulani braids with beads\nThree hours, soft on the edges.');
  withService = await post(maker, 'Knotless, mid-back');
  picked = await post(curated, 'Editor pick');
  await sql.query('UPDATE accounts SET managed=true WHERE id=$1', [curated.accountId]);
  service = ((await content.createOffering(maker, { clientRequestId: randomUUID(), kind: 'service', name: 'Knotless braids', description: 'Mid-back, hair included.', placeId: osu, imageIds: [await asset(maker, 'image')], priceMinor: 45000, homeVisits: true })) as any).offering.id;
  await sql.query("INSERT INTO post_attachments(id,post_id,offering_id,provider_account_id,kind,status) VALUES($1,$2,$3,$4,'own','active')", [randomUUID(), withService, service, maker.accountId]);
});
after(async () => { await pg.close(); });

test('an ask is named after the title or the first line of the caption', () => {
  assert.equal(lookName(null, 'Fulani braids\nmore'), 'Fulani braids');
  assert.equal(lookName('', 'x'.repeat(200)).length, 100);
});

test('anyone signed in can ask about a look that has no listing, and the maker is told once', async () => {
  const body = { clientRequestId: randomUUID(), message: 'I love this. How much?', postId: look };
  const { enquiry } = await ask(body);
  assert.deepEqual([enquiry.recipient.id, enquiry.postId, enquiry.offering.kind, enquiry.offering.name], [maker.accountId, look, 'look', 'Fulani braids with beads']);
  assert.equal((await ask(body)).enquiry.id, enquiry.id, 'the same request is one message');
  const notices = (await sql.query('SELECT title,post_id FROM notifications WHERE account_id=$1 AND event_key=$2', [maker.accountId, `enquiry:${enquiry.id}`])).rows;
  assert.equal(notices.length, 1);
  const reply = await content.replyToEnquiry(maker, enquiry.id, { clientRequestId: randomUUID(), message: 'GHS 200. Saturday?' }) as any;
  assert.equal(reply.enquiry.messages.length, 2);
  assert.ok((await content.listEnquiries(maker, {}) as any).items.some((item: any) => item.id === enquiry.id));
});

test('a post with its own service asks about that service', async () => {
  const { enquiry } = await ask({ postId: withService });
  assert.deepEqual([enquiry.offering.id, enquiry.offering.kind], [service, 'service']);
});

test('a profile can be asked; nobody can ask themselves, a managed, closed, hidden or blocking account', async () => {
  const { enquiry } = await ask({ accountId: maker.accountId });
  assert.deepEqual([enquiry.postId, enquiry.offering.kind], [null, 'person']);
  await assert.rejects(ask({ accountId: maker.accountId }, maker), /your own account/);
  await assert.rejects(ask({ postId: look }, maker), /your own account/);
  await assert.rejects(ask({ postId: picked }), /managed/);
  await assert.rejects(ask({}), /Account/);
  await assert.rejects(ask({ postId: randomUUID() }), /not found/);
  await content.setAskSettings(maker, { open: false });
  await assert.rejects(ask({ postId: look }), /not taking messages/);
  assert.equal((await ask({ postId: withService })).enquiry.offering.id, service, 'a listed service can still be asked about');
  assert.equal(((await content.getPost(look, asker.accountId)) as any).post.author.takesAsks, undefined);
  await content.setAskSettings(maker, { open: true });
  assert.deepEqual([((await content.getPost(look, asker.accountId)) as any).post.author.takesAsks, ((await content.publicProfile(maker.accountId, asker.accountId)) as any).account.takesAsks, await content.askSettings(maker.accountId)], [true, true, { open: true }]);
  for (const [on, off] of [["UPDATE accounts SET profile_status='hidden' WHERE id=$1", "UPDATE accounts SET profile_status='visible' WHERE id=$1"], ['UPDATE accounts SET deactivated_at=now() WHERE id=$1', 'UPDATE accounts SET deactivated_at=NULL WHERE id=$1']]) {
    await sql.query(on!, [maker.accountId]);
    try { await assert.rejects(ask({ accountId: maker.accountId }), /not found/); assert.equal(((await content.getPost(look, asker.accountId).catch(() => null)) as any)?.post.author.takesAsks, undefined, 'nothing offers to ask'); } finally { await sql.query(off!, [maker.accountId]); }
  }
  await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [maker.accountId, asker.accountId]);
  await assert.rejects(ask({ accountId: maker.accountId }));
  await sql.query('DELETE FROM account_blocks');
  await sql.query("UPDATE posts SET visibility='private' WHERE id=$1", [look]);
  await assert.rejects(ask({ postId: look }), /not found/);
  await sql.query("UPDATE posts SET visibility='public' WHERE id=$1", [look]);
});

test('home visits: only a service has them, an older page does not clear them, and a home booking fee sets them', async () => {
  const read = async () => ((await content.getOffering(service, asker.accountId)) as any).offering;
  assert.equal((await read()).homeVisits, true);
  const terms = { name: 'Knotless braids', description: 'Mid-back, hair included.', imageIds: [await asset(maker, 'image')], priceMinor: 45000 };
  const change = async (extra: Record<string, unknown>) => content.updateOffering(maker, service, { ...terms, version: (await read()).version, ...extra });
  await change({});
  assert.equal((await read()).homeVisits, true);
  await change({ homeVisits: false });
  assert.equal((await read()).homeVisits, undefined);
  await new BookingService(database as any, null).setFees(maker, service, { homePercent: '20' });
  assert.equal((await read()).homeVisits, true);
  await assert.rejects(content.createOffering(maker, { clientRequestId: randomUUID(), kind: 'product', name: 'Comb', description: 'A comb.', placeId: osu, imageIds: [], homeVisits: true }), /home visits/);
});

test('the download holds the setting; deleting the account closes it and takes the caption and name out of asks', async () => {
  const caption = 'Private-sounding caption line';
  const { enquiry } = await ask({ postId: await post(leaving, caption) });
  assert.deepEqual(await content.setWhatsapp(leaving.accountId, { number: '020 765 4321' }), { number: '233207654321' });
  assert.deepEqual(await content.whatsapp(leaving), { number: '233207654321' });
  await sql.query("UPDATE account_memberships SET role='viewer' WHERE identity_id=$1 AND account_id=$2", [leaving.identityId, leaving.accountId]);
  await assert.rejects(content.whatsapp(leaving), (e: any) => e.getStatus() === 403, 'someone who may only look');
  assert.ok(!JSON.stringify(await new AccountDataService(database as any).exportData(leaving)).includes('207654321'), 'nor in the download');
  await sql.query("UPDATE account_memberships SET role='owner' WHERE identity_id=$1 AND account_id=$2", [leaving.identityId, leaving.accountId]);
  await assert.rejects(content.setWhatsapp(curated.accountId, { number: '020 765 4321' }), /managed/);
  assert.ok(!JSON.stringify([await content.publicProfile(leaving.accountId, asker.accountId), await content.searchPublic({ q: 'caption' }, asker.accountId)]).includes('207654321'));
  const data = new AccountDataService(database as any);
  assert.equal((await data.exportData(leaving) as any).account.whatsappNumber, '233207654321');
  assert.equal((await data.exportData(leaving) as any).account.asksOpen, true);
  await sql.query("INSERT INTO account_deletions(id,account_id,requested_at,due_at) VALUES($1,$2,now()-interval '31 days',now()-interval '1 day')", [randomUUID(), leaving.accountId]);
  await purgeDueAccounts(database as any);
  assert.equal((await sql.query('SELECT asks_open FROM accounts WHERE id=$1', [leaving.accountId])).rows[0].asks_open, false);
  assert.deepEqual(await content.whatsapp(leaving), { number: null });
  const kept = JSON.stringify(await content.getEnquiry(asker, enquiry.id));
  assert.ok(!kept.includes(caption) && !kept.includes('Leaving Maker'), kept);
});

test('an account Matlao deactivated reaches nobody, and an owner who paused their own still can (M-193)', async () => {
  const engagement = new ContentEngagementService(database as any, content);
  const reviews = new ContentReviewService(database as any);
  const open = (await ask({ postId: look })).enquiry.id;
  const about = (await ask({ offeringId: service })).enquiry.id;
  const before = (await sql.query('SELECT count(*)::int AS n FROM notifications WHERE account_id=$1', [maker.accountId])).rows[0].n;
  const tries = () => [
    ask({ postId: look }), content.replyToEnquiry(asker, open, { clientRequestId: randomUUID(), message: 'Hello?' }),
    engagement.createComment(asker, look, { clientRequestId: randomUUID(), message: 'Hello' }),
    engagement.setLike(asker, look, true), engagement.setFollow(asker, maker.accountId, true), reviews.writeReview(asker, service, { rating: 1, body: 'Bad' }),
  ];
  await sql.query("UPDATE accounts SET deactivated_at=now(),deactivated_by='moderation',deactivation_reason='Scam' WHERE id=$1", [asker.accountId]);
  for (const outcome of await Promise.allSettled(tries())) assert.match(String((outcome as any).reason?.message), /cannot contact other members/);
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM notifications WHERE account_id=$1', [maker.accountId])).rows[0].n, before);
  // Taking a like or follow back still works, and so does reading.
  await engagement.setLike(asker, look, false);
  await engagement.setFollow(asker, maker.accountId, false);
  assert.ok((await content.getEnquiry(asker, about) as any).enquiry);
  await sql.query("UPDATE accounts SET deactivated_by='owner',deactivation_reason=NULL WHERE id=$1", [asker.accountId]);
  for (const outcome of await Promise.allSettled(tries())) assert.equal(outcome.status, 'fulfilled', String((outcome as any).reason?.message));
  await sql.query('UPDATE accounts SET deactivated_at=NULL,deactivated_by=NULL WHERE id=$1', [asker.accountId]);
});

test('someone the owner blocked can no longer read the comments of a post once shared with them', async () => {
  const engagement = new ContentEngagementService(database as any, content);
  const shared = await post(maker, 'For a few people');
  await sql.query("UPDATE posts SET visibility='person' WHERE id=$1", [shared]);
  await sql.query('INSERT INTO post_shares(post_id,account_id) VALUES($1,$2)', [shared, asker.accountId]);
  assert.ok((await engagement.comments(shared, {}, asker.accountId)).items);
  await engagement.block(maker, asker.accountId);
  await assert.rejects(engagement.comments(shared, {}, asker.accountId), /not found/);
  await engagement.block(maker, asker.accountId, true);
});
