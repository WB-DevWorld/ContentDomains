import 'reflect-metadata';
import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { AdminService } from '../dist/admin/admin.service.js';
import { ProductRequests } from '../dist/shop/product-requests.js';
import { ShopService } from '../dist/shop/shop.service.js';

// M-185: the Overview, the menu, the list and an order's own page say the same about what waits for the shop.
const pg = new PGlite();
const client = (c: any) => ({ query: async (s: string, p: unknown[] = []) => { const r = await c.query(s, p); return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }; } });
const sql = client(pg);
const database: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const person = (displayName: string): any => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName });
const [ama, kofi, seller, moderator, admin] = ['Ama 100%', 'Kofi', 'Sena Shop', 'Mod', 'Admin'].map(person);
const env: any = { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test', MATLAO_SHOP_STORES: JSON.stringify([{ key: 'cetech', kind: 'medusa', mode: 'sell', label: 'CETECH', url: 'https://shop.example.test', publishableKey: 'pk_0123456789abcdef0123' }]) };
const shop: any = new ShopService(database, null, { env, fetcher: (async () => new Response('down', { status: 502 })) as any });
const overview: any = new AdminService(database);
const requests = new ProductRequests(database, { products: async () => ({ products: [], down: [] }) } as any);

let number = 0;
async function order(stage: string, more: Record<string, unknown> = {}) {
  const row: Record<string, unknown> = { id: randomUUID(), account_id: ama.accountId, stage, method: 'delivery', country: 'GH', area: 'Osu', lines: JSON.stringify([{ productId: 'x', title: 'Comb', quantity: 1, price: 20 }]), goods_total: 20, currency: 'GHS', backend: 'medusa', store: 'cetech',
    medusa_display_id: 100 + ++number, medusa_order_id: 'order_' + number, created_at: new Date(Date.now() - (100 - number) * 60_000).toISOString(), ...more };
  const keys = Object.keys(row);
  await sql.query(`INSERT INTO shop_orders(${keys.join(',')}) VALUES(${keys.map((_, i) => '$' + (i + 1)).join(',')})`, Object.values(row));
  return row.id as string;
}
const now = () => new Date().toISOString();

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  for (const who of [ama, kofi, seller, moderator, admin]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [who.accountId, who.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,email,display_name,account_id) VALUES($1,$2,$3,$4,$5,$6)', [who.identityId, 'https://test', who.identityId, `${who.identityId}@example.com`, who.displayName, who.accountId]);
  }
  for (const [who, role] of [[seller, 'shop'], [moderator, 'moderator'], [admin, 'admin']] as const) await sql.query('INSERT INTO staff_roles(identity_id,role) VALUES($1,$2)', [who.identityId, role]);
});
beforeEach(async () => { for (const table of ['shop_orders', 'shop_requests', 'shop_purchasing_lines', 'audit_events']) await sql.query('DELETE FROM ' + table); });

test('every order that waits for the shop is counted once, and the list, the page and the Overview agree', async () => {
  const ids = {
    send: await order('ready-to-dispatch'), prepare: await order('pickup', { method: 'pickup' }), momo: await order('awaiting-payment', { payment_method: 'momo', momo_submitted_at: now() }),
    refund: await order('refund-pending'), quote: await order('quote-expired', { backend: 'woocommerce', store: null }), person: await order('needs-review'),
    refused: await order('cancelled', { payment_refusal: 'Sold out.', medusa_order_id: null, goods_payment_url: 'https://pay.example.test' }),
  };
  const collect = await order('pickup', { method: 'pickup', ready_at: now() });
  for (const quiet of ['awaiting-payment', 'dispatched', 'collected', 'refunded', 'cancelled']) await order(quiet);
  await order('cancelled', { payment_refusal: 'Old.', medusa_order_id: null, goods_payment_url: 'https://pay.example.test', created_at: new Date(Date.now() - 20 * 86_400_000).toISOString() });

  const list = await shop.adminOrders(seller);
  assert.deepEqual(list.orders.map((o: any) => o.id), Object.values(ids), 'the longest waiting comes first');
  assert.deepEqual(list.counts, { person: 2, momo: 1, refund: 1, quote: 1, send: 1, prepare: 1, waiting: 1 });
  assert.deepEqual((await shop.adminOrders(seller, { show: 'send' })).orders.map((o: any) => o.id), [ids.send]);
  assert.deepEqual((await shop.adminOrders(seller, { show: 'waiting' })).orders.map((o: any) => [o.id, o.task]), [[collect, null]]);
  assert.equal((await shop.adminOrders(seller, { show: 'all' })).orders.length, 14);
  assert.equal((await shop.adminOrders(seller, { show: "x' OR 1=1" })).orders.length, 7, 'an unknown list is the list of what to do');
  for (const [task, id] of Object.entries(ids)) assert.equal((await shop.adminOrder(seller, id)).order.task, task === 'refused' ? 'person' : task);
  const { shop: work, review, moderation } = await overview.attentionSummary(seller);
  assert.deepEqual([work.orders, work.total, review, moderation], [{ person: 2, momo: 1, refund: 1, quote: 1, send: 1, prepare: 1 }, 7, null, null], 'shop staff see their own work only');
});

test('an order is found by its number, its reference or a name, and signs in a search are only signs', async () => {
  // Fixed references: a random one can start with 43 or 777 and be found too.
  const id = await order('dispatched', { id: 'abcdef12-0000-4000-8000-000000000001', medusa_display_id: 4321 }); await order('dispatched', { id: 'fedcba98-0000-4000-8000-000000000002', account_id: kofi.accountId, medusa_display_id: 43 });
  const found = async (find: string) => (await shop.adminOrders(seller, { find })).orders.map((o: any) => o.orderNumber);
  assert.deepEqual(await found('No. 4321'), ['4321']); assert.deepEqual(await found('#43'), ['43']);
  assert.deepEqual(await found(id.slice(0, 8).toUpperCase()), ['4321']); assert.deepEqual(await found('100%'), ['4321']);
  assert.deepEqual(await found('Order No. 4321'), ['4321']); assert.deepEqual(await found('Order ' + id.slice(0, 8)), ['4321']); assert.deepEqual(await found('4321\0'), ['4321']);
  assert.deepEqual(await found('#' + id.slice(0, 8)), ['4321']); assert.deepEqual(await found('No. ' + id.slice(0, 8)), ['4321']);
  assert.deepEqual(await found('Nora'), [], 'a name that starts like No. stays a name'); assert.deepEqual(await found('No'), []);
  await sql.query('UPDATE shop_orders SET goods_woo_order_id=777 WHERE medusa_display_id=43'); assert.deepEqual(await found('777'), ['43']);
  assert.deepEqual(await found('kof'), ['43']); assert.deepEqual(await found('%'), ['4321']); assert.deepEqual(await found('nobody'), []);
});

test('the page of an order says what happened, who did it, what waits next and where Medusa has it', async () => {
  const first = await order('pickup', { method: 'pickup' }); const second = await order('ready-to-dispatch');
  await shop.act(seller, first, { action: 'ready' }, true);
  await sql.query("INSERT INTO audit_events(id,account_id,action,metadata) VALUES($1,$2,'shop.order_stage',$3)", [randomUUID(), ama.accountId, JSON.stringify({ order: first, from: 'pickup', to: 'collected', source: 'medusa' })]);
  await sql.query("INSERT INTO audit_events(id,account_id,action,metadata) VALUES($1,$2,'shop.order_stage',$3)", [randomUUID(), ama.accountId, JSON.stringify({ order: second, to: 'dispatched' })]);
  const page = await shop.adminOrder(seller, first);
  assert.equal(page.order.task, null); assert.equal(page.next.id, second);
  const third = await order('refund-pending');
  assert.equal((await shop.adminOrder(seller, first, 'refund')).next.id, third, 'more of the same kind comes first');
  assert.equal((await shop.adminOrder(seller, first, 'momo')).next.id, second); assert.equal((await shop.adminOrder(seller, first, 'send')).next.id, second);
  assert.deepEqual(page.history.map((e: any) => [e.action, e.to, e.by, e.self]).sort(), [[null, 'collected', null, true], ['ready', 'pickup', 'Sena Shop', false]].sort());
  assert.match(page.medusa.order, /^https:\/\/shop\.example\.test\/app\/orders\/order_\d+$/); assert.equal(page.medusa.momo, 'https://shop.example.test/app/momo');
  await assert.rejects(shop.act(seller, first, { action: 'ready' }, true), /already marked ready/);
  await assert.rejects(shop.adminOrder(seller, randomUUID()), /not found/); await assert.rejects(shop.adminOrder(seller, 'x'), /valid identifier/);
});

test('only staff of the shop see orders and shop work', async () => {
  const id = await order('ready-to-dispatch');
  for (const who of [ama, moderator]) { await assert.rejects(shop.adminOrders(who), { status: 403 }); await assert.rejects(shop.adminOrder(who, id), { status: 403 }); }
  await assert.rejects(overview.attentionSummary(ama), { status: 403 });
  assert.equal((await overview.attentionSummary(moderator)).shop, null);
  const all = await overview.attentionSummary(admin); assert.deepEqual([all.shop.total, all.review.total, all.moderation.total], [1, 0, 0]);
});

test('a request counts while it needs an answer from a person', async () => {
  const ask = (topic: string, product: string | null, more: Record<string, unknown> = {}) => sql.query('INSERT INTO shop_requests(id,account_id,topic,product_id,title,quantity,for_business,status,short) VALUES($1,$2,$3,$4,$5,1,$6,$7,true)', [randomUUID(), more.who ?? ama.accountId, topic, product, topic, more.business ?? false, more.status ?? 'open']);
  await ask('w:brush', null); await ask('w:gel', null, { status: 'sourcing' }); await ask('w:oil', null, { status: 'sourcing' });
  await ask('w:wax', null, { status: 'sourcing' }); await ask('w:wax', null, { who: kofi.accountId });
  await ask('p:comb', 'comb'); await ask('p:net', 'net', { business: true }); await ask('p:cap', 'cap'); await ask('p:pin', 'pin');
  const line = async (topic: string, status: string, ref: string, age = 0) => { await sql.query("INSERT INTO shop_purchasing_lines(ref,topic_hash,quantity,customers,status,settled,created_at) VALUES($1,$2,1,1,$3,true,now()-($4::int*interval '1 day'))", ['m_' + ref.repeat(20), createHash('sha256').update(topic).digest('hex'), status, age]);
    await sql.query('INSERT INTO shop_purchasing_shares(ref,request_id,quantity) SELECT $1,id,1 FROM shop_requests WHERE topic=$2', ['m_' + ref.repeat(20), topic]); };
  await line('w:oil', 'arrived', 'a'); await line('p:cap', 'closed', 'b'); await line('p:pin', 'closed', 'c', 2); await line('p:pin', 'on_order', 'd');
  const topics = (await requests.demand(seller)).topics as any[];
  assert.deepEqual(topics.filter((t) => t.needsAnswer).map((t) => t.key).sort(), ['p:cap', 'p:net', 'p:pin', 'w:brush', 'w:oil', 'w:wax'], 'a new request on something already looked for is read too, and a closed line behind a newer one');
  assert.equal((await overview.attentionSummary(seller)).shop.requests, 6);
  await sql.query('DELETE FROM shop_purchasing_shares WHERE ref=$1', ['m_' + 'c'.repeat(20)]);
  assert.equal((await requests.demand(seller)).topics.find((t) => t.key === 'p:pin')!.needsAnswer, false, 'closed, but nobody waits for it any more');
  // Deleted at purchasing, and ordered in a number that nobody can tell: both need a person, and so does a refusal.
  for (const change of ["status='unknown'", 'customers=0', 'retry_at=now()']) {
    await sql.query(`UPDATE shop_purchasing_lines SET ${change} WHERE ref=$1`, ['m_' + 'd'.repeat(20)]);
    assert.equal((await requests.demand(seller)).topics.find((t) => t.key === 'p:pin')!.needsAnswer, true, change);
    await sql.query("UPDATE shop_purchasing_lines SET status='on_order',customers=1,retry_at=NULL WHERE ref=$1", ['m_' + 'd'.repeat(20)]);
  }
  await sql.query('UPDATE accounts SET deactivated_at=now() WHERE id=$1', [ama.accountId]);
  assert.equal((await overview.attentionSummary(seller)).shop.requests, 1, 'only the member who is still here');
  await sql.query('UPDATE accounts SET deactivated_at=NULL WHERE id=$1', [ama.accountId]);
});

test('an order in WooCommerce that waits for a decision closes once all its money has gone back, whichever refund comes first', async () => {
  const states: Record<number, string> = {}; const paid: Record<number, string> = {}; let id = '';
  const woo: any = new ShopService(database, null, { env: { ...env, MATLAO_BILLING_MODE: 'live' }, fetcher: fetch });
  woo.woo = () => ({ getOrder: async (n: number) => { if (!states[n]) throw new Error('away'); return { id: n, status: states[n], total: '20.00', currency: 'GHS', date_paid_gmt: paid[n] ?? null, meta_data: [{ key: '_matlao_shop_order', value: id }, { key: '_matlao_shop_delivery', value: id }] }; } });
  const waits = async (more: object = {}) => { id = await order('needs-review', { backend: 'woocommerce', store: null, medusa_order_id: null, goods_paid_at: now(), ...more }); };
  const stage = async () => (await shop.adminOrder(seller, id)).order.stage;

  states[900] = 'refunded'; await waits({ goods_woo_order_id: 900 });
  assert.equal(await woo.reconcileWooOrder(900), 'refunded'); assert.equal(await stage(), 'refunded');

  Object.assign(states, { 901: 'refunded', 902: 'processing' }); await waits({ goods_woo_order_id: 901, delivery_woo_order_id: 902 });
  for (const status of ['processing', 'on-hold', '']) { states[902] = status; await woo.reconcileWooOrder(901); assert.equal(await stage(), 'needs-review', 'a delivery payment is never lost from the list: ' + status); }
  states[902] = 'refunded'; assert.equal(await woo.reconcileWooOrder(902), 'refunded'); assert.equal(await stage(), 'refunded');

  Object.assign(states, { 903: 'processing', 904: 'refunded' }); await waits({ goods_woo_order_id: 903, delivery_woo_order_id: 904 });
  await woo.reconcileWooOrder(904); assert.equal(await stage(), 'needs-review', 'the goods are still paid');
  states[903] = 'refunded'; await woo.reconcileWooOrder(903); assert.equal(await stage(), 'refunded');

  // Cancelling a paid delivery sends nothing back, whether Matlao or only WooCommerce knows that it was paid.
  Object.assign(states, { 905: 'refunded', 906: 'cancelled' }); await waits({ goods_woo_order_id: 905, delivery_woo_order_id: 906, delivery_paid_at: now() });
  for (const n of [905, 906]) { await woo.reconcileWooOrder(n); assert.equal(await stage(), 'needs-review'); }
  Object.assign(states, { 907: 'refunded', 908: 'cancelled' }); paid[908] = '2026-12-26T08:00:00'; await waits({ goods_woo_order_id: 907, delivery_woo_order_id: 908 });
  await woo.reconcileWooOrder(907); assert.equal(await stage(), 'needs-review');
  // A delivery that was never paid is no money; the order closes when it is cancelled last, too.
  Object.assign(states, { 909: 'refunded', 910: 'on-hold' }); await waits({ goods_woo_order_id: 909, delivery_woo_order_id: 910 });
  await woo.reconcileWooOrder(909); assert.equal(await stage(), 'needs-review');
  states[910] = 'cancelled'; await woo.reconcileWooOrder(910); assert.equal(await stage(), 'refunded');

  // Both were paid and only the goods were refunded: somebody has to refund the delivery.
  Object.assign(states, { 911: 'refunded', 912: 'processing' });
  id = await order('ready-to-dispatch', { backend: 'woocommerce', store: null, medusa_order_id: null, goods_paid_at: now(), delivery_paid_at: now(), goods_woo_order_id: 911, delivery_woo_order_id: 912 });
  await woo.reconcileWooOrder(911); assert.equal(await stage(), 'needs-review');
  states[912] = 'refunded'; await woo.reconcileWooOrder(912); assert.equal(await stage(), 'refunded');

  // WooCommerce answers for the goods but not for the delivery: refunded goods are never left to be sent.
  Object.assign(states, { 913: 'refunded', 914: '' });
  id = await order('ready-to-dispatch', { backend: 'woocommerce', store: null, medusa_order_id: null, goods_paid_at: now(), delivery_paid_at: now(), goods_woo_order_id: 913, delivery_woo_order_id: 914 });
  await woo.reconcileWooOrder(913); assert.equal(await stage(), 'needs-review');
  states[914] = 'refunded'; await woo.reconcileWooOrder(914); assert.equal(await stage(), 'refunded');
});
