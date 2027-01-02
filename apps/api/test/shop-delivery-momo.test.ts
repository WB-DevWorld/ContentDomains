import 'reflect-metadata';
import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { ShopService } from '../dist/shop/shop.service.js';
import { deliveryOptions } from '../dist/shop/delivery-options.js';
import { medusaLineAmounts } from '../dist/shop/medusa.js';
import { closedDays, closedDaysOrUnknown, closedNotice, soonClosed, withoutClosed } from '../dist/shop/delivery-closed.js';
import { arrivalWords, deliveryDay, deliveryTerms, storedTerms } from '../dist/shop/delivery-day.js';
import { dueDay, promisedDay } from '../dist/shop/promised-day.js';
import { parseMomoProof } from '../dist/shop/momo.js';
import { ShopPlaces } from '../dist/shop/places.js';

// M-151: Medusa's delivery choices in Matlao's bag, and "Pay with MoMo on your phone". The rule
// that matters most: a MoMo order Medusa calls "authorized" is never treated as paid.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const V = `variant_${'A'.padEnd(26, '0')}`; const ITEM = `med-cetech-${V}`;
const product = { id: `prod_${'B'.padEnd(26, '0')}`, title: 'Body wave bundle', status: 'published', metadata: { company: 'cb' }, variants: [{ id: V, manage_inventory: true, inventory_quantity: 50, calculated_price: { calculated_amount: 1000, currency_code: 'ghs' } }] };
const W = `variant_${'C'.padEnd(26, '0')}`; const OTHER = `med-cetech-${W}`;
const second = { ...product, id: `prod_${'D'.padEnd(26, '0')}`, title: 'Satin scarf', variants: [{ ...product.variants[0], id: W }] };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';

let carts = 0; let named = true; let flat = true; let momoOn = true; let soldOut = false; let orderDown = false; let dayPrice = 80; let quoteCarts = 0; let unit = 1000; let lowerEmails = false; let odd = false; let bulk = 0; let split = false; let gone = ''; let lists = 0; let closed: any[] | null = null; let said = ''; let hours: Record<string, any> | null = null;
// A limit Medusa puts on manual MoMo (its CM-045), and the call that answers with it.
let momoRule: { at: 'session' | 'complete'; message: string } | null = null;
const basket = new Map<string, any>(); const orders = new Map<string, any>(); const momos = new Map<string, any>(); const sent: any[] = [];
const goodsOf = (cart: any) => cart.items.reduce((sum: number, i: any) => sum + lineOf(i), 0);
/** Medusa's quantity price: from three of the same, each costs `bulk` less. */
function lineOf(i: any) { return i.quantity * (i.quantity >= 3 ? unit - bulk : unit); }
const itemsOf = (cart: any) => (split ? {} : { items: cart.items.map((i: any) => ({ variant_id: i.variant_id, quantity: i.quantity, unit_price: lineOf(i) / i.quantity, total: lineOf(i) })) });
const fees = (goods: number) => [
  ...(flat ? [{ id: 'cb-delivery', name: 'Delivery from Consolidated Businesses', amount: 30, type: { code: 'cb-delivery', description: 'Flat' } }] : []),
  ...(named ? [
    { id: 'cb-delivery-station', name: 'Outside Greater Accra, by bus from Consolidated Businesses', amount: 30, type: { code: 'cb-delivery-station', description: 'The station calls you with its fare.' } },
    { id: 'cb-delivery-next-day', name: 'Next-day delivery in Greater Accra from Consolidated Businesses', amount: goods >= 10000 ? 0 : 50, type: { code: 'cb-delivery-next-day', description: 'Order by 5:00 pm.' } },
    { id: 'cb-delivery-same-day', name: 'Same-day delivery in Greater Accra from Consolidated Businesses', amount: goods >= 10000 ? 0 : dayPrice, type: { code: 'cb-delivery-same-day', description: 'Order before 3:00 pm.' } },
  ] : []),
  ...(odd ? [{ id: 'cb-delivery-24h', name: 'Within 24 hours', amount: 60, type: { code: 'cb-delivery-24h' } }, { id: 'cb-delivery-drone', name: 'By drone', type: { code: 'cb-delivery-drone' } } as any] : []),
  { id: 'cb-pickup', name: 'Pick up at the Consolidated Businesses store', amount: 0, type: { code: 'cb-pickup', description: 'Free.' } },
  { id: 'other-delivery-same-day', name: 'Same-day delivery from Other', amount: 5, type: { code: 'other-delivery-same-day' } },
];
const view = (id: string) => {
  const m = momos.get(id);
  return { order_id: id, status: m.status, amount: orders.get(id).total, currency_code: 'ghs', expires_at: new Date(m.ends).toISOString(), seconds_left: 600, can_extend: m.canExtend, extended: m.extended, transaction_id: null, reason: m.reason ?? null,
    account: { name: 'Test Shop', number: '0550000000', network: 'MTN Mobile Money' }, check_hours: null, message: `msg:${m.status}`, ...(m.knows ? { can_cancel: m.status === 'awaiting_payment', cancelled_by: m.by ?? null } : {}) };
};
const fetcher = async (url: string, init: any = {}) => {
  const at = new URL(url); const path = at.pathname; const body = init.body ? JSON.parse(init.body) : null;
  if (path === '/store/regions') return Response.json({ regions: [{ id: 'reg', currency_code: 'ghs' }] });
  if (path === '/store/products') lists++;
  if (path === '/store/carts' && gone) return Response.json({ type: 'not_allowed', message: gone }, { status: 400 });
  if (path === '/store/products') return Response.json({ products: [product, second], count: 2 });
  if (path === '/store/payment-providers') return Response.json({ payment_providers: [{ id: 'pp_paystack_paystack' }, ...(momoOn ? [{ id: 'pp_momo_momo' }] : [])] });
  if (path === '/store/carts') { const id = `cart_${++carts}`; basket.set(id, body); if (body.metadata.matlao_quote) quoteCarts++; return Response.json({ cart: { id, total: goodsOf(body), ...itemsOf(body) } }); }
  if (path === '/store/shipping-options') {
    // As Medusa does: metadata only when the request asks for it. The shop team puts the days on every choice's own terms.
    const extra = (o: any) => hours?.[o.id] && at.searchParams.get('fields') === '+metadata' ? { ...o, metadata: { cetech_delivery: hours[o.id] } } : (closed && at.searchParams.get('fields') === '+metadata' ? { ...o, type: { ...o.type, description: `${o.type.description ?? ''}${said}` }, metadata: { cetech_delivery: { closed } } } : o);
    return Response.json({ shipping_options: fees(goodsOf(basket.get(at.searchParams.get('cart_id')!))).map(extra) });
  }
  const cart = /^\/store\/carts\/(cart_\d+)\/(.+)$/.exec(path);
  if (cart?.[2] === 'shipping-methods') { const b = basket.get(cart[1]); const goods = goodsOf(b); b.option = body.option_id; b.fee = fees(goods).find((o) => o.id === body.option_id)!.amount; return Response.json({ cart: { id: cart[1], total: goods + b.fee, shipping_total: b.fee, ...itemsOf(b) } }); }
  if (path === '/store/payment-collections') return Response.json({ payment_collection: { id: body.cart_id } });
  const session = /payment-collections\/(cart_\d+)\/payment-sessions$/.exec(path);
  if (session && momoRule?.at === 'session' && body.provider_id === 'pp_momo_momo') return Response.json({ type: 'not_allowed', message: momoRule.message }, { status: 400 });
  if (session) { basket.get(session[1]).provider = body.provider_id; return Response.json({ payment_collection: { payment_sessions: [{ provider_id: body.provider_id, data: body.provider_id === 'pp_momo_momo' ? {} : { paystackTxAuthorizationUrl: 'https://checkout.paystack.com/x' } }] } }); }
  if (cart?.[2] === 'complete') {
    const b = basket.get(cart[1]);
    if (b.provider !== 'pp_momo_momo') return Response.json({ type: 'cart', error: { message: 'not paid' } });
    if (momoRule?.at === 'complete') return Response.json({ type: 'not_allowed', message: momoRule.message }, { status: 400 });
    if (soldOut) return Response.json({ message: 'Some variant does not have the required inventory' }, { status: 400 });
    const id = `order_${cart[1]}`;
    orders.set(id, { id, email: lowerEmails ? b.email.toLowerCase() : b.email, display_id: carts, total: goodsOf(b) + b.fee, currency_code: 'ghs', status: 'pending', payment_status: 'authorized', fulfillment_status: 'not_fulfilled', payment_collections: [{ captured_amount: 0, refunded_amount: 0 }] });
    momos.set(id, { status: 'awaiting_payment', ends: Date.now() + 900_000, canExtend: false, extended: false });
    return Response.json({ type: 'order', order: orders.get(id) });
  }
  const momo = /^\/store\/momo\/([^/]+)(?:\/(.+))?$/.exec(path);
  if (momo) {
    const m = momos.get(momo[1]); const email = body?.email ?? at.searchParams.get('email');
    if (!m || email !== orders.get(momo[1]).email) return Response.json({ message: 'No MoMo payment for this order and email.' }, { status: 404 });
    if (momo[2] === 'extend') { if (!m.canExtend) return Response.json({ message: 'The time can be extended when 5 minutes or fewer are left.' }, { status: 409 }); m.extended = true; m.canExtend = false; m.ends += 900_000; }
    if (momo[2] === 'cancel') { if (m.status === 'submitted') return Response.json({ type: 'not_allowed', message: 'You have sent your payment for our check.' }, { status: 409 }); m.status = 'rejected'; m.by = 'shopper'; orders.get(momo[1]).status = 'canceled'; }
    if (momo[2] === 'proof') { sent.push(body); if (body.transaction_id === 'USED123') return Response.json({ message: 'This transaction ID was already used for another order.' }, { status: 409 }); m.status = 'submitted'; }
    return Response.json({ momo: view(momo[1]) });
  }
  const read = /^\/store\/orders\/(.+)$/.exec(path);
  if (read) return orderDown ? new Response('down', { status: 502 }) : Response.json({ order: orders.get(read[1]) });
  return new Response('missing', { status: 404 });
};
const env = { MATLAO_BILLING_MODE: 'test', APP_ORIGIN: 'https://staging.example.test', MATLAO_SHOP_STORES: JSON.stringify([{ key: 'cetech', kind: 'medusa', mode: 'sell', label: 'CETECH', url: 'https://cetech.example.test', publishableKey: 'pk_0123456789abcdef0123' }]) };
const make = (extra: Record<string, string> = {}): any => new ShopService(database as any, null, { env: { ...env, ...extra }, fetcher: fetcher as any });
let shop = make();
const row = async (id: string) => (await sql.query('SELECT * FROM shop_orders WHERE id=$1', [id])).rows[0] as any;
const titles = async (a: any) => (await sql.query('SELECT title FROM notifications WHERE account_id=$1 ORDER BY created_at', [a.accountId])).rows.map((r: any) => r.title.replace(/ [0-9A-F]{8}\b| \d+\b/, ' #'));
async function buyer(quantity = 1) {
  const a = { identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName: 'Ama Mensah' };
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [a.accountId, a.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [a.identityId, 'https://users.example.test', a.identityId, a.accountId, a.displayName, `${a.accountId}@example.test`]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [a.identityId, a.accountId]);
  await shop.setQuantity(a, ITEM, { quantity });
  return a;
}
const same = { method: 'delivery', deliveryOption: 'delivery-same-day', market: 'GH', country: 'GH', area: 'Labone', phone: '024 123 4567', address: '12 Palm Street', accept: true };
const station = { ...same, deliveryOption: 'delivery-station', area: 'Tamale', address: 'Neoplan, Circle' };
const pickup = { method: 'pickup', deliveryOption: 'pickup', market: 'GH', accept: true };
async function momoOrder(body: any = { ...same, deliveryPrice: 80 }) {
  const who = await buyer(); const order = await shop.checkout(who, { ...body, payment: 'momo' });
  const medusaId = `order_cart_${carts}`;
  return { who, id: order.id as string, order, medusaId, m: momos.get(medusaId), o: orders.get(medusaId) };
}
const proof = { transactionId: ' 1234 5678 90 ', screenshot: PNG };
/** The worker sees the confirmation twice, minutes apart, with no money either time. */
async function confirmedForMinutes(id: string) {
  await shop.completeMedusa(id, true); assert.equal((await row(id)).stage, 'awaiting-payment', 'the money may be a moment behind');
  shop.momoDoubts.set(id, { of: 'unfunded', at: 0 }); await shop.completeMedusa(id, true);
}
const old = (id: string) => sql.query("UPDATE shop_orders SET updated_at=now()-interval '5 minutes',created_at=now()-interval '30 hours' WHERE id=$1", [id]);

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  const all = (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort();
  for (const name of [...all, '0119_shop_delivery_options_momo.sql']) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
});
beforeEach(async () => { shop = make(); named = true; flat = true; momoOn = true; soldOut = false; orderDown = false; dayPrice = 80; unit = 1000; lowerEmails = false; odd = false; bulk = 0; split = false; gone = ''; momoRule = null; closed = null; said = ''; hours = null; await sql.query("UPDATE shop_orders SET stage='collected' WHERE stage='awaiting-payment'"); });

test('the migration moves the pickup desk only where it was still the first example', async () => {
  const desk = async () => (await sql.query("SELECT value->>'pickupDesk' AS d FROM commercial_settings WHERE key='shop'")).rows[0].d;
  assert.equal(await desk(), 'CETECH Ghana, School Junction, Ashaley Botwe');
  await sql.query(`UPDATE commercial_settings SET value=jsonb_set(value,'{pickupDesk}','"My desk"') WHERE key='shop'`);
  await pg.exec(await readFile(new URL('../migrations/0119_shop_delivery_options_momo.sql', import.meta.url), 'utf8'));
  assert.equal(await desk(), 'My desk');
  await sql.query(`UPDATE commercial_settings SET value=jsonb_set(value,'{pickupDesk}','"Osu pickup desk"') WHERE key='shop'`);
  await pg.exec(await readFile(new URL('../migrations/0119_shop_delivery_options_momo.sql', import.meta.url), 'utf8'));
  assert.equal(await desk(), 'CETECH Ghana, School Junction, Ashaley Botwe');
});

test('the choices come in order with their descriptions, without the old flat price or another seller', async () => {
  const who = await buyer();
  const { options, momo } = await shop.checkoutOptions(who, 'cetech');
  assert.deepEqual(options.map((o: any) => [o.code, o.price]), [['delivery-same-day', 80], ['delivery-next-day', 50], ['delivery-station', 30], ['pickup', 0]]);
  assert.equal(options[0].title, 'Same-day delivery in Greater Accra'); assert.equal(options[0].description, 'Order before 3:00 pm.');
  assert.equal(options[2].title, 'Outside Greater Accra, by bus'); assert.match(options[3].title, /Ashaley Botwe/);
  assert.equal(momo, true);
  // The basket Medusa prices for this names nobody.
  const quote = [...basket.values()].at(-1); assert.equal(quote.email, undefined); assert.deepEqual(quote.shipping_address, { country_code: 'gh' });
});

test('M-158: bag and order lines carry what Medusa charges, so they add up when several cost less', async () => {
  bulk = 100;
  const who = await buyer(3); await shop.setQuantity(who, OTHER, { quantity: 1 });
  const { goods, lines } = await shop.checkoutOptions(who, 'cetech');
  assert.equal(goods, 3700);
  assert.deepEqual(lines, [{ productId: ITEM, quantity: 3, amount: 2700 }, { productId: OTHER, quantity: 1, amount: 1000 }]);
  const order = await shop.checkout(who, { ...pickup, total: 3700 });
  assert.equal(order.goods, 3700);
  assert.deepEqual(order.lines.map((l: any) => [l.quantity, l.unitPrice, l.amount]).sort(), [[1, 1000, 1000], [3, 900, 2700]]);
  assert.deepEqual(new Set(order.lines.map((l: any) => l.source)), new Set(['cetech']), 'the rest of each line is kept');
});

test('M-158: a MoMo order keeps the amounts too, and running out of time puts the same bag back', async () => {
  bulk = 100;
  const who = await buyer(3);
  const order = await shop.checkout(who, { ...same, deliveryPrice: 80, payment: 'momo' });
  assert.deepEqual([order.lines[0].quantity, order.lines[0].amount, order.goods, order.amountDue], [3, 2700, 2700, 2780]);
  const m = momos.get(`order_cart_${carts}`); m.status = 'expired'; m.ends = Date.now() - 1000;
  Object.assign(orders.get(`order_cart_${carts}`), { status: 'canceled', payment_status: 'canceled' });
  await old(order.id); await shop.completeMedusa(order.id, true);
  assert.equal((await row(order.id)).stage, 'cancelled');
  assert.deepEqual((await shop.bag(who)).lines.map((l: any) => [l.productId, l.quantity, l.unitPrice]), [[ITEM, 3, 1000]]);
});

test('M-158: without line amounts from Medusa the listed prices stay', async () => {
  split = true;
  const who = await buyer(2);
  assert.equal((await shop.checkoutOptions(who, 'cetech')).lines, null);
  const order = await shop.checkout(who, pickup);
  assert.deepEqual([order.lines[0].unitPrice, order.lines[0].amount, order.goods], [1000, undefined, 2000]);
});

test('M-158: line amounts are rounded to add up, and refused when they do not make the total', () => {
  const cart = (items: any[]) => ({ id: 'c', items });
  const want = [{ variantId: 'a', quantity: 3 }, { variantId: 'b', quantity: 3 }];
  const thirds = cart([{ variant_id: 'a', quantity: 3, total: 10.005 }, { variant_id: 'b', quantity: 3, total: 10.005 }]);
  const amounts = medusaLineAmounts(thirds, want, 20.01)!;
  assert.equal(Math.round([...amounts.values()].reduce((x, y) => x + y, 0) * 100), 2001);
  assert.equal(medusaLineAmounts(cart([{ variant_id: 'a', quantity: 3, unit_price: 5 }]), [want[0]], 15)!.get('a'), 15);
  assert.equal(medusaLineAmounts(thirds, want, 25), null);
  assert.equal(medusaLineAmounts(cart([{ variant_id: 'a', quantity: 2, total: 20 }]), [want[0]], 20), null, 'another number than the bag');
  assert.equal(medusaLineAmounts(cart([{ variant_id: 'z', quantity: 3, total: 20 }]), [want[0]], 20), null);
  assert.equal(medusaLineAmounts({ id: 'c' }, want, 20), null);
});

test('M-181: an item with a title of its own for Matlao is named by it, though Medusa says its own', async () => {
  (product as any).metadata = { company: 'cb', cetech_local_texts: [{ kind: 'country', country: 'GH', locale: 'en-GH', only_here: false, text: { title: 'Body wave hair' } }] };
  try {
    const who = await buyer(); gone = 'Not sold in this shop: "Body wave bundle". Remove it from your basket to continue.';
    assert.equal((await shop.bag(who)).lines[0].title, 'Body wave hair');
    assert.equal(JSON.stringify(await shop.product(ITEM, who)).includes('storeTitle'), false, 'members never get the other title');
    await assert.rejects(shop.checkoutOptions(who, 'cetech'), /^ConflictException: Body wave hair is no longer sold here\./);
  } finally { product.metadata = { company: 'cb' }; }
});

test('M-158: an item that left the shop is named, and the shop list is read again', async () => {
  const who = await buyer(); await shop.setQuantity(who, OTHER, { quantity: 1 }); gone = 'Not sold in this shop: "Body wave bundle". Remove it from your basket to continue.';
  const before = lists;
  await assert.rejects(shop.checkoutOptions(who, 'cetech'), (e: any) => e.getStatus() === 409 && e.message === 'Body wave bundle is no longer sold here. Remove it from your bag to continue.');
  await shop.bag(who); assert.equal(lists, before + 1, 'the old list is forgotten');
  gone = 'Not sold in this shop: "Body wave bundle", "Satin scarf". Remove them from your basket to continue.';
  await assert.rejects(shop.checkoutOptions(who, 'cetech'), /Body wave bundle and Satin scarf are no longer sold here\. Remove them/);
  gone = 'Not sold in this shop: "Body wave bundle" (Red) and "Body wave bundle" (18"). Remove them from your basket to continue.';
  await assert.rejects(shop.checkoutOptions(who, 'cetech'), /^ConflictException: Body wave bundle is no longer sold here\./, 'named once, whatever Medusa adds to the title');
  gone = 'Not sold in this shop'; await assert.rejects(shop.checkoutOptions(who, 'cetech'), /An item in your bag is no longer sold here/);
  gone = 'Something else'; await assert.rejects(shop.checkoutOptions(who, 'cetech'), (e: any) => e.getStatus() === 503);
});

test('days without delivery stand beside next-day and same-day only, and are said once', async () => {
  const date = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  closed = [{ date, name: 'A holiday' }]; said = ` ${closedNotice([date])}`;
  const { options } = await shop.checkoutOptions(await buyer(), 'cetech');
  assert.deepEqual(options.map((o: any) => [o.code, o.notice]), [['delivery-same-day', closedNotice([date])], ['delivery-next-day', closedNotice([date])], ['delivery-station', ''], ['pickup', '']]);
  assert.match(options[0].notice, /^No deliveries on \w+ \d+ \w+\.$/);
  assert.equal(options[0].description, 'Order before 3:00 pm.');
});

test('the closed-days line: a week before, Ghana time, several days, and never a wrong date', () => {
  const at = (iso: string) => new Date(iso); const soonNotice = (days: string[], now: Date) => closedNotice(soonClosed(days, now)); const day = ['2027-01-01'];
  assert.equal(soonNotice(day, at('2026-12-24T23:59:59Z')), '');
  assert.equal(soonNotice(day, at('2026-12-25T00:00:00Z')), 'No deliveries on Friday 1 January.');
  assert.equal(soonNotice(day, at('2027-01-01T23:59:59Z')), 'No deliveries on Friday 1 January.');
  assert.equal(soonNotice(day, at('2027-01-02T00:00:00Z')), '');
  assert.equal(soonNotice(['2027-03-26', '2027-03-29'], at('2027-03-24T10:00:00Z')), 'No deliveries on Friday 26 March and Monday 29 March.');
  assert.equal(soonNotice(['2026-12-25', '2026-12-26', '2027-01-01', '2027-01-07'], at('2026-12-25T10:00:00Z')), 'No deliveries on Friday 25 December, Saturday 26 December and Friday 1 January.');
  const from = (list: unknown) => closedDays({ cetech_delivery: { closed: list } });
  assert.deepEqual(from([{ date: '2027-03-29' }, { date: '2027-01-01', name: "New Year's Day" }, { date: '2027-01-01' }]), ['2027-01-01', '2027-03-29']);
  assert.deepEqual(from([{ date: '2027-02-30' }, { date: '2027-13-01' }, { date: '1 January' }, { date: 20270101 }, null, 'x']), []);
  for (const bad of [undefined, null, 'x', {}, { cetech_delivery: null }, { cetech_delivery: { closed: 'x' } }]) assert.deepEqual(closedDays(bad), []);
});

// The values Medusa sends (CETECH_Medusa issue 52, 25 December), with its list of closed days (CM-048).
const SAME = { arrives: 'same_day', order_by: '15:00', counted_from: 'payment', free_before: '13:00', closed_weekdays: ['sunday'], closed: [], timezone: 'Africa/Accra' };
const NEXT = { ...SAME, arrives: 'next_working_day', order_by: '17:00', free_before: null };
const terms = (values: object) => deliveryTerms({ cetech_delivery: values });

test('the day an order arrives, counted as ERPNext counts it', () => {
  const says = (kind: 'same-day' | 'next-day', iso: string, closed: string[] = [], free = false) => arrivalWords(deliveryDay(kind, terms({ ...(kind === 'same-day' ? SAME : NEXT), closed: closed.map((date) => ({ date, name: 'A holiday' })) }), free, new Date(iso)));
  // Monday 28 December 2026, the opening day.
  assert.equal(says('same-day', '2026-12-28T14:59:59Z'), 'Arrives today, Monday 28 December, if you pay before 3:00 pm.');
  assert.equal(says('same-day', '2026-12-28T15:00:00Z'), 'Arrives tomorrow, Tuesday 29 December.');
  assert.equal(says('same-day', '2026-12-28T12:59:59Z', [], true), 'Arrives today, Monday 28 December, if you pay before 1:00 pm.');
  assert.equal(says('same-day', '2026-12-28T13:00:00Z', [], true), 'Arrives tomorrow, Tuesday 29 December.');
  assert.equal(says('same-day', '2026-12-27T09:00:00Z'), 'Arrives tomorrow, Monday 28 December.', 'a Sunday');
  assert.equal(says('next-day', '2026-12-28T17:00:00Z'), 'Arrives tomorrow, Tuesday 29 December, if you pay by 5:00 pm.');
  assert.equal(says('next-day', '2026-12-28T17:00:59Z'), 'Arrives tomorrow, Tuesday 29 December, if you pay by 5:00 pm.', 'the whole minute counts');
  assert.equal(says('next-day', '2026-12-28T17:01:00Z'), 'Arrives on Wednesday 30 December.');
  // Saturday at any hour and Sunday by 5 pm: Monday. Sunday evening: Tuesday.
  assert.equal(says('next-day', '2026-12-26T10:00:00Z'), 'Arrives on Monday 28 December.');
  assert.equal(says('next-day', '2026-12-26T20:00:00Z'), 'Arrives on Monday 28 December.');
  assert.equal(says('next-day', '2026-12-27T16:00:00Z'), 'Arrives tomorrow, Monday 28 December, if you pay by 5:00 pm.');
  assert.equal(says('next-day', '2026-12-27T18:00:00Z'), 'Arrives on Tuesday 29 December.');
  // The teams' shared test for 1 January (Delivery Engine issue 285).
  const newYear = ['2027-01-01'];
  assert.equal(says('next-day', '2026-12-30T18:00:00Z', newYear), 'Arrives on Saturday 2 January.');
  assert.equal(says('next-day', '2026-12-31T10:00:00Z', newYear), 'Arrives on Saturday 2 January.');
  assert.equal(says('same-day', '2027-01-01T09:00:00Z', newYear), 'Arrives tomorrow, Saturday 2 January.');
  assert.equal(says('next-day', '2026-12-31T10:00:00Z'), 'Arrives tomorrow, Friday 1 January, if you pay by 5:00 pm.', 'open that day');
});

test('a day the shop opens has delivery, on a Sunday and on a holiday too', () => {
  const sunday = '2027-01-03'; const newYear = '2027-01-01'; const list = (...days: string[]) => days.map((date) => ({ date, name: 'A day' }));
  const says = (iso: string, closed: unknown, open: unknown) => arrivalWords(deliveryDay('next-day', terms({ ...NEXT, closed, open }), false, new Date(iso)));
  assert.equal(says('2027-01-02T10:00:00Z', [], list(sunday)), 'Arrives tomorrow, Sunday 3 January, if you pay by 5:00 pm.');
  assert.equal(says('2027-01-02T10:00:00Z', [], []), 'Arrives on Monday 4 January.');
  assert.equal(says('2026-12-31T10:00:00Z', list(newYear), list(newYear)), 'Arrives tomorrow, Friday 1 January, if you pay by 5:00 pm.', 'open wins over closed');
  // Nor does the notice say that such a day has none.
  const both = { cetech_delivery: { closed: list(newYear, '2027-03-26'), open: list(newYear) } };
  assert.deepEqual(closedDays(both), ['2027-03-26']); assert.deepEqual(closedDaysOrUnknown(both), ['2027-03-26']);
  // Not sent, as today: no such day. Sent but unreadable: no day is promised.
  assert.deepEqual(terms({ ...NEXT, open: undefined })!.closed, []); assert.deepEqual(terms({ ...NEXT, open: null })!.closed, []);
  for (const open of ['x', {}, [null], ['2027-01-03'], [{ date: '03-01-2027' }]]) assert.equal(terms({ ...NEXT, open })!.closed, null);
});

test('no day is named when the shop does not say its hours, or says them badly', () => {
  for (const bad of [{}, { ...SAME, order_by: '3 pm' }, { ...SAME, order_by: '25:00' }, { ...SAME, free_before: 13 }, { ...SAME, counted_from: null }, { ...SAME, closed_weekdays: null }, { ...SAME, closed_weekdays: ['Sun'] }, { ...SAME, timezone: 'Mars/Base' }]) assert.equal(terms(bad), null);
  for (const bad of [undefined, null, 'x', { cetech_delivery: null }, { cetech_delivery: 'x' }]) assert.equal(deliveryTerms(bad), null);
  const all = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  // The shop's own word on the minute itself wins over what the kind of delivery usually means.
  const minute = (kind: 'same-day' | 'next-day', base: object, included: unknown, iso: string) => arrivalWords(deliveryDay(kind, terms({ ...base, included }), false, new Date(iso)));
  assert.equal(minute('same-day', SAME, true, '2026-12-28T15:00:59Z'), 'Arrives today, Monday 28 December, if you pay by 3:00 pm.');
  assert.equal(minute('same-day', SAME, false, '2026-12-28T15:00:00Z'), 'Arrives tomorrow, Tuesday 29 December.');
  assert.equal(minute('next-day', NEXT, false, '2026-12-28T16:59:59Z'), 'Arrives tomorrow, Tuesday 29 December, if you pay before 5:00 pm.');
  assert.equal(minute('next-day', NEXT, false, '2026-12-28T17:00:00Z'), 'Arrives on Wednesday 30 December.');
  assert.equal(minute('next-day', NEXT, 'yes', '2026-12-28T12:00:00Z'), '', 'unreadable, so no day is named');
  const kept = terms({ ...NEXT, included: false });
  assert.deepEqual(storedTerms(JSON.parse(JSON.stringify(kept))), kept, 'an order keeps the word it was placed with');
  assert.equal(deliveryDay('same-day', terms({ ...SAME, closed_weekdays: all }), false), null, 'never a day');
  assert.equal(deliveryDay('station', terms(SAME), false), null); assert.equal(deliveryDay('pickup', terms(SAME), false), null);
  // The shop's own clock counts: 23:30 in Accra is already the next day in Lagos.
  assert.equal(deliveryDay('same-day', terms({ ...SAME, timezone: 'Africa/Lagos' }), false, new Date('2026-12-28T23:30:00Z'))!.date, '2026-12-29');
});

test('same-day is offered only while it can arrive today, and there is always a way to buy', () => {
  const everyone = { delivery: true, station: true, pickup: true };
  const option = (code: string, amount: number, values: object | null) => ({ id: code, name: code, amount, code, description: '', terms: values && terms(values) });
  const same = option('cb-delivery-same-day', 80, SAME); const next = option('cb-delivery-next-day', 50, NEXT); const bus = option('cb-delivery-station', 30, null);
  const kinds = (options: any[], iso: string) => deliveryOptions(options, 'cb', everyone, 'Desk', new Date(iso)).map((o) => o.kind);
  assert.deepEqual(kinds([same, next, bus], '2026-12-28T14:00:00Z'), ['same-day', 'next-day', 'station']);
  for (const late of ['2026-12-28T15:00:00Z', '2026-12-28T23:30:00Z', '2026-12-27T09:00:00Z']) assert.deepEqual(kinds([same, next, bus], late), ['next-day', 'station']);
  assert.deepEqual(kinds([{ ...same, amount: 0 }, { ...next, amount: 0 }], '2026-12-28T14:00:00Z'), ['next-day'], 'free: from 1 pm');
  assert.deepEqual(kinds([same, bus], '2026-12-28T20:00:00Z'), ['same-day', 'station'], 'no next-day: it stays, with its real day');
  // Without a readable list of closed days nothing is promised, but same-day still leaves once its hour is over.
  const { closed: _, ...unsaid } = SAME;
  for (const values of [unsaid, ...[null, 'x', {}, [{ date: '01-01-2027' }], [{ date: '2027-01-01T00:00:00Z' }], ['2027-01-01'], [{ date: '2027-01-01' }, null]].map((list) => ({ ...SAME, closed: list }))]) {
    const nextToo = { ...values, order_by: '17:00', free_before: null };
    const at = (iso: string) => deliveryOptions([option('cb-delivery-same-day', 80, values), option('cb-delivery-next-day', 50, nextToo)], 'cb', everyone, 'Desk', new Date(iso)).map((o) => [o.kind, o.day, o.arrives]);
    assert.deepEqual(at('2026-12-31T10:00:00Z'), [['same-day', null, ''], ['next-day', null, '']]);
    assert.deepEqual(at('2026-12-31T20:00:00Z'), [['next-day', null, '']]);
  }
  assert.deepEqual(kinds([option('cb-delivery-same-day', 80, null), next], '2026-12-28T20:00:00Z'), ['same-day', 'next-day'], 'no hours known: as before');
});

test('the day the member saw is checked before paying, and an order is never refused for the hour', async () => {
  // A zone where it is about noon now, so the test reads the same at every hour.
  const ahead = new Date().getUTCHours() - 12; const timezone = `Etc/GMT${ahead < 0 ? '-' : '+'}${Math.abs(ahead)}`;
  const open = { order_by: '23:00', counted_from: 'payment', closed_weekdays: [], closed: [], timezone }; const over = { ...open, order_by: '01:00' };
  hours = { 'cb-delivery-same-day': open, 'cb-delivery-next-day': open };
  const who = await buyer(); const { options } = await shop.checkoutOptions(who, 'cetech');
  const today = options.find((o: any) => o.kind === 'same-day'); assert.match(today.arrives, /^Arrives today, /);
  // The hour passes while the page is open: the new day is said, nothing is charged and the bag stays.
  hours = { 'cb-delivery-same-day': over, 'cb-delivery-next-day': over };
  const sameDay = { ...same, deliveryOption: 'delivery-same-day', deliveryPrice: 80, deliveryDay: today.day };
  await assert.rejects(shop.checkout(who, sameDay), (e: any) => e.getStatus() === 409 && /^Same-day delivery can no longer arrive today\. Nothing was charged/.test(e.message));
  await assert.rejects(shop.checkout(who, { ...sameDay, deliveryOption: 'delivery-next-day', deliveryPrice: 50, deliveryDay: today.day }), (e: any) => e.getStatus() === 409 && /^This delivery now arrives on \w+ \d+ \w+\. Nothing was charged/.test(e.message));
  assert.equal((await shop.bag(who)).lines[0].quantity, 1);
  const later = (await shop.checkoutOptions(who, 'cetech')).options;
  assert.ok(!later.some((o: any) => o.kind === 'same-day')); const next = later.find((o: any) => o.kind === 'next-day'); assert.ok(next.day > today.day);
  // The new day goes through, and so does a page that names no day.
  assert.equal((await shop.checkout(who, { ...same, deliveryOption: 'delivery-next-day', deliveryPrice: 50, deliveryDay: next.day })).goodsPaymentUrl, 'https://checkout.paystack.com/x');
  await sql.query("UPDATE shop_orders SET stage='collected' WHERE stage='awaiting-payment'");
  assert.equal((await shop.checkout(await buyer(), { ...same, deliveryOption: 'delivery-next-day', deliveryPrice: 50 })).goodsPaymentUrl, 'https://checkout.paystack.com/x');
});

// A paid next-day order as the database gives it back.
const kept = (values: object = {}, more: object = {}) => ({ stage: 'ready-to-dispatch', delivery_option: 'delivery-next-day', delivery_quote: '50.00', created_at: '2026-12-28T09:00:00Z', goods_paid_at: '2026-12-28T16:59:00Z', delivered_at: null, delivery_terms: { ...JSON.parse(JSON.stringify(terms(NEXT))), ...values }, ...more });
test('an order says the day it was promised for, counted from the moment that counts', () => {
  assert.equal(promisedDay(kept()), '2026-12-29');
  assert.equal(promisedDay(kept({}, { goods_paid_at: '2026-12-28T17:01:00Z' })), '2026-12-30', 'paid after the hour');
  assert.equal(promisedDay(kept({}, { goods_paid_at: new Date('2026-12-28T17:01:00Z') })), '2026-12-30', 'a date as pg gives it');
  assert.equal(promisedDay(kept({}, { goods_paid_at: null })), null, 'not paid yet');
  assert.equal(promisedDay(kept({ countedFrom: 'order' }, { goods_paid_at: '2026-12-28T20:00:00Z' })), '2026-12-29', 'counted from the order');
  assert.equal(promisedDay(kept({ closed: ['2026-12-29'], open: [] })), '2026-12-30');
  // Same-day: free delivery has the earlier hour.
  const same = (quote: string) => promisedDay(kept(JSON.parse(JSON.stringify(terms(SAME))), { delivery_option: 'delivery-same-day', delivery_quote: quote, goods_paid_at: '2026-12-28T14:00:00Z' }));
  assert.equal(same('80.00'), '2026-12-28'); assert.equal(same('0.00'), '2026-12-29');
  for (const option of ['delivery-station', 'delivery', 'pickup', null]) assert.equal(promisedDay(kept({}, { delivery_option: option })), null);
});
test('the day shows while the goods are still to come, in the shop’s own time', () => {
  const at = (iso: string, more: object = {}, values: object = {}) => dueDay(kept(values, more), new Date(iso));
  assert.deepEqual(at('2026-12-28T18:00:00Z'), { date: '2026-12-29', words: 'tomorrow, Tuesday 29 December', passed: false });
  assert.deepEqual(at('2026-12-29T23:59:59Z'), { date: '2026-12-29', words: 'today, Tuesday 29 December', passed: false });
  assert.deepEqual(at('2026-12-30T00:00:00Z'), { date: '2026-12-29', words: 'on Tuesday 29 December', passed: true });
  assert.equal(at('2026-12-29T23:30:00Z', {}, { timezone: 'Africa/Lagos', orderBy: '18:00' })!.passed, true, 'already the next day there');
  assert.ok(at('2026-12-28T18:00:00Z', { stage: 'dispatched' }));
  assert.equal(at('2026-12-28T18:00:00Z', { stage: 'dispatched', delivered_at: '2026-12-28T17:30:00Z' }), null);
  for (const stage of ['awaiting-payment', 'needs-review', 'refund-pending', 'refunded', 'cancelled', 'collected', 'pickup', 'awaiting-quote']) assert.equal(at('2026-12-28T18:00:00Z', { stage }), null, stage);
});
test('kept terms that cannot be read show nothing', () => {
  assert.deepEqual(storedTerms(JSON.parse(JSON.stringify(terms(SAME)))), terms(SAME), 'what was kept is read back the same');
  for (const bad of [undefined, null, 'x', 5, [], {}]) assert.equal(promisedDay(kept({}, { delivery_terms: bad })), null);
  for (const bad of [{ orderBy: '5 pm' }, { freeBefore: 13 }, { countedFrom: 'today' }, { closedWeekdays: [7] }, { closedWeekdays: 'x' }, { closed: null }, { closed: ['1 January'] }, { closed: 'x' }, { open: ['x'] }, { open: {} }, { timezone: 'Mars/Base' }, { timezone: null }]) assert.equal(promisedDay(kept(bad)), null, JSON.stringify(bad));
});

test('checkout keeps the terms of a named day, and a MoMo order counts from the confirmation', async () => {
  const open = { order_by: '23:59', counted_from: 'payment', closed_weekdays: [], closed: [], timezone: 'Africa/Accra' };
  hours = { 'cb-delivery-next-day': open, 'cb-delivery-station': open };
  const next = { ...same, deliveryOption: 'delivery-next-day', deliveryPrice: 50 };
  const { who, id, order, m, o } = await momoOrder(next);
  assert.deepEqual((await row(id)).delivery_terms, { orderBy: '23:59', freeBefore: null, countedFrom: 'payment', closedWeekdays: [], closed: [], open: [], timezone: 'Africa/Accra' });
  assert.equal(order.due, null, 'nothing is promised before the payment is confirmed');
  await sql.query("UPDATE shop_orders SET created_at=now()-interval '3 days' WHERE id=$1", [id]);
  await shop.sendMomoProof(who, id, proof); assert.equal((await shop.order(who, id)).due, null);
  m.status = 'confirmed'; o.payment_status = 'captured'; o.payment_collections = [{ captured_amount: 1050, refunded_amount: 0 }]; await shop.completeMedusa(id, true);
  const paid = await row(id); const day = new Date(new Date(paid.goods_paid_at).getTime() + 86_400_000).toISOString().slice(0, 10);
  assert.equal((await shop.order(who, id)).due.date, day, 'the day after the confirmation, not after the order');
  assert.equal((await shop.bag(who)).orders[0].due.date, day);
  const staff = await buyer(); await sql.query("INSERT INTO staff_roles(identity_id,role,granted_by) VALUES($1,'admin',$1)", [staff.identityId]);
  assert.equal((await shop.adminOrder(staff, id)).order.due.date, day);
  assert.equal((await shop.adminOrders(staff, { show: 'send' })).orders.find((x: any) => x.id === id).due.date, day);
  // No day was named, so none is kept: a bus station, and a shop that does not send its closed days.
  const stationOrder = await shop.checkout(await buyer(), { ...station, deliveryPrice: 30 }); assert.equal((await row(stationOrder.id)).delivery_terms, null);
  const { closed: _, ...unsaid } = open; hours = { 'cb-delivery-next-day': unsaid };
  const plain = await shop.checkout(await buyer(), next); assert.equal((await row(plain.id)).delivery_terms, null);
});

test('an order that staff continue after a check names no day, because when it was paid is not known', async () => {
  hours = { 'cb-delivery-next-day': { ...NEXT, closed_weekdays: [] } };
  const { id, m, o } = await momoOrder({ ...same, deliveryOption: 'delivery-next-day', deliveryPrice: 50 });
  assert.ok((await row(id)).delivery_terms); m.status = 'confirmed'; await confirmedForMinutes(id);
  o.payment_collections = [{ captured_amount: 1050, refunded_amount: 0 }];
  const staff = await buyer(); await sql.query("INSERT INTO staff_roles(identity_id,role,granted_by) VALUES($1,'admin',$1)", [staff.identityId]);
  const order = await shop.act(staff, id, { action: 'resume' }, true); assert.equal(order.stage, 'ready-to-dispatch'); assert.equal(order.due, null);
});

test('a closed day further than a week ahead stays in the shop’s words', () => {
  const now = new Date('2026-12-28T10:00:00Z'); const closed = ['2027-01-01', '2027-03-26'];
  const choice = (description: string) => { const [o] = deliveryOptions([{ id: 'so_1', name: 'Next day', amount: 50, code: 'cb-delivery-next-day', description, closed }], 'cb', { delivery: true, station: true, pickup: true }, 'Desk', now); return [o.notice, o.description]; };
  const notice = 'No deliveries on Friday 1 January.';
  for (const kept of ['Order by 5 pm. No deliveries on Friday 1 January and Friday 26 March.', 'Order by 5 pm. No deliveries on Friday 26 March.']) assert.deepEqual(choice(kept), [notice, kept]);
  assert.deepEqual(choice(`Order by 5 pm. ${notice}`), [notice, 'Order by 5 pm.']);
});

test('only a sentence the notice already covers leaves the shop’s words', () => {
  const said = (text: string, days = ['2027-01-01', '2027-01-04']) => withoutClosed(text, days);
  assert.equal(said('Order by 5:00 pm. No deliveries on Friday 1 January. Free from GHS 10,000.'), 'Order by 5:00 pm. Free from GHS 10,000.');
  assert.equal(said('No deliveries on Friday 1 January and Monday 4 January. We call first.'), 'We call first.');
  assert.equal(said('Order by 5 pm. No deliveries on Friday, 1 January 2027.'), 'Order by 5 pm.');
  for (const kept of ['No deliveries on Sundays.', 'No deliveries on Sundays and Friday 1 January.', 'No deliveries on Monday 11 January.']) assert.equal(said(kept), kept);
});

test('prices are read again when the bag changes, and drop to zero from GHS 10,000', async () => {
  const who = await buyer(9); const start = quoteCarts;
  assert.equal((await shop.checkoutOptions(who, 'cetech')).options[1].price, 50);
  await shop.checkoutOptions(who, 'cetech'); assert.equal(quoteCarts, start + 1, 'the same bag asks Medusa once a minute');
  await shop.setQuantity(who, ITEM, { quantity: 10 });
  const { options } = await shop.checkoutOptions(who, 'cetech');
  assert.deepEqual(options.map((o: any) => o.price), [0, 0, 30, 0]); assert.equal(quoteCarts, start + 2);
});

test('before Medusa has the new choices, the plain delivery still works as today', async () => {
  named = false; momoOn = false; const who = await buyer();
  const read = await shop.checkoutOptions(who, 'cetech');
  assert.deepEqual(read.options.map((o: any) => o.code), ['delivery', 'pickup']); assert.equal(read.momo, false);
  const { deliveryOption: _, ...before } = same;
  assert.equal((await shop.checkout(who, before)).quote, 30);
});

test('checkout charges the chosen option; a price that moved is shown again before paying', async () => {
  const who = await buyer();
  const order = await shop.checkout(who, { ...same, deliveryPrice: 80 });
  assert.equal(order.quote, 80); assert.equal(order.amountDue, 1080); assert.equal(order.deliveryOption.name, 'Same-day delivery in Greater Accra'); assert.equal(order.payment, 'paystack'); assert.ok(order.goodsPaymentUrl);
  dayPrice = 90; const other = await buyer();
  await assert.rejects(shop.checkout(other, { ...same, deliveryPrice: 80 }), (e: any) => e.getStatus() === 409 && /GHS 90\.00.*back in your bag/.test(e.message));
  assert.equal((await shop.bag(other)).lines.length, 1);
});

test('a choice Medusa no longer has, or that does not match the method, is refused with the bag kept', async () => {
  named = false; const who = await buyer();
  await assert.rejects(shop.checkout(who, same), (e: any) => e.getStatus() === 409 && /choices changed/.test(e.message));
  assert.equal((await shop.bag(who)).lines.length, 1);
  await assert.rejects(shop.checkout(who, { ...same, deliveryOption: 'pickup' }), /Choose how/);
  await assert.rejects(shop.checkout(who, { ...same, deliveryOption: "x' OR 1" }), /Choose how/);
  // An older page, or a request for the flat price, once the named choices are there: switched off or not.
  named = true; const { deliveryOption: _, ...before } = same;
  for (const on of [true, false]) { flat = on; await assert.rejects(shop.checkout(who, before), /reload the page/); await assert.rejects(shop.checkout(who, { ...same, deliveryOption: 'delivery' }), /reload the page/); }
});

test('a named choice that cannot be sold does not close the plain one', async () => {
  odd = true; named = false; const who = await buyer();
  assert.deepEqual((await shop.checkoutOptions(who, 'cetech')).options.map((o: any) => o.code), ['delivery', 'pickup']);
  assert.equal((await shop.checkout(who, { ...same, deliveryOption: 'delivery', deliveryPrice: 30 })).quote, 30);
});

test('the bus station choice takes any town and an Accra station; other deliveries keep the listed areas', async () => {
  const who = await buyer();
  await assert.rejects(shop.checkout(who, { ...same, area: 'Tamale' }), /don’t deliver to Tamale/);
  await assert.rejects(shop.checkout(who, { ...station, address: '' }), /bus station/);
  await assert.rejects(shop.checkout(who, { ...station, phone: '1' }), /the station can call/);
  const order = await shop.checkout(who, { ...station, whatsapp: '020 765 4321' });
  assert.deepEqual([order.area, order.address, order.quote, order.phone, order.whatsapp], ['Tamale', 'Neoplan, Circle', 30, '+233241234567', '233207654321']);
  const cart = basket.get(`cart_${carts}`);
  assert.equal(cart.shipping_address.address_1, 'Bus station: Neoplan, Circle'); assert.equal(cart.shipping_address.city, 'Tamale');
});

test('a pickup may leave a number for WhatsApp; it is cleared once the account is gone', async () => {
  const who = await buyer();
  await assert.rejects(shop.checkout(who, { ...pickup, phone: '12' }), /Ghana phone number/);
  const order = await shop.checkout(who, { ...pickup, phone: '0241234567' });
  assert.equal(order.phone, '+233241234567'); assert.match(order.area, /CETECH|desk/);
  await sql.query("UPDATE shop_orders SET stage='collected' WHERE id=$1", [order.id]);
  await sql.query("INSERT INTO account_deletions(id,account_id,requested_by,due_at,completed_at) VALUES($1,$2,$3,now()+interval '1 day',now())", [randomUUID(), who.accountId, who.identityId]);
  await shop.clearDeletedContacts();
  const after = await row(order.id); assert.equal(after.contact_phone, null); assert.notEqual(after.area, '');
});

test('a MoMo order is placed and held, and "authorized" never counts as paid', async () => {
  const { who, id, order } = await momoOrder();
  assert.equal(order.stage, 'awaiting-payment'); assert.equal(order.payment, 'momo'); assert.ok(order.orderNumber); assert.equal(order.goodsPaymentUrl, null); assert.ok(order.momoExpiresAt);
  for (let i = 0; i < 2; i++) { await old(id); await shop.tick(); }
  const kept = await row(id);
  assert.equal(kept.stage, 'awaiting-payment', 'neither paid nor closed by the one-day rule'); assert.equal(kept.goods_paid_at, null);
  const read = await shop.momo(who, id);
  assert.deepEqual([read.momo.amount, read.momo.account.number, read.momo.message, read.momo.canExtend], [1080, '0550000000', 'msg:awaiting_payment', false]);
  const stranger = await buyer(); await assert.rejects(shop.momo(stranger, id), /not found/);
});

test('the time is extended only when Medusa allows it, and its own words reach the member', async () => {
  const { who, id, m } = await momoOrder();
  await assert.rejects(shop.extendMomo(who, id), (e: any) => e.getStatus() === 409 && /5 minutes or fewer/.test(e.message));
  m.canExtend = true; const read = await shop.extendMomo(who, id);
  assert.equal(read.momo.extended, true); assert.ok(Date.parse(read.order.momoExpiresAt) > Date.now() + 25 * 60_000);
});

test('proof needs both parts, goes to Medusa, and is not kept in Matlao', async () => {
  const { who, id } = await momoOrder();
  await assert.rejects(shop.sendMomoProof(who, id, { screenshot: PNG }), /transaction ID/);
  await assert.rejects(shop.sendMomoProof(who, id, { transactionId: '1234567' }), /screenshot/);
  await assert.rejects(shop.sendMomoProof(who, id, { transactionId: 'USED123', screenshot: PNG }), /already used/);
  const read = await shop.sendMomoProof(who, id, proof);
  assert.equal(read.momo.status, 'submitted'); assert.ok(read.order.momoSubmittedAt); assert.equal(read.order.stage, 'awaiting-payment');
  assert.deepEqual([sent.at(-1).transaction_id, sent.at(-1).screenshot], ['1234567890', PNG]);
  const everything = JSON.stringify([await row(id), (await sql.query('SELECT * FROM audit_events')).rows]);
  assert.ok(!everything.includes('1234567890') && !everything.includes('iVBOR'));
  assert.throws(() => parseMomoProof({ transactionId: '1234567', screenshot: 'data:text/html;base64,AAAA' }), /PNG, JPEG or WebP/);
  assert.throws(() => parseMomoProof({ transactionId: '1234567', screenshot: 'data:image/png;base64,' + 'A'.repeat(2_000_000) }), /too large/);
});

test('a proof Medusa took is recorded even when the next read fails', async () => {
  const { who, id } = await momoOrder(); orderDown = true;
  const read = await shop.sendMomoProof(who, id, proof);
  assert.equal(read.momo.status, 'submitted'); assert.ok((await row(id)).momo_submitted_at);
});

test('confirmed with the full amount captured: paid once, told once', async () => {
  const { who, id, m, o } = await momoOrder(); await shop.sendMomoProof(who, id, proof);
  m.status = 'confirmed'; o.payment_status = 'captured'; o.payment_collections = [{ captured_amount: 1080, refunded_amount: 0 }];
  await old(id); await shop.tick(); await shop.momo(who, id);
  const paid = await row(id); assert.equal(paid.stage, 'ready-to-dispatch'); assert.ok(paid.goods_paid_at);
  assert.deepEqual(await titles(who), ['Payment received for order #']);
});

test('confirmed without the full amount goes to staff, and cannot be continued as paid', async () => {
  const { id, m, o } = await momoOrder();
  m.status = 'confirmed'; await confirmedForMinutes(id);
  assert.equal((await row(id)).stage, 'needs-review');
  const staff = await buyer(); await sql.query("INSERT INTO staff_roles(identity_id,role,granted_by) VALUES($1,'admin',$1)", [staff.identityId]);
  await assert.rejects(shop.act(staff, id, { action: 'resume' }, true), /does not show this order as paid/);
  o.payment_collections = [{ captured_amount: 1080, refunded_amount: 0 }];
  assert.equal((await shop.act(staff, id, { action: 'resume' }, true)).stage, 'ready-to-dispatch');
});

test('time runs out: cancelled, the bag comes back, the member is told', async () => {
  const { who, id, m } = await momoOrder(); m.status = 'expired'; await old(id); await shop.tick();
  const closed = await row(id); assert.equal(closed.stage, 'cancelled'); assert.equal(closed.note, 'msg:expired');
  const bag = await shop.bag(who); assert.equal(bag.lines.length, 1); assert.equal(bag.orders[0].checkingPayment, false);
  assert.deepEqual(await titles(who), ['MoMo order # closed']);
});

test('refused by staff, or cancelled on the order itself: closed with the reason, once', async () => {
  const a = await momoOrder(); await shop.sendMomoProof(a.who, a.id, proof); a.m.status = 'rejected'; a.m.reason = 'Amount was short';
  await shop.momo(a.who, a.id); await shop.momo(a.who, a.id);
  assert.match((await row(a.id)).note, /msg:rejected Reason: Amount was short/); assert.deepEqual(await titles(a.who), ['Order # was cancelled']);
  assert.equal((await shop.bag(a.who)).lines.length, 0, 'a payment was claimed, so the bag is left alone');
  const b = await momoOrder(); await shop.sendMomoProof(b.who, b.id, proof); b.o.status = 'canceled';
  await old(b.id); await shop.tick(); assert.equal((await row(b.id)).stage, 'cancelled');
});

test('a limit on MoMo in Medusa is told in its own words, the bag stays, and Paystack still works', async () => {
  const pieces = 'An order paid by Mobile Money can have at most 10 pieces of one product. Lower the number, or choose another way to pay.';
  const unpaid = 'You already have a Mobile Money order that is waiting for its payment or for our check. Finish that one first, or choose another way to pay.';
  for (const rule of [{ at: 'session', message: pieces }, { at: 'complete', message: unpaid }] as const) {
    const who = await buyer(2); const placed = orders.size; momoRule = rule;
    await assert.rejects(shop.checkout(who, { ...same, payment: 'momo' }), (e: any) => e.getStatus() === 409 && e.message === `${rule.message} Nothing was charged and your items are back in your bag.`);
    assert.equal(orders.size, placed); assert.equal((await shop.bag(who)).lines[0].quantity, 2);
    const paid = await shop.checkout(who, same); assert.equal(paid.payment, 'paystack'); assert.equal(paid.goodsPaymentUrl, 'https://checkout.paystack.com/x');
    momoRule = null;
  }
});

test('one unpaid MoMo order at a time; not offered means nothing is placed', async () => {
  const { who, id } = await momoOrder(); await shop.setQuantity(who, ITEM, { quantity: 1 });
  await assert.rejects(shop.checkout(who, { ...same, payment: 'momo' }), /already have an order waiting/);
  assert.equal((await shop.checkout(who, same)).payment, 'paystack');
  await shop.sendMomoProof(who, id, proof); await shop.setQuantity(who, ITEM, { quantity: 1 });
  assert.equal((await shop.checkout(who, { ...same, payment: 'momo' })).payment, 'momo');
  momoOn = false; const other = await buyer(); const placed = orders.size;
  await assert.rejects(shop.checkout(other, { ...same, payment: 'momo' }), /not offered right now/);
  momoOn = true; soldOut = true;
  await assert.rejects(shop.checkout(other, { ...same, payment: 'momo' }), /sold out.*back in your bag/s);
  assert.equal(orders.size, placed); assert.equal((await shop.bag(other)).lines.length, 1);
  shop = make({ MATLAO_BILLING_MODE: 'simulate' });
  await assert.rejects(shop.checkout(other, { ...same, payment: 'momo' }), /simulated/);
});

test('after a restart the email comes from the order; when Medusa is down nothing changes', async () => {
  const { who, id } = await momoOrder(); shop = make();
  assert.equal((await shop.momo(who, id)).momo.status, 'awaiting_payment');
  shop = make(); orderDown = true;
  const read = await shop.momo(who, id); assert.equal(read.momo, null); assert.equal(read.order.stage, 'awaiting-payment');
});

test('an option without a price is never shown', () => {
  const pure = deliveryOptions([{ id: 'x', name: 'Delivery', amount: Number.NaN, code: 'cb-delivery', description: '' }], 'cb', { delivery: true, station: true, pickup: true }, 'Desk');
  assert.deepEqual(pure, []);
});

test('changing the number of an item never makes checkout think the bag changed', async () => {
  const who = await buyer(1); await shop.setQuantity(who, OTHER, { quantity: 1 });
  for (const quantity of [3, 2]) await shop.setQuantity(who, ITEM, { quantity });
  const { lines } = await shop.bag(who); assert.equal(lines.length, 2);
  const order = await shop.checkout(who, { ...same, bagSnapshot: JSON.stringify(lines.map((l: any) => [l.productId, l.quantity, l.unitPrice])) });
  assert.equal(order.lines.length, 2);
});

const capture = (o: any, amount: number) => { o.payment_status = 'captured'; o.payment_collections = [{ captured_amount: amount, refunded_amount: 0 }]; };

test('the database refuses a paid MoMo order without checked money, so the previous release cannot make one', async () => {
  const { id } = await momoOrder();
  // What the release before M-151 runs once Medusa answers with the placed order.
  await assert.rejects(sql.query("UPDATE shop_orders SET stage='ready-to-dispatch',goods_paid_at=now(),delivery_paid_at=now(),version=version+1 WHERE id=$1 AND stage='awaiting-payment'", [id]), /shop_orders_momo_paid_check/);
  assert.equal((await row(id)).stage, 'awaiting-payment');
});

test('money staff already took wins over a MoMo time that ran out or a refusal', async () => {
  for (const status of ['expired', 'rejected', 'awaiting_payment']) {
    const { who, id, m, o } = await momoOrder(); m.status = status; capture(o, 1080);
    await shop.momo(who, id); assert.equal((await row(id)).stage, 'ready-to-dispatch', status); assert.ok((await row(id)).momo_captured_at);
  }
  const short = await momoOrder(); short.m.status = 'expired'; capture(short.o, 500);
  await shop.momo(short.who, short.id); assert.equal((await row(short.id)).stage, 'needs-review');
  const unread = await momoOrder(); unread.m.status = 'expired'; orderDown = true;
  await shop.momo(unread.who, unread.id); assert.equal((await row(unread.id)).stage, 'awaiting-payment', 'never closed without reading the order');
});

test('money taken after the order closed is found and goes to staff', async () => {
  const { who, id, m, o } = await momoOrder(); m.status = 'expired'; await shop.momo(who, id);
  await shop.recheckClosed(); assert.equal((await row(id)).stage, 'cancelled');
  capture(o, 1080); await sql.query('UPDATE shop_orders SET backend_checked_at=NULL WHERE id=$1', [id]);
  await shop.recheckClosed(); assert.equal((await row(id)).stage, 'needs-review');
  assert.equal((await titles(who)).at(-1), 'We received your payment for order #');
});

test('no refund is promised when no money was taken', async () => {
  const { who, id, m, o } = await momoOrder(); m.status = 'confirmed'; await confirmedForMinutes(id);
  assert.equal((await row(id)).stage, 'needs-review');
  o.status = 'canceled'; await shop.readBackMedusa();
  const after = await row(id); assert.equal(after.stage, 'cancelled'); assert.equal(after.refund_amount, null);
  assert.deepEqual(await titles(who), ['Order # was cancelled']);
});

test('a confirmation read before its money waits, and a slow read never pulls back a paid order', async () => {
  const { who, id, m, o } = await momoOrder(); m.status = 'confirmed';
  await shop.momo(who, id); await shop.act(who, id, { action: 'check-payment' }); assert.equal((await row(id)).stage, 'awaiting-payment');
  const stale = await row(id); capture(o, 1080); await shop.momo(who, id); assert.equal((await row(id)).stage, 'ready-to-dispatch');
  o.payment_collections = [{ captured_amount: 0, refunded_amount: 0 }];
  shop.momoDoubts.set(id, { of: 'unfunded', at: 0 }); await shop.syncMomo(stale, null, true); assert.equal((await row(id)).stage, 'ready-to-dispatch');
});

test('the total on the button is the total of the order', async () => {
  const who = await buyer(); await shop.bag(who); unit = 1200;
  const { goods } = await shop.checkoutOptions(who, 'cetech'); assert.equal(goods, 1200, "Medusa's own price, not the listed one");
  const placed = orders.size;
  await assert.rejects(shop.checkout(who, { ...same, deliveryPrice: 80, total: 1080, payment: 'momo' }), (e: any) => e.getStatus() === 409 && /GHS 1280\.00.*back in your bag/.test(e.message));
  assert.equal(orders.size, placed); assert.equal((await shop.bag(who)).lines.length, 1);
  assert.equal((await shop.checkout(who, { ...same, deliveryPrice: 80, total: 1280, payment: 'momo' })).amountDue, 1280);
});

test('an email Medusa keeps differently is read from the order', async () => {
  lowerEmails = true; const who = await buyer();
  await sql.query("UPDATE identities SET email=$2 WHERE id=$1", [who.identityId, `Ama.${who.accountId}@Example.test`]);
  const order = await shop.checkout(who, { ...same, payment: 'momo' });
  assert.equal((await shop.momo(who, order.id)).momo.status, 'awaiting_payment');
  assert.equal((await shop.sendMomoProof(who, order.id, proof)).momo.status, 'submitted');
});

test('once the order is paid, closed or with staff, nobody is shown an account to pay', async () => {
  const cases: [string, (x: any) => void, string][] = [
    ['captured', (x) => capture(x.o, 1080), 'ready-to-dispatch'], ['part captured', (x) => capture(x.o, 500), 'needs-review'],
    ['cancelled', (x) => { x.o.status = 'canceled'; }, 'cancelled'], ['captured, then expired', (x) => { x.m.status = 'expired'; capture(x.o, 1080); }, 'ready-to-dispatch'],
  ];
  for (const [name, change, stage] of cases) {
    const x = await momoOrder(); assert.ok((await shop.momo(x.who, x.id)).momo.account); change(x);
    for (let i = 0; i < 2; i++) { const read = await shop.momo(x.who, x.id); assert.equal(read.order.stage, stage, name); assert.equal(read.momo, null, name); }
  }
  // Paid, then cancelled and refunded: no page may go on saying the payment is confirmed.
  const back = await momoOrder(); back.m.status = 'confirmed'; capture(back.o, 1080);
  assert.equal((await shop.momo(back.who, back.id)).momo.status, 'confirmed');
  back.o.status = 'canceled'; await shop.readBackMedusa(); const refunding = await shop.momo(back.who, back.id);
  assert.deepEqual([refunding.order.stage, refunding.momo], ['refund-pending', null]);
  // Cancelled by the shop; MoMo's own time runs out later. The first reason stays.
  const shut = await momoOrder(); shut.o.status = 'canceled'; await shop.momo(shut.who, shut.id); shut.m.status = 'expired';
  const later = await shop.momo(shut.who, shut.id); assert.equal(later.momo, null); assert.match(later.order.note, /The shop cancelled/);
  const closed = await momoOrder(); closed.m.status = 'expired';
  assert.equal((await shop.momo(closed.who, closed.id)).momo.message, 'msg:expired', 'an ending both sides agree on keeps its own words');
});

test('a payment Medusa has no record of goes to staff after a day instead of waiting for ever', async () => {
  const { id, medusaId } = await momoOrder(); momos.delete(medusaId);
  await shop.completeMedusa(id, true); assert.equal((await row(id)).stage, 'awaiting-payment');
  await old(id); await shop.completeMedusa(id, true); assert.equal((await row(id)).stage, 'awaiting-payment', 'one such answer may be a restart');
  shop.momoDoubts.set(id, { of: 'unfunded', at: 0 }); await shop.completeMedusa(id, true); assert.equal((await row(id)).stage, 'awaiting-payment', 'another doubt has its own wait');
  shop.momoDoubts.set(id, { of: 'unknown', at: 0 }); await shop.completeMedusa(id, true); assert.equal((await row(id)).stage, 'needs-review');
});

test('the bag and the delivery step agree on what can be bought, even when the shelf is a few minutes behind (M-117)', async () => {
  const who = await buyer(2);
  const listed = shop.storeCache.get('cetech');
  shop.storeCache.set('cetech', { at: Date.now() - 5 * 60_000, products: listed.products.map((p: any) => ({ ...p, stock: 0, variations: p.variations?.map((v: any) => ({ ...v, stock: 0 })) })) });
  const { lines } = await shop.bag(who);
  assert.equal(lines[0].available, true, 'the bag asks for the list of the last minute');
  assert.equal((await shop.checkoutOptions(who, 'cetech')).options.length, 4);
});

test('a delivery can carry a WhatsApp number; it is kept in the account only when asked, and never over a saved one (M-178)', async () => {
  const saved = async (a: any) => (await sql.query('SELECT whatsapp_number AS n FROM accounts WHERE id=$1', [a.accountId])).rows[0].n;
  const who = await buyer();
  const order = await shop.checkout(who, { ...same, deliveryPrice: 80, whatsapp: '020 765 4321' });
  assert.equal(order.whatsapp, '233207654321');
  assert.equal(await saved(who), null, 'not kept without a yes');
  // Once the account is gone and the order finished, its number goes too.
  await sql.query("UPDATE shop_orders SET stage='dispatched' WHERE id=$1", [order.id]);
  const gone = (await sql.query("INSERT INTO account_deletions(id,account_id,requested_by,due_at,completed_at) VALUES($1,$2,$3,now()+interval '1 day',now()) RETURNING id", [randomUUID(), who.accountId, who.identityId])).rows[0].id;
  await shop.clearDeletedContacts();
  assert.equal((await row(order.id)).contact_whatsapp, null);
  await sql.query('DELETE FROM account_deletions WHERE id=$1', [gone]);
  await shop.setQuantity(who, ITEM, { quantity: 1 });
  await shop.checkout(who, { ...same, deliveryPrice: 80, whatsapp: '020 765 4321', saveWhatsapp: true });
  assert.equal(await saved(who), '233207654321');
  await shop.setQuantity(who, ITEM, { quantity: 1 });
  const other = await shop.checkout(who, { ...same, deliveryPrice: 80, whatsapp: '+44 7700 900123', saveWhatsapp: true });
  assert.deepEqual([other.whatsapp, await saved(who)], ['447700900123', '233207654321']);
  // A pickup's one number is a WhatsApp number; an empty one blocks nothing; a wrong one is refused before any order.
  const collects = await buyer();
  assert.equal((await shop.checkout(collects, pickup)).whatsapp, null);
  await shop.setQuantity(collects, ITEM, { quantity: 1 });
  await shop.checkout(collects, { ...pickup, phone: '024 123 4567', saveWhatsapp: true });
  assert.equal(await saved(collects), '233241234567');
  await shop.setQuantity(collects, ITEM, { quantity: 1 });
  await assert.rejects(shop.checkout(collects, { ...same, deliveryPrice: 80, whatsapp: '12' }), /WhatsApp number/);
});

test('one thing that can only be collected makes the order a pickup, and ask-first is never sold unasked (M-184)', async () => {
  const wish = async (word?: string) => { (product.metadata as any).cetech_delivery_wish = word; shop = make(); };
  try {
    const who = await buyer(); await shop.setQuantity(who, OTHER, { quantity: 1 });
    await wish('pick_up_only');
    const offer = await shop.checkoutOptions(who, 'cetech');
    assert.deepEqual([offer.options.map((o: any) => o.code), offer.pickupOnly], [['pickup'], ['Body wave bundle']]);
    await assert.rejects(shop.checkout(who, same), /can only be collected\. Choose pickup/);
    await wish('ask_first');
    await assert.rejects(shop.setQuantity(who, ITEM, { quantity: 2 }), /Ask the shop about Body wave bundle first/);
    await assert.rejects(shop.checkout(who, pickup), /Ask the shop/); await assert.rejects(shop.checkoutOptions(who, 'cetech'), /can’t be bought/);
    const line = (await shop.bag(who)).lines.find((l: any) => l.productId === ITEM);
    assert.deepEqual([line.available, line.askFirst], [false, true]);
    await wish('pick_up_only');
    assert.equal((await shop.checkout(who, pickup)).method, 'pickup');
  } finally { await wish(undefined); }
});

test('M-224: a MoMo order is cancelled by its member before any proof, and the items come back once', async () => {
  const { who, id, m } = await momoOrder();
  assert.equal((await shop.momo(who, id)).momo.canCancel, false, 'hidden until the shop can do it');
  m.knows = true; assert.equal((await shop.momo(who, id)).momo.canCancel, true);
  assert.equal((await shop.act(who, id, { action: 'cancel' })).stage, 'cancelled');
  const seen = await shop.momo(who, id); assert.equal(seen.momo.cancelledBy, 'shopper');
  assert.equal((await shop.act(who, id, { action: 'cancel' })).stage, 'cancelled');
  assert.equal((await shop.bag(who)).lines.length, 1); assert.deepEqual(await titles(who), []);
});

test('M-224: once proof was sent a MoMo order is not cancelled, whichever page says so', async () => {
  const { who, id, m } = await momoOrder(); m.knows = true; m.status = 'submitted';
  await assert.rejects(shop.act(who, id, { action: 'cancel' }), (e: any) => e.getStatus() === 409 && /for our check/.test(e.message));
  await shop.momo(who, id); await assert.rejects(shop.act(who, id, { action: 'cancel' }), /proof/);
  assert.equal((await row(id)).stage, 'awaiting-payment'); assert.equal((await shop.bag(who)).lines.length, 0);
});

test('an order that names a saved address goes there or nowhere, and keeps its own copy (M-243)', async () => {
  const a = await buyer(); const keep = new ShopPlaces(database as any);
  const home = { kind: 'address', name: 'Home', area: same.area, address: same.address, phone: same.phone };
  const { id } = await keep.add(a as any, home);
  assert.deepEqual((await shop.bag(a)).places.map((p: any) => p.name), ['Home']);
  const order = (more: any) => shop.checkout(a, { ...same, deliveryPrice: 80, payment: 'paystack', savedPlace: id, ...more });
  const none = async () => assert.equal((await sql.query('SELECT 1 FROM shop_orders WHERE account_id=$1', [a.accountId])).rows.length, 0);
  // The page still shows the words from before a change on another device.
  await keep.change(a as any, id, { ...home, address: '99 Other Road' });
  await assert.rejects(order({}), /saved address “Home” was changed/); await none();
  await assert.rejects(order({ savedPlace: randomUUID() }), /was removed/); await none();
  await assert.rejects(order({ savedPlace: 'home' })); await none();
  assert.equal((await shop.bag(a)).lines.length, 1, 'the bag is untouched');
  const made = await order({ address: '99 Other Road' });
  await keep.change(a as any, id, { ...home, address: '1 New Street' }); await keep.remove(a as any, id);
  assert.equal((await row(made.id)).delivery_address, '99 Other Road');
});
