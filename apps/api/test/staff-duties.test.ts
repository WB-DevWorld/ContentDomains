import 'reflect-metadata';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { dutiesOf } from '../dist/auth/staff-duties.js';
import { BookingService } from '../dist/bookings/booking.service.js';
import { FlairocCatalog } from '../dist/commerce/flairoc.js';
import { RevenueService } from '../dist/commerce/revenue.js';
import { ContentService } from '../dist/content/content.service.js';
import { AdsService } from '../dist/promotions/ads.service.js';
import { PromotionService } from '../dist/promotions/promotion.service.js';
import { ShopService } from '../dist/shop/shop.service.js';
import { UsersService } from '../dist/admin/users.service.js';
import { AdminService } from '../dist/admin/admin.service.js';
import { ContentReviewsService } from '../dist/admin/content-reviews.js';
import { WalletService } from '../dist/wallet/wallet.service.js';

// M-146: finance, campaigns and shop staff do their own work without being admins.
const pg = new PGlite();
const wrap = (connection: any) => ({ query: async (statement: string, params: unknown[] = []) => {
  const result = await connection.query(statement, params);
  return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
} });
const sql = wrap(pg);
const db = { ...sql, transaction: (fn: any) => pg.transaction(tx => fn(wrap(tx))) } as any;
const env = { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test', PROMOTION_TOKEN_SECRET: 'x'.repeat(40) };
const ROLES = ['admin', 'moderator', 'account_manager', 'finance', 'campaigns', 'shop'] as const;
const people = Object.fromEntries([...ROLES, 'nobody'].map(role => [role, { identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName: role }]));

before(async () => {
  const folder = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(folder)).filter(file => /^\d{4}_.*\.sql$/.test(file)).sort()) await pg.exec(await readFile(new URL(name, folder), 'utf8'));
  for (const [role, who] of Object.entries(people)) {
    await sql.query("INSERT INTO accounts(id,kind,display_name) VALUES($1,'personal',$2)", [who.accountId, role]);
    await sql.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,'https://issuer.test',$2,$3,$2)", [who.identityId, role, who.accountId]);
    if (role !== 'nobody') await sql.query('INSERT INTO staff_roles(identity_id,role) VALUES($1,$2)', [who.identityId, role]);
  }
});
after(() => pg.close());

test('each staff action answers only the roles that cover it; prices, switches and balances stay with admins', async () => {
  const shop = new ShopService(db, null, { env });
  const wallet = new WalletService(db, null, { env } as any);
  const bookings = new BookingService(db, null, { env });
  const promotions = new PromotionService(db, null, new ContentService(db), { env });
  const ads = new AdsService(db, { env });
  const revenue = new RevenueService(db, new FlairocCatalog({} as any), env);
  const id = randomUUID();
  type Who = (typeof people)[string];
  const step = (action: string) => ({ action, reason: 'A reason' });
  const actions: [string, string[], (who: Who) => Promise<unknown>][] = [
    ['revenue report', ['finance'], who => revenue.report(who, '2026-12-01', '2026-12-02')],
    ['wallet page', ['finance'], who => wallet.adminView(who)],
    ['wallet settings', [], who => wallet.updateSettings(who, {})],
    ['wallet correction', [], who => wallet.adjust(who, {})],
    ['bookings page', ['moderator', 'finance'], who => bookings.adminView(who)],
    ['booking settings', [], who => bookings.updateSettings(who, {})],
    ['seller balance', [], who => bookings.staffAdjustOwed(who, id, {})],
    ['booking payment check', ['moderator', 'finance'], who => bookings.staffAct(who, id, step('check_payment'))],
    ['booking refund retry', ['moderator', 'finance'], who => bookings.staffAct(who, id, step('retry_refund'))],
    ['booking refunded by hand', ['finance'], who => bookings.staffAct(who, id, step('mark_refunded'))],
    ['no-show decision', ['moderator'], who => bookings.staffAct(who, id, step('seller_no_show'))],
    ['unknown booking step', ['moderator'], who => bookings.staffAct(who, id, step('anything'))],
    ['promotions page', ['moderator', 'campaigns', 'finance'], who => promotions.adminView(who)],
    ['promotion ledger', ['moderator', 'campaigns', 'finance'], who => promotions.ledger(who, id)],
    ['promotion settings', [], who => promotions.updateSettings(who, {})],
    ['promotion approval', ['moderator', 'campaigns'], who => promotions.staffAct(who, id, step('approve'))],
    ['promotion decline', ['moderator', 'campaigns'], who => promotions.staffAct(who, id, step('decline'))],
    ['promotion settlement', ['finance'], who => promotions.staffAct(who, id, step('settle'))],
    ['promotion refund check', ['finance'], who => promotions.staffAct(who, id, step('check-refund'))],
    ['ads page', ['moderator', 'campaigns'], who => ads.adminView(who)],
    ['ads decision', ['moderator', 'campaigns'], who => ads.staffAct(who, id, step('approve'))],
    ['ads settings', [], who => ads.updateSettings(who, {})],
    ['shop page', ['shop'], who => shop.adminView(who)],
    ['shop order step', ['shop'], who => shop.act(who, id, step('dispatch'), true)],
    ['shop hides', ['shop'], who => shop.adminHides(who, false)],
    ['hide a product', ['shop'], who => shop.addHide(who, {})],
    ['show it again', ['shop'], who => shop.liftHide(who, id, {})],
    ['shop settings', [], who => shop.updateSettings(who, {})],
    ['store terms', [], who => shop.adminStores(who)],
    ['store fees', [], who => shop.storeStep(who, 'x', step('settle'))],
  ];
  for (const [name, roles, run] of actions) for (const [role, who] of Object.entries(people)) {
    // Past the role check an action may still fail on this empty database, but never as forbidden.
    let status = 200;
    try { await run(who); } catch (error: any) { assert.equal(typeof error.getStatus, 'function', `${name} as ${role}: ${error.stack}`); status = error.getStatus(); }
    assert.equal(status !== 403, role === 'admin' || roles.includes(role), `${name} as ${role} answered ${status}`);
  }
});

test('the pages are told the same duties, and the database refuses an unknown role', async () => {
  assert.deepEqual(dutiesOf([]), []);
  assert.deepEqual(dutiesOf(['account_manager']), []);
  assert.deepEqual(dutiesOf(['shop']), ['shop.orders', 'contact.orders']);
  assert.deepEqual(dutiesOf(['campaigns']), ['promotions.view', 'promotions.review', 'ads.review']);
  assert.ok(dutiesOf(['admin']).length > dutiesOf(['finance', 'campaigns', 'moderator']).length);
  await assert.rejects(() => sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'owner')", [people.nobody!.identityId]), /staff_roles_role_check/);
});

test('nobody on staff lifts a decision about themselves, and only an admin decides about a colleague (M-193)', async () => {
  const users = new UsersService(db);
  const { admin, moderator, nobody, finance } = people;
  const set = (by: any, whom: any, deactivate: boolean) => users.setDeactivation(by, whom.accountId, { deactivate, reason: 'Test' });
  await assert.rejects(set(moderator, admin, true), /an admin has to decide/);
  await assert.rejects(set(moderator, finance, true), /an admin has to decide/);
  await assert.rejects(set(admin, admin, true), /another staff member/);
  await set(admin, moderator, true);
  await assert.rejects(set(moderator, moderator, false), /another staff member/);
  await set(admin, moderator, false);
  await set(moderator, nobody, true);
  await set(moderator, nobody, false);
  const service = new AdminService(db);
  const version = async () => Number((await sql.query('SELECT profile_version FROM accounts WHERE id=$1', [moderator.accountId])).rows[0].profile_version);
  await service.moderate(admin as any, 'profile', moderator.accountId, { action: 'hide', reason: 'spam', version: await version() });
  await assert.rejects(service.moderate(moderator as any, 'profile', moderator.accountId, { action: 'restore', reason: 'spam', version: await version() }), /another staff member/);
  await sql.query("INSERT INTO member_reports(id,account_id,target_kind,target_id,reason) VALUES($1,$2,'profile',$3,'spam')", [randomUUID(), nobody.accountId, moderator.accountId]);
  await assert.rejects(service.dismissMemberReports(moderator as any, 'profile', moderator.accountId, {}), /another staff member/);
  for (const action of ['delete', 'hide', 'flag']) await assert.rejects(service.moderate(moderator as any, 'profile', moderator.accountId, { action, reason: 'spam', version: await version() }), /another staff member/);
  // Their own service on someone else's post, and an appeal about it.
  const place = randomUUID(), voice = randomUUID(), collection = randomUUID(), post = randomUUID(), offering = randomUUID(), attached = randomUUID(), report = randomUUID(), appeal = randomUUID();
  await sql.query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'Looks')", [collection, nobody.accountId]);
  await sql.query("INSERT INTO places(id,name,country_code,kind,is_fine,status,source) VALUES($1,'Osu','GH','neighbourhood',true,'approved','test-fixture')", [place]);
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,'audio','ready','fixture.m4a',$3,$4,'audio/mp4',500,61,now()+interval '1 hour')`, [voice, nobody.accountId, 'original/' + voice, 'upload/' + voice]);
  await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,private_context,narration_asset_id,status,published_at)
    VALUES($1,$2,$3,'f',$4,$5,'A look','',$6,'published',now())`, [post, nobody.accountId, randomUUID(), collection, place, voice]);
  await sql.query("INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id) VALUES($1,$2,$3,'f','service','Braids','Neat',$4)", [offering, moderator.accountId, randomUUID(), place]);
  await sql.query("INSERT INTO post_attachments(id,post_id,offering_id,provider_account_id,kind,status) VALUES($1,$2,$3,$4,'third_party_service','active')", [attached, post, offering, moderator.accountId]);
  await sql.query("INSERT INTO content_reports(id,account_id,post_id,client_request_id,reason,details,attachment_id) VALUES($1,$2,$3,$4,'spam','',$5)", [report, finance.accountId, post, randomUUID(), attached]);
  await assert.rejects(service.resolveReport(moderator as any, report, { resolution: 'dismissed', note: 'Fine' }), /another staff member/);
  await assert.rejects(service.reviewServiceAttachment(moderator as any, attached, { decision: 'remove' }), /another staff member/);
  const mine = randomUUID(), review = randomUUID();
  await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,private_context,narration_asset_id,status)
    SELECT $1,$2,$3,'f',collection_id,place_id,'Mine','',NULL,'needs_review' FROM posts WHERE id=$4`, [mine, moderator.accountId, randomUUID(), post]);
  await assert.rejects(service.publishReviewedPost(moderator as any, mine, { version: 1, factsChecked: true, rightsReviewed: true, transcriptChecked: true, transcript: 'Words', article: 'word '.repeat(320) }), /another staff member/);
  await assert.rejects(service.removePost(moderator as any, mine, { version: 1, reason: 'Test' }), /another staff member/);
  await sql.query("INSERT INTO offering_reviews(id,offering_id,seller_account_id,reviewer_account_id,basis,rating,body) VALUES($1,$2,$3,$4,'purchase',1,'Late')", [review, offering, moderator.accountId, nobody.accountId]);
  await assert.rejects(service.moderate(moderator as any, 'review', review, { action: 'hide', reason: 'spam', version: 1 }), /another staff member/);
  // Nor when its writer asks for another look at it.
  await service.moderate(admin as any, 'review', review, { action: 'hide', reason: 'spam', version: 1 });
  const looks = new ContentReviewsService(db);
  const asked = (await looks.ask(nobody as any, (await looks.decisions(nobody as any)).items.find((item: any) => item.kind === 'review')!.id, { reason: 'It is true.' })).review.id;
  assert.equal((await looks.queue(moderator as any)).items.find((item: any) => item.id === asked)!.yours, true);
  await assert.rejects(looks.decide(moderator as any, asked, { outcome: 'kept', note: 'No' }), /another staff member/);
  await looks.decide(admin as any, asked, { outcome: 'changed', note: 'Yes' });
  await service.resolveReport(admin as any, report, { resolution: 'dismissed', note: 'Fine' });
  await sql.query("INSERT INTO report_appeals(id,source,report_id,account_id,reason) VALUES($1,'content',$2,$3,'Look again')", [appeal, report, finance.accountId]);
  await assert.rejects(service.decideReportAppeal(moderator as any, appeal, { outcome: 'kept', note: 'Fine' }), /another staff member/);
  await service.decideReportAppeal(admin as any, appeal, { outcome: 'kept', note: 'Fine' });
  await assert.rejects(new WalletService(db, null, { env } as any).adjust(admin as any, { accountId: admin.accountId, amount: '5', reason: 'A test' }), /another staff member/);
  await service.dismissMemberReports(admin as any, 'profile', moderator.accountId, {});
  await service.moderate(admin as any, 'profile', moderator.accountId, { action: 'restore', reason: 'spam', version: await version() });
});
