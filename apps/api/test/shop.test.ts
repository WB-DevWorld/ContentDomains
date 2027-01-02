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
let failNotes = false;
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
  const noteMatch = /^\/orders\/(\d+)\/notes$/.exec(path);
  if (noteMatch && init.method === 'POST' && orders.has(Number(noteMatch[1]))) {
    const order = orders.get(Number(noteMatch[1]));
    if (failNotes) return new Response('down', { status: 503 });
    order.notes = [...(order.notes ?? []), JSON.parse(init.body)];
    return Response.json({ id: order.notes.length }, { status: 201 });
  }
  const match = /^\/orders\/(\d+)$/.exec(path);
  if (match && orders.has(Number(match[1]))) {
    const order = orders.get(Number(match[1]));
    if (init.method === 'PUT') {
      // Like WooCommerce, meta_data entries update by key and keep the others.
      const { meta_data: meta, ...rest } = JSON.parse(init.body);
      Object.assign(order, rest);
      for (const entry of meta ?? []) order.meta_data = [...(order.meta_data ?? []).filter((m: any) => m.key !== entry.key), entry];
      order.puts = (order.puts ?? 0) + 1;
    }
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
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0010_account_profiles.sql', '0015_moderation.sql', '0017_managed_accounts.sql', '0035_plans_billing.sql', '0072_paystack_billing.sql', '0036_shop.sql', '0077_shop_hides.sql', '0054_shop_quote_expiry.sql', '0043_write_limits.sql', '0050_offering_price_duration.sql', '0055_places_catalogue.sql', '0058_places_import.sql', '0064_member_names_staff_requests.sql', '0076_member_country.sql', '0079_invoice_shown_currency.sql', '0078_business_ladder.sql', '0042_account_deletion.sql', '0037_promotions.sql', '0047_commerce_events.sql', '0068_shop_medusa.sql', '0059_wallet.sql', '0069_store_fees.sql', '0073_shop_order_number.sql', '0102_shop_order_care.sql', '0119_shop_delivery_options_momo.sql', '0133_home_visits_and_asks.sql', '0138_whatsapp_numbers.sql', '0190_saved_delivery_places.sql']) {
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

test('"Add to bag" adds to what the bag holds now, up to what the shop has, and a set number still replaces (EA-191)', async () => {
  const held = async () => ((await sim.bag(yaw)) as any).lines.map((line: any) => [line.productId, line.quantity]);
  await sim.setQuantity(yaw, 'sample-comb', { quantity: 5 });
  await sim.addToBag(yaw, 'sample-comb', { add: 1 });
  assert.deepEqual(await held(), [['sample-comb', 6]]);
  await Promise.all([1, 1].map((add) => sim.addToBag(yaw, 'sample-comb', { add })));
  assert.deepEqual(await held(), [['sample-comb', 8]], 'presses at the same time are all counted');
  await sim.setQuantity(yaw, 'sample-comb', { quantity: 2 });
  assert.deepEqual(await held(), [['sample-comb', 2]], 'a page opened before this keeps working');
  const bag: any = await sim.addToBag(yaw, 'sample-pick', { add: 4 });
  assert.equal(bag.lines.find((line: any) => line.productId === 'sample-pick').quantity, 4, 'the first ones need no line yet');
  await assert.rejects(sim.addToBag(yaw, 'sample-pick', { add: 2 }), /Only 5 left, and your bag already has 4\. Nothing was added/);
  await assert.rejects(sim.addToBag(yaw, 'sample-pick', { add: 6 }), /Only 5 left\./);
  await sim.addToBag(yaw, 'sample-pick', { add: 1 });
  await assert.rejects(sim.addToBag(yaw, 'sample-pick', { add: 1 }), /already has 5/);
  for (const add of [0, -1, 1.5, 100, '1', null, undefined]) await assert.rejects(sim.addToBag(yaw, 'sample-comb', { add }), /Add 1 to 99/);
  await assert.rejects(sim.addToBag(yaw, 'sample-comb', { quantity: 1 }), /Add 1 to 99/);
  await assert.rejects(sim.addToBag(yaw, "x'", { add: 1 }), /Choose a product/);
  await assert.rejects(sim.addToBag(yaw, 'sample-none', { add: 1 }), /no longer offered/);
  for (const id of ['sample-comb', 'sample-pick']) await sim.setQuantity(yaw, id, { quantity: 0 });
});

test('a second checkout after a lost answer places no second order (EA-190)', async () => {
  const pay = { method: 'pickup', market: 'GH', accept: true };
  await sim.addToBag(yaw, 'sample-comb', { add: 1 });
  const [first, second] = await Promise.allSettled([sim.checkout(yaw, pay), sim.checkout(yaw, pay)]);
  assert.deepEqual([first.status, second.status].sort(), ['fulfilled', 'rejected']);
  await assert.rejects(sim.checkout(yaw, pay), /Your bag is empty/);
  const { lines, orders }: any = await sim.bag(yaw);
  assert.deepEqual([lines.length, orders.length], [0, 1]);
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
  await assert.rejects(shop.adminView(yaw), /staff role/);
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

// ---------- M-087: dispatch hold in WooCommerce and delivery quote validity ----------

const meta = (order: any, key: string) => order.meta_data?.find((m: any) => m.key === key)?.value;
const notes = (order: any) => (order.notes ?? []).map((n: any) => n.note).join('\n');
async function paidDeliveryOrder(account: any, area = 'Osu') {
  await shop.setQuantity(account, 'woo-11', { quantity: 1 });
  const order: any = await shop.checkout(account, { method: 'delivery', market: 'GH', country: 'GH', area, accept: true });
  orders.get(order.wooOrderId).status = 'processing';
  await deliver(order.wooOrderId);
  return order;
}

test('a paid delivery order is held in WooCommerce until delivery is paid, then released; pickup orders say ready for pickup', async () => {
  await shop.setQuantity(esi, 'woo-11', { quantity: 1 });
  const order: any = await shop.checkout(esi, { method: 'delivery', market: 'GH', country: 'GH', area: 'Osu', accept: true });
  const goods = orders.get(order.wooOrderId);
  assert.equal(meta(goods, '_matlao_dispatch_hold'), 'yes', 'marked at creation');
  assert.match(notes(goods), /do not ship until Matlao marks the separate delivery payment/);
  goods.status = 'processing';
  await deliver(order.wooOrderId);
  assert.equal(goods.status, 'on-hold', 'paid goods are put on hold while delivery is unpaid');
  assert.match(notes(goods), /Do not ship: delivery not yet paid \(Matlao\)/);
  // The status change comes back as a webhook; it neither unpays nor moves the order.
  await deliver(order.wooOrderId);
  assert.equal(((await shop.order(esi, order.id)) as any).stage, 'awaiting-quote');
  const puts = goods.puts;
  await shop.act(admin, order.id, { action: 'issue-quote', amount: 20 }, true);
  assert.equal(goods.puts, puts, 'already on hold: no second status write');
  await shop.act(esi, order.id, { action: 'accept-quote' });
  const deliveryId = Math.max(...orders.keys());
  orders.get(deliveryId).status = 'processing';
  await deliver(deliveryId);
  assert.equal(((await shop.order(esi, order.id)) as any).stage, 'ready-to-dispatch');
  assert.equal(goods.status, 'processing');
  assert.equal(meta(goods, '_matlao_dispatch_hold'), 'no');
  assert.match(notes(goods), /Ready to dispatch: delivery paid/);
  assert.equal(meta(goods, '_matlao_shop_order'), order.id, 'other meta kept');

  await shop.setQuantity(esi, 'woo-11', { quantity: 1 });
  const pickup: any = await shop.checkout(esi, { method: 'pickup', market: 'GH', accept: true });
  const pickupGoods = orders.get(pickup.wooOrderId);
  assert.equal(meta(pickupGoods, '_matlao_dispatch_hold'), undefined);
  pickupGoods.status = 'processing';
  await deliver(pickup.wooOrderId);
  assert.equal(pickupGoods.status, 'processing');
  assert.match(notes(pickupGoods), /Ready for pickup at CETECH Ghana, School Junction, Ashaley Botwe/);
});

test('declining keeps the goods on hold with a refund note; a failed or late refund never re-enables dispatch', async () => {
  const order = await paidDeliveryOrder(esi);
  await shop.act(admin, order.id, { action: 'issue-quote', amount: 20 }, true);
  const declined: any = await shop.act(esi, order.id, { action: 'decline-quote' });
  assert.equal(declined.stage, 'refund-pending');
  // M-146: shop staff move orders on, but only an admin says by hand that a real order's money went back.
  const clerk = { ...admin, identityId: randomUUID() };
  await pg.exec(await readFile(new URL('../migrations/0114_staff_duty_roles.sql', import.meta.url), 'utf8'));
  await sql.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) SELECT $1,'https://issuer.test','shop-clerk',account_id,'Clerk' FROM identities WHERE id=$2", [clerk.identityId, admin.identityId]);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'shop')", [clerk.identityId]);
  await assert.rejects(shop.act(clerk, declined.id, { action: 'confirm-refund' }, true), /staff role/);
  const goods = orders.get(order.wooOrderId);
  assert.equal(goods.status, 'on-hold');
  assert.match(notes(goods), /member cancelled this order \(Matlao\)\. Refund GHS 45\.00/);
  for (const action of ['accept-quote', 'switch-pickup']) await assert.rejects(shop.act(esi, order.id, { action }), /another stage|unavailable/);
  await assert.rejects(shop.act(admin, order.id, { action: 'dispatch' }, true), /Dispatch waits/);
  // A WooCommerce refund that has not happened yet (still on hold) changes nothing.
  await deliver(order.wooOrderId);
  assert.equal(((await shop.order(esi, order.id)) as any).stage, 'refund-pending');
  goods.status = 'refunded';
  await deliver(order.wooOrderId);
  await deliver(order.wooOrderId);
  assert.equal(((await shop.order(esi, order.id)) as any).stage, 'refunded');
  await assert.rejects(shop.act(admin, order.id, { action: 'dispatch' }, true), /Dispatch waits/);
});

test('a paid goods order cancelled in WooCommerce goes to staff review and is never dispatched', async () => {
  const order = await paidDeliveryOrder(esi);
  orders.get(order.wooOrderId).status = 'cancelled';
  await deliver(order.wooOrderId);
  const after: any = await shop.order(esi, order.id);
  assert.equal(after.stage, 'needs-review');
  assert.match(after.note, /became cancelled after payment/);
  assert.match(notes(orders.get(order.wooOrderId)), /status is cancelled; Matlao did not change it/);
  await assert.rejects(shop.act(admin, order.id, { action: 'issue-quote', amount: 10 }, true), /another stage/);
});

test('a hold that could not be written is retried by the worker', async () => {
  failNotes = true;
  const order = await paidDeliveryOrder(yaw);
  failNotes = false;
  assert.equal(((await shop.order(yaw, order.id)) as any).stage, 'awaiting-quote', 'Matlao moves on even when WooCommerce notes fail');
  assert.doesNotMatch(notes(orders.get(order.wooOrderId)), /delivery not yet paid/);
  const result = await shop.tick();
  assert.ok(result.synced >= 1);
  assert.match(notes(orders.get(order.wooOrderId)), /Do not ship: delivery not yet paid/);
  const again = await shop.tick();
  assert.equal(again.synced, 0, 'written once');
});

const expire = (id: string) => sql.query("UPDATE shop_orders SET quote_expires_at=now() - interval '1 minute' WHERE id=$1", [id]);

test('a delivery quote is valid for the admin-set hours; once expired the member asks again, picks up or cancels', async () => {
  await shop.updateSettings(admin, { ...DEFAULT_SHOP_SETTINGS, quoteValidityHours: 48 });
  const order = await paidDeliveryOrder(yaw);
  const quoted: any = await shop.act(admin, order.id, { action: 'issue-quote', amount: 22 }, true);
  const hours = (Date.parse(quoted.quoteExpiresAt) - Date.now()) / 3_600_000;
  assert.ok(hours > 47.9 && hours <= 48, `quote valid for 48 hours, got ${hours}`);
  await expire(order.id);
  await assert.rejects(shop.act(yaw, order.id, { action: 'accept-quote' }), /quote has expired/);
  assert.equal((await shop.tick()).expired, 1);
  assert.equal(((await shop.order(yaw, order.id)) as any).stage, 'quote-expired');
  const told = await sql.query("SELECT title FROM notifications WHERE account_id=$1 AND event_key LIKE 'shop:quote-expired:%'", [yaw.accountId]);
  assert.equal(told.rows.length, 1);
  await assert.rejects(shop.act(admin, order.id, { action: 'dispatch' }, true), /Dispatch waits/);
  assert.equal(orders.get(order.wooOrderId).status, 'on-hold', 'goods stay held while expired');
  // Ask for a new quote; staff quote again; this time accept, but let the payment window pass.
  assert.equal(((await shop.act(yaw, order.id, { action: 'request-quote' })) as any).stage, 'awaiting-quote');
  await shop.act(admin, order.id, { action: 'issue-quote', amount: 25 }, true);
  await shop.act(yaw, order.id, { action: 'accept-quote' });
  const deliveryId = Math.max(...orders.keys());
  await expire(order.id);
  await shop.tick();
  assert.equal(orders.get(deliveryId).status, 'cancelled', 'the unpaid delivery order is closed');
  assert.equal(((await shop.order(yaw, order.id)) as any).stage, 'quote-expired');
  // A late payment of the cancelled delivery order never resurrects it: staff review, no dispatch.
  orders.get(deliveryId).status = 'processing';
  await deliver(deliveryId);
  const late: any = await shop.order(yaw, order.id);
  assert.equal(late.stage, 'needs-review');
  assert.match(late.note, /Refund the delivery payment/);
  await assert.rejects(shop.act(admin, order.id, { action: 'dispatch' }, true), /Dispatch waits/);
  await shop.updateSettings(admin, DEFAULT_SHOP_SETTINGS);
});

test('a delivery paid before the worker notices the expiry is honoured; a manual MoMo transfer on hold is left for staff', async () => {
  const order = await paidDeliveryOrder(yaw);
  await shop.act(admin, order.id, { action: 'issue-quote', amount: 15 }, true);
  await shop.act(yaw, order.id, { action: 'accept-quote' });
  const deliveryId = Math.max(...orders.keys());
  orders.get(deliveryId).status = 'on-hold';
  await expire(order.id);
  await shop.tick();
  assert.equal(((await shop.order(yaw, order.id)) as any).stage, 'delivery-due', 'MoMo being checked: not expired');
  orders.get(deliveryId).status = 'processing';
  await shop.tick();
  assert.equal(((await shop.order(yaw, order.id)) as any).stage, 'ready-to-dispatch');
});

test('expired simulated quotes: pickup or cancel with a full refund; pickup is refused for no-pickup items', async () => {
  await sim.setQuantity(esi, 'sample-comb', { quantity: 1 });
  let order: any = await sim.checkout(esi, { method: 'delivery', market: 'GH', country: 'GH', area: 'Tema', accept: true });
  order = await sim.act(esi, order.id, { action: 'issue-quote' });
  assert.ok(order.quoteExpiresAt);
  await expire(order.id);
  await sim.tick();
  order = await sim.act(esi, order.id, { action: 'switch-pickup' });
  assert.equal(order.stage, 'pickup');
  assert.equal(order.quoteExpiresAt, null);

  await sim.setQuantity(esi, 'sample-wrap', { quantity: 1 });
  let second: any = await sim.checkout(esi, { method: 'delivery', market: 'GH', country: 'GH', area: 'Tema', accept: true });
  second = await sim.act(esi, second.id, { action: 'issue-quote' });
  await sim.act(esi, second.id, { action: 'accept-quote' });
  await expire(second.id);
  await sim.tick();
  second = await sim.act(esi, second.id, { action: 'decline-quote' });
  assert.equal(second.stage, 'refund-pending');
  assert.equal(second.refund, 58);

  // The steamer carries the no-pickup tag: an order with it cannot switch to pickup.
  await shop.setQuantity(esi, 'woo-13', { quantity: 1 });
  const steamer: any = await shop.checkout(esi, { method: 'delivery', market: 'GH', country: 'GH', area: 'Osu', accept: true });
  orders.get(steamer.wooOrderId).status = 'processing';
  await deliver(steamer.wooOrderId);
  await assert.rejects(shop.act(esi, steamer.id, { action: 'switch-pickup' }), /Pickup is unavailable for Steamer/);
});

test('quote validity and the feed group spacing are admin settings with limits; older saves keep them', async () => {
  for (const bad of [{ quoteValidityHours: 0 }, { quoteValidityHours: 721 }, { quoteValidityHours: 1.5 }, { feedGroupEvery: 3 }, { feedGroupEvery: 51 }, { feedGroupEvery: '12' }]) {
    await assert.rejects(shop.updateSettings(admin, { ...DEFAULT_SHOP_SETTINGS, ...bad }), /must be/);
  }
  await shop.updateSettings(admin, { ...DEFAULT_SHOP_SETTINGS, quoteValidityHours: 24, feedGroupEvery: 0 });
  // A save from an older admin page (without the new fields) keeps the stored values.
  const { quoteValidityHours: _q, feedGroupEvery: _f, ...older } = DEFAULT_SHOP_SETTINGS;
  await shop.updateSettings(admin, older);
  const catalog: any = await shop.catalog();
  assert.equal(catalog.settings.quoteValidityHours, 24);
  assert.equal(catalog.settings.feedGroupEvery, 0);
  await shop.updateSettings(admin, DEFAULT_SHOP_SETTINGS);
  assert.equal(((await shop.catalog()) as any).settings.feedGroupEvery, 12);
});
