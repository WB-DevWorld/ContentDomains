import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { ShopService } from '../dist/shop/shop.service.js';
import { DEFAULT_SHOP_SETTINGS, parseShopSettings } from '../dist/shop/shop-settings.js';
import { connectedStores } from '../dist/shop/stores.js';
import { MedusaClient, productFromMedusa } from '../dist/shop/medusa.js';

// M-157: the shop can be seen in cedis or US dollars and can name its sellers, behind one
// switch that is off. Off, nothing a shopper gets or Medusa is asked may differ.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const ama = { identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName: 'Ama Mensah' };

const U = (n: number) => String(n).padStart(26, '0').replace(/^0/, 'A');
const COMB = `variant_${U(11)}`; const OIL = `variant_${U(21)}`;
const combId = `med-cetech-${COMB}`; const oilId = `med-cetech-${OIL}`;
const EVERYWHERE = { id: 'reg_world', currency_code: 'ghs', countries: [{ iso_2: 'ng' }] };
const GHANA = { id: 'reg_gh', currency_code: 'ghs', countries: [{ iso_2: 'gh' }] };
const DOLLARS = { id: 'reg_usd', currency_code: 'usd', countries: [{ iso_2: 'us' }] };
let regions: any[] = [GHANA, DOLLARS];
let dollarsDown = false;
const asked: string[] = [];
const carts: any[] = [];
const item = (variant: string, title: string, region: string | null) => {
  const amounts: Record<string, Record<string, number>> = { [COMB]: { reg_gh: 38, reg_world: 99, reg_usd: 3.5 }, [OIL]: { reg_gh: 60, reg_world: 99 } };
  const amount = amounts[variant]![region ?? ''];
  return { id: variant.replace('variant', 'prod'), title, status: 'published', metadata: { company: 'cb', company_name: 'Consolidated Businesses', owner: 'cetech', owner_name: 'CETECH Ghana' }, categories: [{ name: 'Tools' }],
    variants: [{ id: variant, manage_inventory: true, inventory_quantity: 5, calculated_price: amount ? { calculated_amount: amount } : null }] };
};
const fetcher = async (url: string, init: any = {}) => {
  const { pathname, searchParams } = new URL(url);
  if (pathname === '/store/regions') return Response.json({ regions });
  if (pathname === '/store/products') {
    const region = searchParams.get('region_id'); asked.push(region!);
    if (dollarsDown && region === 'reg_usd') return new Response('down', { status: 502 });
    const products = [item(COMB, 'Comb', region), item(OIL, 'Oil', region)];
    return Response.json({ products, count: products.length });
  }
  if (pathname === '/store/carts') { const body = JSON.parse(init.body); carts.push(body); return Response.json({ cart: { id: `cart_${carts.length}`, total: 38 } }); }
  if (pathname === '/store/shipping-options') return Response.json({ shipping_options: [{ id: 'so', name: 'Pick up', amount: 0, type: { code: 'cb-pickup' } }] });
  if (pathname.endsWith('/shipping-methods')) return Response.json({ cart: { id: pathname.split('/')[3], total: 38, shipping_total: 0 } });
  if (pathname === '/store/payment-collections') return Response.json({ payment_collection: { id: 'pay_1' } });
  if (pathname.endsWith('/payment-sessions')) { const { provider_id } = JSON.parse(init.body); return Response.json({ payment_collection: { payment_sessions: [{ provider_id, data: { paystackTxAuthorizationUrl: 'https://checkout.paystack.com/abc' } }] } }); }
  return new Response('missing', { status: 404 });
};
const env = { MATLAO_BILLING_MODE: 'test', APP_ORIGIN: 'https://staging.example.test',
  MATLAO_SHOP_STORES: JSON.stringify([{ key: 'cetech', kind: 'medusa', mode: 'sell', label: 'CETECH', url: 'https://cetech.example.test', publishableKey: 'pk_0123456789abcdef0123' }]) };
const fresh = () => new ShopService(database as any, null, { env, fetcher: fetcher as any });
const dollars = (on: boolean) => sql.query("INSERT INTO commercial_settings(key,value,updated_at) VALUES('shop',$1::jsonb,now()) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [JSON.stringify({ ...DEFAULT_SHOP_SETTINGS, dollarsEnabled: on })]);

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [ama.accountId, ama.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [ama.identityId, 'https://users.example.test', ama.identityId, ama.accountId, ama.displayName, 'ama@example.test']);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [ama.identityId, ama.accountId]);
});

test('the switch is off unless a saved setting turns it on', () => {
  const { dollarsEnabled: _new, ...older } = DEFAULT_SHOP_SETTINGS;
  assert.equal(parseShopSettings(older).dollarsEnabled, false);
  assert.equal(parseShopSettings({ ...older, dollarsEnabled: true }).dollarsEnabled, true);
  assert.throws(() => parseShopSettings({ ...older, dollarsEnabled: 'yes' }));
});

test('Matlao sells in the cedi region with Ghana in it, wherever it is in the list', async () => {
  const medusa = new MedusaClient({ baseUrl: 'https://cetech.example.test', publishableKey: 'pk', paymentProvider: 'p', manualPayment: false, seller: 'cb' }, fetcher as any);
  regions = [EVERYWHERE, DOLLARS, GHANA];
  assert.equal((await medusa.region()).id, 'reg_gh');
  assert.equal((await medusa.regionIn('USD'))?.id, 'reg_usd');
  // An answer without countries still works, as before.
  regions = [{ id: 'reg_old', currency_code: 'ghs' }];
  assert.equal((await medusa.region()).id, 'reg_old');
  assert.equal(await medusa.regionIn('USD'), null);
  regions = [DOLLARS];
  await assert.rejects(() => medusa.region(), /no region in cedis/);
  regions = [GHANA, DOLLARS];
});

test('switched off, asking for dollars changes nothing and nobody is named as the seller', async () => {
  await dollars(false);
  asked.length = 0;
  const shop = fresh();
  const plain: any = await shop.discover({}); const wanted: any = await shop.discover({ currency: 'USD' });
  assert.deepEqual(wanted, plain);
  assert.deepEqual(plain.products.map((p: any) => [p.title, p.currency, p.price]), [['Comb', 'GHS', 38], ['Oil', 'GHS', 60]]);
  assert.ok(plain.products.every((p: any) => !('seller' in p) && !('canBuy' in p)));
  assert.deepEqual(await shop.product(combId, 'USD'), await shop.product(combId));
  assert.deepEqual([...new Set(asked)], ['reg_gh'], 'Medusa is never asked for dollar prices');
  await shop.setQuantity(ama as any, combId, { quantity: 1 });
  const bag: any = await shop.bag(ama as any);
  assert.equal(bag.lines[0].currency, 'GHS');
  assert.ok(!('soldBy' in bag.lines[0]));
  const order: any = await shop.checkout(ama as any, { method: 'pickup', accept: true, market: 'GH', phone: '0241234567' });
  assert.equal(order.currency, 'GHS');
  assert.ok(order.lines.every((l: any) => !('soldBy' in l)));
});

test('switched on, the shelf shows only dollar prices the seller set, and sells none of them yet', async () => {
  await dollars(true);
  const shop = fresh();
  const shelf: any = await shop.discover({ currency: 'USD' });
  assert.deepEqual(shelf.products.map((p: any) => [p.title, p.currency, p.price, p.canBuy]), [['Comb', 'USD', 3.5, false]], 'never a converted price');
  // metadata.company names the cedi seller, so in dollars no name is guessed.
  assert.ok(!shelf.products[0].seller && !shelf.products[0].companyName);
  const page: any = await shop.product(combId, 'USD');
  assert.deepEqual([page.product.currency, page.product.canBuy], ['USD', false]);
  // Oil has no dollar price: its page shows it as it is sold.
  const oil: any = await shop.product(oilId, 'USD');
  assert.deepEqual([oil.product.currency, oil.product.price, oil.product.canBuy], ['GHS', 60, undefined]);
  // The two lists never mix.
  assert.deepEqual((await shop.discover({}) as any).products.map((p: any) => p.price), [38, 60]);
});

test('switched on, cedis name the seller company, not the owner of the goods, up to the order', async () => {
  await dollars(true);
  const shop = fresh();
  const shelf: any = await shop.discover({});
  assert.deepEqual(shelf.products[0].seller, { code: 'cb', name: 'Consolidated Businesses' });
  assert.equal(shelf.products[0].owner.name, 'CETECH Ghana');
  await shop.setQuantity(ama as any, combId, { quantity: 1 });
  assert.equal((await shop.bag(ama as any) as any).lines[0].soldBy, 'Consolidated Businesses');
  const order: any = await shop.checkout(ama as any, { method: 'pickup', accept: true, market: 'GH', phone: '0241234567' });
  assert.equal(order.lines[0].soldBy, 'Consolidated Businesses');
  assert.equal(order.currency, 'GHS');
  assert.equal(carts.at(-1).region_id, 'reg_gh', 'the order is always in cedis');
});

test('a linked WooCommerce store priced in cedis stays off the dollar shelf', async () => {
  await dollars(true);
  const wooFetcher = async (url: string, init: any) => new URL(url).hostname !== 'linked.example.test' ? fetcher(url, init)
    : Response.json([['Cedi scarf', 'GHS', 7], ['Dollar scarf', 'USD', 8]].map(([name, currency_code, id]) => ({ id, name, permalink: `https://linked.example.test/product/${id}`, type: 'simple', is_purchasable: true, is_in_stock: true, prices: { price: '900', currency_code, currency_minor_unit: 2 }, images: [], categories: [] })));
  const linked = { ...env, MATLAO_SHOP_STORES: JSON.stringify([...JSON.parse(env.MATLAO_SHOP_STORES), { key: 'linked', kind: 'woocommerce', mode: 'redirect', label: 'Linked', url: 'https://linked.example.test' }]) };
  const shop = new ShopService(database as any, null, { env: linked, fetcher: wooFetcher as any });
  const titles = (listing: any) => listing.products.map((p: any) => p.title).sort();
  assert.ok(titles(await shop.discover({})).includes('Cedi scarf'));
  assert.deepEqual(titles(await shop.discover({ currency: 'USD' })), ['Comb', 'Dollar scarf']);
});

// The value as cetech_commerce_bridge 0.24.0 writes it (medusa/sellers.py, `told`), on each variant.
const CHANNEL = `sc_${U(1)}`;
const CB = { company: 'cb', company_name: 'Consolidated Businesses' }; const INTL = { company: 'intl', company_name: 'Intl Buyers Company' }; const CETECH = { company: 'cetech', company_name: 'CETECH Ghana' };
const told = (metadata: Record<string, unknown>, sellers: Record<string, unknown>) => async (url: string, init: any = {}) => {
  const answer = await fetcher(url, init);
  if (new URL(url).pathname !== '/store/products') return answer;
  const page: any = await answer.json();
  for (const p of page.products) { Object.assign(p.metadata, metadata); for (const v of p.variants) if (v.id in sellers) v.metadata = { erpnext_item: 'X', cetech_sellers: sellers[v.id] }; }
  return Response.json(page);
};
const reading = (channel: string | undefined, metadata: Record<string, unknown>, sellers: Record<string, unknown>) => new ShopService(database as any, null, {
  env: { ...env, MATLAO_SHOP_STORES: JSON.stringify(JSON.parse(env.MATLAO_SHOP_STORES).map((s: any) => ({ ...s, ...(channel ? { salesChannel: channel } : {}) }))) }, fetcher: told(metadata, sellers) as any });
const sold = (listing: any) => listing.products.map((p: any) => [p.title, p.seller?.name ?? null, p.canBuy ?? true]);
const both = { [CHANNEL]: { ghs: CB, usd: INTL }, sc_other: { ghs: CETECH } };

test('without the sales channel set, cetech_sellers is not read', async () => {
  await dollars(false);
  const plain = await fresh().discover({});
  assert.deepEqual(await reading(undefined, {}, { [COMB]: both, [OIL]: { [CHANNEL]: {} } }).discover({}), plain);
  assert.deepEqual(await reading(CHANNEL, {}, {}).discover({}), plain, 'set, but this Medusa does not send the field yet');
});

test('without a named seller, dollars list only what the shop\'s own seller sells, as cedis do', async () => {
  await dollars(true);
  const other = { company: 'cetech', company_name: 'CETECH Ghana' };
  for (const channel of [undefined, CHANNEL]) {
    const shop = reading(channel, other, {});
    assert.deepEqual([sold(await shop.discover({})), sold(await shop.discover({ currency: 'USD' }))], [[], []], String(channel));
    assert.deepEqual(sold(await reading(channel, {}, {}).discover({ currency: 'USD' })), [['Comb', null, false]]);
  }
});

test('a sales channel that is not one leaves the store out and is named', () => {
  const read = (salesChannel: unknown) => connectedStores({ MATLAO_SHOP_STORES: JSON.stringify([{ ...JSON.parse(env.MATLAO_SHOP_STORES)[0], salesChannel }]) } as any);
  assert.equal(read(CHANNEL).stores[0]!.medusa!.salesChannel, CHANNEL);
  for (const wrong of ['', 'Matlao', 7]) { const { stores, problems } = read(wrong); assert.equal(stores.length, 0); assert.match(problems.join(), /salesChannel must be/); }
});

test('the seller is the one named for this sales channel and currency', async () => {
  await dollars(true);
  // metadata.company is the first surface's company, here the owner of the goods, which Matlao alone would leave out.
  const shop = reading(CHANNEL, { company: 'cetech', company_name: 'CETECH Ghana' }, { [COMB]: both, [OIL]: { sc_other: { ghs: CETECH } } });
  assert.deepEqual(sold(await shop.discover({})), [['Comb', 'Consolidated Businesses', true]], 'nobody sells Oil here');
  assert.deepEqual(sold(await shop.discover({ currency: 'USD' })), [['Comb', 'Intl Buyers Company', false]], 'named in dollars, and still not sold');
  await shop.setQuantity(ama as any, combId, { quantity: 1 });
  const order: any = await shop.checkout(ama as any, { method: 'pickup', accept: true, market: 'GH', phone: '0241234567' });
  assert.equal(order.lines[0].soldBy, 'Consolidated Businesses');
});

test('an item another company sells in cedis here stays out, and an empty or unreadable field is safe', async () => {
  await dollars(true);
  const shop = reading(CHANNEL, {}, { [COMB]: { [CHANNEL]: { ghs: CETECH } }, [OIL]: {} });
  assert.deepEqual(sold(await shop.discover({})), [['Oil', 'Consolidated Businesses', true]], 'an empty field is read as missing');
  for (const broken of ['cb', [CB], { [CHANNEL]: 'cb' }, { [CHANNEL]: { ghs: 'cb' } }, { [CHANNEL]: { ghs: { company: '<b>' } } }])
    assert.deepEqual(sold(await reading(CHANNEL, {}, { [COMB]: broken }).discover({})), [['Oil', 'Consolidated Businesses', true]], JSON.stringify(broken));
});

test('a product whose variants have different sellers offers only one seller\'s', () => {
  const store = { key: 'cetech', label: 'CETECH', mode: 'sell' as const };
  const variant = (n: number, sellers: unknown) => ({ id: `variant_${U(n)}`, title: `S${n}`, manage_inventory: false, calculated_price: { calculated_amount: n }, metadata: sellers === undefined ? null : { cetech_sellers: sellers }, options: [{ value: `S${n}`, option: { title: 'Size' } }] });
  const product = { id: `prod_${U(9)}`, title: 'Gloves', status: 'published', metadata: { company: 'cb', company_name: 'Consolidated Businesses' }, options: [{ id: 'o', title: 'Size', values: [{ value: 'S1' }, { value: 'S2' }, { value: 'S3' }] }],
    variants: [variant(1, { [CHANNEL]: { ghs: CETECH, usd: INTL } }), variant(2, both), variant(3, undefined)] };
  const sizes = (p: any) => [p.company, p.variations.map((v: any) => v.attributes.Size)];
  assert.deepEqual(sizes(productFromMedusa(product as any, store, 'GHS', CHANNEL, 'cb')), ['cb', ['S2', 'S3']]);
  assert.deepEqual(sizes(productFromMedusa(product as any, store, 'USD', CHANNEL, 'cb')), ['intl', ['S1', 'S2']]);
  assert.deepEqual(sizes(productFromMedusa(product as any, store, 'GHS')), ['cb', ['S1', 'S2', 'S3']]);
});

test('without dollar prices the shelf says so; a shop that is down is not called cedis only', async () => {
  await dollars(true);
  regions = [GHANA];
  const none: any = await fresh().discover({ currency: 'USD' });
  assert.deepEqual([none.products.length, none.source, none.incomplete], [0, 'none', false]);
  assert.match(none.reason, /Nothing is priced in US dollars yet/);
  regions = [GHANA, DOLLARS]; dollarsDown = true;
  await assert.rejects(() => fresh().product(combId, 'USD'), (error: any) => error.getStatus() === 503);
  dollarsDown = false;
});
