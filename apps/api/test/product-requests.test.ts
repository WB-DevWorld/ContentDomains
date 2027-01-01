import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { MAX_WAITING, ProductRequests } from '../dist/shop/product-requests.js';
import { DEFAULT_SHOP_SETTINGS } from '../dist/shop/shop-settings.js';
import { linkFor } from '../dist/push/notification-link.js';

// M-182: asking the shop for something it does not have, demand added up, and one answer to all.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const actor = (displayName: string): any => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName });
const [ama, kofi, esi, staff] = ['Ama Mensah', 'Kofi Owusu', 'Esi Boateng', 'Shop Staff'].map(actor);

const PROD = 'med-cetech-prod_01MA4T75R5EZ6SG5SRXVWNRDA4';
const [RED, BLUE] = [`${PROD}-variant_01MA4T75R5EZ6SG5SRXVWNRDA5`, `${PROD}-variant_01MA4T75R5EZ6SG5SRXVWNRDA6`];
const base = { description: '', category: 'Tools', price: 20, currency: 'GHS', image: null, pickup: true, sample: false, images: [], details: '', attributes: [], categories: ['Tools'], createdAt: null };
const brush = { ...base, id: 'sample-brush', title: 'Paddle brush', stock: 0, sku: 'BR-1' };
const bonnet = (blue: number) => ({ ...base, id: PROD, title: 'Satin bonnet', stock: 3 + blue, sku: null, variable: true, store: { key: 'cetech', label: 'CETECH', mode: 'sell' },
  variationAttributes: [{ name: 'Colour', options: ['Red', 'Blue'] }],
  variations: [{ id: RED, attributes: { Colour: 'Red' }, price: 20, stock: 3, image: null, sku: 'BN-R' }, { id: BLUE, attributes: { Colour: 'Blue' }, price: 20, stock: blue, image: null, sku: 'BN-B' }] });
let catalogue: any[] = [brush, bonnet(0)];
let down: string[] = [];
let clock = Date.parse('2026-12-26T08:00:00Z');
const readings: string[] = [];
const requests = new ProductRequests(database as any, { products: async (reading: string) => (readings.push(reading), { products: catalogue, source: 'stores', reason: null, down, hiddenIds: [] }) } as any, () => clock);
const notices = async (who: any) => (await sql.query("SELECT title,body,event_key FROM notifications WHERE account_id=$1 ORDER BY created_at,id", [who.accountId])).rows as any[];
const status = (code: number) => (error: any) => error.getStatus() === code;
const TOKEN = 'a-partner-token-of-enough-length';
const env = { MATLAO_SHOP_HIDES_TOKEN: TOKEN } as any;

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  for (const who of [ama, kofi, esi, staff]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [who.accountId, who.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,email,display_name,account_id) VALUES($1,$2,$3,$4,$5,$6)', [who.identityId, 'https://test', who.identityId, `${who.identityId}@example.com`, who.displayName, who.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'shop')", [staff.identityId]);
});

test('a request names the exact version, and asking again changes it instead of adding one', async () => {
  const first = await requests.ask(ama, { productId: BLUE, quantity: 2, area: ' Osu ', neededBy: '2027-01-10' });
  assert.equal(readings[0], 'brief', 'whether it can be bought now is not judged by an old list (EA-175)');
  assert.equal(first.request.title, 'Satin bonnet (Colour: Blue)');
  assert.deepEqual([first.request.area, first.request.neededBy, first.request.status], ['Osu', '2027-01-10', 'open']);
  const again = await requests.ask(ama, { productId: BLUE, quantity: 5, forBusiness: true });
  assert.equal(again.request.id, first.request.id);
  const mine = (await requests.mine(ama)).requests;
  assert.equal(mine.length, 1);
  assert.deepEqual([mine[0].quantity, mine[0].forBusiness, mine[0].neededBy], [5, true, null]);
});

test('what cannot be asked is refused in words', async () => {
  for (const quantity of [0, 1.5, '3', 100_001, undefined]) await assert.rejects(requests.ask(ama, { title: 'Edge brush', quantity }), status(400));
  await assert.rejects(requests.ask(ama, { title: '  ', quantity: 1 }), status(400));
  await assert.rejects(requests.ask(ama, { title: '!!!', quantity: 1 }), status(400));
  await assert.rejects(requests.ask(ama, { productId: 'nope', quantity: 1 }), status(400));
  await assert.rejects(requests.ask(ama, { productId: 'sample-gone', quantity: 1 }), status(404));
  await assert.rejects(requests.ask(ama, { productId: RED, quantity: 3 }), /has 3 now/, 'three are in the shop');
  for (const neededBy of ['2027-02-30', '2026-12-01', '2029-01-01', 'soon']) await assert.rejects(requests.ask(ama, { title: 'Edge brush', quantity: 1, neededBy }), status(400));
});

test('staff see equal requests added up; other members and other roles do not see them', async () => {
  await requests.ask(kofi, { productId: BLUE, quantity: 10, neededBy: '2027-01-05' });
  await requests.ask(kofi, { title: 'Rosemary oil, 100 ml', quantity: 3 });
  await requests.ask(esi, { title: 'rosemary  OIL 100 ml!', quantity: 1, details: 'Call me on 0240000000' });
  const { topics } = await requests.demand(staff);
  assert.equal(topics.length, 2);
  const blue = topics.find((t) => t.productId === BLUE)!;
  assert.deepEqual([blue.people, blue.quantity, blue.businessPeople, blue.businessQuantity, blue.neededBy], [2, 15, 1, 5, '2027-01-05']);
  assert.deepEqual(blue.requests.map((r) => r.displayName), ['Ama Mensah', 'Kofi Owusu']);
  assert.equal(topics.find((t) => !t.productId)!.people, 2, 'the same words with other spacing are one topic');
  await assert.rejects(requests.demand(ama), status(403));
  await assert.rejects(requests.answer(ama, { key: blue.key, status: 'sourcing' }), status(403));
  assert.equal((await requests.mine(esi)).requests.length, 1);
});

test('the purchasing list needs the key, names nobody, and holds typed words only once staff have read them', async () => {
  await assert.rejects(requests.partnerList(undefined, env), status(401));
  await assert.rejects(requests.partnerList('Bearer wrong', env), status(401));
  await assert.rejects(requests.partnerList(`Bearer ${TOKEN}`, {} as any), status(401));
  const { demand } = await requests.partnerList(`Bearer ${TOKEN}`, env);
  assert.equal(demand.length, 1);
  assert.deepEqual([demand[0].sku, demand[0].quantity, demand[0].medusa], ['BN-B', 15, { product: 'prod_01MA4T75R5EZ6SG5SRXVWNRDA4', variant: 'variant_01MA4T75R5EZ6SG5SRXVWNRDA6' }]);
  const oil = (await requests.demand(staff)).topics.find((t) => !t.productId)!;
  assert.deepEqual(await requests.answer(staff, { key: oil.key, status: 'sourcing' }), { told: 2 });
  await assert.rejects(requests.answer(staff, { key: oil.key, status: 'sourcing' }), status(409), 'the same answer is not told twice');
  const text = JSON.stringify(await requests.partnerList(`Bearer ${TOKEN}`, env));
  assert.match(text, /rosemary/i);
  // Without the times: one that ends in .024Z is not a phone number.
  assert.doesNotMatch(text.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, ''), /Ama|Kofi|Esi|024|Osu/);
});

test('people hear once when the whole number they want can be bought, and never from an old list', async () => {
  catalogue = [brush, bonnet(5)];
  down = ['cetech'];
  assert.deepEqual(await requests.tick(), { told: 0 }, 'the shop did not answer');
  down = [''];
  assert.deepEqual(await requests.tick(), { told: 1 }, 'five are enough for Ama, not for Kofi');
  assert.deepEqual(await requests.tick(), { told: 0 });
  const [notice] = await notices(ama);
  assert.equal(notice.title, 'You can buy it now');
  assert.match(notice.body, /Satin bonnet \(Colour: Blue\)/);
  assert.equal(linkFor({ kind: 'shop', eventKey: notice.event_key, postId: null })?.href, '/shop/request/');
  assert.equal((await requests.mine(ama)).requests[0].status, 'available');
  // Once it is answered, asking again is a new request.
  await requests.ask(ama, { productId: BLUE, quantity: 50 });
  assert.equal((await requests.mine(ama)).requests.length, 2);
});

test('a business asking for a price is answered by staff, not told that there is stock', async () => {
  const { request } = await requests.ask(ama, { productId: RED, quantity: 2, forBusiness: true });
  assert.deepEqual(await requests.tick(), { told: 0 });
  await requests.withdraw(ama, request.id);
});

test('more than a bag takes is for staff, and nothing is announced while the shop is closed', async () => {
  const before = catalogue;
  catalogue = [{ ...brush, stock: 500 }];
  down = [];
  await assert.rejects(requests.ask(ama, { productId: 'sample-brush', quantity: 99 }), status(409));
  const many = await requests.ask(ama, { productId: 'sample-brush', quantity: 200 });
  assert.deepEqual(await requests.tick(), { told: 0 });
  await requests.withdraw(ama, many.request.id);
  const open = async (officialEnabled: boolean) => sql.query("INSERT INTO commercial_settings(key,value) VALUES('shop',$1::jsonb) ON CONFLICT (key) DO UPDATE SET value=excluded.value", [JSON.stringify({ ...DEFAULT_SHOP_SETTINGS, officialEnabled })]);
  await open(false);
  const closed = await requests.ask(ama, { productId: 'sample-brush', quantity: 2 });
  await requests.answer(staff, { key: 'p:sample-brush', status: 'sourcing', answer: 'Not before March.' });
  assert.deepEqual(await requests.tick(), { told: 0 });
  await open(true);
  assert.deepEqual(await requests.tick(), { told: 1 });
  assert.equal((await requests.mine(ama)).requests.find((r) => r.id === closed.request.id)!.answer, null, 'what staff said before no longer holds');
  await requests.withdraw(ama, closed.request.id);
  assert.ok(!(await notices(ama)).some((n) => /Paddle brush/.test(n.body)), 'its notice goes with it');
  catalogue = before;
});

test('a shop that does not answer is not a product that is gone', async () => {
  const before = [catalogue, down] as const;
  catalogue = []; down = ['cetech'];
  await assert.rejects(requests.ask(ama, { productId: RED, quantity: 5 }), status(503));
  // The last list of a shop that is away may be old: nobody is told to buy there instead.
  catalogue = [bonnet(9)];
  await assert.rejects(requests.ask(esi, { productId: BLUE, quantity: 1 }), status(503));
  [catalogue, down] = before;
});

test('a refusal needs a reason, and everybody who waits hears it', async () => {
  const oil = (await requests.demand(staff)).topics.find((t) => !t.productId)!;
  await assert.rejects(requests.answer(staff, { key: oil.key, status: 'declined' }), status(400));
  await requests.answer(staff, { key: oil.key, status: 'declined', answer: 'No supplier in Ghana sells it now.' });
  assert.deepEqual((await notices(esi)).map((n) => n.title), ['We’re looking for it', 'The shop can’t get this']);
  assert.match((await notices(esi))[1].body, /No supplier/);
  assert.doesNotMatch(JSON.stringify((await sql.query("SELECT metadata FROM audit_events WHERE action='shop.request_answered'")).rows), /rosemary/i, 'the audit never holds a member’s words');
  assert.equal((await requests.mine(kofi)).requests.find((r) => !r.productId)!.answer, 'No supplier in Ghana sells it now.');
});

test('a request is erased when taken back; somebody else’s cannot be; a closing account counts for nobody', async () => {
  const [row] = (await requests.mine(esi)).requests;
  await assert.rejects(requests.withdraw(kofi, row.id), status(404));
  await assert.rejects(requests.withdraw(esi, 'x'), status(404));
  assert.equal((await requests.withdraw(esi, row.id)).requests.length, 0);
  assert.equal((await sql.query('SELECT 1 FROM shop_requests WHERE id=$1', [row.id])).rows.length, 0);
  await sql.query('UPDATE accounts SET deactivated_at=now() WHERE id=$1', [kofi.accountId]);
  assert.equal((await requests.demand(staff)).topics.find((t) => t.productId === BLUE)!.people, 1);
  await sql.query('UPDATE accounts SET deactivated_at=NULL WHERE id=$1', [kofi.accountId]);
});

test('a member cannot fill the list, and old requests are forgotten', async () => {
  for (let i = 0; i < MAX_WAITING; i++) await requests.ask(esi, { title: `Thing ${i}`, quantity: 1 });
  await assert.rejects(requests.ask(esi, { title: 'One more', quantity: 1 }), status(409));
  await requests.ask(esi, { title: 'Thing 3', quantity: 9 });
  await sql.query("UPDATE shop_requests SET updated_at=now() - interval '13 months' WHERE account_id=$1", [esi.accountId]);
  const [old] = (await requests.mine(esi)).requests;
  await sql.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'shop','x','x')", [randomUUID(), esi.accountId, `shop:request:sourcing:${old.id}:1`]);
  await requests.tick();
  assert.equal((await requests.mine(esi)).requests.length, 0);
  assert.ok(!(await notices(esi)).some((n) => n.event_key.includes(old.id)), 'and so are their notices');
});
