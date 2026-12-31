import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { ShopService, discoverProducts, parseDiscovery } from '../dist/shop/shop.service.js';
import { plainText } from '../dist/shop/plain-text.js';
import { DEFAULT_SHOP_SETTINGS } from '../dist/shop/shop-settings.js';

// M-075: product pages and shop discovery, read from WooCommerce as plain text.
const pg = new PGlite();
const sql = { query: async (statement: string, params: unknown[] = []) => {
  const result = await pg.query(statement, params);
  return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
} };
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn({ query: async (s: string, p: unknown[] = []) => { const r = await tx.query(s, p); return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }; } })) };

const wooProducts = [
  {
    id: 21, name: 'Satin bonnet', status: 'publish', type: 'simple', price: '45.00', purchasable: true, stock_status: 'instock', manage_stock: true, stock_quantity: 3,
    sku: 'BON-1', date_created_gmt: '2026-11-01T10:00:00',
    short_description: '<p>Soft &amp; wide.</p>',
    description: '<p>Line one &amp; more.</p><script>alert(1)</script><ul><li>Satin</li><li>Elastic band</li></ul>',
    images: [{ src: 'https://shop.example.test/bonnet.webp', alt: 'Bonnet, front' }, { src: 'http://insecure.example.test/x.webp' }, { src: 'https://shop.example.test/bonnet-2.webp', alt: '' }],
    attributes: [{ name: 'Colour', options: ['Plum', 'Black'], visible: true }, { name: 'Internal code', options: ['x'], visible: false }, { name: 'Fibre', options: [] }],
    categories: [{ id: 1, name: 'Accessories', slug: 'accessories' }], tags: [],
  },
  { id: 22, name: 'Silk scarf', status: 'publish', type: 'simple', price: '80.00', stock_status: 'instock', manage_stock: false, date_created_gmt: '2026-12-01T10:00:00', categories: [{ id: 1, name: 'Accessories', slug: 'accessories' }] },
  { id: 23, name: 'Sold-out wrap', status: 'publish', type: 'simple', price: '30.00', stock_status: 'outofstock', categories: [{ id: 1, name: 'Accessories', slug: 'accessories' }] },
  { id: 24, name: 'Steamer', status: 'publish', type: 'simple', price: '300.00', stock_status: 'instock', manage_stock: false, date_created_gmt: '2026-10-01T10:00:00', categories: [{ id: 2, name: 'Styling tools', slug: 'tools' }] },
  { id: 25, name: 'Draft comb', status: 'draft', type: 'simple', price: '10.00' },
  { id: 26, name: 'Variable wig', status: 'publish', type: 'variable', price: '500.00', categories: [{ id: 3, name: 'Wigs', slug: 'wigs' }] },
];
let reachable = true;
const fetcher = async (url: string, init: any) => {
  if (!reachable) return new Response('down', { status: 503 });
  const path = new URL(url).pathname.replace('/wp-json/wc/v3', '');
  if (init.method === 'GET' && path === '/products') return Response.json(wooProducts);
  return new Response('missing', { status: 404 });
};
const env = { MATLAO_BILLING_MODE: 'test', WOOCOMMERCE_URL: 'https://shop.example.test', WOOCOMMERCE_CONSUMER_KEY: 'ck', WOOCOMMERCE_CONSUMER_SECRET: 'cs', WOOCOMMERCE_WEBHOOK_SECRET: 'secret', APP_ORIGIN: 'https://staging.example.test' };
const shop = new ShopService(database as any, null, { env, fetcher: fetcher as any });
const sim = new ShopService(database as any, null, { env: { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test' } });

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0010_account_profiles.sql', '0015_moderation.sql', '0017_managed_accounts.sql', '0035_plans_billing.sql', '0072_paystack_billing.sql', '0036_shop.sql', '0077_shop_hides.sql', '0054_shop_quote_expiry.sql', '0050_offering_price_duration.sql', '0055_places_catalogue.sql', '0058_places_import.sql', '0064_member_names_staff_requests.sql', '0078_business_ladder.sql', '0119_shop_delivery_options_momo.sql', '0133_home_visits_and_asks.sql', '0138_whatsapp_numbers.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
});

test('WooCommerce HTML becomes plain text with its paragraphs and no script', () => {
  assert.equal(plainText('<p>Line one &amp; more.</p><script>alert(1)</script><ul><li>Satin</li></ul>', 4000), 'Line one & more.\n• Satin');
  assert.equal(plainText('<table><tr><td>Size</td><td>< 50 mm</td></tr><tr><td>Weight</td><td>2 kg</td></tr></table><p>Next</p>', 4000), 'Size: < 50 mm\nWeight: 2 kg\nNext');
  assert.equal(plainText('<p>Soft wool.</p><img src="data:image/png;base64,' + 'A'.repeat(120_000) + '">', 4000), 'Soft wool.');
  assert.equal(plainText('<p>' + 'a'.repeat(50) + '</p>', 10), 'aaaaaaaaaa');
});

test('a product page shows the full WooCommerce record, out-of-stock state and real related products', async () => {
  const detail: any = await shop.product('woo-21');
  const p = detail.product;
  assert.equal(p.title, 'Satin bonnet');
  assert.equal(p.description, 'Soft & wide.');
  assert.equal(p.details, 'Line one & more.\n• Satin\n• Elastic band');
  assert.equal(p.sku, 'BON-1');
  assert.deepEqual(p.images, [{ src: 'https://shop.example.test/bonnet.webp', alt: 'Bonnet, front' }, { src: 'https://shop.example.test/bonnet-2.webp', alt: 'Satin bonnet' }]);
  assert.deepEqual(p.attributes, [{ name: 'Colour', options: ['Plum', 'Black'] }]);
  assert.deepEqual(p.categories, ['Accessories']);
  assert.equal(p.createdAt, '2026-11-01T10:00:00.000Z');
  // Related: same category, in stock, never the product itself or another category.
  assert.deepEqual(detail.related.map((r: any) => r.id), ['woo-22']);
  assert.equal(detail.settings.pickupDesk, 'CETECH Ghana, School Junction, Ashaley Botwe');
  assert.equal('externalProducts' in detail.settings, false);

  const soldOut: any = await shop.product('woo-23');
  assert.equal(soldOut.product.stock, 0);
  await assert.rejects(shop.product('woo-25'), /not offered/);
  await assert.rejects(shop.product('woo-26'), /not offered/);
  await assert.rejects(shop.product('woo-999'), /not offered/);
  await assert.rejects(shop.product('../etc'), /not offered/);
  const sample: any = await sim.product('sample-comb');
  assert.equal(sample.product.sample, true);
  assert.equal(sample.product.sku, null);
});

test('a closed shop or an unreachable WooCommerce does not pretend a product is missing', async () => {
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='shop'", [JSON.stringify({ ...DEFAULT_SHOP_SETTINGS, officialEnabled: false })]);
  await assert.rejects(shop.product('woo-21'), /closed/);
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='shop'", [JSON.stringify(DEFAULT_SHOP_SETTINGS)]);
  reachable = false;
  const cold = new ShopService(database as any, null, { env, fetcher: fetcher as any });
  await assert.rejects(cold.product('woo-21'), (error: any) => error.getStatus() === 503);
  reachable = true;
});

test('the default shop answer is unchanged; search, category, stock and source filter on the server', async () => {
  const plain: any = await shop.catalog();
  const discovered: any = await shop.discover({});
  assert.deepEqual(discovered.products.map((p: any) => p.id), plain.products.map((p: any) => p.id));
  assert.deepEqual(discovered.products.map((p: any) => p.id), ['woo-21', 'woo-22', 'woo-24']);
  assert.equal(discovered.settings.externalProducts.length, 2);
  assert.deepEqual(discovered.categories, ['Accessories', 'Styling tools', 'Wigs']);

  assert.deepEqual((await shop.discover({ q: 'SATIN' }) as any).products.map((p: any) => p.id), ['woo-21']);
  assert.deepEqual((await shop.discover({ q: 'plum' }) as any).products.map((p: any) => p.id), ['woo-21'], 'attribute options are searchable');
  assert.deepEqual((await shop.discover({ category: 'styling tools' }) as any).products.map((p: any) => p.id), ['woo-24']);
  assert.deepEqual((await shop.discover({ stock: 'any', category: 'Accessories' }) as any).products.map((p: any) => p.id), ['woo-21', 'woo-22', 'woo-23']);
  const flairoc: any = await shop.discover({ source: 'flairoc' });
  assert.equal(flairoc.products.length, 0);
  assert.equal(flairoc.settings.externalProducts.length, 2);
  const matlao: any = await shop.discover({ source: 'matlao' });
  assert.equal(matlao.settings.externalProducts.length, 0);
  const wigs: any = await shop.discover({ category: 'Wigs' });
  assert.equal(wigs.products.length, 0);
  assert.equal(wigs.settings.externalProducts.length, 2);
  assert.deepEqual((await shop.discover({ q: 'blonde' }) as any).settings.externalProducts.map((p: any) => p.id), ['straight-32']);
});

test('M-224: sold-out products come apart from what can be bought, filtered and sorted the same way', async () => {
  const ids = (list: any[]) => list.map((p) => p.id);
  const plain: any = await shop.discover({});
  assert.deepEqual([ids(plain.products), ids(plain.soldOut)], [['woo-21', 'woo-22', 'woo-24'], ['woo-23']]);
  assert.ok(plain.soldOut.every((p: any) => p.stock === 0));
  assert.deepEqual(ids((await shop.discover({ category: 'Styling tools' }) as any).soldOut), []);
  assert.deepEqual(ids((await shop.discover({ q: plain.soldOut[0].title }) as any).soldOut), ['woo-23']);
  const any: any = await shop.discover({ stock: 'any' });
  assert.ok(ids(any.products).includes('woo-23')); assert.deepEqual(any.soldOut, [], 'never sent twice');
});

test('price sorting never compares two currencies as numbers (M-146)', () => {
  const at = (id: string, currency: string, price: number) => ({ id, title: id, description: '', details: '', sku: null, category: 'Wigs', categories: ['Wigs'], attributes: [], stock: 1, price, currency }) as any;
  const list = [at('usd-90', 'USD', 90), at('ghs-300', 'GHS', 300), at('usd-40', 'USD', 40), at('ghs-45', 'GHS', 45)];
  const order = (sort: string) => discoverProducts(list, [], parseDiscovery({ sort })).products.map((p) => p.id);
  assert.deepEqual(order('price-asc'), ['ghs-45', 'ghs-300', 'usd-40', 'usd-90']);
  assert.deepEqual(order('price-desc'), ['ghs-300', 'ghs-45', 'usd-90', 'usd-40']);
});

test('price sorting orders official products only and FLAIROC never carries a price', async () => {
  const low: any = await shop.discover({ sort: 'price-asc' });
  assert.deepEqual(low.products.map((p: any) => p.price), [45, 80, 300]);
  const high: any = await shop.discover({ sort: 'price-desc' });
  assert.deepEqual(high.products.map((p: any) => p.price), [300, 80, 45]);
  for (const result of [low, high]) {
    assert.deepEqual(result.settings.externalProducts.map((p: any) => p.id), ['curl-20', 'straight-32'], 'FLAIROC keeps the admin order');
    for (const link of result.settings.externalProducts) {
      assert.equal('price' in link, false);
      assert.equal('currency' in link, false);
    }
    assert.ok(result.products.every((p: any) => p.id.startsWith('woo-')));
  }
  assert.deepEqual((await shop.discover({ sort: 'newest' }) as any).products.map((p: any) => p.id), ['woo-22', 'woo-21', 'woo-24']);
  assert.deepEqual(parseDiscovery({ sort: 'cheapest', source: 'x', stock: 'no', q: ['  a   b '] }), { q: 'a b', category: '', sort: 'featured', stock: 'in', source: 'all' });
  // The pure helper keeps the two lists apart even when asked to price-sort both.
  const mixed = discoverProducts([], [{ id: 'z', title: 'Z', category: 'Wigs', price: 1 } as any, { id: 'a', title: 'A', category: 'Wigs', price: 0 } as any], parseDiscovery({ sort: 'price-asc' }));
  assert.deepEqual(mixed.external.map((p: any) => p.id), ['z', 'a']);
});
