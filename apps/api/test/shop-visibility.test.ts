import 'reflect-metadata';
import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants.js';
import { AdminService } from '../dist/admin/admin.service.js';
import { AuthService } from '../dist/auth/auth.service.js';
import { AppModule } from '../dist/module.js';
import { ShopSaves } from '../dist/shop/saves.js';
import { isShopNotice, isShopRoute, loadShopVisibility, parseShopVisibility, shopShownIn, shopShownToAccount } from '../dist/shop/shop-visibility.js';
import { shopHeader, ShopVisibilityController, ShopVisibilityGuard, ShopVisibilityService } from '../dist/shop/shop-visibility.module.js';

// M-218: an admin hides the whole Shop, everywhere or by country, and the server enforces it.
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
const admin = actor('Admin'); const packer = actor('Shop staff'); const ama = actor('Ama'); const chidi = actor('Chidi');
const service = new ShopVisibilityService(database as any);
const open = { enabled: true, hiddenCountries: [] as string[], showUnknown: true };
const store = (value: unknown) => sql.query("INSERT INTO commercial_settings(key,value) VALUES('shop_visibility',$1::jsonb) ON CONFLICT (key) DO UPDATE SET value=excluded.value,updated_at=clock_timestamp()", [JSON.stringify(value)]);

before(async () => {
  process.env.AUTH_TRUST_CF_CONNECTING_IP = 'true';
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  for (const [index, account] of [admin, packer, ama, chidi].entries()) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan,country) VALUES($1,'personal',$2,'Free',$3)", [account.accountId, account.displayName, account === chidi ? 'NG' : 'GH']);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, `visible${index}@example.test`]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin'),($2,'shop')", [admin.identityId, packer.identityId]);
});
beforeEach(async () => { await sql.query("DELETE FROM commercial_settings WHERE key='shop_visibility'"); });
after(async () => { delete process.env.AUTH_TRUST_CF_CONNECTING_IP; await pg.close(); });

test('the master switch comes first, then the country, then the switch for an unknown country', () => {
  const nigeria = { ...open, hiddenCountries: ['NG'] };
  assert.equal(shopShownIn(nigeria, 'GH'), true);
  assert.equal(shopShownIn(nigeria, 'NG'), false);
  assert.equal(shopShownIn(nigeria, null), true);
  assert.equal(shopShownIn({ ...nigeria, showUnknown: false }, null), false);
  for (const country of ['GH', 'NG', null]) assert.equal(shopShownIn({ ...open, enabled: false }, country), false, 'off is off everywhere');
});

test('what is saved is checked; nothing saved shows the Shop, something unreadable hides it', async () => {
  assert.deepEqual(parseShopVisibility({ enabled: true, showUnknown: false, hiddenCountries: ['NG', 'KE', 'NG'], updatedAt: null }), { enabled: true, showUnknown: false, hiddenCountries: ['KE', 'NG'] });
  for (const bad of [null, [], {}, { ...open, enabled: 'yes' }, { ...open, showUnknown: undefined }, { ...open, hiddenCountries: 'NG' }, { ...open, hiddenCountries: ['Nigeria'] }, { ...open, hiddenCountries: ['XX'] }]) assert.throws(() => parseShopVisibility(bad));
  assert.deepEqual(await loadShopVisibility(sql as any), { settings: open, updatedAt: null });
  await store({ enabled: true, showUnknown: true, hiddenCountries: ['NG', 'ZZ'] });
  assert.deepEqual((await loadShopVisibility(sql as any)).settings.hiddenCountries, ['NG'], 'a code no longer known does not close the Shop for all');
  for (const broken of ['on', { enabled: true }, { ...open, hiddenCountries: 'NG' }]) {
    await store(broken);
    assert.equal(shopShownIn((await loadShopVisibility(sql as any)).settings, 'GH'), false);
  }
});

/** Every address of the app, as `METHOD`-less patterns, read from the controllers themselves. */
function everyRoute(): string[] {
  const seen = new Set<any>(); const routes = new Set<string>();
  const list = (value: unknown) => (Array.isArray(value) ? value : [value ?? '']) as string[];
  const visit = (module: any) => {
    const target = module?.module ?? module;
    if (!target || seen.has(target)) return;
    seen.add(target);
    for (const controller of Reflect.getMetadata('controllers', target) ?? []) for (const name of Object.getOwnPropertyNames(controller.prototype)) {
      const handler = controller.prototype[name];
      if (typeof handler !== 'function' || !Reflect.hasMetadata(PATH_METADATA, handler)) continue;
      for (const base of list(Reflect.getMetadata(PATH_METADATA, controller))) for (const path of list(Reflect.getMetadata(PATH_METADATA, handler))) routes.add('/' + ['api', base, path].join('/').split('/').filter(Boolean).join('/'));
    }
    for (const next of Reflect.getMetadata('imports', target) ?? []) visit(next);
  };
  visit(AppModule);
  return [...routes].sort();
}

test('every shop address of the app is covered; the partners’ and the staff’s are not', () => {
  const closed = everyRoute().filter(isShopRoute);
  for (const path of ['/api/shop', '/api/shop/products/:id', '/api/shop/bag', '/api/shop/bag/:productId', '/api/shop/checkout', '/api/shop/orders/:id/steps', '/api/shop/saves', '/api/shop/requests', '/api/shop/compare', '/api/commerce/events']) assert.ok(closed.includes(path), path);
  assert.ok(closed.some((path) => path.startsWith('/api/out/store/')));
  // A new address with "shop" in its name must be looked at: closed with the Shop, or listed here.
  assert.deepEqual(everyRoute().filter((path) => /shop/.test(path) && !path.startsWith('/api/admin/') && !isShopRoute(path)), ['/api/shop/demand', '/api/shop/hides', '/api/shop/stores/:key/conversions']);
  for (const path of ['/api/admin/shop', '/api/admin/shop/orders', '/api/posts/:id', '/api/plans', '/api/shopping', '']) assert.equal(isShopRoute(path), false, path);
});

test('over HTTP: a hidden country gets "not found" at every shop address, and no other address changes', async () => {
  class Shop { list() { return { products: ['wig'] }; } one() { return { id: 'wig' }; } feed() { return { items: [] }; } staff() { return { orders: [] }; } }
  const { Controller, Get } = await import('@nestjs/common');
  for (const [name, path] of [['list', 'shop'], ['one', 'shop/products/:id'], ['feed', 'feed'], ['staff', 'admin/shop']] as const) Get(path)(Shop.prototype, name, Object.getOwnPropertyDescriptor(Shop.prototype, name)!);
  Controller()(Shop);
  class App {}
  const { APP_GUARD } = await import('@nestjs/core');
  Module({ controllers: [Shop, ShopVisibilityController], providers: [
    { provide: ShopVisibilityService, useValue: service }, { provide: AuthService, useValue: {} },
    { provide: APP_GUARD, useValue: new ShopVisibilityGuard(database as any) }] })(App);
  const app = await NestFactory.create(App, { logger: false });
  app.setGlobalPrefix('api');
  let clock = 0;
  app.use(shopHeader(database as any, () => clock));
  await app.listen(0, '127.0.0.1');
  try {
    const at = await app.getUrl();
    const get = async (path: string, country?: string) => {
      const answer = await fetch(at + path, { headers: country ? { 'cf-ipcountry': country } : {} });
      return { status: answer.status, shop: answer.headers.get('matlao-shop'), body: await answer.json() as any };
    };
    assert.deepEqual(await get('/api/shop', 'NG'), { status: 200, shop: 'on', body: { products: ['wig'] } });
    await store({ ...open, hiddenCountries: ['NG'] });
    assert.equal((await get('/api/shop', 'NG')).status, 404, 'closed at once');
    clock += 5001;
    for (const path of ['/api/shop', '/api/shop/', '/API/Shop', '/api/shop/products/med-a']) {
      const refused = await get(path, 'NG');
      assert.equal(refused.status, 404, path); assert.equal(refused.shop, 'off');
      assert.doesNotMatch(JSON.stringify(refused.body), /shop/i, 'the refusal does not name the Shop');
    }
    assert.equal((await get('/api/shop', 'GH')).status, 200);
    assert.equal((await get('/api/shop')).status, 200, 'unknown country, shown by its own switch');
    assert.deepEqual(await get('/api/feed', 'NG'), { status: 200, shop: 'off', body: { items: [] } });
    assert.equal((await get('/api/admin/shop', 'NG')).status, 200, 'staff go on working');
    assert.deepEqual((await get('/api/availability', 'NG')).body, { shop: false });
    assert.deepEqual((await get('/api/availability', 'GH')).body, { shop: true });
    await store({ ...open, enabled: false }); clock += 5001;
    for (const country of ['GH', 'NG', undefined]) assert.equal((await get('/api/shop', country)).status, 404);
    await store(open); clock += 5001;
    assert.deepEqual(await get('/api/shop', 'NG'), { status: 200, shop: 'on', body: { products: ['wig'] } }, 'and back');
  } finally { await app.close(); }
});

test('only an admin sees and saves it; two people cannot overwrite each other; each change is recorded', async () => {
  for (const other of [packer, ama]) {
    await assert.rejects(service.admin(other, 'GH'), /admin role/);
    await assert.rejects(service.save(other, { ...open, updatedAt: null }), /admin role/);
  }
  const before = await service.admin(admin, 'GH');
  assert.deepEqual(before.settings, open);
  assert.deepEqual(before.seenIn, { code: 'GH', name: 'Ghana' });
  assert.equal(before.countries.find((country) => country.code === 'GH')!.members, 3);
  assert.ok(before.countries.length > 190, 'every country can be chosen');
  const saved = await service.save(admin, { ...open, hiddenCountries: ['NG'], updatedAt: before.updatedAt });
  assert.deepEqual(saved.settings.hiddenCountries, ['NG']);
  await assert.rejects(service.save(admin, { ...open, enabled: false, updatedAt: before.updatedAt }), /Somebody else changed this/);
  const again = await service.save(admin, { ...open, enabled: false, hiddenCountries: ['NG'], updatedAt: saved.updatedAt });
  assert.deepEqual((await service.save(admin, { ...open, hiddenCountries: ['NG'], updatedAt: again.updatedAt })).settings.hiddenCountries, ['NG'], 'the countries are remembered while everything is off');
  const audit = (await sql.query("SELECT actor_id,metadata FROM audit_events WHERE action='admin.shop_visibility' ORDER BY created_at")).rows as any[];
  assert.equal(audit.length, 3);
  assert.equal(audit[0].actor_id, admin.identityId);
  assert.deepEqual(audit[1].metadata, { before: saved.settings, after: again.settings });
});

test('news of the Shop stays away where it is hidden, and is kept for later', async () => {
  const notice = (who: typeof ama, key: string, title: string, kind = 'shop') => sql.query('INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,$4,$5,$5)', [randomUUID(), who.accountId, key, kind, title]);
  await notice(chidi, 'shop-order:1', 'Your order is packed'); await notice(chidi, 'shop-store:bill:1', 'Store bill'); await notice(chidi, 'follow:1', 'New follower', 'follow');
  const activity = new AdminService(database as any);
  const titles = async (country: string | null) => (await activity.notifications(chidi as any, country)).items.map((item) => item.title).sort();
  await store({ ...open, hiddenCountries: ['NG'] });
  assert.deepEqual(await titles('NG'), ['New follower', 'Store bill']);
  assert.deepEqual(await titles('GH'), ['New follower', 'Store bill', 'Your order is packed']);
  assert.ok(isShopNotice('shop', 'shop-order:1') && !isShopNotice('shop', 'shop-store:bill:1') && !isShopNotice('follow', 'x'));
  assert.equal(await shopShownToAccount(sql as any, chidi.accountId), false);
  assert.equal(await shopShownToAccount(sql as any, ama.accountId), true);
});

test('a saved product’s price news waits while the Shop is hidden, and nothing of the Shop is deleted', async () => {
  const product = (price: number) => ({ id: 'sample-wig', title: 'Wig', description: '', category: 'Wigs', price, currency: 'GHS', stock: 2, image: null, pickup: false, sample: true, images: [], details: '', sku: null, attributes: [], categories: [], createdAt: null });
  let price = 300;
  const saves = new ShopSaves(database as any, { products: async () => ({ products: [product(price)], source: 'sample', reason: null, down: [], hiddenIds: [] }) } as any);
  for (const who of [ama, chidi]) await saves.save(who as any, 'sample-wig', { notifyPrice: true });
  await store({ ...open, hiddenCountries: ['NG'] });
  price = 250;
  assert.equal((await saves.tick()).sent, 1, 'Ghana only');
  const count = async (table: string) => Number(((await sql.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0] as any).n);
  assert.equal(await count('shop_saves'), 2);
  await store(open);
  assert.equal((await saves.tick()).sent, 1, 'Nigeria hears it once the Shop is back');
});

test('people the Shop is hidden from do not hold up the others\u2019 news', async () => {
  await sql.query('DELETE FROM shop_saves');
  const item = { id: 'sample-comb', title: 'Comb', description: '', category: 'Tools', price: 20, currency: 'GHS', stock: 2, image: null, pickup: false, sample: true, images: [], details: '', sku: null, attributes: [], categories: [], createdAt: null };
  const saves = new ShopSaves(database as any, { products: async () => ({ products: [item], source: 'sample', reason: null, down: [], hiddenIds: [] }) } as any);
  for (const who of [chidi, ama]) await saves.save(who as any, 'sample-comb', { notifyPrice: true });
  await sql.query("UPDATE shop_saves SET updated_at=now()-interval '1 day' WHERE account_id=$1", [chidi.accountId]);
  item.price = 10;
  await store({ ...open, hiddenCountries: ['NG'] });
  assert.equal((await saves.tick(1)).sent, 1, 'the one place in the round goes to somebody who may hear it');
  await store({ ...open, enabled: false });
  assert.equal((await saves.tick()).sent, 0);
});

test('a slow or absent database holds no answer up, and the last known setting counts', async () => {
  let clock = 0; let mode: 'ok' | 'hang' | 'fail' = 'hang'; let reads = 0;
  const db = { query: async () => { reads += 1; if (mode === 'hang') return new Promise(() => {}); if (mode === 'fail') throw new Error('down'); return { rows: [{ value: { ...open, hiddenCountries: ['NG'] }, updated_at: new Date() }] }; } };
  const ask = async (use: ReturnType<typeof shopHeader>) => {
    const started = performance.now(); let shop: string | null = null; let passed = 0;
    await use({ headers: { 'cf-ipcountry': 'NG' } } as any, { setHeader: (_: string, value: string) => { shop = value; } } as any, () => { passed += 1; });
    assert.equal(passed, 1); assert.ok(performance.now() - started < 1000);
    return shop;
  };
  const hung = shopHeader(db as any, () => clock, 20);
  assert.deepEqual(await Promise.all([ask(hung), ask(hung)]), [null, null], 'nothing known: no header');
  clock += 20_000;
  assert.equal(await ask(hung), null);
  assert.equal(reads, 1, 'no second read piles up behind one that hangs');
  mode = 'ok'; clock += 10_001;
  assert.equal(await ask(hung), 'off', 'a read that never ends is given up, without a restart');
  const use = shopHeader(db as any, () => clock, 20);
  assert.equal(await ask(use), 'off');
  for (const trouble of ['fail', 'hang'] as const) { mode = trouble; clock += 5001; assert.equal(await ask(use), 'off', trouble); }
});

test('the late answer of a read that was given up does not undo a newer one', async () => {
  let clock = 0; const answers: ((hidden: string[]) => void)[] = [];
  const db = { query: () => new Promise((resolve) => { answers.push((hiddenCountries) => resolve({ rows: [{ value: { ...open, hiddenCountries }, updated_at: new Date() }] })); }) };
  const use = shopHeader(db as any, () => clock, 20);
  const ask = async () => { let shop: string | null = null; await use({ headers: { 'cf-ipcountry': 'NG' } } as any, { setHeader: (_: string, value: string) => { shop = value; } } as any, () => {}); return shop; };
  assert.equal(await ask(), null);
  clock += 30_001;
  const second = ask();
  assert.equal(answers.length, 2);
  answers[1]!(['NG']);
  assert.equal(await second, 'off');
  answers[0]!([]);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(await ask(), 'off');
});
