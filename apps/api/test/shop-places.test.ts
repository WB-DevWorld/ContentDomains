import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { MAX_PLACES, ShopPlaces, readPlaces } from '../dist/shop/places.js';
import { AccountDataService } from '../dist/content/account-data.js';

// M-243: several saved delivery addresses, each only its own account's.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const places = new ShopPlaces(database);
async function member(displayName: string) {
  const a: any = { identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName };
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [a.accountId, displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [a.identityId, 'https://users.example.test', a.identityId, a.accountId, displayName]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [a.identityId, a.accountId]);
  return a;
}
const home = { kind: 'address', name: 'Home', area: 'labone', address: ' 12  Palm Street ', phone: '024 123 4567' };
const bus = { kind: 'station', name: 'Mum', area: 'Tamale', address: 'VIP, Circle', phone: '0201234567' };

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await pg.exec(await readFile(new URL('0190_saved_delivery_places.sql', dir), 'utf8'));
});

test('an address is kept as checkout would write it, and every incomplete one is refused', async () => {
  const ama = await member('Ama');
  const { id, places: list } = await places.add(ama, home);
  assert.deepEqual(list, [{ id, kind: 'address', name: 'Home', area: 'Labone', address: '12 Palm Street', phone: '+233241234567', usual: false }]);
  for (const wrong of [{ ...home, name: ' ' }, { ...home, name: 'x'.repeat(41) }, { ...home, kind: 'shop' }, { ...home, name: 'B', area: 'Nowhere' }, { ...home, name: 'B', address: '12' }, { ...home, name: 'B', phone: '12' }, { ...home, name: 'B', usual: 'yes' }, null]) {
    await assert.rejects(places.add(ama, wrong), (e: any) => e.getStatus() === 400, JSON.stringify(wrong));
  }
  assert.equal((await readPlaces(database, ama)).length, 1);
});

test('no two share a name, the same address is not saved twice, and a second press saves nothing more', async () => {
  const ama = await member('Ama');
  await places.add(ama, home);
  const twice = await Promise.allSettled([places.add(ama, { ...bus }), places.add(ama, { ...bus })]);
  assert.deepEqual(twice.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  await assert.rejects(places.add(ama, { ...home, name: 'HOME', address: '9 Neem Road' }), /already have an address called “Home”/);
  await assert.rejects(places.add(ama, { ...home, name: 'Flat' }), /already saved as “Home”/);
  assert.equal((await readPlaces(database, ama)).length, 2);
});

test('one usual address of each kind, and a change keeps what was not sent', async () => {
  const ama = await member('Ama');
  const first = await places.add(ama, { ...home, usual: true });
  const second = await places.add(ama, { ...home, name: 'Work', address: '3 Neem Road', usual: true });
  await places.add(ama, { ...bus, usual: true });
  assert.deepEqual((await readPlaces(database, ama)).filter((p) => p.usual).map((p) => p.name), ['Work', 'Mum']);
  const moved = await places.change(ama, second.id, { ...home, name: 'Work', address: '4 Neem Road' });
  assert.deepEqual(moved.places.find((p) => p.id === second.id), { id: second.id, kind: 'address', name: 'Work', area: 'Labone', address: '4 Neem Road', phone: '+233241234567', usual: true });
  await assert.rejects(places.change(ama, first.id, bus), /can’t become a bus station/);
});

test('nobody else reads, changes or removes them; a viewer of an organisation gets none', async () => {
  const [ama, kofi] = [await member('Ama'), await member('Kofi')];
  const { id } = await places.add(ama, home);
  assert.deepEqual(await readPlaces(database, kofi), []);
  await assert.rejects(places.change(kofi, id, home), (e: any) => e.getStatus() === 404);
  assert.deepEqual((await places.remove(kofi, id)).places, []);
  assert.equal((await readPlaces(database, ama)).length, 1);
  const viewer = { ...kofi, accountId: ama.accountId };
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'viewer')", [kofi.identityId, ama.accountId]);
  assert.deepEqual(await readPlaces(database, viewer), []);
  await assert.rejects(places.remove(viewer, id), (e: any) => e.getStatus() === 403);
  await assert.rejects(places.add(viewer, bus), (e: any) => e.getStatus() === 403);
  const data = new AccountDataService(database);
  assert.deepEqual((await data.exportData(viewer) as any).savedAddresses, []);
  assert.equal((await data.exportData(ama) as any).savedAddresses[0].address, '12 Palm Street');
  assert.deepEqual((await places.remove(ama, id)).places, []);
  assert.deepEqual((await places.remove(ama, id)).places, [], 'removing it again is fine');
});

test('no more than the most, and none for a curated account', async () => {
  const ama = await member('Ama');
  for (let i = 0; i < MAX_PLACES; i += 1) await places.add(ama, { ...home, name: `Place ${i}`, address: `${i} Palm Street` });
  await assert.rejects(places.add(ama, home), /up to 20 addresses/);
  await sql.query('UPDATE accounts SET managed=true WHERE id=$1', [ama.accountId]);
  await sql.query('DELETE FROM shop_places WHERE account_id=$1', [ama.accountId]);
  await assert.rejects(places.add(ama, home), (e: any) => e.getStatus() === 403);
});
