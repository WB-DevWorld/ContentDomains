import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { monday, SearchToVisitService } from '../dist/analytics/search-to-visit.js';

// M-176: the weekly path from a search to a completed visit. "Now" is Wednesday 23 December
// 2026, noon; the last full week is 14 to 20 December.
const pg = new PGlite();
const query = async (statement: string, params: unknown[] = []) => {
  const result: any = await pg.query(statement, params);
  return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
};
const now = new Date('2026-12-23T12:00:00Z');
const service = (mode?: string) => new SearchToVisitService({ query } as any, () => now, mode ? { MATLAO_BILLING_MODE: mode, APP_ORIGIN: 'http://localhost:3100' } as any : {} as any);
const person = () => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName: 'Person' });
const admin = person(), maker = person(), other = person(), ama = person(), kofi = person(), curated = person();
const offering: Record<string, string> = {};
let post = '';

async function event(name: string, at: string, who: { accountId: string } | string, results?: number, owner?: typeof maker) {
  const guest = typeof who === 'string';
  await query(`INSERT INTO analytics_events(id,name,source,account_id,visitor_hash,props,created_at,owner_account_id) VALUES($1,$2,'server',$3,$4,$5::jsonb,$6,$7)`,
    [randomUUID(), name, guest ? null : who.accountId, guest ? who.repeat(32) : null, JSON.stringify(results === undefined ? {} : { words: 'braids', results }), at, owner?.accountId ?? null]);
}
async function enquiry(from: typeof ama, at: string, options: { to?: typeof maker; fromLook?: boolean; answered?: string; ownNote?: string } = {}) {
  const id = randomUUID();
  await query(`INSERT INTO enquiries(id,sender_account_id,recipient_account_id,client_request_id,request_fingerprint,offering_id,post_id,offering_snapshot,created_at)
    VALUES($1,$2,$3,gen_random_uuid()::text,'f',$4,$5,'{}',$6)`, [id, from.accountId, (options.to ?? maker).accountId, offering[maker.accountId], options.fromLook ? post : null, at]);
  for (const [who, when] of [[from, at], [options.to ?? maker, options.answered], [from, options.ownNote]] as const) if (when) {
    await query('INSERT INTO enquiry_messages(id,enquiry_id,account_id,client_request_id,body,created_at) VALUES($1,$2,$3,gen_random_uuid()::text,$4,$5)', [randomUUID(), id, who.accountId, 'Hello', when]);
  }
}
async function booking(client: typeof ama, seller: typeof maker, startsAt: string, options: { status?: string; simulated?: boolean; paidAt?: string; payment?: string } = {}) {
  await query(`INSERT INTO bookings(created_at,id,client_account_id,seller_account_id,offering_id,client_request_id,offering_snapshot,mode,starts_at,status,currency,fee_minor,basis_minor,fee_reason,new_client,simulated,paid_at,payment_status,payment_expires_at)
    VALUES($10,$1,$2,$3,$4,gen_random_uuid()::text,'{}','salon',$5,$6,'GHS',4000,40000,'intro_free',true,$7,$8,$9,$5)`,
  [randomUUID(), client.accountId, seller.accountId, offering[seller.accountId], startsAt, options.status ?? 'completed', options.simulated ?? false, options.paidAt ?? startsAt, options.payment ?? 'success', options.paidAt ?? startsAt]);
}

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter(file => file.endsWith('.sql')).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  for (const account of [admin, maker, other, ama, kofi, curated]) {
    await query("INSERT INTO accounts(id,kind,display_name,plan,managed) VALUES($1,'personal','Person','Free',$2)", [account.accountId, account === curated]);
    await query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,gen_random_uuid()::text,$3,$4,$5)', [account.identityId, 'https://users.example.test', account.accountId, 'Person', account.identityId + '@example.test']);
  }
  await query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
  const place = randomUUID(), collection = randomUUID();
  await query("INSERT INTO places(id,name,country_code) VALUES($1,'Madina','GH')", [place]);
  await query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'Braids')", [collection, maker.accountId]);
  for (const seller of [maker, other, curated]) {
    offering[seller.accountId] = randomUUID();
    await query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id) VALUES($1,$2,gen_random_uuid()::text,'f','service','Braids','Neat braids.',$3)`, [offering[seller.accountId], seller.accountId, place]);
  }
  post = randomUUID();
  await query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,status,published_at) VALUES($1,$2,gen_random_uuid()::text,'f',$3,$4,'Braids','published',now())`, [post, maker.accountId, collection, place]);

  // Searches in the last full week: two useful, three not, and one by staff.
  await event('search_performed', '2026-12-15T10:00:00Z', ama, 4); await event('post_viewed', '2026-12-15T10:05:00Z', ama);
  await event('search_performed', '2026-12-15T11:00:00Z', 'a', 2); await event('profile_viewed', '2026-12-15T11:29:00Z', 'a');
  await event('search_performed', '2026-12-16T11:00:00Z', 'b', 2); await event('post_viewed', '2026-12-16T11:31:00Z', 'b');
  await event('search_performed', '2026-12-17T11:00:00Z', 'c', 0); await event('post_viewed', '2026-12-17T11:01:00Z', 'c');
  await event('search_performed', '2026-12-17T12:00:00Z', kofi, 3); await event('post_viewed', '2026-12-17T12:01:00Z', 'd');
  await event('search_performed', '2026-12-17T13:00:00Z', admin, 3); await event('post_viewed', '2026-12-17T13:01:00Z', admin);
  // Two searches, then one look: both led there. A booking counts as well, later than 30 minutes does not.
  await event('search_performed', '2026-12-18T10:00:00Z', 'f', 1); await event('search_performed', '2026-12-18T10:10:00Z', 'f', 2); await event('post_viewed', '2026-12-18T10:15:00Z', 'f');
  await event('search_performed', '2026-12-17T08:50:00Z', other, 1);
  // A curated maker's look and booking count for nothing, so this search was not useful.
  await event('search_performed', '2026-12-17T08:55:00Z', ama, 1); await event('post_viewed', '2026-12-17T08:56:00Z', ama, undefined, curated);
  // The edges of the week: Sunday's last second and Monday's first.
  await event('search_performed', '2026-12-13T23:59:59Z', 'e', 1);
  await event('search_performed', '2026-12-21T00:00:00Z', 'e', 1);

  await enquiry(ama, '2026-12-15T10:10:00Z', { fromLook: true, answered: '2026-12-16T09:00:00Z' });
  await enquiry(kofi, '2026-12-16T10:00:00Z', { answered: '2026-12-17T10:00:01Z' });
  await enquiry(kofi, '2026-12-17T10:00:00Z', { ownNote: '2026-12-17T11:00:00Z' });
  await enquiry(ama, '2026-12-23T11:00:00Z');
  await enquiry(curated, '2026-12-15T10:00:00Z', { fromLook: true, answered: '2026-12-15T10:01:00Z' });

  await enquiry(ama, '2026-12-15T10:00:00Z', { to: curated, answered: '2026-12-15T10:01:00Z' });

  // Ama: first visit in September, back in October and December. Kofi: twice on one day.
  await booking(ama, maker, '2026-09-20T09:00:00Z');
  await booking(ama, maker, '2026-10-30T09:00:00Z');
  await booking(ama, maker, '2026-12-16T09:00:00Z', { paidAt: '2026-12-08T09:00:00Z' });
  await booking(kofi, other, '2026-12-18T09:00:00Z');
  await booking(kofi, maker, '2026-12-18T15:00:00Z');
  await booking(kofi, maker, '2026-12-19T15:00:00Z', { status: 'cancelled_by_client' });
  await booking(ama, other, '2026-12-17T09:00:00Z', { simulated: true });
  await booking(other, maker, '2026-12-24T09:00:00Z', { status: 'needs_review', paidAt: '2026-12-17T09:00:00Z', payment: 'mismatch' });
  await booking(kofi, other, '2026-12-24T09:00:00Z', { status: 'declined', paidAt: '2026-12-17T09:00:00Z', payment: 'time_taken' });
  await booking(ama, curated, '2026-12-17T09:00:00Z');
  await booking(curated, other, '2026-12-17T09:00:00Z');
  // Ama reviewed the maker as a client. Kofi's review of the other maker rests on an enquiry only.
  await query(`INSERT INTO offering_reviews(id,offering_id,seller_account_id,reviewer_account_id,basis,booking_id,rating,body)
    SELECT gen_random_uuid(),offering_id,seller_account_id,client_account_id,'visit',id,5,'Neat.' FROM bookings WHERE client_account_id=$1 AND seller_account_id=$2 ORDER BY starts_at DESC LIMIT 1`, [ama.accountId, maker.accountId]);
  await query(`INSERT INTO offering_reviews(id,offering_id,seller_account_id,reviewer_account_id,basis,enquiry_id,rating,body)
    SELECT gen_random_uuid(),$1,$2,$3,'enquiry',id,4,'Kind.' FROM enquiries WHERE sender_account_id=$3 LIMIT 1`, [offering[other.accountId], other.accountId, kofi.accountId]);
});

test('weeks start on Monday in Accra time', () => {
  assert.equal(monday(now).toISOString(), '2026-12-21T00:00:00.000Z');
  assert.equal(monday(new Date('2026-12-20T23:59:59Z')).toISOString(), '2026-12-14T00:00:00.000Z');
  assert.equal(monday(new Date('2026-12-21T00:00:00Z')).toISOString(), '2026-12-21T00:00:00.000Z');
});

test('only an admin may read it', async () => {
  await assert.rejects(service().report(ama as any), /admin role is required/);
});

test('the last full week, with staff, curated and simulated activity left out', async () => {
  const report = await service().report(admin as any);
  assert.equal(report.practice, false);
  assert.equal(report.weeks.length, 9);
  assert.equal(report.weeks[8].inProgress, true);
  assert.deepEqual(report.weeks[7], {
    from: '2026-12-14', to: '2026-12-20', inProgress: false,
    searches: 9, usefulSearches: 5, looksOpened: 5,
    enquiries: 3, lookEnquiries: 1, enquiriesDue: 3, answeredInADay: 1,
    bookingsPaid: 3, visits: 3, visitsReviewed: 1, makersWithNewClient: 2, returningClients: 1,
  });
  assert.equal(report.weeks[6].searches, 1, 'Sunday belongs to the week before');
  assert.equal(report.weeks[6].bookingsPaid, 1, 'a payment counts when it is made');
  assert.equal(report.weeks[8].searches, 1, 'Monday belongs to the new week');
  assert.deepEqual([report.weeks[8].enquiries, report.weeks[8].enquiriesDue], [1, 0], 'an hour-old enquiry is not late');
  // Only Ama's first visit is more than 60 days old, and Ama came back after 40.
  assert.deepEqual(report.comeback, { days: 60, clients: 1, cameBack: 1 });
  // One maker has a service and a public look. Someone else sending their page on is not the maker sharing it (M-202).
  assert.deepEqual(report.sharing, { makers: 1, shared: 0 });
  const share = (who: typeof ama) => query(`INSERT INTO analytics_events(id,name,source,account_id,subject_id,owner_account_id,surface,created_at) VALUES($1,'profile_shared','browser',$2,$3,$3,'profile',$4)`, [randomUUID(), who.accountId, maker.accountId, '2026-12-22T10:00:00Z']);
  await share(ama);
  assert.deepEqual((await service().report(admin as any)).sharing, { makers: 1, shared: 0 });
  await share(maker);
  assert.deepEqual((await service().report(admin as any)).sharing, { makers: 1, shared: 1 });
});

test('on a practice server the simulated bookings count, and the page is told', async () => {
  const report = await service('simulate').report(admin as any);
  assert.equal(report.practice, true);
  assert.equal(report.weeks[7].visits, 4);
});
