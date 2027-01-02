import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createHmac, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { ContentService } from '../dist/content/content.service.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { GUEST_VIEWS_PER_ADDRESS, PromotionService } from '../dist/promotions/promotion.service.js';
import { DEFAULT_PROMOTION_SETTINGS } from '../dist/promotions/promotion-settings.js';
import {
  balance, canAdmit, guaranteedImpressions, issueToken, maxMultiple, parseMoneyMinor, readToken, settle, spendMicros, tokenSecret, upgradeCharge, viewerTag,
} from '../dist/promotions/promotion-math.js';

// M-058: Promote, paid post promotion. Owner rules M-017 and M-050; payments M-052/M-056.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
let clock = Date.parse('2026-12-14T10:00:00Z');
const now = () => clock;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const SECRET = 'promo-webhook-secret';
const orders = new Map<number, any>();
let nextOrder = 900;
const fetcher = async (url: string, init: any) => {
  const path = new URL(url).pathname.replace('/wp-json/wc/v3', '');
  if (init.method === 'POST' && path === '/orders') {
    const body = JSON.parse(init.body);
    const order = { id: nextOrder++, status: 'pending', currency: body.currency, total: body.fee_lines[0].total, order_key: 'wc_order_p' + nextOrder, meta_data: body.meta_data, refunds: [] };
    orders.set(order.id, order);
    return Response.json(order, { status: 201 });
  }
  const match = /^\/orders\/(\d+)$/.exec(path);
  if (match && orders.has(Number(match[1]))) {
    const order = orders.get(Number(match[1]));
    if (init.method === 'PUT') Object.assign(order, JSON.parse(init.body));
    return Response.json(order);
  }
  return new Response('missing', { status: 404 });
};
const wooEnv = { MATLAO_BILLING_MODE: 'test', WOOCOMMERCE_URL: 'https://shop.example.test', WOOCOMMERCE_CONSUMER_KEY: 'ck', WOOCOMMERCE_CONSUMER_SECRET: 'cs', WOOCOMMERCE_WEBHOOK_SECRET: SECRET, APP_ORIGIN: 'https://staging.example.test' };
const simEnv = { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test' };
const content = new ContentService(database as any);
const billing = new BillingService(database as any, { env: wooEnv, fetcher: fetcher as any });
const promo = new PromotionService(database as any, null, content, { env: simEnv, now });
const wooPromo = new PromotionService(database as any, billing, null, { env: wooEnv, fetcher: fetcher as any, now });
const prodPromo = new PromotionService(database as any, null, null, { env: { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://www.matlao.com' }, now });
async function deliver(orderId: number) {
  const body = JSON.stringify({ id: orderId });
  return billing.webhook(Buffer.from(body), { 'x-wc-webhook-signature': createHmac('sha256', SECRET).update(body).digest('base64'), 'x-wc-webhook-delivery-id': randomUUID() });
}

const actor = (displayName: string, plan = 'Free') => ({ identityId: randomUUID(), accountId: randomUUID(), plan, displayName });
const creator = actor('Esi Creator', 'Pro');
const payer = actor('Kofi Payer');
const viewer = actor('Ama Viewer');
const viewer2 = actor('Yaa Viewer');
const viewer3 = actor('Efua Viewer');
const staff = actor('Promo staff');
const curated = actor('Curated account');
const other = actor('Other creator', 'Pro');
const osu = randomUUID();
const ctx = { userAgent: 'Mozilla/5.0 test', address: '203.0.113.9', edgeCountry: 'GH' };
const as = (a: { accountId: string }) => ({ accountId: a.accountId, context: ctx });

async function setSettings(patch: Record<string, unknown>) {
  const current = (await sql.query("SELECT value FROM commercial_settings WHERE key='promotion'")).rows[0].value;
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='promotion'", [JSON.stringify({ ...current, ...patch })]);
}
async function readyAsset(owner: { accountId: string }, kind: string) {
  const id = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,$3,'ready',$4,$5,$6,$7,$8,500,$9,now()+interval '1 hour')`,
  [id, owner.accountId, kind, `fixture-${id}`, `original/${id}`, `upload/${id}`, `review/${id}`, kind === 'audio' ? 'audio/mp4' : 'image/webp', kind === 'audio' ? 61 : null]);
  return id;
}
async function publishedPost(owner: typeof creator, caption: string) {
  const collection = (await content.createCollection(owner, { name: `Promo fixture ${randomUUID()}` })).collection;
  const { post } = await content.createPost(owner, {
    clientRequestId: randomUUID(), collectionId: collection.id, domainId: 'hair', placeId: osu,
    mediaIds: [await readyAsset(owner, 'image')], narrationId: await readyAsset(owner, 'audio'),
    narrationVisibility: 'public', caption, privateContext: '', rightsConfirmed: true,
  });
  await sql.query("UPDATE posts SET status='published',published_at=now() WHERE id=$1", [post.id]);
  return post.id as string;
}
async function ownOffering(owner: typeof creator, postId: string) {
  const id = randomUUID();
  await sql.query("INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id) VALUES($1,$2,$3,'x','product','Braiding kit','A kit.',$4)", [id, owner.accountId, randomUUID(), osu]);
  await sql.query("INSERT INTO post_attachments(id,post_id,offering_id,provider_account_id,kind,status) VALUES($1,$2,$3,$4,'own','active')", [randomUUID(), postId, id, owner.accountId]);
  return id;
}
/** Draft → simulated payment → staff approval → active. */
async function activeCampaign(by: typeof payer, input: Record<string, unknown>) {
  const draft: any = await promo.create(by, { country: 'GH', budget: '15', ...input });
  await promo.checkout(by, draft.id);
  await promo.simulatePayment(by, draft.id);
  return promo.staffAct(staff, draft.id, { action: 'approve' }) as Promise<any>;
}
const search = (who: { accountId: string } | null, q: string, extra: Record<string, unknown> = {}) => content.searchPublic({ q, ...extra }, who?.accountId, ctx) as Promise<any>;

let crownPost: string; let crownOffering: string;
before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) {
    await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  }
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const account of [creator, payer, viewer, viewer2, viewer3, staff, curated, other]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://promo.example.test', account.identityId, account.accountId, account.displayName, `${account.identityId.slice(0, 8)}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query("UPDATE accounts SET managed=true WHERE id=$1", [curated.accountId]);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [staff.identityId]);
  await sql.query(`INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source) VALUES($1,'Osu','Accra','GH','neighbourhood',true,'approved','test-fixture')`, [osu]);
  const stored = (await sql.query("SELECT value FROM commercial_settings WHERE key='promotion'")).rows[0].value as any;
  assert.deepEqual([stored.baseImpressionMicros, stored.basePriceApproved], [25000, true], 'migration 0078 stores the owner-approved Promote price');
  // These tests check the mechanics at the old placeholder price, unapproved (migration 0078 sets the owner's GHS 0.025, approved).
  await setSettings({ requireMeasuredAudience: false, baseImpressionMicros: 15000, basePriceApproved: false });
  crownPost = await publishedPost(creator, 'Braided crown for weddings #braids');
  crownOffering = await ownOffering(creator, crownPost);
});
after(async () => { await pg.close(); });

const m = { clickMultiplier: 4, enquiryMultiplier: 6 };
const b = 15000;

test('pricing: impression b, click 4b, enquiry 6b, and an enquiry after a click adds only 2b', () => {
  assert.equal(upgradeCharge(null, 'impression', b, m), b);
  assert.equal(upgradeCharge('impression', 'click', b, m), 3 * b);
  assert.equal(upgradeCharge('impression', 'enquiry', b, m), 5 * b);
  assert.equal(upgradeCharge('click', 'enquiry', b, m), 2 * b);
  assert.equal(b + 3 * b + 2 * b, 6 * b, 'impression → click → enquiry totals 6b, never 9b');
  assert.equal(upgradeCharge('enquiry', 'click', b, m), null);
  assert.equal(upgradeCharge('click', 'click', b, m), null);
  assert.equal(spendMicros(b, 10, 2, 1, m), b * (10 + 3 * 2 + 5 * 1));
  assert.throws(() => spendMicros(b, 1, 1, 1, m), /one highest outcome/);
  assert.equal(maxMultiple(true, m), 6);
  assert.equal(maxMultiple(false, m), 4);
  // GHS 15 at GHS 0.015: floor(15,000,000 / 90,000) = 166 with a beneficiary, 250 without.
  assert.equal(guaranteedImpressions(1500, b, 6), 166);
  assert.equal(guaranteedImpressions(1500, b, 4), 250);
  assert.equal(parseMoneyMinor('12.5'), 1250);
  assert.equal(parseMoneyMinor(15), 1500);
  assert.equal(parseMoneyMinor('1.234'), null);
  assert.equal(parseMoneyMinor('-1'), null);
});

test('reservation keeps the hard cap: an impression is refused when available is below its maximum outcome', () => {
  const full = balance(1500, 0, 0, 0, 2_500_000, 6);
  assert.equal(full.available, 15_000_000);
  assert.equal(canAdmit(full, 2_500_000, 6), true);
  const after = balance(1500, 2_500_000, 1, 2_500_000, 2_500_000, 6);
  assert.equal(after.reserved, 12_500_000);
  assert.equal(after.available, 0);
  assert.equal(canAdmit(after, 2_500_000, 6), false);
  // Once the window closes the reservation is released.
  assert.equal(balance(1500, 2_500_000, 0, 0, 2_500_000, 6).available, 12_500_000);
});

test('settlement never refunds; what is unspent stays for an extension (M-099)', () => {
  assert.deepEqual(settle(1500, 5_000_000), { refundMinor: 0, chargedMinor: 500, unspentMinor: 1000, reason: 'unspent' });
  assert.deepEqual(settle(1500, 15_000_000), { refundMinor: 0, chargedMinor: 1500, unspentMinor: 0, reason: 'fully_spent' });
  assert.equal(settle(1500, 5_009_999).unspentMinor, 1000, 'a part pesewa is not charged');
});

test('signed tokens: forgery and tampering are rejected', () => {
  const secret = tokenSecret({});
  const token = issueToken(secret, { campaignId: randomUUID(), serveId: randomUUID(), issuedAt: clock, viewer: viewerTag(secret, 'a:x') });
  assert.ok(readToken(secret, token));
  assert.equal(readToken('another-secret-of-sufficient-length!!', token), null);
  const parts = token.split('.');
  parts[1] = randomUUID();
  assert.equal(readToken(secret, parts.join('.')), null);
  assert.equal(readToken(secret, 'v1.garbage'), null);
});

test('simulated payment is refused on the production origin; real checkout waits for an approved price', async () => {
  const draft: any = await prodPromo.create(payer, { postId: crownPost, country: 'GH', budget: '15' });
  await assert.rejects(prodPromo.checkout(payer, draft.id), /not switched on/);
  await assert.rejects(prodPromo.simulatePayment(payer, draft.id), /only available on staging/);
  await assert.rejects(wooPromo.checkout(payer, draft.id), /owner’s approval/);
  await promo.cancel(payer, draft.id);
});

test('letting others promote is on by default (M-148 addendum, supersedes M-091)', async () => {
  const fresh = randomUUID();
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','Fresh','Free')", [fresh]);
  assert.deepEqual((await sql.query('SELECT allow_promotion FROM accounts WHERE id=$1', [fresh])).rows[0], { allow_promotion: true });
  assert.equal((await promo.mine(creator)).allowOthers, true);
});

test('migration 0116 turns the switch on, but never against a member\'s own choice or for an account that left', async () => {
  const names = ['never', 'choseOff', 'offThenOn', 'deactivated', 'leaving', 'stayed', 'gone'] as const;
  const ids = Object.fromEntries(names.map((name) => [name, randomUUID()])) as Record<typeof names[number], string>;
  for (const name of names) await sql.query("INSERT INTO accounts(id,kind,display_name,plan,allow_promotion) VALUES($1,'personal',$2,'Free',false)", [ids[name], name]);
  const deletionOf = (id: string, cancelled: boolean) => sql.query("INSERT INTO account_deletions(id,account_id,due_at,cancelled_at) VALUES($1,$2,now()+interval '30 days',$3)", [randomUUID(), id, cancelled ? new Date().toISOString() : null]);
  const chose = (id: string, allowOthers: boolean, minutesAgo: number) => sql.query(
    "INSERT INTO audit_events(account_id,action,resource_id,metadata,created_at) VALUES($1::uuid,'promotion.permission',$1::uuid::text,$2::jsonb,now()-make_interval(mins => $3))", [id, JSON.stringify({ allowOthers }), minutesAgo]);
  await chose(ids.choseOff, true, 20);
  await chose(ids.choseOff, false, 10);
  await chose(ids.offThenOn, false, 20);
  await chose(ids.offThenOn, true, 10);
  await sql.query('UPDATE accounts SET deactivated_at=now() WHERE id=$1', [ids.deactivated]);
  await deletionOf(ids.leaving, false);
  await deletionOf(ids.stayed, true);
  await deletionOf(ids.gone, false);
  await sql.query('UPDATE account_deletions SET completed_at=now() WHERE account_id=$1', [ids.gone]);
  await pg.exec(await readFile(new URL('../migrations/0116_promotion_default_on.sql', import.meta.url), 'utf8'));
  const on = async (id: string) => (await sql.query('SELECT allow_promotion FROM accounts WHERE id=$1', [id])).rows[0].allow_promotion;
  assert.deepEqual(await Promise.all(names.map((name) => on(ids[name]))), [true, false, true, false, false, true, false]);
});

test('any member can promote (any plan, staff and curated too); viewers of an account cannot; products are never promoted, only public posts', async () => {
  for (const who of [payer, staff, curated, other]) assert.equal((await promo.mine(who)).canBuy, true);
  const reader = { ...other, identityId: randomUUID(), accountId: creator.accountId };
  const readerHome = randomUUID();
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','Reader','Free')", [readerHome]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [reader.identityId, 'https://promo.example.test', reader.identityId, readerHome, 'Reader', 'reader@example.test']);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'viewer')", [reader.identityId, creator.accountId]);
  assert.equal((await promo.mine(reader)).canBuy, false);
  await assert.rejects(promo.create(reader, { postId: crownPost, country: 'GH', budget: '15' }), /Only people who can post for this account/);
  await assert.rejects(promo.create(payer, { postId: crownOffering, country: 'GH', budget: '15' }), /Only public, published posts/);
  await assert.rejects(promo.create(payer, { postId: crownPost, country: 'ZZ', budget: '15' }), /audience country/);
  await assert.rejects(promo.create(payer, { postId: crownPost, country: 'GH', budget: '14.99' }), /minimum budget/);
  await assert.rejects(promo.create(payer, { postId: crownPost, country: 'GH', budget: '15', beneficiaryOfferingId: randomUUID() }), /beneficiary must be/);
});

test('a measured audience is required when the setting is on', async () => {
  await setSettings({ requireMeasuredAudience: true, minimumWeeklyViewers: 2 });
  await assert.rejects(promo.create(payer, { postId: crownPost, country: 'GH', budget: '15' }), /Too few people explored/);
  await search(viewer, 'anything');
  await search(viewer2, 'anything');
  // M-226: a budget that buys more views than last week's visits is no reason to refuse, and the
  // answer holds the prices only, never a number worked out from visits.
  const quote: any = await promo.quote(payer, { postId: crownPost, country: 'GH', budget: '1500' });
  assert.equal(quote.audience.viewers, 2);
  assert.equal(quote.audience.problem, null);
  assert.ok(quote.guaranteedImpressions > quote.audience.viewers * 7);
  assert.equal('reach' in quote, false);
  const draft: any = await promo.create(payer, { postId: crownPost, country: 'GH', budget: '1500' });
  await promo.cancel(payer, draft.id);
  await setSettings({ requireMeasuredAudience: false });
});

test('a full simulated campaign: review, relevant sponsored slot with organic dedupe, measurement and exclusions', async () => {
  const campaign = await activeCampaign(payer, { postId: crownPost, beneficiaryOfferingId: crownOffering });
  assert.equal(campaign.status, 'active');
  assert.equal(campaign.guaranteedImpressions, 166);

  const unrelated = await search(viewer, 'pixie cut');
  assert.equal(unrelated.sponsored.length, 0, 'buying does not make a post relevant to every query');
  const unfiltered = await content.searchPublic({}, viewer.accountId, ctx) as any;
  assert.equal(unfiltered.sponsored.length, 0);
  // M-107: the same running campaign fills a Feed column card, with its own signed token,
  // and a feed view never counts as a searcher for the audience check.
  const audienceBefore = (await sql.query("SELECT count(*)::int AS n FROM promotion_audience")).rows[0].n;
  const rail: any = await content.feedSponsored(viewer.accountId, ctx);
  assert.equal(rail.sponsored.length, 1);
  assert.equal(rail.sponsored[0].post.id, crownPost);
  assert.ok(rail.sponsored[0].token);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM promotion_audience")).rows[0].n, audienceBefore);
  await setSettings({ feedRailSlots: 0 });
  assert.equal(((await content.feedSponsored(viewer.accountId, ctx)) as any).sponsored.length, 0, 'admins can turn the column off');
  await setSettings({ feedRailSlots: 2 });
  const page: any = await search(viewer, 'braids');
  assert.equal(page.sponsored.length, 1);
  assert.equal(page.sponsored[0].post.id, crownPost);
  assert.deepEqual(page.sponsored[0].promotedBy, { id: payer.accountId, displayName: payer.displayName });
  assert.equal(page.items.some((post: any) => post.id === crownPost), false, 'the organic copy is removed');
  // M-173: a paid match is a match, so the search is not tried again with fewer words.
  const fringe = await publishedPost(creator, 'Braided fringe');
  const both = await search(viewer, 'braided weddings');
  assert.deepEqual([both.sponsored.map((slot: any) => slot.post.id), both.items.length, both.note], [[crownPost], 0, undefined]);
  await sql.query("UPDATE posts SET status='deleted' WHERE id=$1", [fringe]);
  // M-146: a style filter applies to paid results too.
  await sql.query("UPDATE posts SET style_category='Braids' WHERE id=$1", [crownPost]);
  assert.equal((await search(viewer, 'braids', { style: 'Braids' })).sponsored.length, 1);
  assert.equal((await search(viewer, 'braids', { style: 'Locs' })).sponsored.length, 0);
  await sql.query('UPDATE posts SET style_category=NULL WHERE id=$1', [crownPost]);
  const token = page.sponsored[0].token;

  assert.deepEqual(await promo.recordImpression(as(viewer), { token, visible: false }), { counted: false, reason: 'hidden_tab' });
  assert.deepEqual(await promo.recordImpression(as(viewer2), { token, visible: true }), { counted: false, reason: 'viewer_mismatch' });
  assert.deepEqual(await promo.recordImpression(as(viewer), { token, visible: true }), { counted: true });
  assert.deepEqual(await promo.recordImpression(as(viewer), { token, visible: true }), { counted: false, reason: 'replayed_token' });
  const again = (await search(viewer, 'braids')).sponsored[0].token;
  assert.deepEqual(await promo.recordImpression(as(viewer), { token: again, visible: true }), { counted: false, reason: 'duplicate_viewer_day' });
  assert.deepEqual(await promo.recordImpression(as(viewer), { token: token.slice(0, -2) + 'xx', visible: true }), { counted: false, reason: 'invalid_token' });

  for (const excluded of [payer, creator, staff]) {
    const slot = (await search(excluded, 'braids')).sponsored[0];
    assert.deepEqual(await promo.recordImpression(as(excluded), { token: slot.token, visible: true }), { counted: false, reason: 'excluded_viewer' }, excluded.displayName);
  }
  assert.equal((await content.searchPublic({ q: 'braids' }, undefined, { ...ctx, userAgent: null }) as any).sponsored.length, 0, 'signed-out without a user agent gets no slot');
  const guest = (await content.searchPublic({ q: 'braids' }, undefined, ctx) as any).sponsored[0];
  assert.deepEqual(await promo.recordImpression({ accountId: null, context: { ...ctx, userAgent: null } }, { token: guest.token, visible: true }), { counted: false, reason: 'no_user_agent' });

  // Click, then an enquiry to the declared beneficiary: 1b + 3b + 2b = 6b in total.
  assert.deepEqual(await promo.recordClick(as(viewer), { token }), { counted: true });
  assert.deepEqual(await promo.recordClick(as(viewer), { token }), { counted: false, reason: 'already_counted' });
  await content.createEnquiry(viewer, { clientRequestId: randomUUID(), offeringId: crownOffering, message: 'Is this available for Saturday?' });
  const ledger: any = await promo.ledger(staff, campaign.id);
  assert.deepEqual(ledger.entries.map((e: any) => e.kind).sort(), ['click', 'enquiry', 'impression']);
  assert.equal(ledger.entries.reduce((sum: number, e: any) => sum + e.amountMicros, 0), 6 * b);
  const view: any = await promo.campaign(payer, campaign.id);
  assert.equal(view.delivery.impressions, 1);
  assert.equal(view.delivery.spentMicros, 6 * b);
  assert.equal(view.delivery.reservedMicros, 0, 'the impression already reached its highest outcome');
  const admin: any = await promo.adminView(staff);
  const row = admin.campaigns.find((c: any) => c.id === campaign.id);
  assert.ok(row.invalidTraffic.replayed_token >= 1 && row.invalidTraffic.excluded_viewer === 3 && row.invalidTraffic.duplicate_viewer_day === 1);

  // A clicked-through enquiry to a different offering is not charged.
  const otherOffering = await ownOffering(other, await publishedPost(other, 'Twist out'));
  const slot2 = (await search(viewer2, 'braids')).sponsored[0];
  assert.deepEqual(await promo.recordImpression(as(viewer2), { token: slot2.token, visible: true }), { counted: true });
  await content.createEnquiry(viewer2, { clientRequestId: randomUUID(), offeringId: otherOffering, message: 'Hello there' });
  assert.equal((await promo.ledger(staff, campaign.id) as any).entries.filter((e: any) => e.kind === 'enquiry').length, 1);

  // Settlement after the window: 2 impressions < 166 expected. Nothing is refunded (M-099);
  // the payer is asked to extend, and can, even after settlement, until the budget is used.
  clock += 7 * DAY;
  await promo.tick();
  assert.equal((await promo.campaign(payer, campaign.id) as any).status, 'ended');
  assert.equal((await promo.campaign(payer, campaign.id) as any).canExtend, true);
  clock += 25 * HOUR;
  await promo.tick();
  const settled: any = await promo.campaign(payer, campaign.id);
  assert.equal(settled.status, 'settled');
  assert.deepEqual([settled.settlement.refundMinor, settled.settlement.refundReason, settled.settlement.refundStatus], [0, 'unspent', 'none']);
  assert.equal(settled.canExtend, true);
  assert.ok(settled.unspentMinor > 0);
  const note = await sql.query<{ title: string; body: string }>("SELECT title,body FROM notifications WHERE account_id=$1 AND event_key LIKE $2", [payer.accountId, `promotion:settled:${campaign.id}%`]);
  assert.equal(note.rows[0]?.title, 'Extend your campaign');
  assert.match(note.rows[0]?.body ?? '', /still unspent/);
  const extended: any = await promo.extend(payer, campaign.id);
  assert.deepEqual([extended.status, extended.extensionsUsed, extended.settlement], ['active', 1, null]);
  assert.equal((await search(viewer3, 'braids')).sponsored.length, 1, 'an extended campaign serves again');
});

test('enquiries can be counted only for a service that the post shows (M-220)', async () => {
  const post = await publishedPost(creator, 'Fulani braids #fulani');
  const service = randomUUID();
  await sql.query("INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id) VALUES($1,$2,$3,'x','service','Fulani braids','By hand.',$4)", [service, other.accountId, randomUUID(), osu]);
  await sql.query("INSERT INTO post_attachments(id,post_id,offering_id,provider_account_id,kind,status) VALUES($1,$2,$3,$4,'recommended','active')", [randomUUID(), post, service, other.accountId]);
  const plan = (await sql.query('SELECT plan FROM accounts WHERE id=$1', [other.accountId])).rows[0].plan;
  const offered = async () => ((await promo.postOptions(payer, post)) as any).beneficiaries.map((one: any) => one.offeringId);
  assert.deepEqual(await offered(), [service]);
  const hides: [string, string, string][] = [
    ['UPDATE accounts SET recommendations_open=false WHERE id=$1', 'UPDATE accounts SET recommendations_open=true WHERE id=$1', other.accountId],
    ["UPDATE accounts SET profile_status='hidden' WHERE id=$1", "UPDATE accounts SET profile_status='visible' WHERE id=$1", other.accountId],
    ['UPDATE content_offerings SET flagged_at=now() WHERE id=$1', 'UPDATE content_offerings SET flagged_at=NULL WHERE id=$1', service],
  ];
  for (const [off, on, id] of hides) {
    await sql.query(off, [id]);
    assert.deepEqual(await offered(), []);
    await assert.rejects(promo.create(payer, { postId: post, country: 'GH', budget: '15', beneficiaryOfferingId: service }), /beneficiary must be/);
    await sql.query(on, [id]);
  }
  // A Free account shows only its first services, also here.
  await sql.query("UPDATE accounts SET plan='Free' WHERE id=$1", [other.accountId]);
  const earlier = [randomUUID(), randomUUID(), randomUUID()];
  for (const id of earlier) await sql.query("INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id,created_at) VALUES($1,$2,$3,'x','service','Earlier','By hand.',$4,now()-interval '1 year')", [id, other.accountId, randomUUID(), osu]);
  assert.deepEqual(await offered(), []);
  await sql.query("UPDATE content_offerings SET status='archived' WHERE id=ANY($1::uuid[])", [earlier]);
  assert.deepEqual(await offered(), [service]);

  // While a campaign runs, an enquiry costs its payer only while the post shows the service.
  await activeCampaign(payer, { postId: post, beneficiaryOfferingId: service });
  const slot = (await search(viewer, 'fulani')).sponsored[0];
  assert.deepEqual(await promo.recordImpression(as(viewer), { token: slot.token, visible: true }), { counted: true });
  const asks = (id: string) => promo.attributeEnquiry({ enquiryId: id, senderAccountId: viewer.accountId, recipientAccountId: other.accountId, offeringId: service } as any);
  const enquiryId = randomUUID();
  await sql.query("INSERT INTO enquiries(id,sender_account_id,recipient_account_id,offering_id,client_request_id,request_fingerprint,offering_snapshot) VALUES($1,$2,$3,$4,$5,'x','{}')", [enquiryId, viewer.accountId, other.accountId, service, randomUUID()]);
  await sql.query('UPDATE accounts SET recommendations_open=false WHERE id=$1', [other.accountId]);
  assert.equal(await asks(enquiryId), 0);
  await sql.query('UPDATE accounts SET recommendations_open=true WHERE id=$1', [other.accountId]);
  assert.equal(await asks(enquiryId), 1);

  // Added by its provider: only while their plan allows it, and from Plus and Pro only outside the area of the post.
  await sql.query("UPDATE post_attachments SET kind='third_party_service' WHERE post_id=$1", [post]);
  await sql.query("UPDATE accounts SET plan='Free' WHERE id=$1", [other.accountId]);
  assert.deepEqual(await offered(), []);
  await sql.query("UPDATE accounts SET plan='Max' WHERE id=$1", [other.accountId]);
  assert.deepEqual(await offered(), [service]);
  await sql.query('INSERT INTO offering_areas(offering_id,place_id) VALUES($1,$2)', [service, osu]);
  await sql.query("UPDATE accounts SET plan='Pro' WHERE id=$1", [other.accountId]);
  assert.deepEqual(await offered(), []);
  await sql.query('UPDATE accounts SET plan=$2 WHERE id=$1', [other.accountId, plan]);
});

test('bookings from people who saw a promotion are counted, never charged, and leave the count when refunded (the owner, 31 Dec 2026)', async () => {
  const post = await publishedPost(creator, 'Goddess locs #goddess');
  const service = async (name: string) => {
    const id = randomUUID();
    await sql.query("INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id,price_minor,price_currency) VALUES($1,$2,$3,'x','service',$4,'By hand.',$5,40000,'GHS')", [id, creator.accountId, randomUUID(), name, osu]);
    return id;
  };
  const locs = await service('Goddess locs');
  const wash = await service('Wash and set');
  await sql.query("INSERT INTO post_attachments(id,post_id,offering_id,provider_account_id,kind,status,created_at) VALUES($1,$2,$3,$4,'own','active',$5)", [randomUUID(), post, locs, creator.accountId, new Date(clock - DAY).toISOString()]);
  const campaign = await activeCampaign(creator, { postId: post });
  const others = await activeCampaign(payer, { postId: await publishedPost(creator, 'Another look') });
  const shown = async () => ((await promo.mine(creator)) as any).campaigns.find((one: any) => one.id === campaign.id).delivery;
  assert.equal((await shown()).bookings, null, 'nobody can book it yet');
  await sql.query('INSERT INTO offering_booking_fees(offering_id,salon_fee_bps) VALUES($1,1000)', [locs]);
  assert.equal((await shown()).bookings, 0);
  assert.equal(((await promo.mine(payer)) as any).campaigns.find((one: any) => one.id === others.id).delivery.bookings, null, 'another seller’s bookings are not shown');

  let visit = clock + 9 * DAY;
  const book = async (who: typeof viewer, at: number, offering = locs, status = 'requested') => {
    const id = randomUUID();
    visit += 2 * HOUR;
    await sql.query(`INSERT INTO bookings(id,client_account_id,seller_account_id,offering_id,client_request_id,offering_snapshot,mode,starts_at,ends_at,currency,fee_minor,basis_minor,fee_reason,new_client,status,paid_at,payment_expires_at,created_at)
      VALUES($1,$2,$3,$4,$5,'{}','salon',$6,$7,'GHS',4000,40000,'intro_free',true,$8,$9,$10,$10)`, [id, who.accountId, creator.accountId, offering, randomUUID(),
      new Date(visit).toISOString(), new Date(visit + HOUR).toISOString(), status, status === 'awaiting_payment' ? null : new Date(at).toISOString(), new Date(at).toISOString()]);
    return id;
  };
  await book(viewer, clock - HOUR); // before seeing it
  const slot = (await search(viewer, 'goddess')).sponsored[0];
  assert.deepEqual(await promo.recordImpression(as(viewer), { token: slot.token, visible: true }), { counted: true });
  const spent = (await shown()).spentMicros;
  await book(viewer2, clock + HOUR); // never saw it
  await book(viewer, clock + HOUR, locs, 'awaiting_payment'); // not paid
  await book(viewer, clock + HOUR, locs, 'needs_review'); // paid another amount than the fee
  await book(viewer, clock + 25 * HOUR); // a day later
  assert.equal((await shown()).bookings, 0);
  const first = await book(viewer, clock + HOUR);
  await book(viewer, clock + 2 * HOUR, wash); // another service of the same maker
  assert.equal((await shown()).bookings, 2);
  assert.equal((await shown()).spentMicros, spent, 'a booking costs the promotion nothing');
  await sql.query("UPDATE bookings SET status='declined',refund_status='due' WHERE id=$1", [first]);
  assert.equal((await shown()).bookings, 1);

  // An enquiry costs nothing once the post stopped being shown: private, flagged by staff, or its author hidden.
  await sql.query('UPDATE promotion_campaigns SET beneficiary_account_id=$2,beneficiary_offering_id=$3 WHERE id=$1', [campaign.id, creator.accountId, locs]);
  const enquiryId = randomUUID();
  await sql.query("INSERT INTO enquiries(id,sender_account_id,recipient_account_id,offering_id,client_request_id,request_fingerprint,offering_snapshot) VALUES($1,$2,$3,$4,$5,'x','{}')", [enquiryId, viewer.accountId, creator.accountId, locs, randomUUID()]);
  const asks = () => promo.attributeEnquiry({ enquiryId, senderAccountId: viewer.accountId, recipientAccountId: creator.accountId, offeringId: locs } as any);
  await sql.query("UPDATE posts SET visibility='private' WHERE id=$1", [post]);
  assert.equal(await asks(), 0);
  await sql.query("UPDATE posts SET visibility='public',flagged_at=now() WHERE id=$1", [post]);
  assert.equal(await asks(), 0);
  await sql.query('UPDATE posts SET flagged_at=NULL WHERE id=$1', [post]);
  await sql.query("UPDATE accounts SET profile_status='hidden' WHERE id=$1", [creator.accountId]);
  assert.equal(await asks(), 0);
  await sql.query("UPDATE accounts SET profile_status='visible' WHERE id=$1", [creator.accountId]);
  assert.equal(await asks(), 1);
});

test('the hard cap refuses impressions it cannot fund, and a met guarantee refunds only what is unspent', async () => {
  await setSettings({ baseImpressionMicros: 2_500_000 });
  const post = await publishedPost(creator, 'Cornrow lines #cornrows');
  const offering = await ownOffering(creator, post);
  const campaign = await activeCampaign(payer, { postId: post, beneficiaryOfferingId: offering });
  assert.equal(campaign.guaranteedImpressions, 1);
  const first = (await search(viewer, 'cornrows')).sponsored[0];
  const second = (await search(viewer2, 'cornrows')).sponsored[0];
  assert.deepEqual(await promo.recordImpression(as(viewer), { token: first.token, visible: true }), { counted: true });
  assert.deepEqual(await promo.recordImpression(as(viewer2), { token: second.token, visible: true }), { counted: false, reason: 'budget_exhausted' });
  assert.equal((await search(viewer3, 'cornrows')).sponsored.length, 0, 'an unfundable campaign is not served');
  clock += 7 * DAY + 25 * HOUR;
  await promo.tick();
  const settled: any = await promo.campaign(payer, campaign.id);
  assert.deepEqual([settled.settlement.deliveredImpressions, settled.settlement.refundMinor, settled.settlement.refundReason], [1, 0, 'unspent']);
  assert.equal(settled.unspentMinor, 1250);
  assert.equal(settled.canExtend, false, 'GHS 12.50 cannot fund one more 2.50 x 6 impression');
  await assert.rejects(promo.extend(payer, campaign.id), /whole budget has been used/);
  await setSettings({ baseImpressionMicros: 15000 });
});

test('one connection costs a campaign a few signed-out views a day, whatever browser it says it is (M-193)', async () => {
  const campaign = await activeCampaign(payer, { postId: crownPost, beneficiaryOfferingId: crownOffering });
  const address = '198.51.100.77';
  process.env.AUTH_TRUST_CF_CONNECTING_IP = 'true';
  const see = async (n: number, from = address) => {
    const context = { ...ctx, address: from, userAgent: `Mozilla/5.0 test ${n}` };
    const slot = ((await content.searchPublic({ q: 'braids' }, undefined, context)) as any).sponsored.find((one: any) => one.post.id === crownPost);
    return promo.recordImpression({ accountId: null, context } as any, { token: slot.token, visible: true });
  };
  for (let n = 0; n < GUEST_VIEWS_PER_ADDRESS; n++) assert.equal((await see(n)).counted, true);
  assert.deepEqual(await see(900), { counted: false, reason: 'too_many_from_address' });
  assert.equal((await see(900, '198.51.100.78')).counted, true, 'someone elsewhere still counts');
  // Where the visitor's own address is not known, all share one: no limit then.
  delete process.env.AUTH_TRUST_CF_CONNECTING_IP;
  assert.equal((await see(901)).counted, true);
  await sql.query("UPDATE promotion_campaigns SET status='ended' WHERE id=$1", [campaign.id]);
});

test('at most three sponsored slots, one per post', async () => {
  const posts = [];
  for (let i = 0; i < 4; i++) posts.push(await publishedPost(creator, `Knotless set ${i} #knotless`));
  for (const post of posts) await activeCampaign(payer, { postId: post });
  await activeCampaign(creator, { postId: posts[0] });
  const page: any = await search(viewer, 'knotless');
  assert.equal(page.sponsored.length, 3);
  assert.equal(new Set(page.sponsored.map((s: any) => s.post.id)).size, 3);
  assert.equal(page.items.filter((p: any) => page.sponsored.some((s: any) => s.post.id === p.id)).length, 0);
  // The creator's own campaign has no "Promoted by" line.
  const own = await search(viewer, 'Knotless set 0');
  assert.ok(own.sponsored.every((s: any) => s.post.id !== posts[0] || s.promotedBy === null || s.promotedBy.id === payer.accountId));
});

test('opted-out or blocked creators cannot be promoted by others, and their campaigns stop serving', async () => {
  const post = await publishedPost(other, 'Silk press #silkpress');
  const campaign = await activeCampaign(payer, { postId: post });
  assert.equal((await search(viewer, 'silkpress')).sponsored.length, 1);
  await promo.setPermission(other, { allowOthers: false });
  assert.equal((await search(viewer, 'silkpress')).sponsored.length, 0);
  await assert.rejects(promo.create(payer, { postId: post, country: 'GH', budget: '15' }), /not allowed others to promote/);
  const options: any = await promo.postOptions(payer, post);
  assert.equal(options.allowed, false);
  // The creator can still promote their own post.
  const own: any = await promo.create(other, { postId: post, country: 'GH', budget: '15' });
  assert.equal(own.status, 'draft');
  await promo.setPermission(other, { allowOthers: true });
  await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [other.accountId, payer.accountId]);
  assert.equal((await search(viewer, 'silkpress')).sponsored.length, 0);
  await assert.rejects(promo.create(payer, { postId: post, country: 'GH', budget: '15' }), /cannot be promoted from your account/);
  await sql.query('DELETE FROM account_blocks WHERE blocker_account_id=$1', [other.accountId]);
  await promo.staffAct(staff, campaign.id, { action: 'suspend', reason: 'Checking traffic' });
  assert.equal((await search(viewer, 'silkpress')).sponsored.length, 0);
  const settled: any = await promo.staffAct(staff, campaign.id, { action: 'settle' });
  assert.equal(settled.settlement.refundReason, 'suspended');
  assert.equal(settled.canExtend, false);
  await assert.rejects(promo.extend(payer, campaign.id), /delivery has ended/);
});

test('staff decline credits the wallet in full (M-100); a WooCommerce payment is read back and checked before review', async () => {
  const declined: any = await promo.create(payer, { postId: crownPost, country: 'GH', budget: '20' });
  await promo.checkout(payer, declined.id);
  await promo.simulatePayment(payer, declined.id);
  await assert.rejects(promo.staffAct(staff, declined.id, { action: 'decline' }), /reason/);
  const after: any = await promo.staffAct(staff, declined.id, { action: 'decline', reason: 'Image is unclear' });
  assert.deepEqual([after.status, after.settlement.refundMinor, after.settlement.refundStatus], ['declined', 2000, 'credited']);
  const credit = await sql.query<{ amount_minor: string; simulated: boolean }>("SELECT amount_minor::text,simulated FROM wallet_entries WHERE account_id=$1 AND kind='campaign_credit' AND reference_id=$2", [payer.accountId, declined.id]);
  assert.deepEqual([Number(credit.rows[0].amount_minor), credit.rows[0].simulated], [2000, true]);
  await promo.staffAct(staff, declined.id, { action: 'decline', reason: 'Again' }).catch(() => undefined);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM wallet_entries WHERE reference_id=$1", [declined.id])).rows[0].n, 1, 'credited once');

  await setSettings({ basePriceApproved: true });
  const wrong: any = await wooPromo.create(payer, { postId: crownPost, country: 'GH', budget: '15' });
  const paying: any = await wooPromo.checkout(payer, wrong.id);
  assert.ok(paying.paymentUrl?.startsWith('https://shop.example.test/'));
  const order = orders.get(paying.wooOrderId);
  assert.equal(order.meta_data.find((e: any) => e.key === '_matlao_campaign').value, wrong.id);
  assert.equal(order.total, '15.00');
  Object.assign(order, { status: 'processing', total: '1.00' });
  await deliver(order.id);
  assert.equal((await wooPromo.campaign(payer, wrong.id) as any).status, 'needs_review');

  const badMeta: any = await wooPromo.create(payer, { postId: crownPost, country: 'GH', budget: '15' });
  const badOrder = orders.get((await wooPromo.checkout(payer, badMeta.id) as any).wooOrderId);
  Object.assign(badOrder, { status: 'processing', meta_data: [{ key: '_matlao_campaign', value: randomUUID() }] });
  await deliver(badOrder.id);
  assert.equal((await wooPromo.campaign(payer, badMeta.id) as any).status, 'needs_review');

  const good: any = await wooPromo.create(payer, { postId: crownPost, country: 'GH', budget: '15' });
  const goodOrder = orders.get((await wooPromo.checkout(payer, good.id) as any).wooOrderId);
  Object.assign(goodOrder, { status: 'on-hold' });
  await deliver(goodOrder.id);
  assert.equal((await wooPromo.campaign(payer, good.id) as any).status, 'awaiting_payment', 'manual MoMo on hold is not paid');
  Object.assign(goodOrder, { status: 'completed' });
  await deliver(goodOrder.id);
  assert.equal((await wooPromo.campaign(payer, good.id) as any).status, 'in_review');
  await assert.rejects(wooPromo.simulatePayment(payer, good.id), /only available on staging/);

  // Declining a real payment credits the payer's wallet; no WooCommerce refund is owed (M-100).
  const refund: any = await wooPromo.staffAct(staff, good.id, { action: 'decline', reason: 'Not suitable' });
  assert.equal(refund.settlement.refundStatus, 'credited');
  await assert.rejects(wooPromo.staffAct(staff, good.id, { action: 'check-refund' }), /No WooCommerce refund/);
  const realCredit = await sql.query<{ simulated: boolean }>("SELECT simulated FROM wallet_entries WHERE reference_id=$1 AND kind='campaign_credit'", [good.id]);
  assert.equal(realCredit.rows[0].simulated, false);
  const admin: any = await wooPromo.adminView(staff);
  const real = admin.revenue.find((r: any) => !r.simulated && r.currency === 'GHS');
  assert.deepEqual([real.paidMinor, real.refundedMinor, real.netMinor], [1500, 1500, 0]);
  assert.ok(admin.revenue.some((r: any) => r.simulated));
  await setSettings({ basePriceApproved: false });
});

test('settings: admin only, validated, audited', async () => {
  await assert.rejects(promo.updateSettings(viewer, DEFAULT_PROMOTION_SETTINGS), /admin role/);
  await assert.rejects(promo.updateSettings(staff, { ...DEFAULT_PROMOTION_SETTINGS, enquiryMultiplier: 3 }), /at least as much as a click/);
  await assert.rejects(promo.updateSettings(staff, { ...DEFAULT_PROMOTION_SETTINGS, maxSponsoredSlots: 4 }), /0 to 3/);
  const saved: any = await promo.updateSettings(staff, { ...DEFAULT_PROMOTION_SETTINGS, requireMeasuredAudience: false });
  // M-131: the default is the owner-approved GHS 0.025 a view.
  assert.deepEqual([saved.settings.baseImpressionMicros, saved.settings.basePriceApproved], [25000, true]);
  await setSettings({ baseImpressionMicros: 15000, basePriceApproved: false });
  const audit = await sql.query("SELECT 1 FROM audit_events WHERE action='admin.promotion_settings_changed'");
  assert.equal(audit.rows.length, 1);
});

test('a campaign can be paid from the wallet (M-100); a short balance is refused and nothing moves', async () => {
  const draft: any = await promo.create(payer, { postId: crownPost, country: 'GH', budget: '15' });
  const before = (await sql.query<{ n: string }>('SELECT coalesce(sum(amount_minor),0)::text AS n FROM wallet_entries WHERE account_id=$1', [payer.accountId])).rows[0].n;
  await sql.query("DELETE FROM wallet_entries WHERE account_id=$1", [payer.accountId]);
  await assert.rejects(promo.payFromWallet(payer, draft.id), /Your wallet has GHS 0.00/);
  assert.equal((await promo.campaign(payer, draft.id) as any).status, 'draft');
  await sql.query("INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id,simulated) VALUES($1,$2,'top_up',2000,'GHS','wallet_topup',$3,true)", [randomUUID(), payer.accountId, randomUUID()]);
  await assert.rejects(promo.payFromWallet(viewer, draft.id), /not found/);
  const paid: any = await promo.payFromWallet(payer, draft.id);
  assert.deepEqual([paid.status, paid.paidFromWallet, paid.simulated], ['in_review', true, true]);
  assert.equal((await sql.query<{ n: string }>('SELECT sum(amount_minor)::text AS n FROM wallet_entries WHERE account_id=$1', [payer.accountId])).rows[0].n, '500');
  await assert.rejects(promo.payFromWallet(payer, draft.id), /already moved on/);
  assert.ok(Number(before) >= 0);
});

test('monthly plan credit (M-131): paid Pro, Max and Ultra only, never the wallet, back to its month on decline, lapses with the month', async () => {
  const plan = (await sql.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1', [payer.accountId])).rows[0].plan;
  const walletBefore = (await sql.query<{ n: string }>('SELECT coalesce(sum(amount_minor),0)::text AS n FROM wallet_entries WHERE account_id=$1', [payer.accountId])).rows[0].n;
  await sql.query("UPDATE accounts SET plan='Pro' WHERE id=$1", [payer.accountId]);
  let mine: any = await promo.mine(payer);
  assert.equal(mine.planCredit.availableMinor, 0, 'a plan set without a paid subscription gets no credit');
  assert.match(mine.planCredit.reason, /paid Pro, Max or Ultra/);
  await sql.query(`INSERT INTO account_subscriptions(account_id,plan,billing_interval,anchor_at,anniversary_day,paid_periods,paid_through)
    VALUES($1,'Pro','monthly',now(),14,1,now() + interval '30 days')`, [payer.accountId]);
  mine = await promo.mine(payer);
  assert.deepEqual([mine.planCredit.month, mine.planCredit.grantedMinor, mine.planCredit.availableMinor], ['2026-12-01', 3000, 3000]);
  const big: any = await promo.create(payer, { postId: crownPost, country: 'GH', budget: '40' });
  await assert.rejects(promo.payFromCredit(payer, big.id), /has GHS 30.00 left/);
  const draft: any = await promo.create(payer, { postId: crownPost, country: 'GH', budget: '20' });
  const paid: any = await promo.payFromCredit(payer, draft.id);
  assert.deepEqual([paid.status, paid.paidFromPlanCredit, paid.paidFromWallet], ['in_review', true, false]);
  assert.equal((await promo.mine(payer) as any).planCredit.availableMinor, 1000);
  await promo.staffAct(staff, draft.id, { action: 'decline', reason: 'Image is unclear' });
  assert.equal((await promo.mine(payer) as any).planCredit.availableMinor, 3000, 'declined budget goes back to the credit');
  assert.equal((await sql.query<{ n: string }>('SELECT coalesce(sum(amount_minor),0)::text AS n FROM wallet_entries WHERE account_id=$1', [payer.accountId])).rows[0].n, walletBefore, 'the wallet never moves');
  // An upgrade raises this month's credit; the next month starts fresh.
  await sql.query("UPDATE accounts SET plan='Max' WHERE id=$1", [payer.accountId]);
  await sql.query("UPDATE account_subscriptions SET plan='Max' WHERE account_id=$1", [payer.accountId]);
  assert.equal((await promo.mine(payer) as any).planCredit.availableMinor, 10000);
  const saved = clock;
  clock = Date.parse('2027-01-03T10:00:00Z');
  const next: any = (await promo.mine(payer) as any).planCredit;
  assert.deepEqual([next.month, next.usedMinor, next.availableMinor], ['2027-01-01', 0, 10000]);
  clock = saved;
  await sql.query('DELETE FROM account_subscriptions WHERE account_id=$1', [payer.accountId]);
  await sql.query('UPDATE accounts SET plan=$2 WHERE id=$1', [payer.accountId, plan]);
});

/** A bundle as its page sends it: with the stamp of the quote the buyer has just seen. */
const agreedTo = async (service: any, by: any, request: any) => ({ ...request, agreed: (await service.bundleQuote(by, request)).agreed });

test('several posts and places at once from the wallet (M-108): quoted per campaign, paid all or nothing', async () => {
  const second = await publishedPost(payer, 'Short twists for school #twists');
  await sql.query("DELETE FROM wallet_entries WHERE account_id=$1", [payer.accountId]);
  const request = { postIds: [crownPost, second], targets: [{ country: 'GH' }, { country: 'GH', placeId: osu }], budget: '15' };
  const quote: any = await promo.bundleQuote(payer, request);
  assert.equal(quote.items.length, 4);
  assert.equal(quote.campaigns, 4);
  assert.equal(quote.totalMinor, 6000);
  assert.equal(quote.walletMinor, 0);
  await assert.rejects(promo.payBundleFromWallet(payer, await agreedTo(promo, payer, request)), /cost GHS 60.00; your wallet has GHS 0.00/);
  await sql.query("INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id,simulated) VALUES($1,$2,'top_up',7000,'GHS','wallet_topup',$3,true)", [randomUUID(), payer.accountId, randomUUID()]);
  const before = (await sql.query<{ n: number }>("SELECT count(*)::int AS n FROM promotion_campaigns WHERE payer_account_id=$1", [payer.accountId])).rows[0].n;
  const paid: any = await promo.payBundleFromWallet(payer, await agreedTo(promo, payer, request));
  assert.deepEqual([paid.campaigns, paid.totalMinor, paid.walletMinor], [4, 6000, 1000]);
  const rows = (await sql.query<{ status: string; paid_from_wallet: boolean }>("SELECT status,paid_from_wallet FROM promotion_campaigns WHERE payer_account_id=$1 ORDER BY created_at DESC LIMIT 4", [payer.accountId])).rows;
  assert.ok(rows.every((row) => row.status === 'in_review' && row.paid_from_wallet));
  assert.equal((await sql.query<{ n: number }>("SELECT count(*)::int AS n FROM promotion_campaigns WHERE payer_account_id=$1", [payer.accountId])).rows[0].n, before + 4);
  // A post that can't be promoted fails the whole bundle, and nothing is spent.
  await assert.rejects(promo.payBundleFromWallet(payer, await agreedTo(promo, payer, { postIds: [crownPost, randomUUID()], targets: [{ country: 'GH' }], budget: '5' })), /public, published posts|minimum budget/);
  assert.equal((await walletLeft(payer)), 1000);
  await assert.rejects(promo.bundleQuote(payer, { postIds: Array.from({ length: 11 }, () => randomUUID()), targets: [{ country: 'GH' }], budget: '15' }), /at most 10 posts/);
  await assert.rejects(promo.bundleQuote(payer, { postIds: Array.from({ length: 10 }, () => randomUUID()), targets: [{ country: 'GH' }, { country: 'NG' }, { country: 'US' }], budget: '15' }), /makes 30 campaigns; the most at once is 20/);
});

async function walletLeft(who: { accountId: string }) {
  return Number((await sql.query<{ n: string }>('SELECT coalesce(sum(amount_minor),0)::text AS n FROM wallet_entries WHERE account_id=$1', [who.accountId])).rows[0].n);
}

test('several at once by card or mobile money: one prepaid order, campaigns wait until it is paid (M-108)', async () => {
  const second = await publishedPost(payer, 'Knotless braids for holidays #braids');
  const request = { postIds: [crownPost, second], targets: [{ country: 'GH' }], budget: '15' };
  // Staging: a labelled simulated payment for the whole bundle.
  const sim: any = await promo.buyBundle(payer, await agreedTo(promo, payer, request), 'checkout');
  assert.deepEqual([sim.status, sim.campaigns, sim.totalMinor, sim.simulated, sim.paymentUrl], ['awaiting_payment', 2, 3000, true, null]);
  const waiting = (await sql.query<{ id: string; status: string }>("SELECT id,status FROM promotion_campaigns WHERE bundle_id=$1", [sim.bundleId])).rows;
  assert.ok(waiting.every((row) => row.status === 'awaiting_payment'), 'nothing runs before payment');
  await assert.rejects(wooPromo.simulateBundle(payer, sim.bundleId), /only available on staging/);
  await promo.simulatePayment(payer, waiting[0].id);
  assert.ok((await sql.query<{ status: string }>("SELECT status FROM promotion_campaigns WHERE bundle_id=$1", [sim.bundleId])).rows.every((row) => row.status === 'in_review'), 'one simulated payment pays the whole bundle');

  // WooCommerce: one order for the total, read back before anything moves.
  await setSettings({ basePriceApproved: true });
  const real: any = await wooPromo.buyBundle(payer, await agreedTo(wooPromo, payer, request), 'checkout');
  assert.ok(real.paymentUrl?.startsWith('https://shop.example.test/'));
  const bundleOrder = [...orders.values()].find((o: any) => o.meta_data.some((m: any) => m.key === '_matlao_promotion_bundle' && m.value === real.bundleId));
  assert.equal(bundleOrder.total, '30.00');
  Object.assign(bundleOrder, { status: 'on-hold' });
  await deliver(bundleOrder.id);
  assert.ok((await sql.query<{ status: string }>("SELECT status FROM promotion_campaigns WHERE bundle_id=$1", [real.bundleId])).rows.every((row) => row.status === 'awaiting_payment'), 'manual MoMo on hold is not paid');
  Object.assign(bundleOrder, { status: 'processing' });
  await deliver(bundleOrder.id);
  assert.ok((await sql.query<{ status: string }>("SELECT status FROM promotion_campaigns WHERE bundle_id=$1", [real.bundleId])).rows.every((row) => row.status === 'in_review'));

  // A short payment is never accepted; cancelling one unpaid campaign cancels the bundle.
  const short: any = await wooPromo.buyBundle(payer, await agreedTo(wooPromo, payer, request), 'checkout');
  const shortOrder = [...orders.values()].find((o: any) => o.meta_data.some((m: any) => m.value === short.bundleId));
  Object.assign(shortOrder, { status: 'processing', total: '15.00' });
  await deliver(shortOrder.id);
  assert.ok((await sql.query<{ status: string }>("SELECT status FROM promotion_campaigns WHERE bundle_id=$1", [short.bundleId])).rows.every((row) => row.status === 'needs_review'));
  const cancel: any = await wooPromo.buyBundle(payer, await agreedTo(wooPromo, payer, request), 'checkout');
  const one = (await sql.query<{ id: string }>("SELECT id FROM promotion_campaigns WHERE bundle_id=$1 LIMIT 1", [cancel.bundleId])).rows[0].id;
  await wooPromo.cancel(payer, one);
  assert.ok((await sql.query<{ status: string }>("SELECT status FROM promotion_campaigns WHERE bundle_id=$1", [cancel.bundleId])).rows.every((row) => row.status === 'cancelled'));
  await setSettings({ basePriceApproved: false });
});

test('"Change who sees it": nothing is charged, the views stay, and only the payer may do it (M-226)', async () => {
  await setSettings({ requireMeasuredAudience: false });
  const post = await publishedPost(creator, 'Fulani braids with beads #braids');
  // Explore is the only page that knows the area somebody looks at, so an area without it could never show.
  await assert.rejects(promo.create(payer, { postId: post, country: 'GH', budget: '15', placeId: osu, placements: ['feed'] }), /shows in Explore results/);
  const running: any = await activeCampaign(payer, { postId: post, placeId: osu });
  const id = running.id;
  const sees = async (who: typeof viewer, extra = {}) => (await search(who, 'fulani beads', extra)).sponsored.map((slot: any) => slot.token) as string[];
  assert.equal((await sees(viewer)).length, 0, 'an area promotion is not in the results of the whole country');
  const [token] = await sees(viewer, { area: 'Osu' });
  assert.deepEqual(await promo.recordImpression(as(viewer), { token, visible: true }), { counted: true });
  const mine: any = await promo.campaign(payer, id);
  assert.deepEqual([mine.canChangeAudience, mine.place.id, mine.delivery.impressions], [true, osu, 1]);
  const wallet = await walletLeft(payer);
  const everyone = { country: 'GH', placeId: null, interests: [], hours: [], frequencyCap: 3, placements: ['search', 'feed'] };
  const changed: any = await promo.changeAudience(payer, id, everyone);
  assert.deepEqual([changed.place, changed.targeting], [null, { interests: [], hours: [], frequencyCap: 3, placements: ['search', 'feed'] }]);
  for (const key of ['status', 'budgetMinor', 'baseImpressionMicros', 'maxMultiple', 'endsAt', 'startsAt', 'delivery', 'unspentMinor'] as const) assert.deepEqual(changed[key], mine[key], key);
  assert.equal(await walletLeft(payer), wallet);
  assert.equal((await sees(viewer2)).length, 1, 'and now everyone in the country can see it');
  const logged = () => sql.query<{ n: number }>("SELECT count(*)::int AS n FROM audit_events WHERE action='promotion.audience_changed' AND resource_id=$1", [id]);
  assert.equal((await logged()).rows[0].n, 1);
  await promo.changeAudience(payer, id, everyone);
  assert.equal((await logged()).rows[0].n, 1, 'the same audience again changes nothing');

  await assert.rejects(promo.changeAudience(other, id, everyone), /not found/i);
  await assert.rejects(promo.changeAudience(payer, id, { ...everyone, placements: ['people'] }), /only your own posts/);
  await assert.rejects(promo.changeAudience(payer, id, { ...everyone, placeId: osu, placements: ['feed'] }), /shows in Explore results/);
  await assert.rejects(promo.changeAudience(payer, id, { ...everyone, placeId: randomUUID() }), /Choose a town or area/);

  // The check on quiet places holds here too, but never stops a wider audience in the same country.
  await sql.query('DELETE FROM promotion_audience');
  await setSettings({ requireMeasuredAudience: true, minimumWeeklyViewers: 20 });
  await assert.rejects(promo.changeAudience(payer, id, { ...everyone, placeId: osu }), /Too few people explored Osu/);
  assert.equal(((await promo.campaign(payer, id)) as any).place, null);
  await sql.query('UPDATE promotion_campaigns SET place_id=$2 WHERE id=$1', [id, osu]);
  assert.equal(((await promo.changeAudience(payer, id, everyone)) as any).place, null);
  await setSettings({ requireMeasuredAudience: false });

  const draft: any = await promo.create(payer, { postId: post, country: 'GH', budget: '15' });
  assert.equal(draft.canChangeAudience, false);
  await assert.rejects(promo.changeAudience(payer, draft.id, everyone), /running, or has budget left/);
  await promo.cancel(payer, draft.id);
});

test('ways to reach more people are named only for slow promotions, and only when the counts show more (M-226)', async () => {
  await sql.query('DELETE FROM ad_traffic'); await sql.query('DELETE FROM promotion_audience');
  await setSettings({ minimumWeeklyViewers: 5 });
  const ideasFor = async (id: string) => ((await promo.audienceIdeas(payer)) as any).campaigns.find((c: any) => c.campaignId === id);
  const kinds = async (id: string) => (await ideasFor(id))?.ideas.map((idea: any) => idea.kind);
  await sql.query("UPDATE promotion_campaigns SET status='cancelled' WHERE payer_account_id=$1", [payer.accountId]);
  const post = await publishedPost(creator, 'Goddess braids for a naming day #braids');
  const { id }: any = await activeCampaign(payer, { postId: post, placeId: osu, hours: [8] });
  assert.equal(await ideasFor(id), undefined, 'nothing is said in the first day');
  clock += 2 * DAY;
  assert.deepEqual(await kinds(id), [], 'slow, but nobody was counted anywhere, so no change is promised');

  const madina = randomUUID();
  await sql.query("INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source) VALUES($1,'Madina','Accra','GH','neighbourhood',true,'approved','test-fixture')", [madina]);
  const day = (back: number) => new Date(clock - back * DAY).toISOString().slice(0, 10);
  const looked = (surface: string, area: string, hour: number, people: number, scope = 'filtered') => sql.query(`INSERT INTO ad_traffic(day,hour,surface,scope,country,area,viewer_key,signed_in,views)
    SELECT $1,$2,$3,CASE $3::text WHEN 'explore' THEN $6 ELSE '' END,'GH',$4,'g:'||gen_random_uuid(),false,1 FROM generate_series(1,$5::int)`, [day(1), hour, surface, area, people, scope]);
  await looked('explore', 'osu', 8, 2);
  assert.deepEqual(await kinds(id), [], 'the same two people everywhere: no change reaches more');
  await looked('explore', '', 8, 50, '');
  await looked('explore', 'osu', 20, 3);
  assert.deepEqual(await kinds(id), [], 'openings that show nothing paid don’t count, and three people more are chance');
  await looked('explore', 'osu', 20, 4);
  await looked('explore', 'madina', 8, 9);
  await sql.query("INSERT INTO promotion_audience(day,country,area,viewer_key) SELECT $1,'GH','madina','g:'||gen_random_uuid() FROM generate_series(1,9)", [day(1)]);
  const found = await ideasFor(id);
  assert.deepEqual(found.ideas.map((idea: any) => [idea.kind, idea.name]), [['country', 'Ghana'], ['place', 'Madina'], ['hours', null]]);
  // Each answer is a whole audience that can be sent back as it is.
  const moved: any = await promo.changeAudience(payer, id, found.ideas[1].audience);
  assert.deepEqual([moved.place.name, moved.targeting.hours], ['Madina', [8]]);
  await promo.changeAudience(payer, id, { country: 'GH', placeId: null, interests: ['Braids'], hours: [], frequencyCap: 7, placements: ['search'] });
  await looked('feed', '', 12, 30);
  const wider = (await ideasFor(id)).ideas;
  assert.deepEqual(wider.map((idea: any) => idea.kind), ['interests'], 'signed-out visitors match no interest, wherever it shows');
  await promo.changeAudience(payer, id, wider[0].audience);
  const last = (await ideasFor(id)).ideas;
  assert.deepEqual(last.map((idea: any) => [idea.kind, idea.added]), [['placements', ['feed']]], 'People lists are only for a creator’s own post');
  // Interests and Explore each hide the people the other would let in: together they are named, as one change.
  await sql.query("DELETE FROM ad_traffic WHERE surface='explore'");
  await promo.changeAudience(payer, id, { country: 'GH', placeId: null, interests: ['Braids'], hours: [], frequencyCap: 7, placements: ['search'] });
  const widest = (await ideasFor(id)).ideas;
  assert.deepEqual(widest.map((idea: any) => [idea.kind, idea.name, idea.audience.placements, idea.audience.interests]), [['widest', 'Ghana', ['search', 'feed'], []]]);
  // One area, Explore only, nothing else narrowed: the whole country in Explore helps nobody, with the Feed it does.
  await promo.changeAudience(payer, id, { country: 'GH', placeId: osu, interests: [], hours: [], frequencyCap: 7, placements: ['search'] });
  assert.deepEqual((await ideasFor(id)).ideas.map((idea: any) => idea.kind), ['widest']);
  assert.equal(((await promo.audienceIdeas(other)) as any).campaigns.length, 0);
});

test('several at once are paid only at the prices the buyer saw, and only once', async () => {
  const second = await publishedPost(payer, 'Box braids for a graduation #braids');
  const request = { postIds: [crownPost, second], targets: [{ country: 'GH' }], budget: '15' };
  await sql.query('DELETE FROM wallet_entries WHERE account_id=$1', [payer.accountId]);
  await sql.query("INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id,simulated) VALUES($1,$2,'top_up',9000,'GHS','wallet_topup',$3,true)", [randomUUID(), payer.accountId, randomUUID()]);
  const bundles = async () => (await sql.query('SELECT count(*)::int AS n FROM promotion_bundles WHERE payer_account_id=$1', [payer.accountId])).rows[0].n;
  const before = await bundles();
  const seen = await agreedTo(promo, payer, request);
  for (const method of ['wallet', 'checkout'] as const) await assert.rejects(promo.buyBundle(payer, request, method), /Refresh this page/);
  // Any price that decides what the budget buys counts, for both ways to pay.
  for (const change of [{ baseImpressionMicros: 30000 }, { clickMultiplier: 5 }, { deliveryDays: 5 }]) {
    const was = (await sql.query("SELECT value FROM commercial_settings WHERE key='promotion'")).rows[0].value as any;
    await setSettings(change);
    for (const method of ['wallet', 'checkout'] as const) await assert.rejects(promo.buyBundle(payer, seen, method), /has changed since you looked\. Nothing was charged/);
    await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='promotion'", [JSON.stringify(was)]);
  }
  await assert.rejects(promo.payBundleFromWallet(payer, { ...seen, budget: '20' }), /has changed since you looked/);
  await assert.rejects(promo.payBundleFromWallet(other, seen), /has changed since you looked/);
  clock += 16 * 60_000;
  await assert.rejects(promo.payBundleFromWallet(payer, seen), /a while ago, so nothing was charged/);
  assert.deepEqual([await bundles(), await walletLeft(payer)], [before, 9000]);

  const now = await agreedTo(promo, payer, request);
  const paid: any = await promo.payBundleFromWallet(payer, now);
  clock += HOUR;
  const again: any = await promo.payBundleFromWallet(payer, now);
  assert.deepEqual([again.bundleId, again.status, again.campaigns, again.totalMinor], [paid.bundleId, 'paid', 2, 3000], 'a repeated request answers with the first purchase');
  assert.deepEqual([await bundles(), await walletLeft(payer)], [before + 1, 6000]);
  await assert.rejects(promo.payBundleFromWallet(other, now), /Nothing was charged/);
  await assert.rejects(promo.payBundleFromWallet(payer, { ...now, budget: '20' }), /has changed since you looked/, 'a used confirmation buys nothing else');
  await assert.rejects(promo.payBundleFromWallet(payer, { ...now, targets: [{ country: 'GH', placeId: osu }] }), /has changed since you looked/, 'nor the same number elsewhere');
  assert.equal(((await promo.buyBundle(payer, now, 'checkout')) as any).status, 'paid', 'asked the other way, it still says what happened');
  const waiting = await agreedTo(promo, payer, request);
  const [one, two]: any[] = await Promise.all([promo.buyBundle(payer, waiting, 'checkout'), promo.buyBundle(payer, waiting, 'checkout')]);
  assert.equal(one.bundleId, two.bundleId);
  assert.equal(((await promo.payBundleFromWallet(payer, waiting)) as any).status, 'awaiting_payment', 'an unpaid card purchase never reads as paid');
  await promo.cancel(payer, (await sql.query('SELECT id FROM promotion_campaigns WHERE bundle_id=$1 LIMIT 1', [one.bundleId])).rows[0].id);
  await assert.rejects(promo.payBundleFromWallet(payer, waiting), /was cancelled\. Nothing was charged/);
  assert.equal(await walletLeft(payer), 6000);
});

test('one promotion is drafted and paid only on the terms its summary showed', async () => {
  const post = await publishedPost(creator, 'Crochet braids for a birthday #braids');
  const request = { postId: post, country: 'GH', budget: '15' };
  const { baseImpressionMicros, maxMultiple, deliveryDays }: any = await promo.quote(payer, request);
  const seen = { baseImpressionMicros, maxMultiple, deliveryDays };
  const drafts = async () => (await sql.query('SELECT count(*)::int AS n FROM promotion_campaigns WHERE post_id=$1', [post])).rows[0].n;
  await setSettings({ deliveryDays: deliveryDays + 1 });
  await assert.rejects(promo.create(payer, { ...request, seen }), /prices changed since you looked/);
  await setSettings({ deliveryDays, baseImpressionMicros: baseImpressionMicros + 1 });
  await assert.rejects(promo.create(payer, { ...request, seen }), /prices changed since you looked/);
  await setSettings({ baseImpressionMicros });
  assert.equal(await drafts(), 0);
  const draft: any = await promo.create(payer, { ...request, seen });
  await setSettings({ deliveryDays: deliveryDays + 1 });
  await assert.rejects(promo.checkout(payer, draft.id), /prices changed since this draft/);
  await assert.rejects(promo.payFromWallet(payer, draft.id), /prices changed since this draft/);
  await setSettings({ deliveryDays });
  assert.equal(((await promo.checkout(payer, draft.id)) as any).status, 'awaiting_payment');
});

test('a promotion for Nairobi is shown only to people in Kenya who look there (M-236)', async () => {
  await setSettings({ requireMeasuredAudience: false });
  const westlands = randomUUID();
  await sql.query("INSERT INTO places(id,name,parent_name,region_name,country_code,kind,is_fine,status) VALUES($1,'Westlands Test','Nairobi','Nairobi County','KE','neighbourhood',true,'approved')", [westlands]);
  const [post, areaPost] = [await publishedPost(creator, 'Nairobi twist fixture'), await publishedPost(creator, 'Nairobi twist fixture two')];
  await activeCampaign(payer, { postId: post, country: 'KE' });
  await sql.query('UPDATE posts SET place_id=$1 WHERE id=$2', [westlands, areaPost]);
  await activeCampaign(payer, { postId: areaPost, country: 'KE', placeId: westlands, placements: ['search'] });
  const seen = async (edgeCountry: string, area = '') => ((await content.searchPublic({ q: 'twist fixture', ...(area ? { area } : {}) }, viewer.accountId, { ...ctx, edgeCountry })) as any).sponsored.map((item: any) => item.post.id) as string[];
  assert.ok((await seen('KE', 'Westlands Test')).includes(areaPost));
  assert.deepEqual(await seen('KE'), [post], 'the one for an area is not shown elsewhere in Kenya');
  // The whole city: for everybody who explores Nairobi, and nobody elsewhere.
  const nairobi = (await sql.query("SELECT id FROM places WHERE name='Nairobi' AND country_code='KE' AND kind='city'")).rows[0].id;
  const cityPost = await publishedPost(creator, 'Nairobi twist fixture three');
  await sql.query('UPDATE posts SET place_id=$1 WHERE id=$2', [westlands, cityPost]);
  await activeCampaign(payer, { postId: cityPost, country: 'KE', placeId: nairobi, placements: ['search'] });
  assert.ok((await seen('KE', 'Nairobi')).includes(cityPost));
  for (const area of ['', 'Mombasa']) assert.ok(!(await seen('KE', area)).includes(cityPost), area);
  for (const country of ['GH', 'ZA']) for (const area of ['', 'Nairobi', 'Westlands Test']) assert.deepEqual(await seen(country, area), [], country);
});
