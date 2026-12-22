import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ShopSaves, MAX_SAVES } from '../dist/shop/saves.js';

// M-145: saved shop products with opt-in back-in-stock and price-drop notices.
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
const kofi = actor('Kofi Owusu');

const product = (id: string, price: number, stock: number) => ({ id, title: `Product ${id}`, description: '', category: 'Wigs', price, currency: 'GHS', stock, image: null, pickup: false, sample: true, images: [], details: '', sku: null, attributes: [], categories: ['Wigs'], createdAt: null });
let catalogue: any[] = [];
let source = 'sample';
let down: string[] = [];
let hiddenIds: string[] = [];
const shop = { products: async () => ({ products: catalogue, source, reason: null, down, hiddenIds }) };
let clock = Date.parse('2026-12-22T08:00:00Z');
const saves = new ShopSaves(database as any, shop as any, () => clock);
const notices = async (who: { accountId: string }) => (await sql.query("SELECT title,body FROM notifications WHERE account_id=$1 AND kind='shop' ORDER BY created_at", [who.accountId])).rows;

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  for (const account of [ama, kofi]) await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [account.accountId, account.displayName]);
});

test('saving, listing and removing; sold-out stays, hidden or gone leaves the list', async () => {
  catalogue = [product('sample-wig', 300, 2), product('sample-comb', 20, 0)];
  await saves.save(ama as any, 'sample-wig', {});
  const listed = await saves.save(ama as any, 'sample-comb', { notifyStock: true }) as any;
  assert.deepEqual(listed.ids.sort(), ['sample-comb', 'sample-wig']);
  assert.equal(listed.saves.find((s: any) => s.productId === 'sample-comb').notifyStock, true);
  assert.equal(listed.saves.find((s: any) => s.productId === 'sample-wig').notifyStock, false);
  catalogue = [product('sample-comb', 20, 0)];
  assert.deepEqual((await saves.list(ama as any) as any).ids, ['sample-comb'], 'a product no longer offered (or hidden) leaves the list');
  source = 'none';
  assert.deepEqual((await saves.list(ama as any) as any).ids.sort(), ['sample-comb', 'sample-wig'], 'ids are kept while the shop cannot be read');
  source = 'sample';
  catalogue = [product('sample-wig', 300, 2), product('sample-comb', 20, 0)];
  await saves.remove(ama as any, 'sample-wig');
  assert.deepEqual((await saves.list(ama as any) as any).ids, ['sample-comb']);
});

test('a store that does not answer keeps its saves; the others still lose what is gone (M-146)', async () => {
  const wig = 'wcs-flairoc-12';
  catalogue = [product('sample-comb', 20, 0), product(wig, 90, 1), product('sample-gone', 9, 1)];
  await saves.save(ama as any, wig, { notifyPrice: true });
  await saves.save(ama as any, 'sample-gone', {});
  catalogue = [product('sample-comb', 20, 0)]; down = ['flairoc'];
  const listed = await saves.list(ama as any) as any;
  assert.deepEqual([listed.ids.sort(), listed.products.map((p: any) => p.id), listed.unreachableIds, listed.reachable], [['sample-comb', wig], ['sample-comb'], [wig], true]);
  await assert.rejects(saves.save(ama as any, wig, {}), /can’t be reached/);
  hiddenIds = [wig];
  assert.deepEqual((await saves.list(ama as any) as any).ids, ['sample-comb'], 'a product staff hid stays out, even while its store is down');
  await assert.rejects(saves.save(ama as any, wig, {}), /not offered/);
  hiddenIds = []; down = [];
  assert.deepEqual((await saves.list(ama as any) as any).unreachableIds, []);
  for (const id of [wig, 'sample-gone']) await saves.remove(ama as any, id);
});

test('bad ids, bad notice values and products not offered are refused', async () => {
  await assert.rejects(saves.save(ama as any, '../x', {}), /Choose a product/);
  await assert.rejects(saves.save(ama as any, 'sample-wig', { notifyStock: 'yes' }), /either on or off/);
  await assert.rejects(saves.save(ama as any, 'sample-gone', {}), /not offered/);
});

test('back in stock: one notice when a sold-out product returns, only if asked for', async () => {
  catalogue = [product('sample-comb', 20, 0), product('sample-pin', 5, 0)];
  await saves.save(kofi as any, 'sample-pin', {});
  catalogue = [product('sample-comb', 20, 4), product('sample-pin', 5, 4)];
  assert.equal((await saves.tick()).sent, 1);
  const got = await notices(ama);
  assert.equal(got.length, 1);
  assert.equal(got[0].title, 'Back in stock');
  assert.deepEqual(await notices(kofi), [], 'no notice without the opt-in');
  assert.equal((await saves.tick()).sent, 0, 'nothing more while it stays in stock');
});

test('price drop: notice on a real drop, at most one a day; a rise or sold-out sends nothing', async () => {
  catalogue = [product('sample-wig', 300, 2)];
  await saves.save(kofi as any, 'sample-wig', { notifyPrice: true });
  catalogue = [product('sample-wig', 320, 2)];
  assert.equal((await saves.tick()).sent, 0);
  catalogue = [product('sample-wig', 250, 2)];
  assert.equal((await saves.tick()).sent, 1);
  assert.match((await notices(kofi))[0].body, /now GHS 250\.00, down from GHS 320\.00/);
  catalogue = [product('sample-wig', 200, 2)];
  assert.equal((await saves.tick()).sent, 0, 'second drop on the same day waits');
  clock += 25 * 60 * 60 * 1000;
  assert.equal((await saves.tick()).sent, 1, 'the held-back drop is sent the next day');
  assert.match((await notices(kofi))[1].body, /now GHS 200\.00, down from GHS 250\.00/);
  clock += 25 * 60 * 60 * 1000;
  catalogue = [product('sample-wig', 150, 2)];
  assert.equal((await saves.tick()).sent, 1);
  catalogue = [product('sample-wig', 100, 0)];
  assert.equal((await saves.tick()).sent, 0, 'a sold-out product is not a price drop');
});

test('nothing is sent while the shop cannot be read', async () => {
  source = 'none';
  catalogue = [];
  assert.deepEqual(await saves.tick(), { sent: 0 });
  source = 'sample';
});

test('a member can save up to the limit', async () => {
  const many = actor('Many saves');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [many.accountId, many.displayName]);
  for (let i = 0; i < MAX_SAVES; i += 1) await sql.query('INSERT INTO shop_saves(account_id,product_id) VALUES($1,$2)', [many.accountId, `sample-x${i}`]);
  catalogue = [product('sample-new', 10, 1)];
  await assert.rejects(saves.save(many as any, 'sample-new', {}), /up to 200/);
});
