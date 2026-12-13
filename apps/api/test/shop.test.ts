import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHmac, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { ShopService } from '../dist/shop/shop.service.js';
import { DEFAULT_SHOP_SETTINGS } from '../dist/shop/shop-settings.js';

// M-057: the v10 shop on WooCommerce; M-056: simulated payments on staging only.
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
const admin = actor('Shop admin');
const esi = actor('Esi Boateng');
const yaw = actor('Yaw Darko');
const SECRET = 'shop-webhook-secret';

const orders = new Map<number, any>();
let nextOrder = 500;
const wooProducts = [
  { id: 11, name: 'Satin bonnet', status: 'publish', type: 'simple', price: '45.00', purchasable: true, stock_status: 'instock', manage_stock: true, stock_quantity: 3, short_description: '<p>Soft &amp; wide.</p>', images: [{ src: 'https://shop.example.test/bonnet.webp' }], categories: [{ id: 1, name: 'Accessories', slug: 'accessories' }], tags: [] },
  { id: 12, name: 'Draft item', status: 'draft', type: 'simple', price: '10.00' },
  { id: 13, name: 'Steamer', status: 'publish', type: 'simple', price: '300.00', stock_status: 'instock', manage_stock: false, categories: [{ id: 2, name: 'Styling tools', slug: 'tools' }], tags: [{ name: 'No pickup', slug: 'no-pickup' }] },
];
const fetcher = async (url: string, init: any) => {
  const path = new URL(url).pathname.replace('/wp-json/wc/v3', '');
  if (init.method === 'GET' && path === '/products') return Response.json(wooProducts);
  if (init.method === 'POST' && path === '/orders') {
    const body = JSON.parse(init.body);
    const total = body.line_items ? body.line_items.reduce((sum: number, line: any) => sum + Number(wooProducts.find((p) => p.id === line.product_id)!.price) * line.quantity, 0) : Number(body.fee_lines[0].total);
    const order = { id: nextOrder++, status: 'pending', currency: 'GHS', total: total.toFixed(2), order_key: 'wc_order_x' + nextOrder, meta_data: body.meta_data, line_items: body.line_items };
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
const billing = new BillingService(database as any, { env: wooEnv, fetcher: fetcher as any });
const shop = new ShopService(database as any, billing, { env: wooEnv, fetcher: fetcher as any });
const sim = new ShopService(database as any, null, { env: { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test' } });
const prod = new ShopService(database as any, null, { env: { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://www.matlao.com' } });
async function deliver(orderId: number) {
  const body = JSON.stringify({ id: orderId });
  return billing.webhook(Buffer.from(body), { 'x-wc-webhook-signature': createHmac('sha256', SECRET).update(body).digest('base64'), 'x-wc-webhook-delivery-id': randomUUID() });
}

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0010_account_profiles.sql', '0015_moderation.sql', '0017_managed_accounts.sql', '0035_plans_billing.sql', '0036_shop.sql', '0043_write_limits.sql', '0050_offering_price_duration.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  // Checkout write limits (M-065) are tested in write-limits.test.ts.
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const [index, account] of [admin, esi, yaw].entries()) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, `shop${index}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
});

test('staging shows v10 sample products and simulates payment; production does neither', async () => {
  const live: any = await prod.catalog();
  assert.equal(live.products.length, 0);
  assert.equal(live.payments.simulated, false);
  const catalog: any = await sim.catalog();
  assert.equal(catalog.source, 'sample');
  assert.equal(catalog.products.length, 7, "v10's six samples and the M-077 sample variable product");
  assert.equal(catalog.settings.externalProducts.length, 2);
  await sim.setQuantity(esi, 'sample-comb', { quantity: 2 });
  await assert.rejects(sim.setQuantity(esi, 'sample-pick', { quantity: 6 }), /Only 5 left/);
  await assert.rejects(prod.checkout(esi, { method: 'pickup', market: 'GH', accept: true }), /not switched on/);
  await assert.rejects(sim.checkout(esi, { method: 'pickup', market: 'GH' }), /Confirm/);
  await assert.rejects(sim.checkout(esi, { method: 'pickup', market: 'NG', accept: true }), /unavailable in your shopping country/);
  const order: any = await sim.checkout(esi, { method: 'pickup', market: 'GH', accept: true });
  assert.equal(order.stage, 'pickup');
  assert.equal(order.goods, 76);
  assert.equal(order.simulated, true);
  assert.equal(((await sim.bag(esi)) as any).lines.length, 0);
});

test('delivery follows v10: quote, accept and pay, or decline for a full refund; dispatch waits for both payments', async () => {
  await sim.setQuantity(esi, 'sample-wrap', { quantity: 1 });
  let order: any = await sim.checkout(esi, { method: 'delivery', market: 'GH', country: 'GH', area: 'Osu', accept: true });
  assert.equal(order.stage, 'awaiting-quote');
  await assert.rejects(sim.act(esi, order.id, { action: 'pay-delivery' }), /another stage/);
  order = await sim.act(esi, order.id, { action: 'issue-quote' });
  assert.equal(order.quote, 18);
  order = await sim.act(esi, order.id, { action: 'accept-quote' });
  await assert.rejects(sim.act(esi, order.id, { action: 'dispatch' }), /Staff dispatch/);
  order = await sim.act(esi, order.id, { action: 'pay-delivery' });
  assert.equal(order.stage, 'ready-to-dispatch');
  order = await sim.act(admin, order.id, { action: 'dispatch' }, true);
  assert.equal(order.stage, 'dispatched');
  await assert.rejects(sim.act(yaw, order.id, { action: 'issue-quote' }), /not found/);

  await sim.setQuantity(esi, 'sample-brush', { quantity: 1 });
  let second: any = await sim.checkout(esi, { method: 'delivery', market: 'GH', country: 'GH', area: 'Tema', accept: true });
  second = await sim.act(esi, second.id, { action: 'issue-quote' });
  assert.equal(second.quote, 30);
  second = await sim.act(esi, second.id, { action: 'decline-quote' });
  assert.equal(second.stage, 'refund-pending');
  assert.equal(second.refund, 24);
  second = await sim.act(esi, second.id, { action: 'confirm-refund' });
  assert.equal(second.stage, 'refunded');
});

test('with WooCommerce the shelf, prices and orders come from WooCommerce and the signed webhook moves the order', async () => {
  const catalog: any = await shop.catalog();
  assert.equal(catalog.source, 'woocommerce');
  assert.deepEqual(catalog.products.map((p: any) => p.id), ['woo-11', 'woo-13']);
  assert.equal(catalog.products[0].description, 'Soft & wide.');
  assert.equal(catalog.products[1].pickup, false);
  await shop.setQuantity(yaw, 'woo-11', { quantity: 2 });
  await shop.setQuantity(yaw, 'woo-13', { quantity: 1 });
  await assert.rejects(shop.checkout(yaw, { method: 'pickup', market: 'GH', accept: true }), /Pickup is unavailable for Steamer/);
  const order: any = await shop.checkout(yaw, { method: 'delivery', market: 'GH', country: 'GH', area: 'East Legon', accept: true });
  assert.equal(order.stage, 'awaiting-payment');
  assert.equal(order.goods, 390);
  assert.match(order.goodsPaymentUrl, /^https:\/\/shop\.example\.test\/checkout\/order-pay\//);
  const goodsId = order.wooOrderId;
  assert.deepEqual(orders.get(goodsId).line_items, [{ product_id: 11, quantity: 2 }, { product_id: 13, quantity: 1 }]);
  await assert.rejects(shop.act(yaw, order.id, { action: 'issue-quote' }), /Staff issue/);
  orders.get(goodsId).status = 'on-hold';
  await deliver(goodsId);
  assert.equal(((await shop.order(yaw, order.id)) as any).stage, 'awaiting-payment');
  orders.get(goodsId).status = 'processing';
  await deliver(goodsId);
  assert.equal(((await shop.order(yaw, order.id)) as any).stage, 'awaiting-quote');
  await assert.rejects(shop.act(yaw, order.id, { action: 'issue-quote', amount: 25 }), /Staff issue/);
  await shop.act(admin, order.id, { action: 'issue-quote', amount: 25 }, true);
  const due: any = await shop.act(yaw, order.id, { action: 'accept-quote' });
  assert.equal(due.stage, 'delivery-due');
  assert.match(due.deliveryPaymentUrl, /order-pay/);
  await assert.rejects(shop.act(yaw, order.id, { action: 'pay-delivery' }), /checkout page/);
  const deliveryId = Math.max(...orders.keys());
  assert.equal(orders.get(deliveryId).total, '25.00');
  orders.get(deliveryId).status = 'processing';
  await deliver(deliveryId);
  assert.equal(((await shop.order(yaw, order.id)) as any).stage, 'ready-to-dispatch');
  const view: any = await shop.adminView(admin);
  assert.ok(view.orders.some((o: any) => o.id === order.id && o.displayName === 'Yaw Darko'));
  await assert.rejects(shop.adminView(yaw), /admin role/);
});

test('admins change markets and FLAIROC links, only to flairoc.com', async () => {
  await assert.rejects(shop.updateSettings(admin, { ...DEFAULT_SHOP_SETTINGS, externalProducts: [{ title: 'x', category: 'Wigs', url: 'https://evil.example/' }] }), /flairoc\.com/);
  await assert.rejects(shop.updateSettings(admin, { ...DEFAULT_SHOP_SETTINGS, officialCountries: ['ZZ'] }), /Shop countries/);
  await assert.rejects(shop.updateSettings(esi, DEFAULT_SHOP_SETTINGS), /admin role/);
  await shop.updateSettings(admin, { ...DEFAULT_SHOP_SETTINGS, officialCountries: ['GH', 'NG'] });
  assert.deepEqual(((await shop.catalog()) as any).settings.officialCountries, ['GH', 'NG']);
});

test('a delivery paid after the member switched to pickup goes to staff review, and the unpaid delivery order is cancelled', async () => {
  await shop.setQuantity(yaw, 'woo-11', { quantity: 1 });
  const order: any = await shop.checkout(yaw, { method: 'delivery', market: 'GH', country: 'GH', area: 'Osu', accept: true });
  orders.get(order.wooOrderId).status = 'processing';
  await deliver(order.wooOrderId);
  await shop.act(admin, order.id, { action: 'issue-quote', amount: 20 }, true);
  await shop.act(yaw, order.id, { action: 'accept-quote' });
  const deliveryId = Math.max(...orders.keys());
  await shop.act(yaw, order.id, { action: 'switch-pickup' });
  assert.equal(orders.get(deliveryId).status, 'cancelled');
  // Money still arrives (paid in another tab before the cancellation landed).
  orders.get(deliveryId).status = 'processing';
  await deliver(deliveryId);
  const after: any = await shop.order(yaw, order.id);
  assert.equal(after.stage, 'needs-review');
  assert.match(after.note, /Refund the delivery payment/);
});
