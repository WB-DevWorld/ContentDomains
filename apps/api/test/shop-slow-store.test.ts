import 'reflect-metadata';
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { ShopService } from '../dist/shop/shop.service.js';
import { ShopSaves } from '../dist/shop/saves.js';

// One slow or failing store must never hold up the shop's pages (M-117 addendum, 23 December 2026).
const db: any = { query: async () => ({ rows: [], rowCount: 0 }), transaction: async (fn: any) => fn(db) };
const stores = JSON.stringify([
  { key: 'quick', label: 'Quick', kind: 'woocommerce', url: 'https://quick.example.test', mode: 'redirect' },
  { key: 'slow', label: 'Slow', kind: 'woocommerce', url: 'https://slow.example.test', mode: 'redirect' },
]);
// The product whose own page is allowed to wait for the slow store.
const slowProduct = 'wcs-slow-1';
const item = (host: string, price = '1000') => [{ id: 1, name: host, permalink: `https://${host}/product/one/`, is_in_stock: true, prices: { price, currency_code: 'GHS', currency_minor_unit: 2 } }];
const tick = () => new Promise((resolve) => setImmediate(resolve));

function shop() {
  const state = { hold: false, fail: false, price: '1000', reads: 0, release: () => {} };
  const fetcher: any = async (url: string) => {
    const host = new URL(url).host;
    if (host.startsWith('slow')) {
      state.reads += 1;
      if (state.fail) throw new Error('unreachable');
      if (state.hold) await new Promise<void>((resolve) => { state.release = resolve; });
    }
    return Response.json(item(host, host.startsWith('slow') ? state.price : '1000'));
  };
  const service = new ShopService(db, null, { env: { MATLAO_BILLING_MODE: 'off', MATLAO_SHOP_STORES: stores } as any, fetcher, browseWaitMs: 30 });
  const names = (listing: any) => listing.products.map((p: any) => p.store.key).sort();
  return { state, service, names };
}

test('a page goes on without a store that has never answered, and gets it once it does', async () => {
  const { state, service, names } = shop();
  state.hold = true;
  const first = await service.products('browse');
  assert.deepEqual(names(first), ['quick']);
  assert.deepEqual(first.down, ['slow'], 'what is missing is said, not hidden');
  await service.products('browse');
  assert.equal(state.reads, 1, 'everyone waits for the same read');
  state.release(); await tick(); await tick(); await tick();
  const later = await service.products('browse');
  assert.deepEqual(names(later), ['quick', 'slow']);
  assert.deepEqual(later.down, []);
});

test('a store that stays silent makes one page wait, not every page (EA-175)', async () => {
  const { state, service, names } = shop();
  state.hold = true;
  await service.products('browse');
  // One page waits 30 ms here, so 20 ms tells the two apart.
  const next = await Promise.race([service.products('browse'), new Promise((resolve) => setTimeout(() => resolve('waited'), 20))]) as any;
  assert.notEqual(next, 'waited');
  assert.deepEqual(names(next), ['quick']); assert.deepEqual(next.down, ['slow']);
  assert.equal(state.reads, 1);
  state.release(); await tick(); await tick(); await tick();
  assert.deepEqual(names(await service.products('browse')), ['quick', 'slow'], 'back as soon as it answers');
});

test('saving a product still waits a moment for its store, and an old failure is forgotten (EA-175)', async () => {
  const { state, service, names } = shop();
  let now = Date.now();
  const clock = mock.method(Date, 'now', () => now);
  try {
    state.fail = true;
    await service.products('browse');
    now += 21_000; state.fail = false;
    assert.deepEqual(names(await service.products('save', slowProduct)), ['quick', 'slow'], 'the read behind saving a product gets the answer');
    now += 11 * 60_000; state.fail = true;
    await service.products('browse');
    now += 21_000; state.fail = false; state.price = '1500';
    assert.equal((await service.products('brief')).products.find((p: any) => p.store.key === 'slow')!.price, 15, 'asking the shop is not judged by the old list');
    now += 11 * 60_000; state.fail = true;
    await service.products('browse');
    now += 3 * 3_600_000; state.fail = false; state.price = '2000';
    const page = await service.products('browse');
    assert.equal(page.products.find((p: any) => p.store.key === 'slow')!.price, 20, 'a page hours later gets the new list, not the old one');
  } finally { clock.mock.restore(); }
});

test('a recent list is shown at once while a new one is fetched, and a fresh read waits for the new one', async () => {
  const { state, service } = shop();
  const start = Date.now(); let now = start;
  const clock = mock.method(Date, 'now', () => now);
  try {
    const price = (listing: any) => listing.products.find((p: any) => p.store.key === 'slow').price;
    assert.equal(price(await service.products('browse')), 10);
    now = start + 5 * 60_000; state.price = '2000'; state.hold = true;
    const shown = await service.products('browse');
    assert.equal(price(shown), 10); assert.deepEqual(shown.down, []);
    const fresh = service.products('fresh', slowProduct);
    await tick(); state.release();
    assert.equal(price(await fresh), 20, 'a fresh read gets the new price');
    assert.equal(state.reads, 2);
  } finally { clock.mock.restore(); }
});

test('a store that just failed is left alone for a moment, keeps its last list, and comes back', async () => {
  const { state, service, names } = shop();
  const start = Date.now(); let now = start;
  const clock = mock.method(Date, 'now', () => now);
  try {
    state.fail = true;
    assert.deepEqual((await service.products('browse')).down, ['slow']);
    await service.products('browse');
    assert.equal(state.reads, 1, 'the next page does not wait for it again');
    now = start + 21_000; state.fail = false;
    assert.deepEqual(names(await service.products('browse')), ['quick'], 'then it is asked behind the page, which does not wait');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(names(await service.products('browse')), ['quick', 'slow']);
    now += 11 * 60_000; state.fail = true;
    const old = await service.products('browse');
    assert.deepEqual(names(old), ['quick', 'slow'], 'the last good list stays');
    assert.deepEqual(old.down, ['slow']);
  } finally { clock.mock.restore(); }
});

test('while a store stays away, nobody browsing waits for it, and it comes back by itself', async () => {
  const { state, service, names } = shop();
  const start = Date.now(); let now = start;
  const clock = mock.method(Date, 'now', () => now);
  try {
    await service.products('browse');
    now = start + 11 * 60_000; state.fail = true;
    await service.products('browse');
    now += 60_000; state.fail = false; state.hold = true;
    const reads = state.reads;
    const away = await Promise.race([service.products('browse'), new Promise<null>((resolve) => setImmediate(() => setImmediate(() => resolve(null))))]);
    assert.ok(away, 'the page has its answer while the store is still being asked');
    assert.deepEqual(names(away), ['quick', 'slow']);
    assert.deepEqual(away.down, ['slow'], 'and says that the shop could not be reached');
    assert.equal(state.reads, reads + 1, 'the store is asked again behind the page');
    state.release();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual((await service.products('browse')).down, []);
  } finally { clock.mock.restore(); }
});

test('checkout and the bag never wait for a shop that sells nothing here; its own product page does', async () => {
  const { state, service, names } = shop();
  state.hold = true;
  assert.deepEqual(names(await service.products()), ['quick']);
  const bag = await Promise.race([service.products(), new Promise((resolve) => setTimeout(() => resolve('waited'), 20))]);
  assert.notEqual(bag, 'waited', 'after one wait in vain the bag goes on at once');
  assert.deepEqual(names(await service.products('stale')), ['quick']);
  const own = service.products('stale', slowProduct);
  await new Promise((resolve) => setTimeout(resolve, 60));
  state.release();
  assert.deepEqual(names(await own), ['quick', 'slow']);
});

test('the stores are read once at start, before anyone visits', async () => {
  const { state, service } = shop();
  service.onApplicationBootstrap();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(state.reads, 1);
  assert.deepEqual((await service.products('browse')).down, []);
  assert.equal(state.reads, 1, 'the first visitor gets the list already read');
});

test("a cold product page says its shop can't be reached, never that the item is gone", async () => {
  const { state, service } = shop();
  state.fail = true;
  await assert.rejects(service.product(slowProduct), (error: any) => error.status === 503);
  await assert.rejects(service.product('wcs-quick-999'), (error: any) => error.status === 404);
});

test('stock and price notices read every store afresh and skip one that does not answer', async () => {
  const { state, service } = shop();
  const start = Date.now(); let now = start;
  const clock = mock.method(Date, 'now', () => now);
  const row = { account_id: 'a', product_id: slowProduct, notify_stock: false, notify_price: true, seen_in_stock: true, seen_price_minor: 2000, seen_currency: 'GHS', notified_at: null };
  const written: any[] = [];
  const client: any = { query: async (sql: string, values?: any[]) => { if (/^UPDATE shop_saves/.test(sql)) written.push(values![3]); return { rows: [], rowCount: 1 }; } };
  const savesDb: any = { query: async (sql: string) => ({ rows: /FROM shop_saves/.test(sql) ? [row] : [] }), transaction: async (fn: any) => fn(client) };
  try {
    const saves = new ShopSaves(savesDb, service, () => now);
    await service.products('browse');
    now = start + 5 * 60_000; state.price = '3000';
    assert.equal((await saves.tick()).sent, 0, 'the old list said 10, which would have been a false price drop');
    assert.deepEqual(written, [3000]);
    now += 5 * 60_000; state.fail = true;
    assert.equal((await saves.tick()).sent, 0);
    assert.deepEqual(written, [3000], 'nothing is learned from a store that did not answer');
  } finally { clock.mock.restore(); }
});
