import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { ShopService } from '../dist/shop/shop.service.js';
import { connectedStores, productFromWooStore } from '../dist/shop/stores.js';
import { productFromMedusa } from '../dist/shop/medusa.js';

// M-117: connected stores. Matlao sells from several Medusa and WooCommerce stores at once,
// one catalogue; a store is either "sell" (checkout in Matlao) or "redirect" (FLAIROC-style).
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
const ama = actor('Ama Mensah');
const kofi = actor('Kofi Asare');

const U = (n: number) => String(n).padStart(26, '0').replace(/^0/, 'A');
const P1 = `prod_${U(1)}`; const V1 = `variant_${U(11)}`;
const P2 = `prod_${U(2)}`; const V2a = `variant_${U(21)}`; const V2b = `variant_${U(22)}`;
const P3 = `prod_${U(3)}`; const V3 = `variant_${U(31)}`;
const price = (amount: number) => ({ calculated_amount: amount, currency_code: 'ghs' });
const medusaProducts = [
  // CETECH: one variant, so a simple product.
  { id: P1, title: 'Cordless drill 18 V', status: 'published', handle: 'cordless-drill', metadata: { company: 'cb', company_name: 'Consolidated Businesses', owner: 'cetech', owner_name: 'CETECH' }, options: [{ id: 'o1', title: 'Default', values: [{ value: 'Default' }] }],
    variants: [{ id: V1, manage_inventory: true, inventory_quantity: 4, calculated_price: price(450), options: [{ value: 'Default', option: { title: 'Default' } }] }], categories: [{ name: 'Tools' }] },
  // Consolidated Businesses: two sizes.
  { id: P2, title: 'Paint', status: 'published', handle: 'paint', metadata: { company: 'cb', company_name: 'Consolidated Businesses', owner: 'kingsales', owner_name: 'KingSales' }, options: [{ id: 'o2', title: 'Volume', values: [{ value: '4 l' }, { value: '10 l' }] }],
    variants: [
      { id: V2a, manage_inventory: true, inventory_quantity: 3, calculated_price: price(120), options: [{ value: '4 l', option: { title: 'Volume' } }] },
      { id: V2b, manage_inventory: false, calculated_price: price(260), options: [{ value: '10 l', option: { title: 'Volume' } }] },
    ] },
  // Sold under another company: a sell store whose seller is cb leaves it out (M-130, Medusa CM-025).
  { id: `prod_${U(4)}`, title: 'Router', status: 'published', metadata: { company: 'cetech', company_name: 'CETECH' }, variants: [{ id: `variant_${U(41)}`, manage_inventory: false, calculated_price: price(300) }] },
  // No company: left out, never guessed.
  { id: P3, title: 'Unlabelled', status: 'published', metadata: {}, variants: [{ id: V3, calculated_price: price(10) }] },
];
const wooStoreProducts = [
  { id: 7, name: 'Lace wig', permalink: 'https://wigs.example.test/product/lace-wig/', is_in_stock: true, prices: { price: '125000', currency_code: 'GHS', currency_minor_unit: 2 }, images: [{ src: 'https://wigs.example.test/w.jpg', alt: '' }], categories: [{ name: 'Wigs' }] },
  // A page on another host is never followed.
  { id: 8, name: 'Elsewhere', permalink: 'https://evil.example.test/x', is_in_stock: true, prices: { price: '100', currency_code: 'GHS', currency_minor_unit: 2 } },
];

const calls: string[] = [];
let cartTotal = 480; let shippingTotal = 30;
let completeAnswer: any = { type: 'cart', error: { message: 'Payment not yet confirmed.' } };
let failProducts = false;
let notSold = false;
let cartDown = false;
let payUrl = 'https://checkout.paystack.com/abc';
let cartNo = 0;
const fetcher = async (url: string, init: any = {}) => {
  const parsed = new URL(url);
  const method = init.method ?? 'GET';
  calls.push(`${method} ${parsed.host}${parsed.pathname}`);
  if (parsed.host === 'cetech.example.test') {
    assert.equal(init.headers['x-publishable-api-key'], 'pk_0123456789abcdef0123');
    if (parsed.pathname === '/store/regions') return Response.json({ regions: [{ id: 'reg_gh', currency_code: 'ghs' }] });
    if (parsed.pathname === '/store/products') return failProducts ? new Response('down', { status: 502 }) : Response.json({ products: medusaProducts, count: medusaProducts.length });
    if (parsed.pathname === '/store/carts' && method === 'POST' && cartDown) return new Response('bad gateway', { status: 502 });
    if (parsed.pathname === '/store/carts' && method === 'POST' && notSold) return Response.json({ type: 'not_allowed', message: 'Not sold in this shop' }, { status: 400 });
    if (parsed.pathname === '/store/carts' && method === 'POST') return Response.json({ cart: { id: `cart_${++cartNo}`, total: 0 } });
    if (parsed.pathname === '/store/shipping-options') return Response.json({ shipping_options: [
      { id: 'so_cd', name: 'Delivery from CETECH', amount: 30, type: { code: 'cetech-delivery' } },
      { id: 'so_cp', name: 'Pick up at the CETECH store', amount: 0, type: { code: 'cetech-pickup' } },
      { id: 'so_bd', name: 'Delivery from Consolidated Businesses', amount: 30, type: { code: 'cb-delivery' } },
      { id: 'so_bp', name: 'Pick up at the Consolidated Businesses store', amount: 0, type: { code: 'cb-pickup' } },
    ] });
    if (/^\/store\/carts\/cart_\d+\/shipping-methods$/.test(parsed.pathname)) return Response.json({ cart: { id: parsed.pathname.split('/')[3], total: cartTotal, shipping_total: shippingTotal } });
    if (parsed.pathname === '/store/payment-collections') return Response.json({ payment_collection: { id: 'pay_1' } });
    if (parsed.pathname === '/store/payment-collections/pay_1/payment-sessions') {
      const body = JSON.parse(init.body);
      return Response.json({ payment_collection: { payment_sessions: [{ provider_id: body.provider_id, data: body.provider_id === 'pp_system_default' ? {} : { paystackTxAuthorizationUrl: payUrl } }] } });
    }
    if (/^\/store\/carts\/cart_\d+\/complete$/.test(parsed.pathname)) return Response.json(completeAnswer);
  }
  if (parsed.host === 'wigs.example.test' && parsed.pathname === '/wp-json/wc/store/v1/products') return Response.json(wooStoreProducts);
  return new Response('missing', { status: 404 });
};
const stores = JSON.stringify([
  { key: 'cetech', kind: 'medusa', mode: 'sell', label: 'CETECH', url: 'https://cetech.example.test', publishableKey: 'pk_0123456789abcdef0123' },
  { key: 'wigs', kind: 'woocommerce', mode: 'redirect', label: 'Wig House', url: 'https://wigs.example.test' },
]);
const env = { MATLAO_BILLING_MODE: 'test', APP_ORIGIN: 'https://staging.example.test', MATLAO_SHOP_STORES: stores };
const fresh = (extra: Record<string, string> = {}) => new ShopService(database as any, null, { env: { ...env, ...extra }, fetcher: fetcher as any });

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  const all = (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort();
  // Every migration, then this feature's again: they must be safe to run twice.
  for (const name of [...all, '0068_shop_medusa.sql', '0069_store_fees.sql', '0070_store_sales_tracking.sql', '0073_shop_order_number.sql']) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const [index, account] of [ama, kofi].entries()) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, `stores${index}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
});

test('the list of connected stores is read safely; a bad entry is named and skipped', () => {
  const read = connectedStores({ MATLAO_SHOP_STORES: JSON.stringify([
    { key: 'cetech', kind: 'medusa', mode: 'sell', url: 'https://c.example.test', publishableKey: 'pk_0123456789abcdef0123' },
    { key: 'cetech', kind: 'medusa', mode: 'sell', url: 'https://d.example.test', publishableKey: 'pk_0123456789abcdef0123' },
    { key: 'Bad Key', kind: 'medusa', mode: 'sell' },
    { key: 'plain', kind: 'medusa', mode: 'sell', url: 'http://plain.example.test', publishableKey: 'pk_0123456789abcdef0123' },
    { key: 'wsell', kind: 'woocommerce', mode: 'sell', url: 'https://w.example.test' },
    { key: 'mred', kind: 'medusa', mode: 'redirect', url: 'https://m.example.test', publishableKey: 'pk_0123456789abcdef0123', productUrl: 'https://shop.example.test/products/{handle}' },
  ]) } as any);
  assert.deepEqual(read.stores.map((s) => `${s.key}:${s.kind}:${s.mode}`), ['cetech:medusa:sell', 'mred:medusa:redirect']);
  assert.equal(read.problems.length, 4);
  assert.match(read.problems.join(' '), /listed twice/);
  assert.match(read.problems.join(' '), /redirect mode for now/);
  // A plain-http WooCommerce store on this machine is accepted only outside production (local testing).
  const local = JSON.stringify([{ key: 'local', kind: 'woocommerce', mode: 'redirect', url: 'http://localhost:8088' }]);
  assert.deepEqual(connectedStores({ MATLAO_SHOP_STORES: local, NODE_ENV: 'development' } as any).stores.map((s) => s.key), ['local']);
  assert.deepEqual(connectedStores({ MATLAO_SHOP_STORES: local, NODE_ENV: 'production' } as any).stores, []);
  // The original WooCommerce store stays connected as "woo".
  const legacy = connectedStores({ WOOCOMMERCE_URL: 'https://shop.example.test', WOOCOMMERCE_CONSUMER_KEY: 'ck', WOOCOMMERCE_CONSUMER_SECRET: 'cs', WOOCOMMERCE_WEBHOOK_SECRET: 's' } as any);
  assert.deepEqual(legacy.stores.map((s) => s.key), ['woo']);
});

test('M-145: a redirect WooCommerce store can be limited to some categories', () => {
  const read = connectedStores({ MATLAO_SHOP_STORES: JSON.stringify([
    { key: 'flairoc', kind: 'woocommerce', mode: 'redirect', url: 'https://flairoc.example.test/intl', label: 'FLAIROC', categories: ['Wigs', ' hair  accessories '] },
    { key: 'bad', kind: 'woocommerce', mode: 'redirect', url: 'https://b.example.test', categories: [1, ''] },
  ]) } as any);
  assert.deepEqual(read.stores.map((s) => s.key), ['flairoc']);
  assert.deepEqual(read.stores[0].categories, ['wigs', 'hair accessories']);
  assert.match(read.problems.join(' '), /categories must be a list/);
  const item = (id: number, category: string) => ({ id, name: `Item ${id}`, permalink: `https://flairoc.example.test/intl/buy/item-${id}/`, prices: { price: '1500', currency_code: 'USD', currency_minor_unit: 2 }, categories: [{ name: category }] });
  const store = read.stores[0];
  assert.equal(productFromWooStore(item(1, 'Wigs') as any, store)?.id, 'wcs-flairoc-1');
  assert.equal(productFromWooStore(item(2, 'Hair Accessories') as any, store)?.category, 'Hair Accessories');
  assert.equal(productFromWooStore(item(3, 'Sewing Machines') as any, store), null);
  const open = { ...store, categories: undefined };
  assert.equal(productFromWooStore(item(3, 'Sewing Machines') as any, open)?.id, 'wcs-flairoc-3');
});

test('one catalogue: sell products from Medusa (company kept) and redirect products from WooCommerce', async () => {
  const catalog: any = await fresh().catalog();
  assert.equal(catalog.source, 'stores');
  const ids = catalog.products.map((p: any) => p.id);
  assert.deepEqual(ids, [`med-cetech-${V1}`, `med-cetech-${P2}`, 'wcs-wigs-7']);
  const drill = catalog.products[0];
  assert.equal(drill.company, 'cb');
  assert.deepEqual(drill.store, { key: 'cetech', label: 'CETECH', mode: 'sell' });
  const paint = catalog.products[1];
  assert.equal(paint.price, 120);
  assert.deepEqual(paint.owner, { code: 'kingsales', name: 'KingSales' });
  assert.deepEqual(drill.owner, { code: 'cetech', name: 'CETECH' });
  assert.deepEqual(paint.variations.map((v: any) => v.id), [`med-cetech-${P2}-${V2a}`, `med-cetech-${P2}-${V2b}`]);
  const wig = catalog.products[2];
  assert.equal(wig.price, 1250);
  assert.equal(wig.store.mode, 'redirect');
  // The outbound address is never sent to members; they leave through /api/out/store/:id.
  assert.equal(wig.outUrl, undefined);
  assert.equal((await fresh().outbound('wcs-wigs-7'))?.url, 'https://wigs.example.test/product/lace-wig/');
  assert.equal(await fresh().outbound(`med-cetech-${V1}`), null);
  assert.equal(await fresh().outbound('wcs-wigs-8'), null);
});

test('a store that cannot be reached does not take the others down', async () => {
  failProducts = true;
  try {
    const catalog: any = await fresh().catalog();
    assert.deepEqual(catalog.products.map((p: any) => p.id), ['wcs-wigs-7']);
    assert.match(catalog.reason, /Some shops could not be reached/);
  } finally { failProducts = false; }
});

test('a redirect product never enters the bag', async () => {
  await assert.rejects(fresh().setQuantity(kofi, 'wcs-wigs-7', { quantity: 1 }), /Buy this on Wig House/);
});

test('M-124: a mixed basket is one checkout, one payment and one Medusa order, sold by the shop company', async () => {
  const shop = fresh();
  await shop.setQuantity(ama, `med-cetech-${V1}`, { quantity: 1 });
  await shop.setQuantity(ama, `med-cetech-${P2}-${V2a}`, { quantity: 1 });
  const bag: any = await shop.bag(ama);
  // Goods supplied by two companies, one store: one checkout, labelled with the store.
  assert.deepEqual(bag.lines.map((l: any) => l.seller), [{ group: 'cetech', label: 'CETECH' }, { group: 'cetech', label: 'CETECH' }]);

  calls.length = 0;
  const bodies: any[] = [];
  const order: any = await new ShopService(database as any, null, { env, fetcher: (async (url: string, init: any = {}) => {
    if (init.body) bodies.push({ path: new URL(url).pathname, body: JSON.parse(init.body) });
    return fetcher(url, init);
  }) as any }).checkout(ama, { method: 'delivery', market: 'GH', country: 'GH', area: 'Labone', phone: '024 123 4567', address: '12 Palm Street', accept: true, bagSnapshot: JSON.stringify([[`med-cetech-${V1}`, 1, 450], [`med-cetech-${P2}-${V2a}`, 1, 120]]) });
  assert.equal(order.stage, 'awaiting-payment');
  assert.equal(order.backend, 'medusa');
  assert.equal(order.store, 'cetech');
  // Consolidated Businesses sells the whole basket (ERPNext ADR-0011).
  assert.equal(order.company, 'cb');
  assert.equal(order.lines.length, 2);
  assert.equal(order.lines.some((l: any) => 'company' in l), false);
  // Every line keeps who owns it and where it came from (owner falls back to the company).
  assert.deepEqual(order.lines.map((l: any) => [l.owner, l.ownerName, l.source]), [['cetech', 'CETECH', 'cetech'], ['kingsales', 'KingSales', 'cetech']]);
  assert.equal(order.goods, 450);
  assert.equal(order.quote, 30);
  assert.equal(order.amountDue, 480);
  assert.equal(order.goodsPaymentUrl, 'https://checkout.paystack.com/abc');
  assert.equal(order.orderNumber, null);
  // One cart with both items, the shop company's delivery, one payment session.
  const carts = bodies.filter((b) => b.path === '/store/carts');
  assert.equal(carts.length, 1);
  assert.deepEqual(carts[0].body.items, [
    { variant_id: V1, quantity: 1, metadata: { seller: 'cb', matlao_source: 'cetech', owner: 'cetech', owner_name: 'CETECH' } },
    { variant_id: V2a, quantity: 1, metadata: { seller: 'cb', matlao_source: 'cetech', owner: 'kingsales', owner_name: 'KingSales' } },
  ]);
  assert.equal(carts[0].body.metadata.company, 'cb');
  assert.ok(carts[0].body.items.every((i: any) => i.metadata.seller === 'cb'));
  assert.deepEqual(bodies.filter((b) => b.path.endsWith('/shipping-methods')).map((b) => b.body.option_id), ['so_bd']);
  assert.equal(bodies.filter((b) => b.path.endsWith('/payment-sessions')).length, 1);
  // Nothing is left in the bag.
  const left: any = await shop.bag(ama);
  assert.deepEqual(left.lines, []);

  // Before Paystack confirms, checking changes nothing.
  const waiting: any = await shop.act(ama, order.id, { action: 'check-payment' });
  assert.equal(waiting.stage, 'awaiting-payment');
  // Quote steps do not apply to an order priced and paid in one step.
  await assert.rejects(shop.act(ama, order.id, { action: 'accept-quote' }), /priced and paid in one step/);

  completeAnswer = { type: 'order', order: { id: 'order_1', display_id: 7, total: 480, currency_code: 'ghs' } };
  const paid: any = await shop.act(ama, order.id, { action: 'check-payment' });
  assert.equal(paid.stage, 'ready-to-dispatch');
  assert.ok(paid.goodsPaidAt && paid.deliveryPaidAt);
  // Medusa's display_id is the order number, as on ERPNext's documents.
  assert.equal(paid.orderNumber, '7');
  const row = (await sql.query('SELECT medusa_order_id FROM shop_orders WHERE id=$1', [order.id])).rows[0] as any;
  assert.equal(row.medusa_order_id, 'order_1');
});

test("M-124: a store's seller company can be set; different stores are still paid separately", async () => {
  const two = JSON.stringify([
    { key: 'cetech', kind: 'medusa', mode: 'sell', label: 'CETECH', url: 'https://cetech.example.test', publishableKey: 'pk_0123456789abcdef0123', seller: 'cetech' },
    { key: 'other', kind: 'medusa', mode: 'sell', label: 'Other', url: 'https://other.example.test', publishableKey: 'pk_0123456789abcdef0123' },
  ]);
  const read = connectedStores({ MATLAO_SHOP_STORES: two } as any).stores;
  assert.deepEqual(read.map((s) => s.medusa?.seller), ['cetech', 'cb']);
  assert.equal(connectedStores({ MATLAO_SHOP_STORES: JSON.stringify([{ key: 'x', kind: 'medusa', mode: 'sell', url: 'https://x.example.test', publishableKey: 'pk_0123456789abcdef0123', seller: 'Not ok!' }]) } as any).stores[0].medusa?.seller, 'cb');
  // With its seller set to cetech, the store lists only what CETECH sells.
  const listed: any = await fresh({ MATLAO_SHOP_STORES: two }).catalog();
  assert.deepEqual(listed.products.map((p: any) => p.id), [`med-cetech-variant_${U(41)}`]);
});

test('a Medusa total that differs from what the member saw goes to staff review', async () => {
  completeAnswer = { type: 'cart', error: { message: 'not yet' } };
  const shop = fresh();
  await shop.setQuantity(kofi, `med-cetech-${V1}`, { quantity: 1 });
  const order: any = await shop.checkout(kofi, { method: 'pickup', market: 'GH', accept: true });
  completeAnswer = { type: 'order', order: { id: 'order_2', total: 999, currency_code: 'ghs' } };
  assert.equal(await shop.completeMedusa(order.id), 'needs_review');
  const fresh2: any = await shop.order(kofi, order.id);
  assert.equal(fresh2.stage, 'needs-review');
});

test('in simulate mode on staging the manual provider stands in and the order is placed at once', async () => {
  const shop = fresh({ MATLAO_BILLING_MODE: 'simulate' });
  await shop.setQuantity(kofi, `med-cetech-${V1}`, { quantity: 1 });
  completeAnswer = { type: 'order', order: { id: 'order_3', total: 450, currency_code: 'ghs' } };
  cartTotal = 450; shippingTotal = 0;
  try {
    const order: any = await shop.checkout(kofi, { method: 'pickup', market: 'GH', accept: true });
    assert.equal(order.simulated, true);
    assert.equal(order.stage, 'pickup');
  } finally { cartTotal = 480; shippingTotal = 30; }
});

test('a redirect Medusa product needs a storefront page; ids carry the store key', () => {
  const store = { key: 'two', label: 'Two', mode: 'redirect' as const, productUrl: 'https://two.example.test/products/{handle}' };
  const p: any = productFromMedusa(medusaProducts[0] as any, store);
  assert.equal(p.id, `med-two-${V1}`);
  assert.equal(p.outUrl, 'https://two.example.test/products/cordless-drill');
  assert.equal(productFromMedusa({ ...medusaProducts[0], handle: undefined } as any, store), null);
});

test('EA-131: ERPNext descriptions arrive as HTML and are shown as words, never as tags', () => {
  const store = { key: 'cetech', label: 'CETECH', mode: 'sell' as const };
  const show = (over: object): any => productFromMedusa({ ...medusaProducts[0], subtitle: null, ...over } as any, store);
  const brush = show({ description: '<p>A flat brush for oil-based paint &amp; varnish.</p><p>Clean it after use.</p><ul><li>2 inch (50 mm) wide</li><li>Bristles 51 mm long</li></ul>' });
  assert.equal(brush.description, 'A flat brush for oil-based paint & varnish.');
  assert.equal(brush.details, 'A flat brush for oil-based paint & varnish.\nClean it after use.\n• 2 inch (50 mm) wide\n• Bristles 51 mm long');
  const plain = show({ description: 'Work gloves, sold by the pair.' });
  assert.deepEqual([plain.description, plain.details], ['Work gloves, sold by the pair.', 'Work gloves, sold by the pair.']);
  assert.deepEqual([show({ description: null }).description, show({ description: null }).details], ['', '']);
  const long = show({ description: `<p>${'sturdy '.repeat(60)}</p>` });
  assert.ok(long.description.length <= 220 && long.description.endsWith('sturdy…'));
  const wrapped = show({ description: '<p>One two\nwrapped line.</p>\n<p>4 &times; 50&deg; &ndash; Fits pipes <50 mm and >20 mm</p>' });
  assert.deepEqual([wrapped.description, wrapped.details], ['One two wrapped line.', 'One two wrapped line.\n4 × 50° – Fits pipes <50 mm and >20 mm']);
  assert.equal(show({ description: 'Fits pipes <50 mm and >20 mm wide' }).description, 'Fits pipes <50 mm and >20 mm wide');
  assert.equal(show({ description: '&lt;script&gt; <script>alert(1)</script>words' }).details, '<script> words');
  assert.equal(show({ subtitle: 'Short line', description: '<p>Longer words.</p>' }).description, 'Short line');
});

test('EA-154: headings, lists and tables in a description still read as words', () => {
  const store = { key: 'cetech', label: 'CETECH', mode: 'sell' as const };
  const show = (description: string): any => productFromMedusa({ ...medusaProducts[0], subtitle: null, description } as any, store);
  const wig = show(`<h2>About this wig</h2>
<p>A <strong>soft</strong>, <em>light</em> wig for <a href="https://shop.example.test/a">daily wear</a>. Covers 20 cm<sup>2</sup>.</p>
<h3>What you get</h3><ul><li><p>One wig</p></li><li>One net cap</li></ul>
<table><caption>Sizes</caption><thead><tr><th>Size</th><th>Length</th><th>Weight</th></tr></thead>
<tbody><tr><td>S</td><td>20 cm</td><td><p>100 g</p></td></tr><tr><td>M</td><td></td><td>120 g</td></tr></tbody></table>
<table><tr><th>Colour</th><td>Black<br>Brown</td></tr><tr><td>Cap:</td><td>Lace</td></tr></table><blockquote>Keep dry</blockquote>`);
  assert.equal(wig.details, ['About this wig', 'A soft, light wig for daily wear. Covers 20 cm².', 'What you get', '• One wig', '• One net cap',
    'Sizes', 'Size · Length · Weight', 'S · 20 cm · 100 g', 'M · – · 120 g', 'Colour: Black, Brown', 'Cap: Lace', 'Keep dry'].join('\n'));
  assert.equal(wig.description, 'A soft, light wig for daily wear. Covers 20 cm².', 'a card says what the product is, not "About this wig"');
  assert.equal(show('<h2>Work gloves</h2>').description, 'Work gloves', 'a heading is better than nothing');
  assert.equal(show('<table><tr><td>Length<td>2 m</table>').description, 'Length: 2 m', 'closing tags are optional in HTML');
  assert.equal(show('<h2>Uses</h2><ul><li>Painting</li><li>Cleaning</li></ul>').description, 'Painting');
  const words = (description: string) => show(description).details;
  assert.equal(words('<p>1<sup>1/2</sup> inch, 10<sup>-3</sup> mm, H<sub>2</sub>O, the 5<sup>th</sup></p>'), '1 1/2 inch, 10⁻³ mm, H₂O, the 5th');
  assert.equal(words('<p><strong>10</strong><sup><strong>3</strong></sup> pieces, 1<sup><strong>1/2</strong></sup> inch, 10<sup><em>-3</em></sup>, 10<sup class="a">3</sup>, 10<sup>+3</sup></p>'), '10³ pieces, 1 1/2 inch, 10⁻³, 10³, 10 +3');
  assert.equal(words('<table><tr><th>Care</th><td><blockquote>Hand wash</blockquote>Never bleach</td><td>All year</td></tr></table>'), 'Care · Hand wash, Never bleach · All year');
  assert.equal(words('<p>Wrap it in a <td> cell</p>'), 'Wrap it in a cell');
  assert.equal(words('<table><tr><td>Colours</td><td><ul><li>Red</li><li>Blue</li></ul></td></tr><tr><td>Size</td><td><p>&nbsp;</p><strong>5<br></strong></td></tr></table>'), 'Colours: Red, Blue\nSize: 5');
  assert.equal(words('<table><tr><td rowspan="2">S</td><td>20</td><td>1</td></tr><tr><td>30</td><td>2</td></tr></table><table><tr><td>Cap</td><td>Lace</td></tr></table>'), 'S · 20 · 1\n30 · 2\nCap: Lace');
  assert.equal(words('<table><tr><td>Fit</td><td><p>&#160;</p><p>Loose</p></td></tr></table><p>10<sup>&ndash;3</sup> and 10<sup>.5</sup></p>'), 'Fit: Loose\n10⁻³ and 10 .5');
  assert.equal(words('<p>Soft wool.</p><img src="data:image/png;base64,' + 'A'.repeat(30_000) + '">'), 'Soft wool.');
  assert.equal(show('<h2>Gloves</h2><p>&#160;</p>').description, 'Gloves');
  assert.equal(show('<table><tr><td><script>alert(1)</script>Safe</td><td><img src="x" onerror="alert(1)">words</td></tr></table>').details, 'Safe: words');
});

test('M-130: a product Medusa no longer sells here is refused without a charge, and the bag is kept', async () => {
  const shop = fresh();
  const buyer = actor('Yaw Boateng');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [buyer.accountId, buyer.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [buyer.identityId, 'https://users.example.test', buyer.identityId, buyer.accountId, buyer.displayName, 'stores10@example.test']);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [buyer.identityId, buyer.accountId]);
  await shop.setQuantity(buyer, `med-cetech-${V1}`, { quantity: 2 });
  notSold = true;
  try {
    await assert.rejects(shop.checkout(buyer, { method: 'pickup', market: 'GH', accept: true }), /no longer sold here\. Nothing was charged\. Your items are back in your bag/);
  } finally { notSold = false; }
  const bag: any = await shop.bag(buyer);
  assert.deepEqual(bag.lines.map((l: any) => [l.productId, l.quantity]), [[`med-cetech-${V1}`, 2]]);
  assert.equal(bag.orders[0].stage, 'cancelled');
});

async function shopper(name: string, n: number) {
  const buyer = actor(name);
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [buyer.accountId, buyer.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [buyer.identityId, 'https://users.example.test', buyer.identityId, buyer.accountId, buyer.displayName, `stores${n}@example.test`]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [buyer.identityId, buyer.accountId]);
  return buyer;
}

test('EA-055: any Medusa failure before payment cancels the order and keeps the bag; the member is told so', async () => {
  const shop = fresh();
  const buyer = await shopper('Efua Owusu', 11);
  await shop.setQuantity(buyer, `med-cetech-${V1}`, { quantity: 2 });
  await shop.setQuantity(buyer, `med-cetech-${P2}-${V2a}`, { quantity: 1 });
  cartDown = true;
  try {
    await assert.rejects(shop.checkout(buyer, { method: 'pickup', market: 'GH', accept: true }), (error: any) => {
      assert.equal(error.getStatus(), 503);
      assert.match(error.message, /Nothing was charged and your items are still in your bag/);
      assert.doesNotMatch(error.message, /cleared/);
      return true;
    });
  } finally { cartDown = false; }
  const bag: any = await shop.bag(buyer);
  assert.deepEqual(bag.lines.map((l: any) => [l.productId, l.quantity]).sort(), [[`med-cetech-${P2}-${V2a}`, 1], [`med-cetech-${V1}`, 2]].sort());
  assert.equal(bag.orders[0].stage, 'cancelled');
  // Checking out again works with the kept bag.
  const order: any = await shop.checkout(buyer, { method: 'pickup', market: 'GH', accept: true });
  assert.equal(order.stage, 'awaiting-payment');
});

test('EA-056: a payment page that is not on Paystack is never handed out; the order is cancelled and the bag kept', async () => {
  const shop = fresh();
  const buyer = await shopper('Kwame Darko', 12);
  await shop.setQuantity(buyer, `med-cetech-${V1}`, { quantity: 1 });
  for (const bad of ['https://checkout.paystack.com.evil.example.test/pay', 'https://evil.example.test/checkout.paystack.com', 'http://checkout.paystack.com/abc', 'https://user@checkout.paystack.com/abc']) {
    payUrl = bad;
    try {
      await assert.rejects(shop.checkout(buyer, { method: 'pickup', market: 'GH', accept: true }), /payment page did not open\. Nothing was charged and your items are still in your bag/);
    } finally { payUrl = 'https://checkout.paystack.com/abc'; }
    const bag: any = await shop.bag(buyer);
    assert.deepEqual(bag.lines.map((l: any) => [l.productId, l.quantity]), [[`med-cetech-${V1}`, 1]]);
    const urls = (await sql.query('SELECT goods_payment_url FROM shop_orders WHERE account_id=$1', [buyer.accountId])).rows;
    assert.ok(urls.every((r: any) => r.goods_payment_url === null));
  }
  const order: any = await shop.checkout(buyer, { method: 'pickup', market: 'GH', accept: true });
  assert.match(order.paymentUrl ?? order.goodsPaymentUrl ?? '', /^https:\/\/checkout\.paystack\.com\//);
});

test('EA-154: a connected store\'s description keeps its lines, and a long one ends after a whole word', async () => {
  const { productFromWooStore } = await import('../dist/shop/stores.js');
  const flairoc: any = { key: 'flairoc', kind: 'woocommerce', mode: 'redirect', label: 'FLAIROC', wooStoreUrl: 'https://flairoc.example.test' };
  const show = (fields: object): any => productFromWooStore({ id: 7, name: 'Wig', permalink: 'https://flairoc.example.test/product/wig', prices: { price: '4815', currency_code: 'USD', currency_minor_unit: 2 }, is_purchasable: true, ...fields } as any, flairoc);
  const wig = show({ short_description: '<p>A soft grey wig.</p>\n<p>Ships from the USA.</p>',
    description: '<h2>Grey wig</h2>\n<p>Made for daily\nwear &amp;#8211; and light.</p>\n<h3>Specifications</h3><ul><li><strong>Density</strong>: 130%</li><li>Length: 30 inches</li></ul><table><tr><td>Weight</td><td>300 g</td></tr></table>' });
  assert.equal(wig.description, 'A soft grey wig. Ships from the USA.');
  assert.equal(wig.details, ['Grey wig', 'Made for daily wear \u2013 and light.', 'Specifications', '\u2022 Density: 130%', '\u2022 Length: 30 inches', 'Weight: 300 g'].join('\n'));
  assert.equal(show({ description: '<h2>Grey wig</h2><p>Soft hair.</p>' }).description, 'Soft hair.', 'without a short text the first sentence of the long one is used');
  assert.deepEqual([show({}).description, show({}).details], ['', '']);
  const long = show({ short_description: `<p>${'technology '.repeat(40)}</p>`, description: `<p>${'technology '.repeat(600)}</p>` });
  assert.ok(long.description.length <= 220 && long.description.endsWith('technology\u2026'));
  assert.ok(long.details.length <= 4000 && long.details.length > 3900 && long.details.endsWith('technology\u2026'));
  assert.equal(show({ short_description: '<ul><li>Density: 130%</li><li>Length: 30 inches</li></ul>' }).description, 'Density: 130% \u00b7 Length: 30 inches');
  const only = show({ short_description: '<p><strong>Features:</strong></p><ul><li>Human hair</li></ul><p>Not suitable for heat.</p>' });
  assert.deepEqual([only.description, only.details], ['Features: Human hair \u00b7 Not suitable for heat.', 'Features:\n\u2022 Human hair\nNot suitable for heat.'], 'a short text alone is also the long one');
  const inches = show({ description: `<p>${'Length 30&#8243; lace '.repeat(300)}</p>` }).details;
  assert.ok(inches.length > 3900 && /(Length|30\u2033|lace)\u2026$/.test(inches), inches.slice(-30));
  const before = Date.now();
  show({ description: '<!--'.repeat(25_000) });
  assert.ok(Date.now() - before < 1000, 'tags without an end are read in one go');
  // Text pasted from an editor carries more markup than words.
  const heavy = show({ description: '<p data-start="1204" data-end="1310" class="whitespace-normal break-words"><span style="font-weight: 400;">Soft hair.</span></p>\n'.repeat(400) });
  assert.ok(heavy.details.length > 3900, `only ${heavy.details.length} characters were read`);
});

test('M-145: doubly escaped WooCommerce names are decoded once into plain text', async () => {
  const { decodeEntities } = await import('../dist/shop/stores.js');
  assert.equal(decodeEntities('32 Inch &amp;#8211; Blonde'), '32 Inch \u2013 Blonde');
  assert.equal(decodeEntities('Hair &amp; Wigs &#x2019;s &ndash; x'), 'Hair & Wigs \u2019s \u2013 x');
  assert.equal(decodeEntities('bad &#0; &#1114112; &unknown;'), 'bad     &unknown;');
});

test('M-161: specifications are found by search and shown on the product page, and stay off the shelf', async () => {
  const drill = medusaProducts[0] as any;
  const before = drill.metadata;
  drill.metadata = { ...before, cetech_specifications: [{ code: 'chuck', name: 'Chuck size', value: '13', unit: 'mm' }] };
  try {
    const shop = fresh();
    const id = `med-cetech-${V1}`;
    const chuck = [{ name: 'Chuck size', options: ['13 mm'], code: 'chuck' }];
    assert.deepEqual((await shop.product(id)).product.attributes, chuck);
    for (const query of [{}, { q: 'chuck' }, { q: '13 mm', stock: 'any' }]) {
      const found: any = await shop.discover(query);
      assert.deepEqual(found.products.find((p: any) => p.id === id)?.attributes, [], JSON.stringify(query));
    }
    assert.equal(((await shop.discover({ q: 'chuck' })) as any).products.length, 1);
  } finally { drill.metadata = before; }
});
