import 'reflect-metadata';
import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { ShopService } from '../dist/shop/shop.service.js';
import { ghanaPhone } from '../dist/shop/delivery-contact.js';
import { goodsGone, medusaOrderState } from '../dist/shop/medusa.js';
import { DEFAULT_DELIVERY_AREAS, loadShopSettings, parseShopSettings } from '../dist/shop/shop-settings.js';
import { orderPaidMail, sendDueOrderEmails } from '../dist/shop/order-emails.js';
import { walletBalance, walletCredit } from '../dist/wallet/wallet-ledger.js';

// M-143: the shop's promises after "Continue to payment": a courier can find the member, a late
// payment is never lost, refunds and dispatch in Medusa reach Matlao, and paid is not "ready".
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
const staff = actor('Shop staff'); const owner = actor('Store owner');
const V = `variant_${'A'.padEnd(26, '0')}`; const ITEM = `med-cetech-${V}`;
const product = { id: `prod_${'B'.padEnd(26, '0')}`, title: 'Lace glue', status: 'published', metadata: { company: 'cb' }, variants: [{ id: V, manage_inventory: false, calculated_price: { calculated_amount: 100, currency_code: 'ghs' } }] };

// One fake Medusa: carts by number, each paid or not; one order per paid cart.
let carts = 0; let down = false; let busy = false; let bodies: any[] = []; let orderReads = 0; let completes = 0;
const paidCarts = new Set<string>(); const broken = new Set<string>(); const soldOut = new Set<string>(); const placed = new Map<string, any>(); const shipping = new Map<string, number>();
const leftUnpaid = new Set<string>(); const underWay = new Set<string>(); let offerEnded = false; let refusal: Record<string, string> | null = null; const declined = new Map<string, string>();
const fetcher = async (url: string, init: any = {}) => {
  const path = new URL(url).pathname; const body = init.body ? JSON.parse(init.body) : null;
  if (path === '/store/regions') return Response.json({ regions: [{ id: 'reg', currency_code: 'ghs' }] });
  if (path === '/store/products') return Response.json({ products: [product], count: 1 });
  if (down) return new Response('down', { status: 502 });
  if (path === '/store/carts') { bodies.push(body); return Response.json({ cart: { id: `cart_${++carts}` } }); }
  if (path === '/store/shipping-options') return Response.json({ shipping_options: [{ id: 'd', name: 'Delivery', amount: 30, type: { code: 'cb-delivery' } }, { id: 'p', name: 'Pickup', amount: 0, type: { code: 'cb-pickup' } }] });
  const cart = /^\/store\/carts\/(cart_\d+)\/(.+)$/.exec(path);
  if (cart?.[2] === 'shipping-methods') { const fee = body.option_id === 'd' ? 30 : 0; shipping.set(cart[1], fee); return Response.json({ cart: { id: cart[1], total: 100 + fee, shipping_total: fee } }); }
  if (path === '/store/payment-collections') return Response.json({ payment_collection: { id: 'pc' } });
  if (path.endsWith('/payment-sessions') && offerEnded) return Response.json({ type: 'not_allowed', message: 'An offer in this basket has changed or ended. Read the basket again to see the new total, then start the payment.' }, { status: 400 });
  if (path.endsWith('/payment-sessions') && refusal) return Response.json({ type: 'not_allowed', ...refusal }, { status: 400 });
  if (path.endsWith('/payment-sessions')) return Response.json({ payment_collection: { payment_sessions: [{ provider_id: body.provider_id, data: { paystackTxAuthorizationUrl: 'https://checkout.paystack.com/x' } }] } });
  if (cart?.[2] === 'complete') {
    completes++;
    if (broken.has(cart[1])) return Response.json({ message: 'An unknown error occurred.' }, { status: 500 });
    if (soldOut.has(cart[1])) return busy ? Response.json({ message: 'Too many requests' }, { status: 429 }) : Response.json({ message: 'Some variant does not have the required inventory' }, { status: 400 });
    if (declined.has(cart[1])) return Response.json({ type: 'invalid_data', message: declined.get(cart[1]) }, { status: 400 });
    if (leftUnpaid.has(cart[1])) return Response.json({ type: 'not_allowed', message: 'Session: payses_01 was not authorized with the provider.' }, { status: 400 });
    if (underWay.has(cart[1])) return Response.json({ type: 'cart', error: { message: 'More information is required for payment', type: 'payment_requires_more_error' } });
    if (!paidCarts.has(cart[1])) return Response.json({ type: 'cart', error: { message: 'not paid' } });
    const id = `order_${cart[1]}`; const total = 100 + shipping.get(cart[1])!;
    if (!placed.has(id)) placed.set(id, { id, display_id: carts, total, currency_code: 'ghs', status: 'pending', payment_status: 'captured', fulfillment_status: 'not_fulfilled', payment_collections: [{ captured_amount: total, refunded_amount: 0 }] });
    return Response.json({ type: 'order', order: placed.get(id) });
  }
  const read = /^\/store\/orders\/(.+)$/.exec(path);
  if (read) { orderReads++; const order = placed.get(read[1]); return order ? Response.json({ order }) : Response.json({ message: 'not found' }, { status: 404 }); }
  return new Response('missing', { status: 404 });
};
const env = { MATLAO_BILLING_MODE: 'test', APP_ORIGIN: 'https://staging.example.test', MATLAO_SHOP_STORES: JSON.stringify([{ key: 'cetech', kind: 'medusa', mode: 'sell', label: 'CETECH', url: 'https://cetech.example.test', publishableKey: 'pk_0123456789abcdef0123' }]) };
const shop: any = new ShopService(database as any, null, { env, fetcher: fetcher as any }); shop.soldOutPauseMs = 5;
const row = async (id: string) => (await sql.query('SELECT * FROM shop_orders WHERE id=$1', [id])).rows[0] as any;
const notices = async (account: any) => (await sql.query('SELECT title FROM notifications WHERE account_id=$1 ORDER BY created_at,title', [account.accountId])).rows.map((r: any) => r.title.replace(/ [0-9A-F]{8}\b| \d+\b/, ' #'));
const age = (id: string, hours: number) => sql.query(`UPDATE shop_orders SET created_at=now()-($2::int*interval '1 hour'),updated_at=now()-interval '5 minutes' WHERE id=$1`, [id, hours]);
const again = () => sql.query(`UPDATE shop_orders SET backend_checked_at=now()-interval '2 days' WHERE backend_checked_at IS NOT NULL`);

async function person(a: any) {
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [a.accountId, a.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [a.identityId, 'https://users.example.test', a.identityId, a.accountId, a.displayName, `${a.accountId}@example.test`]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [a.identityId, a.accountId]);
  return a;
}
const delivery = { method: 'delivery', market: 'GH', country: 'GH', area: 'Labone', phone: '024 123 4567', address: '12 Palm Street', accept: true };
const pickup = { method: 'pickup', market: 'GH', accept: true };
async function ordered(body: any) {
  const buyer = await person(actor('Ama Mensah'));
  await shop.setQuantity(buyer, ITEM, { quantity: 1 });
  const order = await shop.checkout(buyer, body);
  return { buyer, id: order.id as string, cart: `cart_${carts}`, medusa: () => placed.get(`order_cart_${carts}`) };
}
async function paid(body: any) {
  const o = await ordered(body); paidCarts.add(o.cart);
  assert.equal(await shop.completeMedusa(o.id), 'paid');
  const medusa = placed.get(`order_${o.cart}`);
  return { ...o, medusa };
}

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  const all = (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort();
  for (const name of [...all, '0102_shop_order_care.sql']) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  await person(staff); await person(owner);
  await sql.query("INSERT INTO staff_roles(identity_id,role,granted_by) VALUES($1,'admin',$1)", [staff.identityId]);
});
beforeEach(async () => { down = false; bodies = []; await sql.query("UPDATE shop_orders SET stage='collected',created_at=now()-interval '90 days'"); });

test('a phone number is stored one way and anything that is not a Ghana number is refused', () => {
  assert.equal(ghanaPhone('024 123 4567'), '+233241234567');
  assert.equal(ghanaPhone('+233 24-123-4567'), '+233241234567');
  for (const bad of ['', '12345', '+2348031234567', null, 241234567, '0941234567']) assert.equal(ghanaPhone(bad), null);
});

test('delivery needs a listed area, a phone and an address; they reach Medusa, the member and staff', async () => {
  const buyer = await person(actor('Efua Owusu'));
  await shop.setQuantity(buyer, ITEM, { quantity: 1 });
  await assert.rejects(shop.checkout(buyer, { ...delivery, area: 'Tamale' }), /don’t deliver to Tamale yet.*Labone.*pickup/);
  await assert.rejects(shop.checkout(buyer, { ...delivery, phone: '123' }), /Ghana phone number/);
  await assert.rejects(shop.checkout(buyer, { ...delivery, address: ' ' }), /landmark/);
  // A refused checkout makes no order and keeps the bag.
  const bag = await shop.bag(buyer);
  assert.equal(bag.orders.length, 0); assert.equal(bag.lines.length, 1); assert.equal(bodies.length, 0);
  const order = await shop.checkout(buyer, { ...delivery, area: 'labone' });
  assert.deepEqual([order.area, order.phone, order.address], ['Labone', '+233241234567', '12 Palm Street']);
  assert.deepEqual(bodies[0].shipping_address, { first_name: 'Efua Owusu', address_1: '12 Palm Street', city: 'Labone', country_code: 'gh', phone: '+233241234567' });
  const seen = (await shop.adminView(staff)).orders.find((o: any) => o.id === order.id);
  assert.deepEqual([seen.phone, seen.address], ['+233241234567', '12 Palm Street']);
  // Pickup asks for neither.
  const collected = await ordered(pickup);
  assert.equal((await row(collected.id)).contact_phone, null);
  assert.equal('phone' in bodies[1].shipping_address, false);
});

test('delivery areas: settings saved before M-143 use the pilot areas, admins change them, none means pickup only', async () => {
  const { settings } = await loadShopSettings(sql as any);
  assert.deepEqual(settings.deliveryAreas, DEFAULT_DELIVERY_AREAS);
  assert.deepEqual(parseShopSettings({ ...settings, deliveryAreas: [' Osu ', 'osu', 'Tema'] }).deliveryAreas, ['Osu', 'Tema']);
  assert.throws(() => parseShopSettings({ ...settings, deliveryAreas: ['<b>x</b>'] }), /plain text/);
  await shop.updateSettings(staff, { ...settings, deliveryAreas: [] });
  try {
    const buyer = await person(actor('Yaw Boateng'));
    await shop.setQuantity(buyer, ITEM, { quantity: 1 });
    await assert.rejects(shop.checkout(buyer, delivery), /Delivery is not offered right now\. Choose pickup/);
    // An older admin page that does not know the list keeps it.
    const { deliveryAreas: _drop, ...older } = settings;
    assert.deepEqual((await shop.updateSettings(staff, older)).settings.deliveryAreas, []);
  } finally { await shop.updateSettings(staff, settings); }
});

test('a payment that arrives after the order closed goes to staff, once, and the member is told', async () => {
  const o = await ordered(delivery);
  await age(o.id, 25);
  await shop.pollMedusa();
  assert.equal((await row(o.id)).stage, 'cancelled');
  assert.equal(await shop.recheckClosed(), 0);
  // Asked again only after a while, not on every tick.
  const asked = completes; await shop.recheckClosed(); assert.equal(completes, asked);
  paidCarts.add(o.cart); await again();
  assert.equal(await shop.recheckClosed(), 1);
  const held = await row(o.id);
  assert.equal(held.stage, 'needs-review'); assert.equal(held.goods_paid_at, null); assert.match(held.note, /don’t pay again/);
  await again(); assert.equal(await shop.recheckClosed(), 0);
  assert.deepEqual(await notices(o.buyer), ['Order # closed', 'We received your payment for order #']);
  // Members cannot continue it themselves; staff can.
  await assert.rejects(shop.act(o.buyer, o.id, { action: 'resume' }), /Staff continue/);
  const resumed = await shop.act(staff, o.id, { action: 'resume' }, true);
  assert.equal(resumed.stage, 'ready-to-dispatch'); assert.ok(resumed.goodsPaidAt && resumed.deliveryPaidAt); assert.equal(resumed.note, null);
  await assert.rejects(shop.act(staff, o.id, { action: 'resume' }, true), /already moved/);
});

test('an order closed before a payment page existed, or older than 14 days, is not asked about', async () => {
  const a = await ordered(pickup); const b = await ordered(pickup);
  await sql.query("UPDATE shop_orders SET stage='cancelled',goods_payment_url=NULL WHERE id=$1", [a.id]);
  await sql.query("UPDATE shop_orders SET stage='cancelled' WHERE id=$1", [b.id]); await age(b.id, 24 * 15);
  const asked = completes; await shop.recheckClosed(); assert.equal(completes, asked);
});

test('a held order that Medusa has refunded cannot continue and becomes refunded', async () => {
  const o = await ordered(pickup); await age(o.id, 25); await shop.pollMedusa();
  paidCarts.add(o.cart); await shop.recheckClosed();
  Object.assign(placed.get(`order_${o.cart}`), { status: 'canceled', payment_status: 'refunded', payment_collections: [{ captured_amount: 100, refunded_amount: 100 }] });
  await assert.rejects(shop.act(staff, o.id, { action: 'resume' }, true), /cancelled or refunded/);
  const done = await row(o.id);
  assert.equal(done.stage, 'refunded'); assert.equal(Number(done.refund_amount), 100);
});

test('the last day to collect is told once and follows the shop (M-184)', async () => {
  const p = await paid(pickup);
  Object.assign(p.medusa, { fulfillment_status: 'fulfilled', fulfillments: [{ metadata: { cetech_collect_by: '2027-01-31' } }] }); await again();
  assert.equal(await shop.readBackMedusa(), 1);
  assert.equal((await shop.order(p.buyer, p.id)).collectBy, '2027-01-31');
  const told = async () => (await sql.query("SELECT body FROM notifications WHERE event_key=$1", [`shop:ready:${p.id}`])).rows as any[];
  assert.match((await told())[0].body, /keeps it until 31 January 2027\.$/);
  await again(); assert.equal(await shop.readBackMedusa(), 0);
  p.medusa.fulfillments[0].metadata.cetech_collect_by = '2027-02-05'; await again();
  assert.equal(await shop.readBackMedusa(), 1);
  assert.equal((await shop.order(p.buyer, p.id)).collectBy, '2027-02-05'); assert.equal((await told()).length, 1);
  p.medusa.fulfillment_status = 'delivered'; await again(); await shop.readBackMedusa();
});

test('dispatch, delivery, packing and collection are read back; the member is told once', async () => {
  const d = await paid(delivery); const p = await paid(pickup);
  assert.equal(await shop.readBackMedusa(), 0);
  d.medusa.fulfillment_status = 'partially_shipped'; p.medusa.fulfillment_status = 'partially_fulfilled'; await again();
  assert.equal(await shop.readBackMedusa(), 0, 'part of an order is not the order');
  d.medusa.fulfillment_status = 'shipped'; p.medusa.fulfillment_status = 'fulfilled'; await again();
  assert.equal(await shop.readBackMedusa(), 2);
  assert.equal((await row(d.id)).stage, 'dispatched');
  assert.equal((await row(p.id)).stage, 'pickup'); assert.ok((await row(p.id)).ready_at);
  d.medusa.fulfillment_status = 'delivered'; p.medusa.fulfillment_status = 'delivered'; await again();
  assert.equal(await shop.readBackMedusa(), 2);
  assert.ok((await row(d.id)).delivered_at); assert.equal((await row(p.id)).stage, 'collected');
  await again(); assert.equal(await shop.readBackMedusa(), 0);
  assert.deepEqual((await notices(d.buyer)).sort(), ['Order # is on its way', 'Payment received for order #']);
  assert.deepEqual((await notices(p.buyer)).sort(), ['Order # is ready to collect', 'Payment received for order #']);
});

test('staff can say a pickup order is ready; only once, only staff, and never for a delivery', async () => {
  const p = await paid(pickup); const d = await paid(delivery);
  await assert.rejects(shop.act(p.buyer, p.id, { action: 'ready' }), /Staff say/);
  assert.ok((await shop.act(staff, p.id, { action: 'ready' }, true)).readyAt);
  await assert.rejects(shop.act(staff, p.id, { action: 'ready' }, true), /already marked ready/);
  await assert.rejects(shop.act(staff, d.id, { action: 'ready' }, true), /pickup orders/);
  assert.equal((await shop.act(staff, p.id, { action: 'collected' }, true)).stage, 'collected');
});

test('refunds are read back and the commission goes back in step, never more than was charged', async () => {
  const terms = { ownerAccountId: owner.accountId, monthlyFeeMinor: 0, saleRate: { kind: 'percent', value: 1000 }, outModel: 'none', clickRate: { kind: 'fixed', value: 0 }, trackedRate: { kind: 'fixed', value: 0 } };
  await shop.saveStoreTerms(staff, 'cetech', terms);
  await walletCredit(sql as any, { accountId: owner.accountId, kind: 'top_up', amountMinor: 5000, currency: 'GHS', referenceType: 'test', referenceId: randomUUID(), simulated: false, note: 'test' } as any);
  const balance = async () => (await walletBalance(sql as any, owner.accountId)).balanceMinor;
  const o = await paid(delivery);
  assert.equal(await balance(), 4000, '10% of GHS 100');
  Object.assign(o.medusa, { payment_status: 'partially_refunded', payment_collections: [{ captured_amount: 130, refunded_amount: 40 }] }); await again();
  assert.equal(await shop.readBackMedusa(), 1);
  let now = await row(o.id);
  assert.deepEqual([now.stage, Number(now.refunded_total)], ['ready-to-dispatch', 40]);
  assert.equal(await balance(), 4400);
  await again(); assert.equal(await shop.readBackMedusa(), 0); assert.equal(await balance(), 4400);
  Object.assign(o.medusa, { payment_status: 'refunded', payment_collections: [{ captured_amount: 130, refunded_amount: 130 }] }); await again();
  assert.equal(await shop.readBackMedusa(), 1);
  now = await row(o.id);
  assert.deepEqual([now.stage, Number(now.refund_amount)], ['refunded', 130]);
  assert.equal(await balance(), 5000);
  assert.equal(await shop.storeBilling.returnSaleCommission('cetech', o.id, 10000, 13000), 0);
  assert.deepEqual((await notices(o.buyer)).sort(), ['Order # refunded', 'Part of order # was refunded', 'Payment received for order #']);
  // Each refund keeps its own amount and day.
  assert.deepEqual((await sql.query('SELECT amount::float8 AS a,total_after::float8 AS t FROM shop_order_refunds WHERE order_id=$1 ORDER BY total_after', [o.id])).rows, [{ a: 40, t: 40 }, { a: 90, t: 130 }]);
  // A commission the wallet never covered is reduced, then waived, and no money appears.
  const id = randomUUID();
  await sql.query("INSERT INTO shop_store_charges(id,store_key,kind,reference,base_minor,amount_minor,currency,status,account_id) VALUES($1,'cetech','sale_commission',$2,10000,1000,'GHS','owed',$3)", [randomUUID(), `order:${id}`, owner.accountId]);
  assert.equal(await shop.storeBilling.returnSaleCommission('cetech', id, 10000, 2500), 250);
  assert.equal(await shop.storeBilling.returnSaleCommission('cetech', id, 10000, 10000), 750);
  const owed = (await sql.query("SELECT status,amount_minor::int AS a FROM shop_store_charges WHERE kind='sale_commission' AND reference=$1", [`order:${id}`])).rows[0];
  assert.deepEqual(owed, { status: 'waived', a: 0 });
  assert.equal(await balance(), 5000);
});

test('an order that arrived and was refunded afterwards keeps the day it arrived (M-146)', async () => {
  const paidBack = { payment_status: 'refunded', payment_collections: [{ captured_amount: 130, refunded_amount: 130 }] };
  // Collected first, then refunded; and delivered and refunded between two looks.
  const p = await paid(pickup); const d = await paid(delivery); const never = await paid(delivery);
  p.medusa.fulfillment_status = 'delivered'; await again(); await shop.readBackMedusa();
  assert.ok((await row(p.id)).delivered_at);
  Object.assign(p.medusa, { payment_status: 'refunded', payment_collections: [{ captured_amount: 100, refunded_amount: 100 }] });
  Object.assign(d.medusa, { fulfillment_status: 'delivered', ...paidBack }); Object.assign(never.medusa, paidBack);
  await again(); await shop.readBackMedusa();
  for (const o of [p, d]) { const now = await row(o.id); assert.equal(now.stage, 'refunded'); assert.ok(now.delivered_at); }
  // Part of the money back on a delivery that arrived: the next look still moves the order on.
  const part = await paid(delivery);
  Object.assign(part.medusa, { fulfillment_status: 'delivered', payment_status: 'partially_refunded', payment_collections: [{ captured_amount: 130, refunded_amount: 20 }] });
  await again(); await shop.readBackMedusa(); await again(); await shop.readBackMedusa();
  const kept = await row(part.id); assert.equal(kept.stage, 'dispatched'); assert.ok(kept.delivered_at); assert.equal(Number(kept.refunded_total), 20);
  const lost = await row(never.id); assert.deepEqual([lost.stage, lost.delivered_at], ['refunded', null]);
});

test('an order the shop cancels waits for its refund and is not dispatched', async () => {
  const o = await paid(delivery);
  Object.assign(o.medusa, { status: 'canceled' }); await again();
  await shop.readBackMedusa();
  const held = await row(o.id);
  assert.deepEqual([held.stage, Number(held.refund_amount), Number(held.refunded_total)], ['refund-pending', 130, 0]);
  await assert.rejects(shop.act(staff, o.id, { action: 'dispatch' }, true), /waits for both payments/);
  await again(); assert.equal(await shop.readBackMedusa(), 0);
  Object.assign(o.medusa, { payment_status: 'refunded', payment_collections: [{ captured_amount: 130, refunded_amount: 130 }] }); await again();
  await shop.readBackMedusa(); assert.equal((await row(o.id)).stage, 'refunded');
});

test('an order cancelled with part of its money back stops being dispatchable at once', async () => {
  const o = await paid(delivery);
  Object.assign(o.medusa, { status: 'canceled', payment_status: 'partially_refunded', payment_collections: [{ captured_amount: 130, refunded_amount: 40 }] }); await again();
  await shop.readBackMedusa();
  const held = await row(o.id);
  assert.deepEqual([held.stage, Number(held.refunded_total), Number(held.refund_amount)], ['refund-pending', 40, 90]);
  assert.ok((await notices(o.buyer)).includes('Order # cancelled'));
  Object.assign(o.medusa, { payment_collections: [{ captured_amount: 130, refunded_amount: 80 }] }); await again();
  await shop.readBackMedusa(); assert.equal(Number((await row(o.id)).refund_amount), 50, 'what is still due');
  await assert.rejects(shop.act(staff, o.id, { action: 'dispatch' }, true), /waits for both payments/);
  Object.assign(o.medusa, { payment_status: 'refunded', payment_collections: [{ captured_amount: 130, refunded_amount: 130 }] }); await again();
  await shop.readBackMedusa(); const done = await row(o.id);
  assert.deepEqual([done.stage, Number(done.refunded_total), Number(done.refund_amount)], ['refunded', 130, 130]);
});

test('a closed order Medusa always fails on does not hide a late payment behind it', async () => {
  const bad = await ordered(pickup); const good = await ordered(pickup);
  for (const o of [bad, good]) await sql.query("UPDATE shop_orders SET stage='cancelled' WHERE id=$1", [o.id]);
  broken.add(bad.cart); paidCarts.add(good.cart);
  assert.equal(await shop.recheckClosed(), 1);
  assert.equal((await row(good.id)).stage, 'needs-review'); assert.equal((await row(bad.id)).stage, 'cancelled');
});

test('M-158: an order whose payment page was left is simply not paid, never a refusal for staff', async () => {
  const o = await ordered(pickup); leftUnpaid.add(o.cart);
  assert.equal(await shop.completeMedusa(o.id), 'waiting');
  await sql.query("UPDATE shop_orders SET stage='cancelled' WHERE id=$1", [o.id]);
  await shop.recheckClosed();
  const after = await row(o.id);
  assert.deepEqual([after.stage, after.payment_refusal], ['cancelled', null]); assert.ok(after.backend_checked_at, 'it was asked about');
  leftUnpaid.delete(o.cart); paidCarts.add(o.cart); await again(); await shop.recheckClosed();
  assert.equal((await row(o.id)).stage, 'needs-review', 'a payment that comes late is still found');
});

test('a closed order Medusa refuses to place is put in front of staff, and the member keeps an honest message', async () => {
  const o = await ordered(pickup); await sql.query("UPDATE shop_orders SET stage='cancelled' WHERE id=$1", [o.id]);
  soldOut.add(o.cart); await shop.recheckClosed();
  const seen = (await shop.adminView(staff)).orders.find((x: any) => x.id === o.id);
  assert.match(seen.paymentRefusal, /inventory/); assert.equal(seen.checkingPayment, true);
  const member = await shop.order(o.buyer, o.id);
  assert.equal('paymentRefusal' in member, false); assert.equal(member.checkingPayment, true);
  // A busy answer says nothing, so the staff alert stays.
  busy = true; await again(); await shop.recheckClosed(); busy = false;
  assert.match((await row(o.id)).payment_refusal, /inventory/);
  await age(o.id, 24 * 15); assert.equal((await shop.order(o.buyer, o.id)).checkingPayment, false);
});

test('M-224: a refusal staff should look at stays until somebody has asked about the payment', async () => {
  const o = await ordered(pickup); await sql.query("UPDATE shop_orders SET stage='cancelled' WHERE id=$1", [o.id]);
  soldOut.add(o.cart); await shop.recheckClosed(); assert.match((await row(o.id)).payment_refusal, /inventory/);
  soldOut.delete(o.cart); declined.set(o.cart, 'Payment sessions are required to complete cart'); await again(); await shop.recheckClosed();
  assert.match((await row(o.id)).payment_refusal, /inventory/);
  declined.delete(o.cart); paidCarts.add(o.cart); await again(); await shop.recheckClosed();
  assert.equal((await row(o.id)).stage, 'needs-review', 'a late payment is still found');
});

test('M-187: sold out while the member was paying: nobody is asked to pay again, and staff see it at once', async () => {
  const o = await ordered(pickup); soldOut.add(o.cart);
  const seen = async () => { const member = await shop.order(o.buyer, o.id); const admin = await shop.adminOrder(staff, o.id); return [member.stage, member.checkingPayment, admin.order.task]; };
  assert.deepEqual(await seen(), ['awaiting-payment', false, null]);
  assert.equal(await shop.completeMedusa(o.id), 'waiting'); assert.deepEqual(await seen(), ['awaiting-payment', true, 'person']);
  await shop.completeMedusa(o.id);
  assert.equal((await sql.query('SELECT 1 FROM notifications WHERE event_key=$1', ['shop:refused:' + o.id])).rows.length, 1, 'told once');
  busy = true; await shop.completeMedusa(o.id); busy = false; assert.deepEqual(await seen(), ['awaiting-payment', true, 'person'], 'a busy answer says nothing');
  // Back in stock but not paid: an order like any other, which goes on once it is paid.
  soldOut.delete(o.cart); leftUnpaid.add(o.cart); await shop.completeMedusa(o.id); assert.deepEqual(await seen(), ['awaiting-payment', false, null]);
  leftUnpaid.delete(o.cart); paidCarts.add(o.cart); assert.equal(await shop.completeMedusa(o.id), 'paid'); assert.deepEqual(await seen(), ['pickup', false, 'prepare']);
  // Back in stock and paid: staff may have refunded it already, so a person decides.
  const back = await ordered(pickup); soldOut.add(back.cart); await shop.completeMedusa(back.id);
  soldOut.delete(back.cart); paidCarts.add(back.cart); assert.equal(await shop.completeMedusa(back.id), 'needs_review');
  const held = await row(back.id); assert.deepEqual([held.stage, held.payment_refusal], ['needs-review', null]); assert.match(held.note, /don’t pay again/);

  const late = await ordered(pickup); soldOut.add(late.cart); await age(late.id, 25); await sql.query("UPDATE shop_orders SET updated_at=now()-interval '2 minutes' WHERE id=$1", [late.id]);
  await shop.pollMedusa(); const closed = await row(late.id);
  assert.equal(closed.stage, 'cancelled'); assert.match(closed.note, /refund you in full/); assert.equal((await shop.adminOrder(staff, late.id)).order.task, 'person');
});

test('M-187: goods held for a moment by another payment are not sold out', async () => {
  const o = await ordered(pickup); soldOut.add(o.cart); leftUnpaid.add(o.cart); shop.soldOutPauseMs = 300;
  setTimeout(() => soldOut.delete(o.cart), 30);
  await shop.completeMedusa(o.id); shop.soldOutPauseMs = 5;
  assert.equal((await row(o.id)).payment_refusal, null);
  assert.equal((await sql.query('SELECT 1 FROM notifications WHERE event_key=$1', ['shop:refused:' + o.id])).rows.length, 0);
});

test('M-187: a declined card or a fault at Medusa is never called sold out', async () => {
  const o = await ordered(pickup); leftUnpaid.add(o.cart); await shop.completeMedusa(o.id);
  for (const message of ['Payment sessions are required to complete cart', 'A valid publishable key is required to proceed with the request']) {
    declined.set(o.cart, message); assert.equal(await shop.completeMedusa(o.id), 'waiting');
    const member = await shop.order(o.buyer, o.id);
    assert.deepEqual([member.checkingPayment, Boolean(member.goodsPaymentUrl), (await shop.adminOrder(staff, o.id)).order.task], [false, true, null], message);
  }
  assert.equal((await sql.query('SELECT 1 FROM notifications WHERE event_key=$1', ['shop:refused:' + o.id])).rows.length, 0);
});

test('M-187: an offer that ends while paying starts is said in words, and the bag comes back', async () => {
  offerEnded = true;
  await assert.rejects(ordered(pickup), (error: any) => error.status === 409 && /offer in your bag has just changed or ended/.test(error.message));
  offerEnded = false;
  const last = (await sql.query('SELECT account_id,stage,note FROM shop_orders ORDER BY created_at DESC LIMIT 1')).rows[0] as any;
  assert.deepEqual([last.stage, last.note], ['cancelled', 'An offer changed or ended.']);
  assert.equal((await sql.query('SELECT 1 FROM shop_bag_items WHERE account_id=$1', [last.account_id])).rows.length, 1);
});

test('CM-052: what Medusa refuses before a payment starts is said in words, and the bag comes back', async () => {
  const cases: [Record<string, string>, number, RegExp][] = [
    [{ code: 'total_changed', message: 'The price of an item in this basket has changed. Read the basket again.' }, 409, /^The price of an item in your bag has just changed\. Nothing was charged/],
    [{ code: 'no_price', message: '"Paint brush" has no price any more. Take it out of the basket to go on.' }, 409, /^"Paint brush" has no price any more\. .*Nothing was charged and your items are back in your bag\.$/],
    [{ code: 'no_delivery', message: 'This basket has no delivery choice.' }, 409, /^The delivery choices changed\. Nothing was charged/],
    [{ message: 'Please order at least 5 of "Paint brush"' }, 409, /^Please order at least 5 of "Paint brush"\. Nothing was charged/],
    [{ code: 'insufficient_inventory', message: 'Some variant does not have the required inventory' }, 409, /^Something in your bag has just sold out/],
    [{ message: 'Session payses_01HX is closed.' }, 503, /^(?!.*payses_)/],
    [{ message: 'Payment provider is not enabled' }, 503, /^(?!.*provider)/],
  ];
  try {
    for (const [answer, status, words] of cases) {
      refusal = answer;
      await assert.rejects(ordered(pickup), (error: any) => { assert.equal(error.status, status, answer.message); assert.match(error.message, words); return true; });
      const last = (await sql.query('SELECT account_id,stage,goods_payment_url FROM shop_orders ORDER BY created_at DESC LIMIT 1')).rows[0] as any;
      assert.deepEqual([last.stage, last.goods_payment_url], ['cancelled', null]);
      assert.equal((await sql.query('SELECT 1 FROM shop_bag_items WHERE account_id=$1', [last.account_id])).rows.length, 1);
    }
  } finally { refusal = null; }
});

test('an order that finishes after its account was deleted loses its address and phone', async () => {
  const o = await paid(delivery);
  await sql.query('INSERT INTO account_deletions(id,account_id,requested_by,requested_at,due_at,completed_at) VALUES($1,$2,$3,now()-interval \'30 days\',now(),now())', [randomUUID(), o.buyer.accountId, o.buyer.identityId]);
  await shop.clearDeletedContacts(); assert.equal((await row(o.id)).contact_phone, '+233241234567', 'still needed');
  o.medusa.fulfillment_status = 'delivered'; await again(); await shop.readBackMedusa(); await shop.clearDeletedContacts();
  const done = await row(o.id);
  assert.deepEqual([done.stage, done.area, done.contact_phone, done.delivery_address], ['dispatched', '', null, null]);
});

test('when Medusa is down nothing changes; an unknown order blocks no other', async () => {
  const a = await paid(delivery); const b = await paid(delivery);
  placed.delete(`order_${a.cart}`); b.medusa.fulfillment_status = 'shipped';
  down = true; assert.equal(await shop.readBackMedusa(), 0); assert.equal((await row(b.id)).stage, 'ready-to-dispatch');
  down = false; await again(); await shop.readBackMedusa();
  assert.equal((await row(a.id)).stage, 'ready-to-dispatch'); assert.equal((await row(b.id)).stage, 'dispatched');
});

test('Medusa statuses are read cautiously', () => {
  assert.equal(medusaOrderState({ id: 'x' }).paid, false);
  assert.equal(medusaOrderState({ id: 'x', payment_status: 'captured', fulfillment_status: 'partially_fulfilled' }).fulfilment, 'none');
  assert.equal(medusaOrderState({ id: 'x', fulfillment_status: 'partially_delivered' }).fulfilment, 'none');
  assert.equal(medusaOrderState({ id: 'x', payment_status: 'partially_refunded', payment_collections: [{ captured_amount: 10, refunded_amount: 2.5 }] }).refunded, false);
});

// ---------- M-224: cancelling, closing after a day, notices with a number, one email ----------

const bagOf = async (who: any) => (await sql.query('SELECT product_id,quantity FROM shop_bag_items WHERE account_id=$1', [who.accountId])).rows;
const cancel = (o: any) => shop.act(o.buyer, o.id, { action: 'cancel' });

test('M-224: no commission from here on, so the store stays listed', async () => {
  const none = { kind: 'percent', value: 0 };
  await shop.saveStoreTerms(staff, 'cetech', { ownerAccountId: owner.accountId, monthlyFeeMinor: 0, saleRate: none, outModel: 'none', clickRate: { kind: 'fixed', value: 0 }, trackedRate: { kind: 'fixed', value: 0 } });
  await walletCredit(sql as any, { accountId: owner.accountId, kind: 'top_up', amountMinor: 50000, currency: 'GHS', referenceType: 'test', referenceId: randomUUID(), simulated: false, note: 'test' } as any);
});

test('M-224: an unpaid order is cancelled by its member, once, and its items come back once', async () => {
  const o = await ordered(pickup); leftUnpaid.add(o.cart);
  assert.equal((await shop.order(o.buyer, o.id)).canCancel, true);
  assert.deepEqual(await bagOf(o.buyer), []);
  const [first, second] = await Promise.all([cancel(o), cancel(o)]);
  assert.deepEqual([first.stage, second.stage, first.canCancel, first.goodsPaymentUrl], ['cancelled', 'cancelled', false, null]);
  assert.deepEqual(await bagOf(o.buyer), [{ product_id: ITEM, quantity: 1 }]);
  await shop.setQuantity(o.buyer, ITEM, { quantity: 3 });
  assert.equal((await cancel(o)).stage, 'cancelled');
  assert.deepEqual(await bagOf(o.buyer), [{ product_id: ITEM, quantity: 3 }], 'a later press changes nothing');
  assert.deepEqual(await notices(o.buyer), [], 'they did it themselves');
  assert.equal((await sql.query("SELECT 1 FROM audit_events WHERE action='shop.order_stage' AND actor_id=$1 AND metadata->>'order'=$2", [o.buyer.identityId, o.id])).rows.length, 1);
});

test('staff still see what happened to an order after its buyer handed their old profile to an organisation (M-241)', async () => {
  const o = await ordered(pickup); leftUnpaid.add(o.cart); await cancel(o);
  const before = (await shop.adminOrder(staff, o.id)).history;
  assert.equal(before.length, 1);
  const moved = randomUUID();
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','Ama Mensah','Free')", [moved]);
  await sql.query('UPDATE shop_orders SET account_id=$2 WHERE id=$1', [o.id, moved]);
  await sql.query("INSERT INTO audit_events(id,account_id,action,resource_id,metadata) VALUES($1,$2,'account.fresh_start_after_move',$3,$4::jsonb)", [randomUUID(), moved, moved, JSON.stringify({ previous: [o.buyer.accountId] })]);
  assert.deepEqual((await shop.adminOrder(staff, o.id)).history, before);
});

test('M-224: a declined card can be cancelled too', async () => {
  const o = await ordered(pickup); declined.set(o.cart, 'Payment sessions are required to complete cart');
  assert.equal((await cancel(o)).stage, 'cancelled'); assert.equal((await bagOf(o.buyer)).length, 1);
  await shop.recheckClosed(); assert.equal((await row(o.id)).payment_refusal, null, 'nothing for staff to look at');
});

test('M-224: a payment still on its way is not called unpaid', async () => {
  const o = await ordered(pickup); underWay.add(o.cart);
  await assert.rejects(cancel(o), /couldn’t check/); await age(o.id, 25); await shop.pollMedusa();
  assert.equal((await row(o.id)).stage, 'awaiting-payment'); assert.deepEqual(await bagOf(o.buyer), []);
});

test('M-224: an order cut off before its payment page gives its items back after a day', async () => {
  const o = await ordered(pickup); declined.set(o.cart, 'Payment collection has not been initiated'); await sql.query('UPDATE shop_orders SET goods_payment_url=NULL WHERE id=$1', [o.id]);
  await age(o.id, 25); await shop.pollMedusa();
  assert.equal((await row(o.id)).stage, 'cancelled'); assert.equal((await bagOf(o.buyer)).length, 1);
});

test('M-224: an order paid in the meantime is not cancelled', async () => {
  const o = await ordered(pickup); paidCarts.add(o.cart);
  assert.equal((await cancel(o)).stage, 'pickup'); assert.deepEqual(await bagOf(o.buyer), []);
  assert.equal((await cancel(o)).stage, 'pickup');
});

test('M-224: a payment that lands after cancelling goes to staff and is never lost', async () => {
  const o = await ordered(pickup); leftUnpaid.add(o.cart); await cancel(o);
  assert.equal((await shop.order(o.buyer, o.id)).checkingPayment, true);
  leftUnpaid.delete(o.cart); paidCarts.add(o.cart);
  assert.equal(await shop.recheckClosed(), 1); assert.equal((await row(o.id)).stage, 'needs-review');
});

test('M-224: nothing changes while nobody knows whether money arrived', async () => {
  const o = await ordered(pickup); leftUnpaid.add(o.cart); await shop.completeMedusa(o.id);
  down = true; await assert.rejects(cancel(o), /couldn’t check/); down = false;
  declined.set(o.cart, 'A valid publishable key is required to proceed with the request');
  await assert.rejects(cancel(o), /couldn’t check/); declined.delete(o.cart);
  soldOut.add(o.cart); busy = true; await assert.rejects(cancel(o), /couldn’t check/);
  busy = false; await assert.rejects(cancel(o), /whether you already paid/);
  assert.equal((await shop.order(o.buyer, o.id)).canCancel, false);
  assert.equal((await row(o.id)).stage, 'awaiting-payment'); assert.deepEqual(await bagOf(o.buyer), []);
  // Back in stock and plainly unpaid: now it can.
  soldOut.delete(o.cart); assert.equal((await cancel(o)).stage, 'cancelled');
});

test('M-224: only the member who ordered can cancel, and staff have no such step', async () => {
  const o = await ordered(pickup); leftUnpaid.add(o.cart);
  await assert.rejects(shop.act(await person(actor('Somebody')), o.id, { action: 'cancel' }), /not found/i);
  await assert.rejects(shop.act(staff, o.id, { action: 'cancel' }, true));
  assert.equal((await row(o.id)).stage, 'awaiting-payment');
});

test('M-224: an order nobody paid for a day closes, says so, and gives the items back once', async () => {
  const o = await ordered(pickup); leftUnpaid.add(o.cart); await age(o.id, 25);
  await shop.pollMedusa(); await shop.pollMedusa();
  assert.deepEqual([(await row(o.id)).stage, (await row(o.id)).note], ['cancelled', 'No payment arrived within a day. The items are back in the bag.']);
  assert.equal((await shop.order(o.buyer, o.id)).closedBecause, 'unpaid');
  // The release before wrote this note and gave nothing back, so nothing is claimed about the bag.
  await sql.query("UPDATE shop_orders SET note='Not paid within a day.' WHERE id=$1", [o.id]); assert.equal((await shop.order(o.buyer, o.id)).closedBecause, null);
  assert.deepEqual(await bagOf(o.buyer), [{ product_id: ITEM, quantity: 1 }]); assert.deepEqual(await notices(o.buyer), ['Order # closed']);
  // The member may have paid: the order closes without promising the items back.
  const s = await ordered(pickup); soldOut.add(s.cart); await shop.completeMedusa(s.id); await age(s.id, 25); await shop.pollMedusa();
  assert.equal((await row(s.id)).stage, 'cancelled'); assert.deepEqual(await bagOf(s.buyer), []);
  // Medusa does not say: asked for a second day first.
  const f = await ordered(pickup); declined.set(f.cart, 'A valid publishable key is required to proceed with the request'); await age(f.id, 25); await shop.pollMedusa();
  assert.equal((await row(f.id)).stage, 'awaiting-payment');
  await age(f.id, 49); await shop.pollMedusa(); assert.equal((await row(f.id)).stage, 'cancelled'); assert.deepEqual(await bagOf(f.buyer), []);
});

test('M-224: one notice that names the order, and one email, however often it is reported paid', async () => {
  await sql.query('UPDATE shop_order_emails SET sent_at=now()');
  const mails: any[] = []; const options = { send: async (m: any) => { mails.push(m); }, origin: 'https://staging.example.test' };
  const o = await ordered(delivery); leftUnpaid.add(o.cart); await shop.completeMedusa(o.id);
  assert.equal(await sendDueOrderEmails(sql as any, options), 0, 'nothing before the payment');
  leftUnpaid.delete(o.cart); paidCarts.add(o.cart);
  await Promise.all([shop.completeMedusa(o.id), shop.completeMedusa(o.id)]); await shop.completeMedusa(o.id);
  const number = (await row(o.id)).medusa_display_id;
  assert.deepEqual((await sql.query('SELECT title FROM notifications WHERE account_id=$1', [o.buyer.accountId])).rows, [{ title: `Payment received for order ${number}` }]);
  assert.equal(await sendDueOrderEmails(sql as any, { ...options, send: null }), 0);
  assert.equal(await sendDueOrderEmails(sql as any, { ...options, send: async () => { throw new Error('mail is down'); } }), 0);
  assert.equal(await sendDueOrderEmails(sql as any, options), 0, 'tried again later, not at once');
  await sql.query('UPDATE shop_order_emails SET due_at=now() WHERE order_id=$1', [o.id]);
  assert.equal(await sendDueOrderEmails(sql as any, options), 1); assert.equal(await sendDueOrderEmails(sql as any, options), 0);
  assert.equal(mails.length, 1); assert.equal(mails[0].to, `${o.buyer.accountId}@example.test`); assert.equal(mails[0].subject, `Payment received for order ${number}`);
  for (const part of [mails[0].text, mails[0].html]) for (const word of ['1 × Lace glue', 'GHS 100.00', 'GHS 30.00', 'GHS 130.00', '12 Palm Street', `/shop/orders/?order=${o.id}`]) assert.ok(part.includes(word), word);
});

test('M-224: staff continuing a late payment sends the email; an old payment does not', async () => {
  await sql.query('UPDATE shop_order_emails SET sent_at=now()');
  const send = async () => {}; const options = { send, origin: 'https://staging.example.test' };
  const o = await ordered(pickup); await age(o.id, 25); leftUnpaid.add(o.cart); await shop.pollMedusa(); leftUnpaid.delete(o.cart); paidCarts.add(o.cart); await shop.recheckClosed();
  assert.equal(await sendDueOrderEmails(sql as any, options), 0);
  await shop.act(staff, o.id, { action: 'resume' }, true); assert.equal(await sendDueOrderEmails(sql as any, options), 1);
  const old = await paid(pickup); await sql.query("UPDATE shop_orders SET goods_paid_at=now()-interval '3 days' WHERE id=$1", [old.id]);
  assert.equal(await sendDueOrderEmails(sql as any, options), 0);
});

test('M-224: what a product is called cannot put markup in the email', () => {
  const mail = orderPaidMail('https://m.example.test', { id: 'x', number: '7', method: 'pickup', area: 'Desk', optionName: null, address: null, lines: [{ title: '<b>Glue</b>', quantity: 1, unitPrice: 5 }], goods: 5, delivery: 0, currency: 'GHS' });
  assert.ok(!mail.html.includes('<b>Glue')); assert.match(mail.text, /don’t travel yet/);
});

test('M-224: the code insufficient_inventory counts as sold out, whatever the words are', () => {
  assert.equal(goodsGone('Something new', 'insufficient_inventory'), true); assert.equal(goodsGone('Something new'), false);
});
