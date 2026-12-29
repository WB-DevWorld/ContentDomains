import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { DEFAULT_BOOKING_SETTINGS, parseBookingSettings } from '../dist/bookings/booking-settings.js';
import { VisitReviews } from '../dist/bookings/visit-reviews.js';
import { AccountDataService, purgeDueAccounts } from '../dist/content/account-data.js';
import { ContentReviewService } from '../dist/content/content.reviews.js';

// M-201: a client is asked for a review after a paid visit, and two weeks later how it lasted.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const HOUR = 3_600_000, DAY = 24 * HOUR;
let clock = Date.parse('2027-01-15T10:00:00Z');
const reviews = new ContentReviewService(database);
const visits = new VisitReviews(database, reviews, () => clock);
const osu = randomUUID();
type Person = { identityId: string; accountId: string; plan: string; displayName: string };

async function person(displayName: string): Promise<Person> {
  const made = { identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName };
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [made.accountId, displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [made.identityId, 'https://visit.example.test', made.identityId, made.accountId, displayName, `${made.identityId}@example.test`]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [made.identityId, made.accountId]);
  return made;
}
async function service(seller: Person, name = 'Knotless braids') {
  const id = randomUUID();
  await sql.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id) VALUES($1,$2,$3,'x','service',$4,'A service.',$5)`, [id, seller.accountId, randomUUID(), name, osu]);
  return id;
}
/** A visit of two hours that ended `endedAgo` ms ago on the test's clock. */
async function visit(who: Person, seller: Person, offeringId: string, endedAgo: number, more: { status?: string; paid?: boolean; payment?: string; refund?: string; dispute?: string } = {}) {
  const id = randomUUID(), ends = clock - endedAgo;
  await sql.query(`INSERT INTO bookings(id,client_account_id,seller_account_id,offering_id,client_request_id,offering_snapshot,mode,starts_at,ends_at,status,currency,fee_minor,basis_minor,fee_reason,new_client,paid_at,payment_status,payment_expires_at,refund_status,dispute_note)
    VALUES($1,$2,$3,$4,$5,'{"name":"Knotless braids","durationMinutes":120}','salon',$6,$7,$8,'GHS',4000,40000,'intro_free',true,$9,$10,$6,$11,$12)`,
  [id, who.accountId, seller.accountId, offeringId, randomUUID(), new Date(ends - 2 * HOUR).toISOString(), new Date(ends).toISOString(), more.status ?? 'completed',
    more.paid === false ? null : new Date(ends - DAY).toISOString(), more.payment ?? 'success', more.refund ?? 'none', more.dispute ?? null]);
  return id;
}
const notices = async (who: Person, like = 'booking:%') => (await sql.query('SELECT event_key,title,body FROM notifications WHERE account_id=$1 AND event_key LIKE $2 ORDER BY created_at,event_key', [who.accountId, like])).rows;
const keys = async (who: Person) => (await notices(who)).map((n: any) => n.event_key);
const settings = (patch: Record<string, unknown>) => sql.query("INSERT INTO commercial_settings(key,value) VALUES('bookings',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [JSON.stringify({ ...DEFAULT_BOOKING_SETTINGS, ...patch })]);
const say = (rating: number, body: string, lasted?: string) => ({ rating, body, ...(lasted ? { lasted } : {}) });

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await pg.exec(await readFile(new URL('0152_visit_reviews.sql', dir), 'utf8')); // Running it again is harmless.
  await sql.query("INSERT INTO places(id,name,country_code,kind,is_fine,status,source) VALUES($1,'Osu','GH','neighbourhood',true,'approved','test-fixture')", [osu]);
});
after(async () => { await pg.close(); });

test('the client is asked once, three hours after the visit, and once more after two weeks', async () => {
  const seller = await person('Adwoa Salon'), ama = await person('Ama'), offering = await service(seller);
  const id = await visit(ama, seller, offering, 0);
  clock += 3 * HOUR - 1;
  await visits.tick();
  assert.deepEqual(await keys(ama), [], 'not before its time');
  clock += 1;
  assert.deepEqual(await visits.tick(), { asked: 1, askedLasted: 0 });
  assert.deepEqual(await visits.tick(), { asked: 0, askedLasted: 0 }, 'never twice');
  assert.deepEqual(await notices(ama), [{ event_key: `booking:review:${id}`, title: 'How was your visit?', body: 'Knotless braids with Adwoa Salon. Tell others how it went. It takes a minute.' }]);
  assert.deepEqual(await notices(seller), [], 'the seller is not asked');
  clock += 14 * DAY;
  await Promise.all([visits.tick(), visits.tick()]);
  assert.deepEqual(await keys(ama), [`booking:review:${id}`, `booking:lasted:${id}`]);
});

test('a visit the seller left open counts once its time has passed; one that did not take place never does', async () => {
  const seller = await person('Open salon'), offering = await service(seller);
  const open = await person('Left open');
  await visit(open, seller, offering, 4 * HOUR, { status: 'confirmed' });
  const cases: [string, Parameters<typeof visit>[4]][] = [
    ['unpaid', { status: 'completed', paid: false }], ['time taken', { status: 'completed', payment: 'time_taken' }], ['refunded', { status: 'completed', refund: 'refunded' }],
    ...['requested', 'declined', 'cancelled_by_seller', 'cancelled_by_client', 'seller_no_show', 'client_no_show', 'disputed', 'needs_review'].map((status) => [status, { status }] as [string, { status: string }])];
  for (const [name, more] of cases) {
    const who = await person(name), busy = await person('Seller ' + name), offering = await service(busy);
    const id = await visit(who, busy, offering, 4 * HOUR, more);
    await visits.tick();
    assert.deepEqual(await keys(who), [], name);
    await assert.rejects(visits.write(who, id, say(1, 'Bad.')), /once it is over/, name);
    await assert.rejects(reviews.writeReview(who, offering, say(1, 'Bad.'), clock), /booked or enquired/, name);
    assert.equal((await visits.view(who, id)).state, name === 'requested' ? 'early' : 'closed', name);
  }
  assert.equal((await keys(open)).length, 1);
});

test('nobody is asked who has nothing to add, cannot review, or was just asked', async () => {
  const seller = await person('Careful salon'), offering = await service(seller), other = await service(seller, 'Twists');
  const reported = await person('Reported');
  const told = await visit(reported, seller, offering, 4 * HOUR, { dispute: 'She was late.' });
  const blocked = await person('Blocked');
  await visit(blocked, seller, offering, 4 * HOUR);
  await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [seller.accountId, blocked.accountId]);
  const gone = await person('Deactivated');
  await visit(gone, seller, offering, 4 * HOUR);
  await sql.query('UPDATE accounts SET deactivated_at=now() WHERE id=$1', [gone.accountId]);
  const old = await person('Long ago');
  await visit(old, seller, offering, 8 * DAY);
  const twice = await person('Two services');
  await visit(twice, seller, offering, 5 * HOUR);
  const last = await visit(twice, seller, other, 4 * HOUR);
  await visits.tick(); await visits.tick();
  for (const who of [reported, blocked, gone, old]) assert.deepEqual(await keys(who), [], who.displayName);
  assert.deepEqual(await keys(twice), [`booking:review:${last}`], 'one question for one afternoon');
  assert.equal((await visits.view(reported, told)).state, 'open', 'staff closed the report: a review is still allowed');
  clock += 7 * DAY;
  await visit(twice, seller, offering, 4 * HOUR);
  await visits.tick();
  assert.equal((await keys(twice)).length, 1, 'not every week for a weekly client');
  clock += 30 * DAY;
  const later = await visit(twice, seller, offering, 4 * HOUR);
  await visits.tick();
  assert.ok((await keys(twice)).includes(`booking:review:${later}`));
});

test('a client writes one review without any enquiry, and it says how they know the seller', async () => {
  const seller = await person('Review salon'), esi = await person('Esi'), stranger = await person('Stranger'), offering = await service(seller);
  const id = await visit(esi, seller, offering, 4 * HOUR);
  assert.deepEqual([(await visits.view(esi, id)).state, (await visits.view(esi, id)).review, (await visits.view(esi, id)).lasted.open], ['open', null, false]);
  for (const who of [stranger, seller]) {
    await assert.rejects(visits.view(who, id), /not found/);
    await assert.rejects(visits.write(who, id, say(5, 'Great.')), /not found/);
  }
  await assert.rejects(visits.write(esi, id, say(6, 'Too many.')), /1 to 5/);
  await assert.rejects(visits.write(esi, id, say(5, 'Neat.', 'forever')), /how it lasted/);
  await assert.rejects(visits.write(esi, id, say(5, 'Neat.', 'well')), /too early/);
  assert.equal((await visits.view(esi, id)).review, null, 'a refused answer saves nothing');
  const done = await visits.write(esi, id, say(5, 'Neat and quick.'));
  assert.deepEqual([done.review!.rating, done.review!.basisLabel], [5, 'Booked through Matlao']);
  await visits.write(esi, id, say(4, 'Neat, a little tight.'));
  const listed: any = await reviews.offeringReviews(offering, stranger.accountId);
  assert.deepEqual([listed.summary.count, listed.items[0].body, listed.items[0].editedAt !== null, listed.mayReview], [1, 'Neat, a little tight.', true, false]);
  assert.deepEqual((await notices(seller, 'review:%')).map((n: any) => n.body), ['A client who booked with you reviewed one of your products or services. You can reply once, publicly.']);
  await visits.tick();
  assert.deepEqual(await keys(esi), [], 'who has reviewed is not asked');
});

test('two weeks later the client adds how it lasted; the first words are not marked as edited', async () => {
  const seller = await person('Lasting salon'), yaa = await person('Yaa'), offering = await service(seller);
  const id = await visit(yaa, seller, offering, 4 * HOUR);
  await visits.write(yaa, id, say(5, 'Lovely.'));
  clock += 15 * DAY;
  assert.equal((await visits.view(yaa, id)).lasted.open, true);
  await visits.tick();
  assert.deepEqual(await keys(yaa), [`booking:lasted:${id}`]);
  const added = await visits.write(yaa, id, say(5, 'Lovely.', 'well'));
  assert.deepEqual(added.review!.lasted, { value: 'well', label: 'Lasted well', days: 15 });
  assert.equal(added.review!.editedAt, null);
  assert.equal((await notices(seller, 'review:lasted:%')).length, 1);
  clock += 7 * DAY;
  assert.equal((await visits.write(yaa, id, say(4, 'Lovely.'))).review!.lasted!.days, 15, 'other changes leave it');
  assert.deepEqual((await visits.write(yaa, id, say(4, 'Lovely.', 'some'))).review!.lasted, { value: 'some', label: 'Lasted a while', days: 22 });
  assert.equal((await notices(seller, 'review:lasted:%')).length, 1, 'the seller is told once');

  // A client who never reviewed can say everything at once.
  const late = await person('Late'), visited = await visit(late, seller, offering, 15 * DAY);
  const all = await visits.write(late, visited, say(2, 'Came loose.', 'poor'));
  assert.deepEqual([all.review!.rating, all.review!.lasted!.label], [2, 'Did not last']);
  await visits.tick();
  assert.deepEqual(await keys(late), [], 'nothing left to ask');
});

test('an enquirer’s review becomes a client’s after a visit, and a review staff took down stays down', async () => {
  const seller = await person('Both salon'), kofi = await person('Kofi'), offering = await service(seller);
  await sql.query(`INSERT INTO enquiries(id,sender_account_id,recipient_account_id,client_request_id,request_fingerprint,offering_id,offering_snapshot) VALUES($1,$2,$3,$4,'f',$5,'{}')`, [randomUUID(), kofi.accountId, seller.accountId, randomUUID(), offering]);
  const first: any = await reviews.writeReview(kofi, offering, say(3, 'Answers slowly.'), clock);
  assert.equal(first.review.basis, 'enquiry');
  const id = await visit(kofi, seller, offering, 4 * HOUR);
  assert.equal((await visits.tick()).asked, 1, 'the visit is new, so it is asked about');
  const now = await visits.write(kofi, id, say(5, 'Worth the wait.'));
  assert.deepEqual([now.review!.id, now.review!.basis], [first.review.id, 'visit']);
  await sql.query("UPDATE offering_reviews SET status='hidden' WHERE id=$1", [first.review.id]);
  assert.deepEqual([(await visits.view(kofi, id)).state, (await visits.view(kofi, id)).review], ['moderated', null]);
  await assert.rejects(visits.write(kofi, id, say(5, 'Again.')), /moderated/);
  clock += 14 * DAY;
  assert.equal((await visits.tick()).askedLasted, 0);
  await sql.query("UPDATE offering_reviews SET status='visible' WHERE id=$1", [first.review.id]);
  await sql.query("UPDATE content_offerings SET status='removed' WHERE id=$1", [offering]);
  assert.equal((await visits.view(kofi, id)).state, 'unavailable');
  assert.equal((await visits.tick()).askedLasted, 0);
  await assert.rejects(visits.write(kofi, id, say(5, 'Again.')), /any more/);
});

test('staff choose when each question is asked, and 0 switches it off', async () => {
  const seller = await person('Switch salon'), abena = await person('Abena'), offering = await service(seller);
  const id = await visit(abena, seller, offering, 14 * DAY + HOUR);
  await settings({ reviewAskHours: 0, reviewLastedDays: 0 });
  assert.deepEqual(await visits.tick(), { asked: 0, askedLasted: 0 });
  assert.deepEqual((await visits.view(abena, id)).lasted, { open: false, from: null, choices: [{ value: 'well', label: 'Lasted well' }, { value: 'some', label: 'Lasted a while' }, { value: 'poor', label: 'Did not last' }] });
  await assert.rejects(visits.write(abena, id, say(5, 'Good.', 'well')), /too early/);
  await settings({});
  assert.equal((await visits.tick()).askedLasted, 1);
  const { reviewAskHours, reviewLastedDays, ...older } = DEFAULT_BOOKING_SETTINGS;
  assert.deepEqual([parseBookingSettings(older).reviewAskHours, parseBookingSettings(older).reviewLastedDays], [3, 14], 'settings saved before keep working');
  assert.throws(() => parseBookingSettings({ ...DEFAULT_BOOKING_SETTINGS, reviewLastedDays: 91 }), /reviewLastedDays/);
});

test('the member’s copy holds how it lasted, and deleting the account deletes the review', async () => {
  const seller = await person('Copy salon'), efua = await person('Efua'), offering = await service(seller);
  const id = await visit(efua, seller, offering, 15 * DAY);
  await visits.write(efua, id, say(5, 'Held up.', 'well'));
  const copy: any = await new AccountDataService(database).exportData(efua as any);
  assert.deepEqual(copy.reviews.map((r: any) => [r.body, r.lasted, r.lastedAfterDays]), [['Held up.', 'well', 15]]);
  await sql.query("INSERT INTO account_deletions(id,account_id,requested_at,due_at) VALUES($1,$2,now()-interval '31 days',now()-interval '1 day')", [randomUUID(), efua.accountId]);
  await purgeDueAccounts(database);
  assert.equal((await sql.query('SELECT 1 FROM offering_reviews WHERE reviewer_account_id=$1', [efua.accountId])).rows.length, 0);
});

test('a deleted or switched-off account is not asked, asked about or reviewed, and its name goes from the questions', async () => {
  const purge = async (who: Person) => {
    await sql.query("INSERT INTO account_deletions(id,account_id,requested_at,due_at) VALUES($1,$2,now()-interval '31 days',now()-interval '1 day')", [randomUUID(), who.accountId]);
    await purgeDueAccounts(database);
  };
  const [asked, unasked, off, stays] = [await person('Asked about'), await person('Leaves first'), await person('Switched off'), await person('Stays')];
  const client = await person('Client of all'), leaver = await person('Client who leaves');
  const seen = await visit(client, asked, await service(asked), 4 * HOUR);
  await visits.tick();
  assert.deepEqual(await keys(client), [`booking:review:${seen}`]);
  await purge(asked);
  assert.deepEqual(await keys(client), [], 'the question named the seller');

  const never = await visit(client, unasked, await service(unasked), 4 * HOUR);
  const closed = await visit(client, off, await service(off), 4 * HOUR);
  const kept = await visit(client, stays, await service(stays), 4 * HOUR);
  await visit(leaver, stays, await service(stays, 'Twists'), 7 * HOUR);
  await purge(unasked); await purge(leaver);
  await sql.query('UPDATE accounts SET deactivated_at=now() WHERE id=$1', [off.accountId]);
  await visits.tick();
  assert.deepEqual(await keys(client), [`booking:review:${kept}`]);
  assert.deepEqual(await keys(leaver), []);
  for (const id of [seen, never, closed]) {
    assert.equal((await visits.view(client, id)).state, 'unavailable');
    await assert.rejects(visits.write(client, id, say(5, 'Good.')), /any more/);
    const { offering_id } = (await sql.query('SELECT offering_id FROM bookings WHERE id=$1', [id])).rows[0] as any;
    await assert.rejects(reviews.writeReview(client, offering_id, say(5, 'Good.'), clock), /not found/, 'nor from an old page');
  }
  await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [stays.accountId, client.accountId]);
  assert.equal((await visits.view(client, kept)).state, 'unavailable', 'blocked');
  clock += 14 * DAY;
  await visits.tick();
  assert.deepEqual([await keys(leaver), await keys(client)], [[], [`booking:review:${kept}`]], 'nor two weeks later');
});
