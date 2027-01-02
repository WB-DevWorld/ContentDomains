import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ShopService } from '../dist/shop/shop.service.js';
import { DEFAULT_SHOP_SETTINGS, parseShopSettings } from '../dist/shop/shop-settings.js';
import { FlairocCatalog, FeedFlairocSource, feedUrl, parseFeed, stampProducts } from '../dist/commerce/flairoc.js';
import { CommerceEvents } from '../dist/commerce/commerce-events.js';
import { CommerceController, NOT_LISTED } from '../dist/commerce/commerce.controller.js';
import { RevenueService, FLAIROC_NOTE, parseRange } from '../dist/commerce/revenue.js';
import { CountBudget } from '../dist/content/install.service.js';

// M-073 (FLAIROC channel) and M-074 (commerce events and the revenue report).
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const actor = (displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName });
const admin = actor('Revenue admin');
const esi = actor('Esi Boateng');
const kofi = actor('Kofi Mensah');
const curated = actor('Curated salon');
const simEnv = { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test' };

const URL_CURL = DEFAULT_SHOP_SETTINGS.externalProducts[0].url;

async function saveShop(patch: Record<string, unknown>) {
  const value = { ...DEFAULT_SHOP_SETTINGS, ...patch };
  await sql.query("INSERT INTO commercial_settings(key,value) VALUES('shop',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [JSON.stringify(value)]);
}

function fakeResponse() {
  const out: any = { code: 0, body: '', location: '', contentType: '' };
  out.status = (code: number) => { out.code = code; return out; };
  out.type = (type: string) => { out.contentType = type; return out; };
  out.send = (body: string) => { out.body = body; return out; };
  out.redirect = (code: number, location: string) => { out.code = code; out.location = location; return out; };
  return out;
}
const guestAuth = { requireAccount: async () => { throw Object.assign(new Error('signed out'), { status: 401 }); }, requireFreshAccount: async () => admin };
const request = (address = '10.0.0.7', agent = 'Test browser') => ({ headers: { 'user-agent': agent }, socket: { remoteAddress: address } }) as any;

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0010_account_profiles.sql', '0015_moderation.sql', '0017_managed_accounts.sql', '0035_plans_billing.sql', '0072_paystack_billing.sql', '0036_shop.sql', '0077_shop_hides.sql', '0054_shop_quote_expiry.sql', '0037_promotions.sql', '0043_write_limits.sql', '0047_commerce_events.sql', '0049_shop_variations.sql', '0068_shop_medusa.sql', '0050_offering_price_duration.sql', '0055_places_catalogue.sql', '0058_places_import.sql', '0064_member_names_staff_requests.sql', '0059_wallet.sql', '0069_store_fees.sql', '0102_shop_order_care.sql', '0078_business_ladder.sql', '0121_extra_team_seats.sql', '0133_home_visits_and_asks.sql', '0138_whatsapp_numbers.sql', '0190_saved_delivery_places.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  for (const [index, account] of [admin, esi, kofi, curated].entries()) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan,managed) VALUES($1,'personal',$2,'Free',$3)", [account.accountId, account.displayName, account === curated]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, `commerce${index}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
});
after(async () => { await pg.close(); });

test('settings saved before M-073 still parse; image, active and updatedAt are optional and checked', () => {
  const old = parseShopSettings(JSON.parse(JSON.stringify(DEFAULT_SHOP_SETTINGS)));
  assert.equal(old.externalProducts.length, 2);
  assert.equal('image' in old.externalProducts[0], false);
  const next = parseShopSettings({ ...DEFAULT_SHOP_SETTINGS, externalProducts: [{ ...DEFAULT_SHOP_SETTINGS.externalProducts[0], image: 'https://cdn.flairoc.com/a.webp', active: false, updatedAt: '2026-12-01T10:00:00Z', price: 99, currency: 'USD' }] });
  assert.deepEqual(next.externalProducts[0], { id: 'curl-20', category: 'Wigs', title: '20-inch kinky curl lace-front wig', url: URL_CURL, image: 'https://cdn.flairoc.com/a.webp', active: false, updatedAt: '2026-12-01T10:00:00.000Z' });
  assert.throws(() => parseShopSettings({ ...DEFAULT_SHOP_SETTINGS, externalProducts: [{ ...DEFAULT_SHOP_SETTINGS.externalProducts[0], image: 'http://x.test/a.png' }] }), /https/);
  assert.throws(() => parseShopSettings({ ...DEFAULT_SHOP_SETTINGS, externalProducts: [{ ...DEFAULT_SHOP_SETTINGS.externalProducts[0], active: 'yes' }] }), /active/);
  const stamped = stampProducts(old.externalProducts, [old.externalProducts[0], { ...old.externalProducts[1], title: 'Renamed' }], new Date('2026-12-13T00:00:00Z'));
  assert.equal(stamped[1].updatedAt, '2026-12-13T00:00:00.000Z');
});

test('the feed is off unless FLAIROC_FEED_URL is an https address on flairoc.com', () => {
  assert.equal(feedUrl({}), null);
  assert.equal(feedUrl({ FLAIROC_FEED_URL: 'http://flairoc.com/feed.json' }), null);
  assert.equal(feedUrl({ FLAIROC_FEED_URL: 'https://flairoc.com.evil.test/feed.json' }), null);
  assert.equal(feedUrl({ FLAIROC_FEED_URL: 'https://user:pw@flairoc.com/feed.json' }), null);
  assert.equal(feedUrl({ FLAIROC_FEED_URL: 'https://feeds.flairoc.com/matlao.json' }), 'https://feeds.flairoc.com/matlao.json');
  assert.equal(new FlairocCatalog({ env: {} }).status().source, 'manual');
});

test('the feed drops price and currency at ingest, keeps the last good copy, and respects timeout and size', async () => {
  const items = [
    { id: 'feed-1', category: 'Wigs', title: 'Feed wig', url: 'https://flairoc.com/intl/buy/feed-wig/', price: '987.65', currency: 'USD', regular_price: 1200, sale_price: 900 },
    { id: 'feed-2', category: 'Wigs', title: 'Elsewhere', url: 'https://evil.test/buy/' },
    { id: 'feed-3', category: 'Wigs', title: 'Gone', url: 'https://flairoc.com/intl/buy/gone/', active: false },
  ];
  assert.deepEqual(Object.keys(parseFeed(JSON.stringify({ products: items }))[0]).sort(), ['category', 'id', 'title', 'url']);
  let clock = 1_000_000;
  let mode: 'ok' | 'fail' | 'slow' | 'huge' = 'ok';
  let calls = 0;
  const fetcher = async (url: string, init: any) => {
    calls++;
    assert.equal(url, 'https://flairoc.com/matlao-feed.json');
    assert.equal(init.redirect, 'error');
    if (mode === 'fail') return new Response('down', { status: 503 });
    if (mode === 'huge') return new Response('x'.repeat(2000));
    if (mode === 'slow') return new Promise<Response>((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
    return Response.json(items);
  };
  const env = { ...simEnv, FLAIROC_FEED_URL: 'https://flairoc.com/matlao-feed.json' };
  const flairoc = new FlairocCatalog({ env, feed: { fetcher, now: () => clock, timeoutMs: 20, maxBytes: 1000, refreshMs: 1000, retryMs: 100 } });
  const shop = new ShopService(database as any, null, { env, flairoc });
  const catalog: any = await shop.catalog();
  assert.deepEqual(catalog.settings.externalProducts.map((p: any) => p.id), ['feed-1']);
  const json = JSON.stringify(catalog);
  assert.equal(json.includes('987.65'), false);
  assert.equal(json.includes('USD'), false);
  assert.equal(json.includes('regular_price') || json.includes('sale_price'), false);
  for (const p of catalog.settings.externalProducts) { assert.equal('price' in p, false); assert.equal('currency' in p, false); }
  for (const failure of ['fail', 'slow', 'huge'] as const) {
    mode = failure;
    clock += 5000;
    await (flairoc.source as FeedFlairocSource).products(DEFAULT_SHOP_SETTINGS); // starts a background refresh
    await new Promise((resolve) => setTimeout(resolve, 60));
    const status = flairoc.status().feed!;
    assert.ok(status.lastError, failure);
    assert.deepEqual((await flairoc.listed(DEFAULT_SHOP_SETTINGS)).map((p) => p.id), ['feed-1'], 'last good copy kept after ' + failure);
  }
  const before = calls;
  await flairoc.listed(DEFAULT_SHOP_SETTINGS);
  assert.equal(calls, before, 'a failed refresh is not retried at once');
  // Until the first good read, the admin's manual list stands in.
  const cold = new FlairocCatalog({ env, feed: { fetcher: async () => new Response('down', { status: 500 }) } });
  assert.deepEqual((await cold.listed(DEFAULT_SHOP_SETTINGS)).map((p) => p.id), ['curl-20', 'straight-32']);
});

test('GET /api/out/flairoc/:id redirects only to the exact listed URL, and answers 404 otherwise', async () => {
  const flairoc = new FlairocCatalog({ env: {} });
  const events = new CommerceEvents(database as any);
  const controller = new CommerceController(database as any, flairoc, events, new RevenueService(database as any, flairoc, {}), guestAuth as any);
  let res = fakeResponse();
  await controller.outbound(request(), res, 'curl-20', 'feed', 'GH');
  assert.equal(res.code, 302);
  assert.equal(res.location, URL_CURL);
  const row: any = (await sql.query("SELECT kind,surface,product_ref,account_id,visitor_hash FROM commerce_events WHERE kind='flairoc_outbound'")).rows[0];
  assert.deepEqual([row.kind, row.surface, row.product_ref, row.account_id], ['flairoc_outbound', 'feed', 'flairoc:curl-20', null]);
  assert.match(row.visitor_hash, /^[a-f0-9]{32}$/);

  for (const [id, src, market] of [['unknown', 'shop', 'GH'], ['https:--evil.test', 'shop', undefined], ['curl-20', 'shop', 'NG'], ['../curl-20', 'shop', 'GH']] as const) {
    res = fakeResponse();
    await controller.outbound(request(), res, id, src, market);
    assert.equal(res.code, 404, id);
    assert.equal(res.body, NOT_LISTED);
    assert.equal(res.location, '');
  }
  // A robot that names itself gets the page and is not counted.
  res = fakeResponse();
  await controller.outbound(request('10.0.0.9', 'Mozilla/5.0 (compatible; bingbot/2.0)'), res, 'curl-20', 'shop', 'GH');
  assert.deepEqual([res.code, res.location], [302, URL_CURL]);
  assert.equal((await sql.query("SELECT id FROM commerce_events WHERE kind='flairoc_outbound' AND product_ref='flairoc:curl-20'")).rows.length, 1);
  // An unknown src is not stored as given.
  res = fakeResponse();
  await controller.outbound(request('10.0.0.8'), res, 'straight-32', '<script>', undefined);
  assert.equal(res.code, 302);
  assert.equal((await sql.query("SELECT surface FROM commerce_events WHERE product_ref='flairoc:straight-32'")).rows[0]?.surface, 'shop');

  // Switched off, a category no longer offered, or an inactive product: 404, no redirect.
  for (const patch of [{ externalEnabled: false }, { externalCategories: ['Braids'] }, { externalProducts: [{ ...DEFAULT_SHOP_SETTINGS.externalProducts[0], active: false }] }]) {
    await saveShop(patch);
    res = fakeResponse();
    await controller.outbound(request(), res, 'curl-20', 'shop', 'GH');
    assert.equal(res.code, 404, JSON.stringify(patch));
    const catalog: any = await new ShopService(database as any, null, { env: simEnv, flairoc }).catalog();
    if ('externalProducts' in patch) assert.equal(catalog.settings.externalProducts.length, 0);
  }
  await sql.query("DELETE FROM commercial_settings WHERE key='shop'");
});

test('events count once per visitor, kind and product in 30 minutes, within an hourly budget per address', async () => {
  const events = new CommerceEvents(database as any, { budget: new CountBudget(3) });
  const guest = { accountId: null, visitorHash: 'a'.repeat(32) };
  assert.deepEqual(await events.recordPublic({ kind: 'product_view', surface: 'shop', product: 'woo-11' }, guest, 'addr'), { counted: true });
  assert.deepEqual(await events.recordPublic({ kind: 'product_view', surface: 'feed', product: 'woo-11' }, guest, 'addr'), { counted: false });
  assert.deepEqual(await events.recordPublic({ kind: 'product_view', surface: 'shop', product: 'woo-12' }, guest, 'addr'), { counted: true });
  assert.deepEqual(await events.recordPublic({ kind: 'product_view', surface: 'shop', product: 'woo-13' }, guest, 'addr'), { counted: false }, 'over budget');
  assert.deepEqual(await events.recordPublic({ kind: 'product_view', surface: 'shop', product: 'woo-13' }, { accountId: esi.accountId, visitorHash: null }, 'other'), { counted: true });
  await assert.rejects(events.recordPublic({ kind: 'bag_add', surface: 'shop', product: 'woo-11' }, guest, 'x'), /Unknown event/);
  await assert.rejects(events.recordPublic({ kind: 'product_view', surface: 'mail', product: 'woo-11' }, guest, 'x'), /Unknown surface/);
  await assert.rejects(events.recordPublic({ kind: 'product_view', surface: 'shop', product: 'https://evil.test' }, guest, 'x'), /Unknown product/);
  // Older than 30 minutes counts again.
  await pg.query("ALTER TABLE commerce_events DISABLE TRIGGER commerce_events_append_only");
  await pg.query("UPDATE commerce_events SET created_at=now()-interval '31 minutes' WHERE product_ref='woo-11'");
  await pg.query("ALTER TABLE commerce_events ENABLE TRIGGER commerce_events_append_only");
  assert.equal(await events.record({ kind: 'product_view', surface: 'shop', product: 'woo-11' }, guest), true);
  // Append-only: no change or removal, except clearing the account link on account deletion.
  await assert.rejects(sql.query("UPDATE commerce_events SET kind='bag_add' WHERE product_ref='woo-12'"), /append-only/);
  await assert.rejects(sql.query("DELETE FROM commerce_events WHERE product_ref='woo-12'"), /append-only/);
  await sql.query('UPDATE commerce_events SET account_id=NULL WHERE account_id=$1', [esi.accountId]);
  const daily = events.salt.hash('10.0.0.1', 'UA');
  assert.equal(daily, events.salt.hash('10.0.0.1', 'UA'));
  assert.notEqual(daily, events.salt.hash('10.0.0.2', 'UA'));
});

test('browsers may send impressions in batches of up to 20 for one unit of the budget, never for FLAIROC (M-079)', async () => {
  const events = new CommerceEvents(database as any, { budget: new CountBudget(2) });
  const guest = { accountId: null, visitorHash: 'b'.repeat(32) };
  const imp = (product: string, surface = 'feed') => ({ kind: 'product_impression', surface, product });
  assert.deepEqual(await events.recordPublic({ events: [imp('woo-501'), imp('woo-502', 'shop'), imp('woo-501', 'post'), imp('woo-503-7', 'explore')] }, guest, 'batch'), { counted: 3 });
  assert.deepEqual(await events.recordPublic({ events: [imp('woo-504')] }, guest, 'batch'), { counted: 1 });
  assert.deepEqual(await events.recordPublic({ events: [imp('woo-505')] }, guest, 'batch'), { counted: 0 }, 'over budget');
  await assert.rejects(events.recordPublic({ events: [] }, guest, 'other'), /1 to 20/);
  await assert.rejects(events.recordPublic({ events: Array.from({ length: 21 }, (_, i) => imp('woo-6' + i)) }, guest, 'other'), /1 to 20/);
  await assert.rejects(events.recordPublic({ events: [imp('woo-506'), imp('flairoc:curl-20')] }, guest, 'other'), /Unknown product/);
  await assert.rejects(events.recordPublic(imp('flairoc:curl-20'), guest, 'other'), /Unknown product/);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM commerce_events WHERE product_ref='woo-506'")).rows[0].n, 0, 'a refused batch records nothing');
  assert.deepEqual((await sql.query("SELECT surface FROM commerce_events WHERE product_ref='woo-503-7'")).rows, [{ surface: 'explore' }]);
});

test('bag additions and checkout starts are recorded by the shop on the server', async () => {
  const events = new CommerceEvents(database as any);
  const shop = new ShopService(database as any, null, { env: simEnv, events });
  await shop.setQuantity(kofi, 'sample-comb', { quantity: 1 });
  await shop.setQuantity(kofi, 'sample-comb', { quantity: 2 });
  await shop.checkout(kofi, { method: 'pickup', market: 'GH', accept: true });
  const rows = (await sql.query('SELECT kind,product_ref FROM commerce_events WHERE account_id=$1 ORDER BY created_at', [kofi.accountId])).rows as any[];
  assert.deepEqual(rows.map((r) => [r.kind, r.product_ref]), [['bag_add', 'sample-comb'], ['checkout_start', null]]);
});

test('the revenue report counts only verified money, keeps currencies apart, shows simulated and staff rows separately, and is admin-only', async () => {
  const invoice = async (account: any, amount: number, currency: string, status: string, simulated: boolean, paidAt: string | null) => sql.query(
    `INSERT INTO billing_invoices(id,account_id,kind,plan,billing_interval,amount,currency,period_start,period_end,next_term,terms_version,status,simulated,paid_at)
     VALUES($1,$2,'new','Basic','monthly',$3,$4,'2026-12-01','2027-01-01','{}'::jsonb,1,$5,$6,$7)`, [randomUUID(), account.accountId, amount, currency, status, simulated, paidAt]);
  await invoice(esi, 40, 'GHS', 'paid', false, '2026-12-10T09:00:00Z');
  await invoice(kofi, 10, 'USD', 'paid', false, '2026-12-10T10:00:00Z');
  await invoice(kofi, 80, 'GHS', 'paid', true, '2026-12-10T11:00:00Z');
  await invoice(esi, 150, 'GHS', 'awaiting_payment', false, null);
  await invoice(esi, 300, 'GHS', 'needs_review', false, '2026-12-11T09:00:00Z');
  await invoice(admin, 600, 'GHS', 'paid', false, '2026-12-11T09:00:00Z');
  const order = async (account: any, fields: Record<string, unknown>) => {
    const row = { stage: 'pickup', goods_total: 0, currency: 'GHS', simulated: false, goods_paid_at: null, delivery_quote: null, delivery_paid_at: null, refund_amount: null, updated_at: '2026-12-12T00:00:00Z', ...fields };
    await sql.query(`INSERT INTO shop_orders(id,account_id,stage,method,country,area,lines,goods_total,currency,simulated,goods_paid_at,delivery_quote,delivery_paid_at,refund_amount,updated_at)
      VALUES($1,$2,$3,'delivery','GH','Osu','[]'::jsonb,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [randomUUID(), account.accountId, row.stage, row.goods_total, row.currency, row.simulated, row.goods_paid_at, row.delivery_quote, row.delivery_paid_at, row.refund_amount, row.updated_at]);
  };
  await order(esi, { stage: 'dispatched', goods_total: 100, goods_paid_at: '2026-12-11T12:00:00Z', delivery_quote: 18, delivery_paid_at: '2026-12-12T12:00:00Z' });
  await order(esi, { stage: 'refunded', goods_total: 45, goods_paid_at: '2026-12-11T13:00:00Z', refund_amount: 45, updated_at: '2026-12-12T13:00:00Z' });
  await order(esi, { stage: 'awaiting-payment', goods_total: 999 });
  await order(kofi, { stage: 'pickup', goods_total: 55, simulated: true, goods_paid_at: '2026-12-11T14:00:00Z' });
  await order(curated, { stage: 'pickup', goods_total: 70, goods_paid_at: '2026-12-11T15:00:00Z' });
  await order(esi, { stage: 'pickup', goods_total: 33, goods_paid_at: '2026-11-01T15:00:00Z' });

  const today = new Date().toISOString().slice(0, 10);
  const flairoc = new FlairocCatalog({ env: {} });
  const revenue = new RevenueService(database as any, flairoc, { MATLAO_BILLING_MODE: 'live' });
  await assert.rejects(revenue.report(esi, '2026-12-01', today), /staff role/);
  const report: any = await revenue.report(admin, '2026-12-01', today);
  assert.deepEqual(report.revenue, [
    { currency: 'GHS', plans: 40, goods: 100 + 45, delivery: 18, refunds: 45, net: 40 + 145 + 18 - 45 },
    { currency: 'USD', plans: 10, goods: 0, delivery: 0, refunds: 0, net: 10 },
  ]);
  assert.ok(report.byDay.every((row: any) => typeof row.currency === 'string'));
  assert.deepEqual(report.byDay.find((row: any) => row.day === '2026-12-10' && row.currency === 'USD'), { day: '2026-12-10', currency: 'USD', plans: 10, goods: 0, delivery: 0, refunds: 0 });
  assert.deepEqual(report.simulated.map((r: any) => [r.stream, r.currency, r.amount]).sort(), [['goods', 'GHS', 55 + 76], ['plans', 'GHS', 80]]);
  assert.deepEqual(report.excluded.map((r: any) => [r.stream, r.amount]).sort(), [['goods', 70], ['plans', 600]]);
  assert.deepEqual(report.held, [{ currency: 'GHS', amount: 300, count: 1 }]);
  assert.equal(report.funnel.paidOrders, 2);
  assert.equal(report.funnel.simulatedPaidOrders, 2, 'the inserted one and the simulated checkout above');
  assert.equal(report.funnel.bagAdds, 1);
  assert.equal(report.funnel.checkoutStarts, 1);
  assert.equal(report.flairoc.note, FLAIROC_NOTE);
  assert.ok(report.flairoc.clicks >= 2);
  assert.equal(report.flairoc.byProduct.find((p: any) => p.product === 'curl-20')?.surfaces.feed, 1);
  assert.match(report.campaigns.note, /Promote campaigns paid in this period/);
  assert.deepEqual(report.campaigns.rows, []);
  assert.equal('amount' in report.campaigns, false);
  assert.equal(report.costs, 'Costs not recorded.');
  // Staff activity is not counted in the funnel.
  await new CommerceEvents(database as any).record({ kind: 'product_view', surface: 'shop', product: 'woo-99' }, { accountId: admin.accountId, visitorHash: null });
  const again: any = await revenue.report(admin, '2026-12-01', today);
  assert.equal(again.funnel.productViews, report.funnel.productViews);
  assert.throws(() => parseRange('2026-01-01', '2027-06-01'), /366/);
  assert.throws(() => parseRange('2026-12-10', '2026-12-01'), /on or before/);
  assert.throws(() => parseRange('2026-02-30', undefined), /date like/);
  const test = await new RevenueService(database as any, flairoc, { MATLAO_BILLING_MODE: 'test' }).report(admin, '2026-12-01', today);
  assert.match(test.payments.note!, /test payments, not real money/);
});

test('campaign money is reported by UTC day for members only: paid on the paid day, refunds on the refund day (M-079)', async () => {
  const collection = randomUUID(), post = randomUUID(), place = randomUUID();
  await sql.query("INSERT INTO places(id,name,country_code,kind,is_fine,status,source) VALUES($1,'Revenue test area','GH','neighbourhood',true,'approved','test-fixture')", [place]);
  await sql.query('INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3)', [collection, esi.accountId, 'Revenue days']);
  await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,status,published_at)
    VALUES($1,$2,$3,'f',$4,$5,'Promoted','published',now())`, [post, esi.accountId, randomUUID(), collection, place]);
  const campaign = async (payer: any, fields: Record<string, unknown>) => {
    const values: Record<string, unknown> = {
      id: randomUUID(), payer_account_id: payer.accountId, payer_identity_id: payer.identityId, post_id: post, creator_account_id: esi.accountId, country: 'GH', currency: 'GHS',
      budget_minor: 2000, base_micros: 15000, click_multiplier: 4, enquiry_multiplier: 6, guaranteed_impressions: 30, delivery_days: 7, attribution_hours: 24, status: 'settled', simulated: false, ...fields,
    };
    const keys = Object.keys(values);
    await sql.query(`INSERT INTO promotion_campaigns(${keys.join(',')}) VALUES(${keys.map((_, i) => '$' + (i + 1)).join(',')})`, keys.map((k) => values[k]));
  };
  await campaign(esi, { paid_at: '2026-12-05T10:00:00Z', refund_minor: 500, refund_status: 'refunded', refunded_at: '2026-12-08T10:00:00Z' });
  await campaign(kofi, { paid_at: '2026-12-05T20:00:00Z', budget_minor: 1500, refund_minor: 1500, refund_status: 'due' });
  await campaign(kofi, { paid_at: '2026-12-06T09:00:00Z', simulated: true, refund_minor: 100, refund_status: 'simulated', refunded_at: '2026-12-06T09:00:00Z' });
  await campaign(admin, { paid_at: '2026-12-06T09:00:00Z', budget_minor: 9900 });
  const revenue = new RevenueService(database as any, new FlairocCatalog({ env: {} }), { MATLAO_BILLING_MODE: 'live' });
  const report: any = await revenue.report(admin, '2026-12-01', '2026-12-31');
  assert.deepEqual(report.campaigns.byDay, [
    { day: '2026-12-05', currency: 'GHS', campaignsPaid: 2, refundsMade: 0, paid: 35, refunded: 0, net: 35 },
    { day: '2026-12-08', currency: 'GHS', campaignsPaid: 0, refundsMade: 1, paid: 0, refunded: 5, net: -5 },
  ]);
  const members = report.campaigns.rows.find((r: any) => r.bucket === 'counted');
  assert.deepEqual([members.paid, members.refunded, members.refundDue, members.net], [35, 5, 15, 30], 'the summary agrees with the days');
});
