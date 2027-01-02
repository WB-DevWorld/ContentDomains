import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { ShopService, findPurchasable, productFromWoo, variationsFromWoo, wooLineIds } from '../dist/shop/shop.service.js';
import { WooClient } from '../dist/billing/woocommerce.js';

// M-077: WooCommerce variable products (hair length, colour and the like) in the official shop.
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

const wig = {
  id: 40, name: 'Body wave wig', status: 'publish', type: 'variable', price: '1.00', purchasable: true, stock_status: 'instock', manage_stock: false,
  images: [{ src: 'https://shop.example.test/wig.webp', alt: 'Wig' }], categories: [{ id: 3, name: 'Wigs', slug: 'wigs' }], tags: [],
  attributes: [
    { name: 'Length', options: ['16 in', '20 in', '24 in'], visible: true, variation: true },
    { name: 'Colour', options: ['1B', '27', '99J'], visible: true, variation: true },
    { name: 'Fibre', options: ['Human hair'], visible: true, variation: false },
  ],
};
const baseVariations = () => [
  { id: 401, status: 'publish', price: '650.00', purchasable: true, stock_status: 'instock', manage_stock: true, stock_quantity: 3, sku: 'BW-16-1B', image: { src: 'https://shop.example.test/wig-16.webp' }, attributes: [{ name: 'Length', option: '16 in' }, { name: 'Colour', option: '1B' }] },
  { id: 402, status: 'publish', price: '800.00', purchasable: true, stock_status: 'instock', manage_stock: true, stock_quantity: 2, sku: 'BW-20-1B', image: { src: 'https://shop.example.test/wig-20.webp' }, attributes: [{ name: 'length', option: '20 IN' }, { name: 'Colour', option: '1B' }] },
  { id: 403, status: 'publish', price: '500.00', purchasable: true, stock_status: 'outofstock', manage_stock: true, stock_quantity: 0, attributes: [{ name: 'Length', option: '16 in' }, { name: 'Colour', option: '27' }] },
  // Left out: private (disabled), no price, not purchasable, and an "Any colour" variation.
  { id: 404, status: 'private', price: '300.00', purchasable: true, stock_status: 'instock', attributes: [{ name: 'Length', option: '24 in' }, { name: 'Colour', option: '1B' }] },
  { id: 405, status: 'publish', price: '', purchasable: true, stock_status: 'instock', attributes: [{ name: 'Length', option: '24 in' }, { name: 'Colour', option: '27' }] },
  { id: 406, status: 'publish', price: '200.00', purchasable: false, stock_status: 'instock', attributes: [{ name: 'Length', option: '24 in' }, { name: 'Colour', option: '99J' }] },
  { id: 407, status: 'publish', price: '100.00', purchasable: true, stock_status: 'instock', attributes: [{ name: 'Length', option: '20 in' }] },
];
let wigVariations: any[] = baseVariations();
const products = [
  { id: 11, name: 'Satin bonnet', status: 'publish', type: 'simple', price: '45.00', purchasable: true, stock_status: 'instock', manage_stock: true, stock_quantity: 3, categories: [{ id: 1, name: 'Accessories', slug: 'accessories' }], tags: [] },
  wig,
  { id: 50, name: 'Broken variable', status: 'publish', type: 'variable', price: '10.00', categories: [{ id: 3, name: 'Wigs', slug: 'wigs' }], attributes: [{ name: 'Length', options: ['8 in'], variation: true }] },
  { id: 60, name: 'Closure', status: 'publish', type: 'variable', price: '90.00', manage_stock: true, stock_quantity: 5, stock_status: 'instock', categories: [{ id: 3, name: 'Wigs', slug: 'wigs' }], tags: [{ name: 'No pickup', slug: 'no-pickup' }], attributes: [{ name: 'Size', options: ['4x4', '5x5'], variation: true }] },
];
const closureVariations = [
  { id: 601, status: 'publish', price: '90.00', purchasable: true, stock_status: 'instock', manage_stock: 'parent', stock_quantity: 5, attributes: [{ name: 'Size', option: '4x4' }] },
  { id: 602, status: 'publish', price: '120.00', purchasable: true, stock_status: 'instock', manage_stock: 'parent', stock_quantity: 5, attributes: [{ name: 'Size', option: '5x5' }] },
];
const requests: string[] = [];
const posted: any[] = [];
let nextOrder = 900;
const fetcher = async (url: string, init: any) => {
  const parsed = new URL(url);
  const path = parsed.pathname.replace('/wp-json/wc/v3', '');
  requests.push(init.method + ' ' + path + parsed.search);
  if (init.method === 'GET' && path === '/products') return Response.json(products);
  if (init.method === 'GET' && path === '/products/40/variations') return Response.json(wigVariations);
  if (init.method === 'GET' && path === '/products/60/variations') return Response.json(closureVariations);
  if (init.method === 'GET' && path === '/products/50/variations') return new Response('down', { status: 502 });
  if (init.method === 'POST' && path === '/orders') {
    const body = JSON.parse(init.body);
    posted.push(body);
    return Response.json({ id: nextOrder++, status: 'pending', currency: 'GHS', total: '1600.00', order_key: 'wc_order_v' + nextOrder }, { status: 201 });
  }
  return new Response('missing', { status: 404 });
};
const env = { MATLAO_BILLING_MODE: 'test', WOOCOMMERCE_URL: 'https://shop.example.test', WOOCOMMERCE_CONSUMER_KEY: 'ck', WOOCOMMERCE_CONSUMER_SECRET: 'cs', WOOCOMMERCE_WEBHOOK_SECRET: 'secret', APP_ORIGIN: 'https://staging.example.test' };
// Products are cached for a minute, so a fresh service reads WooCommerce again.
const fresh = () => new ShopService(database as any, null, { env, fetcher: fetcher as any });
const sim = new ShopService(database as any, null, { env: { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test' } });

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0010_account_profiles.sql', '0015_moderation.sql', '0017_managed_accounts.sql', '0035_plans_billing.sql', '0072_paystack_billing.sql', '0036_shop.sql', '0077_shop_hides.sql', '0054_shop_quote_expiry.sql', '0043_write_limits.sql', '0047_commerce_events.sql', '0049_shop_variations.sql', '0049_shop_variations.sql', '0050_offering_price_duration.sql', '0055_places_catalogue.sql', '0058_places_import.sql', '0064_member_names_staff_requests.sql', '0076_member_country.sql', '0079_invoice_shown_currency.sql', '0078_business_ladder.sql', '0133_home_visits_and_asks.sql', '0138_whatsapp_numbers.sql', '0190_saved_delivery_places.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const [index, account] of [ama, kofi].entries()) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, `variations${index}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
});

test('a variable product lists its purchasable variations, option lists, a From price and summed stock', async () => {
  requests.length = 0;
  const shop = fresh();
  const catalog: any = await shop.catalog();
  const found = catalog.products.find((p: any) => p.id === 'woo-40');
  assert.ok(found, 'the variable product is offered');
  assert.equal(found.variable, true);
  assert.deepEqual(found.variations.map((v: any) => v.id), ['woo-40-401', 'woo-40-402', 'woo-40-403']);
  // The From price is the lowest variation that can be bought now, never the parent's own price.
  assert.equal(found.price, 650);
  assert.equal(found.stock, 5);
  assert.deepEqual(found.variationAttributes, [{ name: 'Length', options: ['16 in', '20 in'] }, { name: 'Colour', options: ['1B', '27'] }]);
  // Option spelling follows the parent, so pickers and variations agree.
  assert.deepEqual(found.variations[1].attributes, { Length: '20 in', Colour: '1B' });
  assert.equal(found.variations[1].sku, 'BW-20-1B');
  assert.equal(found.variations[1].image, 'https://shop.example.test/wig-20.webp');
  assert.ok(requests.includes('GET /products/40/variations?per_page=100'));

  // Variations managed on the parent share its stock once; pickup follows the parent's tag.
  const closure = catalog.products.find((p: any) => p.id === 'woo-60');
  assert.equal(closure.stock, 5);
  assert.equal(closure.price, 90);
  assert.equal(closure.pickup, false);
  assert.deepEqual(closure.variations.map((v: any) => v.stock), [5, 5]);
});

test('a failing variations call skips only that product', async () => {
  const shop = fresh();
  const ids = (await shop.catalog() as any).products.map((p: any) => p.id);
  assert.deepEqual(ids, ['woo-11', 'woo-40', 'woo-60']);
  await assert.rejects(shop.product('woo-50'), /not offered/);
  // Without variations a variable product is never offered from its parent price.
  assert.equal(productFromWoo(wig as any, 'GHS'), null);
  assert.equal(productFromWoo({ ...wig, type: 'grouped' } as any, 'GHS', []), null);
  assert.equal(productFromWoo(wig as any, 'GHS', []), null, 'no purchasable variation, no product');
});

test('variations are paged 100 at a time and capped', async () => {
  const seen: string[] = [];
  const many = (page: number) => Array.from({ length: 100 }, (_, n) => ({ id: page * 1000 + n }));
  const woo = new WooClient({ baseUrl: 'https://shop.example.test', consumerKey: 'ck', consumerSecret: 'cs', webhookSecret: 's' }, (async (url: string) => {
    const parsed = new URL(url);
    seen.push(parsed.pathname + parsed.search);
    return Response.json(many(Number(parsed.searchParams.get('page') ?? 1)));
  }) as any);
  const all = await woo.listVariations(40);
  assert.equal(all.length, 300);
  assert.deepEqual(seen, ['/wp-json/wc/v3/products/40/variations?per_page=100', '/wp-json/wc/v3/products/40/variations?per_page=100&page=2', '/wp-json/wc/v3/products/40/variations?per_page=100&page=3']);
  await assert.rejects(woo.listVariations(-1));
  const read = variationsFromWoo(wig as any, baseVariations() as any);
  assert.equal(read.variations.length, 3);
});

test('a product page opens on a variation and search reaches its options', async () => {
  const shop = fresh();
  const detail: any = await shop.product('woo-40-402');
  assert.equal(detail.product.id, 'woo-40');
  assert.equal(detail.selected, 'woo-40-402');
  assert.equal((await shop.product('woo-40') as any).selected, null);
  await assert.rejects(shop.product('woo-40-999'), /not offered/);
  await assert.rejects(shop.product('woo-11-401'), /not offered/);
  assert.deepEqual((await shop.discover({ q: '99J' }) as any).products.map((p: any) => p.id), ['woo-40'], 'parent attribute options are searchable');
  assert.deepEqual((await shop.discover({ q: '20 in' }) as any).products.map((p: any) => p.id), ['woo-40']);
});

test('price sorting uses the From price and FLAIROC never gains a price', async () => {
  const shop = fresh();
  const low: any = await shop.discover({ sort: 'price-asc' });
  assert.deepEqual(low.products.map((p: any) => [p.id, p.price]), [['woo-11', 45], ['woo-60', 90], ['woo-40', 650]]);
  const high: any = await shop.discover({ sort: 'price-desc' });
  assert.deepEqual(high.products.map((p: any) => p.id), ['woo-40', 'woo-60', 'woo-11']);
  for (const result of [low, high]) {
    assert.ok(result.settings.externalProducts.length > 0);
    for (const link of result.settings.externalProducts) {
      assert.equal('price' in link, false);
      assert.equal('currency' in link, false);
      assert.equal('variations' in link, false);
    }
    assert.ok(result.products.every((p: any) => p.id.startsWith('woo-')));
  }
});

test('the bag holds a variation with its options; a parent id needs options first', async () => {
  const shop = fresh();
  await assert.rejects(shop.setQuantity(ama, 'woo-40', { quantity: 1 }), /Choose the options/);
  await assert.rejects(shop.setQuantity(ama, 'woo-40-403', { quantity: 1 }), /out of stock/);
  await assert.rejects(shop.setQuantity(ama, 'woo-40-402', { quantity: 3 }), /Only 2 left in Length: 20 in · Colour: 1B/);
  await assert.rejects(shop.setQuantity(ama, 'woo-40-404', { quantity: 1 }), /no longer offered/);
  await assert.rejects(shop.setQuantity(ama, 'woo-40-1-2', { quantity: 1 }), /Choose a product/);
  const bag: any = await shop.setQuantity(ama, 'woo-40-402', { quantity: 2 });
  assert.deepEqual(bag.lines.map((l: any) => [l.productId, l.title, l.options, l.unitPrice, l.pageId, l.available]), [['woo-40-402', 'Body wave wig', 'Length: 20 in · Colour: 1B', 800, 'woo-40', true]]);
  assert.equal(bag.total, 1600);
  const event = await sql.query("SELECT product_ref FROM commerce_events WHERE kind='bag_add'");
  assert.equal(event.rows.length, 0, 'no events service in this test; recording is covered by commerce.test.ts');
});

test('checkout sends variation_id and quantity; WooCommerce prices the order', async () => {
  const shop = fresh();
  await shop.setQuantity(ama, 'woo-11', { quantity: 1 });
  posted.length = 0;
  const order: any = await shop.checkout(ama, { method: 'delivery', market: 'GH', country: 'GH', area: 'Osu', accept: true, bagSnapshot: JSON.stringify([['woo-40-402', 2, 800], ['woo-11', 1, 45]]) });
  assert.equal(order.stage, 'awaiting-payment');
  assert.deepEqual(posted[0].line_items, [{ product_id: 40, variation_id: 402, quantity: 2 }, { product_id: 11, quantity: 1 }]);
  assert.deepEqual(order.lines.map((l: any) => l.options ?? null), ['Length: 20 in · Colour: 1B', null]);
  // WooCommerce's total (1600) differs from Matlao's (1645): it is shown, never hidden.
  assert.equal(order.goods, 1600);
  assert.deepEqual(wooLineIds('woo-40-402'), { productId: 40, variationId: 402 });
  assert.deepEqual(wooLineIds('woo-11'), { productId: 11 });
});

test('pickup follows the parent; a price change, stock change or vanished variation refuses checkout', async () => {
  let shop = fresh();
  await shop.setQuantity(kofi, 'woo-60-602', { quantity: 1 });
  await assert.rejects(shop.checkout(kofi, { method: 'pickup', market: 'GH', accept: true }), /Pickup is unavailable for Closure \(Size: 5x5\)/);
  await shop.setQuantity(kofi, 'woo-60-602', { quantity: 0 });

  await shop.setQuantity(kofi, 'woo-40-401', { quantity: 2 });
  const snapshot = JSON.stringify([['woo-40-401', 2, 650]]);
  wigVariations = baseVariations().map((v) => (v.id === 401 ? { ...v, price: '700.00' } : v));
  shop = fresh();
  await assert.rejects(shop.checkout(kofi, { method: 'delivery', market: 'GH', country: 'GH', area: 'Osu', accept: true, bagSnapshot: snapshot }), /Your bag changed/);
  assert.equal((await shop.bag(kofi) as any).lines[0].unitPrice, 700, 'the bag shows the new price');

  wigVariations = baseVariations().map((v) => (v.id === 401 ? { ...v, stock_quantity: 1 } : v));
  shop = fresh();
  assert.equal((await shop.bag(kofi) as any).lines[0].available, false);
  await assert.rejects(shop.checkout(kofi, { method: 'delivery', market: 'GH', country: 'GH', area: 'Osu', accept: true }), /Stock changed for Body wave wig \(Length: 16 in · Colour: 1B\)/);

  wigVariations = baseVariations().filter((v) => v.id !== 401);
  shop = fresh();
  assert.equal((await shop.bag(kofi) as any).lines[0].title, 'No longer offered');
  await assert.rejects(shop.checkout(kofi, { method: 'delivery', market: 'GH', country: 'GH', area: 'Osu', accept: true }), /no longer offered/);
  wigVariations = baseVariations();
  await shop.setQuantity(kofi, 'woo-40-401', { quantity: 0 });
});

test('migration 0049 accepts variation ids, still refuses junk, and is repeatable', async () => {
  const account = ama.accountId;
  await sql.query('INSERT INTO shop_bag_items(account_id,product_id,quantity) VALUES($1,$2,1)', [account, 'woo-77-88']);
  for (const junk of ['woo-77-', 'woo-77-88-99', 'woo-x', 'woo-1234567890123456789', 'wig-1', 'sample-UPPER']) {
    await assert.rejects(sql.query('INSERT INTO shop_bag_items(account_id,product_id,quantity) VALUES($1,$2,1)', [account, junk]), /check/i, junk);
  }
  await sql.query("INSERT INTO commerce_events(id,kind,surface,product_ref) VALUES($1,'product_view','shop','woo-77-88')", [randomUUID()]);
  await sql.query("INSERT INTO commerce_events(id,kind,surface,product_ref) VALUES($1,'flairoc_outbound','shop','flairoc:curl-20')", [randomUUID()]);
  for (const junk of ['woo-77-88-99', 'woo-', 'flairoc:UPPER']) {
    await assert.rejects(sql.query("INSERT INTO commerce_events(id,kind,surface,product_ref) VALUES($1,'product_view','shop',$2)", [randomUUID(), junk]), /check/i, junk);
  }
  const checks = await sql.query("SELECT conname FROM pg_constraint WHERE conname IN ('shop_bag_items_product_id_check','commerce_events_product_ref_check') ORDER BY conname");
  assert.deepEqual(checks.rows.map((r: any) => r.conname), ['commerce_events_product_ref_check', 'shop_bag_items_product_id_check'], 'one check each after running twice');
  await sql.query('DELETE FROM shop_bag_items WHERE account_id=$1', [account]);
});

test('staging offers one labelled sample variable product that goes through simulated checkout', async () => {
  const catalog: any = await sim.catalog();
  const sample = catalog.products.find((p: any) => p.id === 'sample-braid-pack');
  assert.ok(sample);
  assert.equal(sample.sample, true);
  assert.equal(sample.variable, true);
  assert.match(sample.description, /sample/i);
  assert.equal(sample.price, 65);
  assert.equal(sample.stock, sample.variations.reduce((sum: number, v: any) => sum + v.stock, 0));
  assert.ok(sample.images.every((image: any) => image.src.startsWith('/media/')));
  assert.equal(findPurchasable(catalog.products, 'sample-braid-pack'), null);
  await assert.rejects(sim.setQuantity(kofi, 'sample-braid-pack-26-27', { quantity: 1 }), /out of stock/);
  await sim.setQuantity(kofi, 'sample-braid-pack-20-27', { quantity: 2 });
  const order: any = await sim.checkout(kofi, { method: 'pickup', market: 'GH', accept: true });
  assert.equal(order.simulated, true);
  assert.deepEqual(order.lines, [{ productId: 'sample-braid-pack-20-27', title: 'Sample braiding hair pack', quantity: 2, unitPrice: 70, options: 'Length: 20 in · Colour: 27 honey blonde', source: 'woo' }]);
  assert.equal(order.goods, 140);
});
