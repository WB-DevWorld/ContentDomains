import 'reflect-metadata';
import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ProductRequests } from '../dist/shop/product-requests.js';
import { Purchasing, purchasingDoor } from '../dist/shop/purchasing.js';
import { deliveryWish, medusaOrderState, productFromMedusa } from '../dist/shop/medusa.js';

// M-184: members' requests as added-up lines at purchasing's door, against a stand-in that keeps the
// rules of the Commerce Bridge's docs/CUSTOMER_REQUESTS.md.
const pg = new PGlite();
const client = (c: any) => ({ query: async (s: string, p: unknown[] = []) => { const r = await c.query(s, p); return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }; } });
const sql = client(pg);
const database: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const actor = (displayName: string): any => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName });
const [ama, kofi, esi, staff] = ['Ama', 'Kofi', 'Esi', 'Staff'].map(actor);
const base = { description: '', category: 'Tools', price: 20, currency: 'GHS', image: null, pickup: true, sample: false, images: [], details: '', attributes: [], categories: [], createdAt: null };
let catalogue: any[];
let clock = Date.parse('2026-12-26T08:00:00Z');
const requests = new ProductRequests(database, { products: async () => ({ products: catalogue, down }) } as any, () => clock);

type Line = { sku?: string; asked_for?: string; quantity: number; customers: number; needed_by: string; buying_as: string[]; status: string; frozen: boolean };
let book: Map<string, Line>;
let calls: { name: string; body: any; headers: any }[];
let down: string[] = []; let poison = '';
let mode: 'ok' | 'closed' | 'silent' | 'lost' | 'refuse' | 'stumble' | 'silent-send' | 'odd' | 'no-told';
let limit = Infinity;
/** Whether an exact repeat after the order is also answered "ordered". The other side has not said, so both are tried. */
let strict = false;
const door = async (address: string, init: any) => {
  const url = new URL(address); const name = url.pathname.split('.').at(-1)!;
  const body = init.body ? JSON.parse(init.body) : Object.fromEntries(url.searchParams);
  calls.push({ name, body, headers: init.headers });
  const say = (status: number, message?: unknown) => new Response(JSON.stringify(message === undefined ? { exc_type: 'x' } : { message }), { status });
  if (mode === 'silent') throw new TypeError('fetch failed');
  if (mode === 'closed') return say(403);
  if (name === 'statuses') return say(200, Object.fromEntries((JSON.parse(body.request_ids) as string[]).filter((id) => book.has(id)).map((id) => [id, { status: book.get(id)!.status, ...(book.get(id)!.status === 'on_order' ? { expected_by: '2027-01-31' } : {}) }])));
  const line = book.get(body.request_id);
  if (name === 'told') { if (!line) return say(404); if (mode === 'no-told') return say(417); if (!['in_stock', 'arrived', 'told'].includes(line.status)) return say(417); line.status = 'told'; return say(200, { status: 'told' }); }
  if ((poison && body.sku === poison) || mode === 'stumble') return say(500);
  if (mode === 'silent-send') throw new TypeError('fetch failed');
  if (mode === 'odd') return say(200, {});
  if (mode === 'refuse' || body.quantity > limit || (body.quantity && !body.sku && !body.asked_for)) return say(417);
  if (!line) {
    if (!body.quantity) return say(417);
    book.set(body.request_id, { ...body, status: 'on_order', frozen: false });
    if (mode === 'lost') throw new TypeError('socket hang up');
    return say(200, { received: true, reference: 'ASK-1' });
  }
  if (['told', 'closed'].includes(line.status)) return say(200, { received: true, changed: false, why: 'finished' });
  if (strict && line.frozen) return say(200, { received: true, changed: false, why: 'ordered' });
  if (['quantity', 'customers', 'needed_by', 'buying_as'].every((field) => String((line as any)[field]) === String(body[field]))) return say(200, { received: true, reference: 'ASK-1' });
  if (line.frozen || ['in_stock', 'arrived'].includes(line.status)) return say(200, { received: true, changed: false, why: 'ordered' });
  if (body.quantity === 0) line.status = 'closed'; else Object.assign(line, body);
  if (mode === 'lost') throw new TypeError('socket hang up');
  return say(200, { received: true, changed: true });
};
const env: any = { MATLAO_PURCHASING_URL: 'https://erp.example.test/', MATLAO_PURCHASING_LOGIN: 'abcdef123456789:fedcba987654321' };
const purchasing = new Purchasing(database, requests, door as any, env, () => clock);
const lines = async () => (await sql.query('SELECT * FROM shop_purchasing_lines ORDER BY created_at,ref')).rows as any[];
const only = () => { assert.equal(book.size, 1); return [...book.values()][0]!; };

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  for (const who of [ama, kofi, esi, staff]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [who.accountId, who.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,email,display_name,account_id) VALUES($1,$2,$3,$4,$5,$6)', [who.identityId, 'https://test', who.identityId, `${who.identityId}@example.com`, who.displayName, who.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'shop')", [staff.identityId]);
});
beforeEach(async () => {
  await sql.query('DELETE FROM shop_requests'); await sql.query('DELETE FROM shop_purchasing_lines');
  catalogue = [{ ...base, id: 'sample-comb', title: 'Comb', stock: 0, sku: 'CB-1' }]; book = new Map(); calls = []; mode = 'ok'; down = []; poison = ''; limit = Infinity; strict = false;
});
const P = 'sample-comb';
const want = (who: any, quantity: number, more = {}) => requests.ask(who, { productId: P, quantity, ...more });

test('it stays off until both settings are there, and never sends a login over plain http', async () => {
  await want(ama, 1);
  await new Purchasing(database, requests, door as any, {} as any).tick();
  for (const wrong of [{ MATLAO_PURCHASING_LOGIN: 'half' }, { MATLAO_PURCHASING_LOGIN: '' }, { MATLAO_PURCHASING_URL: 'erp' }]) await assert.rejects(new Purchasing(database, requests, door as any, { ...env, ...wrong }).tick(), { name: 'PurchasingSettingsUnreadable' });
  assert.equal(calls.length, 0);
  assert.equal(purchasingDoor({ ...env, MATLAO_PURCHASING_URL: 'http://erp.example.test' }), null);
  assert.equal(purchasingDoor({ ...env, NODE_ENV: 'production', MATLAO_PURCHASING_URL: 'http://localhost:8000' }), null);
  assert.equal(purchasingDoor({ ...env, MATLAO_PURCHASING_LOGIN: 'only-one-half' }), null);
});

test('equal wishes go as one line without a name, a place or a note, and only changes are sent again', async () => {
  await want(ama, 2, { area: 'Osu', details: 'call me on 0200000000', neededBy: '2027-01-10' });
  await want(kofi, 3, { forBusiness: true });
  await purchasing.tick();
  const sent = calls.find((c) => c.name === 'receive')!;
  assert.match(sent.body.request_id, /^m_[0-9a-f]{20}$/);
  assert.deepEqual({ ...sent.body, request_id: '' }, { request_id: '', sku: 'CB-1', missing: 'sold_out', quantity: 5, customers: 2, needed_by: '2027-01-10', buying_as: ['retail', 'business'] });
  assert.equal(sent.headers.Authorization, 'token ' + env.MATLAO_PURCHASING_LOGIN);
  calls = [];
  await purchasing.tick();
  assert.deepEqual(calls.map((c) => c.name), ['statuses']);
  await want(esi, 1);
  await purchasing.tick();
  assert.deepEqual([only().quantity, only().customers], [6, 3]);
  const [topic] = (await requests.demand(staff)).topics as any[];
  assert.deepEqual(topic.purchasing, { reference: [...book.keys()][0], status: 'on_order', expectedBy: '2027-01-31', refused: false, unsure: false });
});

test('words wait until staff look for it, and the line keeps no words', async () => {
  await requests.ask(ama, { title: 'Purple edge brush', quantity: 1 });
  await purchasing.tick();
  assert.equal(book.size, 0);
  const [topic] = (await requests.demand(staff)).topics;
  await requests.answer(staff, { key: topic!.key, status: 'sourcing' });
  await purchasing.tick();
  assert.equal(only().asked_for, 'Purple edge brush');
  assert.ok(!JSON.stringify(await lines()).toLowerCase().includes('purple'));
});

test('words that nobody asks for any more are taken back, also when the answer to the last change was lost', async () => {
  await requests.ask(ama, { title: 'Silk wrap', quantity: 2 });
  const [topic] = (await requests.demand(staff)).topics;
  await requests.answer(staff, { key: topic!.key, status: 'sourcing' }); await purchasing.tick();
  assert.equal(only().quantity, 2);
  mode = 'lost'; const changed = await requests.ask(ama, { title: 'Silk wrap', quantity: 50 });
  await purchasing.tick().catch(() => undefined);
  assert.equal(only().quantity, 50); assert.equal((await lines())[0].pending_quantity, 50);
  mode = 'ok'; await requests.withdraw(ama, changed.request.id);
  await purchasing.tick(); await purchasing.tick();
  assert.equal(only().status, 'closed'); assert.equal((await lines()).length, 0);
});

test('once goods are ordered, people who join later get a line of their own', async () => {
  await want(ama, 2); await purchasing.tick();
  only().frozen = true;
  await want(kofi, 3); await purchasing.tick(); await purchasing.tick();
  assert.deepEqual([...book.values()].map((l) => [l.quantity, l.customers]), [[2, 1], [3, 1]]);
  await purchasing.tick();
  assert.equal(book.size, 2, 'and only one');
});

test('when nobody wants it any more the line is taken back; ordered goods are freed once they arrive', async () => {
  const mine = await want(ama, 2); await purchasing.tick();
  await requests.withdraw(ama, mine.request.id); await purchasing.tick();
  assert.equal(only().status, 'closed'); assert.equal((await lines()).length, 0);
  const again = await want(ama, 2); await purchasing.tick();
  const second = [...book.values()][1]!; second.frozen = true;
  await requests.withdraw(ama, again.request.id); await purchasing.tick(); await purchasing.tick();
  assert.equal(second.status, 'on_order'); assert.equal((await lines()).length, 1);
  second.status = 'arrived'; await purchasing.tick();
  assert.equal(second.status, 'told'); assert.equal((await lines()).length, 0);
});

test('members are told by Matlao first; then purchasing hears it, and a new wish starts a new line', async () => {
  await want(ama, 2); await purchasing.tick();
  only().status = 'arrived';
  await purchasing.tick();
  assert.equal(only().status, 'arrived', 'Ama still waits');
  catalogue[0].stock = 2; await requests.tick(); await purchasing.tick();
  assert.equal(only().status, 'told'); assert.equal((await lines()).length, 0);
  catalogue[0].stock = 0; await want(kofi, 1); await purchasing.tick();
  assert.equal(book.size, 2);
});

test('after some were served, later wishes are asked for in full; a line closed there is not sent again', async () => {
  await want(ama, 2); await want(kofi, 3); await purchasing.tick();
  only().status = 'arrived';
  const mine = (await requests.mine(ama)).requests[0]!; await requests.withdraw(ama, mine.id);
  await purchasing.tick(); await purchasing.tick();
  await want(esi, 4); await purchasing.tick();
  assert.deepEqual([...book.values()].map((l) => l.quantity), [5, 4]);
  for (const line of book.values()) line.status = 'closed';
  await purchasing.tick(); await purchasing.tick();
  assert.equal(book.size, 2);
});

test('people who joined later keep their own line when the first ones are served', async () => {
  const first = await want(ama, 2); const second = await want(kofi, 3); await purchasing.tick();
  only().frozen = true; await want(esi, 7); await purchasing.tick(); await purchasing.tick();
  const [one, two] = [...book.values()] as [Line, Line];
  assert.deepEqual([one.quantity, two.quantity, two.customers], [5, 7, 1]);
  one.status = 'arrived';
  await requests.withdraw(ama, first.request.id); await purchasing.tick();
  assert.equal(one.status, 'arrived', 'Kofi still waits for them');
  await requests.withdraw(kofi, second.request.id); await purchasing.tick(); await purchasing.tick();
  assert.deepEqual([one.status, two.quantity, book.size], ['told', 7, 2]);
});

test('goods on order that somebody gave up go to whoever asks next, and more of the same is asked for on its own', async () => {
  const mine = await want(ama, 4); await want(kofi, 1); await purchasing.tick(); only().frozen = true;
  await want(kofi, 2); await purchasing.tick(); await purchasing.tick();
  assert.deepEqual([...book.values()].map((l) => [l.quantity, l.customers]), [[5, 2], [1, 1]]);
  await requests.withdraw(ama, mine.request.id); await want(esi, 5); await purchasing.tick();
  // Four of Esi's five and Kofi's second one are wanted beyond the four that Ama left.
  assert.equal([...book.values()].reduce((sum, l) => sum + l.quantity, 0), 5 + 2, 'seven wanted, seven asked for');
});

test('a shop that cannot be read changes nothing', async () => {
  await want(ama, 2); await purchasing.tick(); const before = catalogue; calls = [];
  catalogue = []; await purchasing.tick(); await purchasing.tick();
  only().status = 'arrived'; await purchasing.tick();
  assert.deepEqual([only().status, only().quantity, calls.filter((c) => c.name !== 'statuses').length], ['arrived', 2, 0]);
  catalogue = before; await purchasing.tick(); assert.equal(book.size, 1);
});

test('a price question about goods in the shop waits for staff', async () => {
  catalogue[0].stock = 40; await want(ama, 31, { forBusiness: true });
  await purchasing.tick(); assert.equal(book.size, 0);
});

test('an answer lost before the goods were ordered is cleared up first, so nothing is bought twice', async () => {
  await want(ama, 2); mode = 'lost'; await assert.rejects(purchasing.tick()); mode = 'ok';
  only().frozen = true; await want(kofi, 1);
  for (let i = 0; i < 4; i++) await purchasing.tick();
  assert.deepEqual([...book.values()].map((l) => l.quantity), [2, 1]);
});

test('one line that the door fails on does not hold up the others', async () => {
  catalogue.unshift({ ...catalogue[0], id: 'sample-bad', sku: 'BAD' }); poison = 'BAD';
  await requests.ask(ama, { productId: 'sample-bad', quantity: 1 }); await want(kofi, 1);
  await purchasing.tick(); assert.equal(only().sku, 'CB-1');
});

test('a line deleted there is named to staff; numbers that went back clear an old refusal', async () => {
  await want(ama, 2); await purchasing.tick(); mode = 'refuse'; await want(ama, 3); await purchasing.tick(); mode = 'ok';
  await want(ama, 2); await purchasing.tick();
  const state = async () => ((await requests.demand(staff)).topics as any[])[0].purchasing;
  clock += 3_700_000; await purchasing.tick(); await purchasing.tick(); assert.equal((await state()).refused, false);
  book.clear(); await purchasing.tick(); assert.equal((await state()).status, 'unknown');
});

test('wholesale begins at whole packs', () => {
  const of = (metadata: any) => productFromMedusa({ id: 'prod_01MA4T75R5EZ6SG5SRXVWNRDA4', title: 'Comb', metadata: { company: 'cb' }, variants: [{ id: 'variant_01MA4T75R5EZ6SG5SRXVWNRDA5', manage_inventory: false, calculated_price: { calculated_amount: 5, currency_code: 'ghs' }, metadata }] } as any, { key: 'cetech', label: 'CETECH', mode: 'sell', kind: 'medusa' } as any, 'GHS')?.wholesaleFrom;
  assert.deepEqual([of({ cetech_wholesale_from: 31 }), of({ cetech_wholesale_from: 31, cetech_units_in_pack: 10 }), of({ cetech_wholesale_from: 'soon' }), of({})], [31, 4, undefined, undefined]);
});

test('a lost answer never makes a second line, a refusal waits an hour, and a closed door stops the round', async () => {
  await want(ama, 2);
  mode = 'lost'; await assert.rejects(purchasing.tick(), { name: 'PurchasingDown' });
  mode = 'ok'; await purchasing.tick();
  assert.equal(only().quantity, 2);
  mode = 'closed'; await want(kofi, 1); await assert.rejects(purchasing.tick(), { name: 'PurchasingDown' });
  mode = 'refuse'; assert.equal((await purchasing.tick()).refused, 1);
  assert.equal(((await requests.demand(staff)).topics as any[])[0].purchasing.refused, true);
  mode = 'ok'; await purchasing.tick(); assert.equal(only().quantity, 2);
  clock += 3_700_000; await purchasing.tick(); assert.equal(only().quantity, 3);
});

test('a line that never reached purchasing is simply forgotten', async () => {
  const mine = await want(ama, 2);
  mode = 'silent'; await assert.rejects(purchasing.tick()); mode = 'ok';
  await requests.withdraw(ama, mine.request.id); await purchasing.tick();
  assert.deepEqual([book.size, (await lines()).length], [0, 0]);
});

test('goods of another shop’s site, and goods that only need a delivery answer, wait for staff', async () => {
  catalogue[0].askFirst = true; catalogue[0].stock = 9;
  await want(ama, 1); await purchasing.tick(); assert.equal(book.size, 0);
  assert.equal((await requests.tick()).told, 0, 'it still cannot be bought');
  catalogue[0].askFirst = undefined; catalogue[0].stock = 0; catalogue[0].store = { key: 'x', label: 'X', mode: 'redirect' };
  await purchasing.tick(); assert.equal(book.size, 0);
  const [topic] = (await requests.demand(staff)).topics;
  await requests.answer(staff, { key: topic!.key, status: 'sourcing' }); await purchasing.tick();
  assert.deepEqual([only().sku, only().asked_for], [undefined, 'Comb']);
});

test('a delivery wish is one word or one for each sales channel', () => {
  const wish = (value: unknown, more = {}) => deliveryWish({ cetech_delivery_wish: value, ...more }, 'sc_ours');
  assert.deepEqual(wish('pick_up_only'), { pickupOnly: true }); assert.deepEqual(wish('not_delivered'), { pickupOnly: true });
  assert.deepEqual(wish('ask_first'), { askFirst: true });
  assert.deepEqual(wish({ sc_ours: 'pick_up_only' }), { pickupOnly: true });
  for (const none of [{ sc_other: 'ask_first' }, 'something_new', null, 3, ['ask_first'], { toString: 'ask_first' }]) assert.deepEqual(wish(none), {});
  assert.deepEqual(wish('pick_up_only', { no_pickup: true }), { askFirst: true });
  assert.deepEqual(deliveryWish({ cetech_delivery_wish: { sc_ours: 'ask_first' } }), {}, 'our channel is not set');
});

test('the last day to collect is the latest of the parts that still stand', () => {
  const day = (...fulfillments: any[]) => medusaOrderState({ id: 'o', fulfillments } as any).collectBy;
  assert.equal(day(), null);
  assert.equal(day({ metadata: { cetech_collect_by: '2027-01-02' } }, { metadata: { cetech_collect_by: '2027-01-05' } }, { canceled_at: 'x', metadata: { cetech_collect_by: '2027-02-01' } }), '2027-01-05');
  assert.equal(day({ metadata: { cetech_collect_by: '2027-02-31' } }, { metadata: null }), null);
});

test('goods that served members took are not given away again; a part that was given up is', async () => {
  const first = await want(ama, 2); await want(kofi, 3); await purchasing.tick(); only().frozen = true;
  // Two of the five came, and Ama could buy hers. The door says "arrived" only once all are there.
  await sql.query("UPDATE shop_requests SET status='available' WHERE id=$1", [first.request.id]);
  await want(esi, 4); await purchasing.tick(); await purchasing.tick();
  assert.deepEqual([...book.values()].map((l) => l.quantity), [5, 4]);
  await want(kofi, 1); await purchasing.tick(); await purchasing.tick();
  assert.deepEqual([...book.values()].map((l) => l.quantity), [5, 2], 'Kofi needs two fewer, so Esi gets those');
});

test('whatever people and the buyer do, what is asked for is what is needed', async () => {
  let seed = 7; const random = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let run = 0; run < 25; run++) {
    await sql.query('DELETE FROM shop_requests'); await sql.query('DELETE FROM shop_purchasing_lines'); book = new Map(); mode = 'ok';
    let served = 0; const story: string[] = [];
    for (let step = 0; step < 14; step++) {
      const who = [ama, kofi, esi][random(3)]; const mine = (await requests.mine(who)).requests.find((r) => r.status === 'open');
      const does = random(6);
      if (does < 3) { const n = 1 + random(9); await want(who, n); story.push(`${who.displayName} wants ${n}`); }
      else if (does === 3 && mine) { await requests.withdraw(who, mine.id); story.push(`${who.displayName} leaves`); }
      else if (does === 4) { for (const line of book.values()) if (line.status === 'on_order' && random(2)) line.frozen = true; story.push('ordered'); }
      else if (mine) {
        const { rows: [share] } = await sql.query('SELECT coalesce(sum(s.quantity),0)::int AS n, coalesce(bool_and(l.settled),false) AS settled FROM shop_purchasing_shares s JOIN shop_purchasing_lines l USING(ref) WHERE request_id=$1', [mine.id]) as any;
        if (share.settled && share.n === mine.quantity) { served += share.n; await sql.query("UPDATE shop_requests SET status='available' WHERE id=$1", [mine.id]); story.push(`${who.displayName} served ${share.n}`); }
      }
      mode = random(5) ? 'ok' : (['lost', 'silent'] as const)[random(2)]; await purchasing.tick().catch(() => undefined); mode = 'ok';
    }
    for (let i = 0; i < 6; i++) await purchasing.tick();
    const needed = ((await sql.query("SELECT coalesce(sum(quantity),0)::int AS n FROM shop_requests WHERE status='open'")).rows[0] as any).n;
    const live = [...book.values()].filter((l) => l.status !== 'closed'); const total = (some: Line[]) => some.reduce((sum, l) => sum + l.quantity, 0);
    assert.equal(total(live) - served, Math.max(needed, total(live.filter((l) => l.frozen)) - served), `run ${run}: ${story.join('; ')}`);
  }
});

test('somebody whose account is closed for a while finds their goods still kept, and a served member may erase the request', async () => {
  const first = await want(ama, 5); await purchasing.tick(); only().frozen = true;
  const away = (at: string) => sql.query(`UPDATE accounts SET deactivated_at=${at} WHERE id=$1`, [ama.accountId]);
  await away('now()'); await want(kofi, 6); await purchasing.tick(); await away('NULL'); await purchasing.tick();
  assert.deepEqual([...book.values()].map((l) => l.quantity), [5, 6]);
  await sql.query("UPDATE shop_requests SET status='available' WHERE id=$1", [first.request.id]); await purchasing.tick();
  await requests.withdraw(ama, first.request.id); await want(esi, 3); await purchasing.tick(); await purchasing.tick();
  assert.deepEqual([...book.values()].map((l) => l.quantity), [5, 9], 'what Ama took is not spare');
});

test('answers lost on the way are cleared up before a line is taken back or forgotten', async () => {
  const mine = await want(ama, 2); await purchasing.tick();
  await want(ama, 5); mode = 'lost'; await assert.rejects(purchasing.tick()); mode = 'ok';
  assert.equal(only().quantity, 5); only().frozen = true;
  await requests.withdraw(ama, mine.request.id); await purchasing.tick(); await purchasing.tick();
  await want(kofi, 5); await purchasing.tick(); await purchasing.tick();
  assert.deepEqual([book.size, (await lines())[0].quantity], [1, 5]);
  book.clear(); await sql.query('DELETE FROM shop_requests'); await sql.query('DELETE FROM shop_purchasing_lines');
  const other = await want(esi, 5); mode = 'lost'; await assert.rejects(purchasing.tick()); mode = 'ok';
  await requests.withdraw(esi, other.request.id); const real = only();
  mode = 'stumble'; await assert.rejects(purchasing.tick(), { name: 'LineNobodyWantsNotTakenBack' }); mode = 'ok';
  assert.equal((await lines()).length, 1, 'a failing door is not a line that is gone');
  clock += 3_700_000; await purchasing.tick(); assert.equal(real.status, 'closed'); assert.equal((await lines()).length, 0);
});

test('a number that the door keeps refusing never leaves goods on order that nobody wants', async () => {
  const mine = await want(ama, 2); await purchasing.tick(); assert.equal(only().quantity, 2);
  limit = 10; await want(ama, 50); assert.equal((await purchasing.tick()).refused, 1);
  const asked = ((await requests.demand(staff)).topics as any[])[0]; assert.equal(asked.purchasing.refused, true);
  clock += 3_700_000; await want(ama, 7); await purchasing.tick(); assert.equal(only().quantity, 7, 'a number it takes is sent, not the old one again');
  // The answer to a change is lost, the repeat is refused, and Ama has gone.
  limit = Infinity; mode = 'silent-send'; await want(ama, 50); await assert.rejects(purchasing.tick()); mode = 'ok'; limit = 10;
  assert.equal((await lines())[0].pending_quantity, 50);
  await requests.withdraw(ama, mine.request.id);
  await assert.rejects(purchasing.tick(), { name: 'LineNobodyWantsNotTakenBack' });
  await assert.rejects(purchasing.tick(), { name: 'LineNobodyWantsNotTakenBack' }, 'told until it is over');
  clock += 3_700_000; await purchasing.tick();
  assert.equal(only().status, 'closed'); assert.equal((await lines()).length, 0);
});

const hour = () => { clock += 3_700_000; };
test('after a refusal purchasing always hears today\'s numbers, because an earlier answer may have been lost', async () => {
  await want(ama, 2); await purchasing.tick();
  await want(ama, 50); mode = 'lost'; await assert.rejects(purchasing.tick()); assert.equal(only().quantity, 50);
  mode = 'refuse'; assert.equal((await purchasing.tick()).refused, 1); mode = 'ok';
  await want(ama, 2); await purchasing.tick(); assert.equal(only().quantity, 50, 'it waits first');
  assert.equal(((await requests.demand(staff)).topics as any[])[0].purchasing.refused, true, 'and staff see it');
  hour(); await purchasing.tick(); assert.equal(only().quantity, 2);
  calls = []; await purchasing.tick(); assert.deepEqual(calls.map((c) => c.name), ['statuses'], 'in step again');
});

test('a first number that arrived is still known after its answer was lost and its repeat refused', async () => {
  const arrives = async (quantity: number) => {
    const mine = await want(ama, quantity); mode = 'lost'; await assert.rejects(purchasing.tick());
    mode = 'refuse'; assert.equal((await purchasing.tick()).refused, 0, 'the list of statuses shows that it arrived, so nothing is repeated'); mode = 'ok';
    Object.assign(only(), { frozen: true, status: 'on_order' });
    return mine;
  };
  const ordered = () => [...book.values()].reduce((total, line) => total + line.quantity, 0);
  // Two are ordered, then fifty are wanted: the other 48 are asked for too.
  await arrives(2); await want(ama, 50);
  for (let round = 0; round < 4; round += 1) { hour(); await purchasing.tick(); }
  assert.equal(ordered(), 50);
  await sql.query('DELETE FROM shop_requests'); await sql.query('DELETE FROM shop_purchasing_lines'); book = new Map();
  // Fifty are ordered and given up: whoever wants fifty next gets those, and none are bought twice.
  const mine = await arrives(50); await requests.withdraw(ama, mine.request.id);
  for (let round = 0; round < 2; round += 1) { hour(); await purchasing.tick(); }
  await want(kofi, 50);
  for (let round = 0; round < 4; round += 1) { hour(); await purchasing.tick(); }
  assert.equal(ordered(), 50);
});

test('a refused change of the day or of buying for a business is said again', async () => {
  await want(ama, 2); await purchasing.tick();
  await want(ama, 2, { neededBy: '2027-01-10', forBusiness: true }); mode = 'refuse'; await purchasing.tick(); mode = 'ok';
  await purchasing.tick(); assert.deepEqual([only().needed_by, only().buying_as], ['', ['retail']]);
  hour(); await purchasing.tick(); assert.deepEqual([only().quantity, only().needed_by, only().buying_as], [2, '2027-01-10', ['business']]);
});

test('a refused first number is not repeated, and an answer that does not say received counts as a refusal', async () => {
  for (const no of ['refuse', 'odd'] as const) {
    const mine = await want(ama, 50); mode = no; assert.equal((await purchasing.tick()).refused, 1); mode = 'ok'; assert.equal(book.size, 0);
    await want(ama, 7); hour(); await purchasing.tick(); assert.equal(only().quantity, 7);
    await want(ama, 9); mode = no; await purchasing.tick(); mode = 'ok'; await want(ama, 8); hour(); await purchasing.tick(); assert.equal(only().quantity, 8);
    await requests.withdraw(ama, mine.request.id); mode = no; await assert.rejects(purchasing.tick(), { name: 'LineNobodyWantsNotTakenBack' }); mode = 'ok';
    assert.equal((await lines()).length, 1, 'not forgotten before purchasing has let go of it');
    hour(); await purchasing.tick(); assert.equal(only().status, 'closed'); assert.equal((await lines()).length, 0); book.clear();
  }
  // Refused the first time and then given up: there is nothing to take back.
  const gone = await want(kofi, 50); mode = 'refuse'; await purchasing.tick(); mode = 'ok';
  await requests.withdraw(kofi, gone.request.id); hour(); await purchasing.tick(); assert.deepEqual([book.size, (await lines()).length], [0, 0]);
});

test('whatever is refused or lost on the way, purchasing ends with what members want today', async () => {
  let seed = 7; const random = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  const start = clock; // The day that is wanted must not pass while the runs move the clock on.
  for (let run = 0; run < 40; run++) {
    clock = start;
    await sql.query('DELETE FROM shop_requests'); await sql.query('DELETE FROM shop_purchasing_lines'); book.clear(); const story: string[] = [];
    for (let step = 0; step < 12; step++) {
      const who = [ama, kofi, esi][random(3)]!;
      const { rows: [mine] } = await sql.query("SELECT id FROM shop_requests WHERE account_id=$1 AND status='open'", [who.accountId]) as any;
      if (mine && !random(4)) { await requests.withdraw(who, mine.id); story.push(`${who.displayName} gone`); }
      else { const n = 1 + random(2); const more = { neededBy: random(2) ? '2027-01-10' : null, forBusiness: random(2) === 1 }; await want(who, n, more); story.push(`${who.displayName} ${n} ${JSON.stringify(more)}`); }
      mode = (['ok', 'lost', 'refuse', 'silent-send', 'odd', 'stumble'] as const)[random(6)]!; story.push(mode); await purchasing.tick().catch(() => undefined);
      if (random(2)) hour();
    }
    mode = 'ok'; for (let i = 0; i < 4; i++) { hour(); await purchasing.tick(); }
    const { rows: [now] } = await sql.query("SELECT coalesce(sum(quantity),0)::int AS quantity,count(*)::int AS customers,coalesce(min(needed_by)::text,'') AS needed_by,coalesce(bool_or(NOT for_business),false) AS retail,coalesce(bool_or(for_business),false) AS business FROM shop_requests WHERE status='open'") as any;
    const live = [...book.values()].filter((l) => l.status !== 'closed');
    assert.deepEqual(live.map((l) => [l.quantity, l.customers, l.needed_by, l.buying_as]), now.customers ? [[now.quantity, now.customers, now.needed_by, [...(now.retail ? ['retail'] : []), ...(now.business ? ['business'] : [])]]] : [], `run ${run}: ${story.join('; ')}`);
    calls = []; await purchasing.tick(); assert.ok(calls.every((c) => c.name === 'statuses'), 'nothing left to say');
  }
});

const seen = async () => ((await requests.demand(staff)).topics as any[])[0]?.purchasing;
const ordered = (quantity: unknown, who = staff) => requests.ordered(who, { key: 'p:' + P, quantity });
/** Two are asked for, a change to fifty arrives and its answer is lost, and the repeat is refused. */
const doubt = async () => {
  const mine = await want(ama, 2); await purchasing.tick();
  await want(ama, 50); mode = 'lost'; await assert.rejects(purchasing.tick());
  mode = 'refuse'; await purchasing.tick(); mode = 'ok';
  assert.equal(only().quantity, 50); return mine;
};

test('a first number that arrived and is refused from then on is not repeated, and a lower one is sent', async () => {
  await want(ama, 50); mode = 'lost'; await assert.rejects(purchasing.tick()); mode = 'ok'; limit = 10;
  for (let round = 0; round < 3; round += 1) { hour(); await purchasing.tick(); }
  assert.deepEqual([(await seen()).refused, (await lines())[0].quantity], [false, 50], 'it is known to stand');
  await want(ama, 7); await purchasing.tick();
  assert.equal(only().quantity, 7);
});

test('a first number whose answer was lost, deleted there and then given up, raises no alert', async () => {
  const mine = await want(ama, 5); mode = 'lost'; await assert.rejects(purchasing.tick());
  mode = 'refuse'; await purchasing.tick(); mode = 'ok';
  book.clear(); await purchasing.tick();
  assert.equal((await seen()).status, 'unknown'); assert.equal((await requests.demand(staff)).topics[0]!.needsAnswer, true, 'staff have to say something');
  await requests.withdraw(ama, mine.request.id); await purchasing.tick(); hour(); await purchasing.tick();
  assert.deepEqual([book.size, (await lines()).length], [0, 0]);
});

test('an alert about a line that is not taken back ends as soon as somebody closes or deletes it there', async () => {
  for (const by of ['closed', 'deleted'] as const) {
    const mine = await want(ama, 2); await purchasing.tick(); await requests.withdraw(ama, mine.request.id);
    mode = 'refuse'; await assert.rejects(purchasing.tick(), { name: 'LineNobodyWantsNotTakenBack' });
    if (by === 'closed') only().status = 'closed'; else book.clear();
    await purchasing.tick(); assert.equal((await lines()).length, 0, by); mode = 'ok'; book.clear();
  }
  // Refused once as arrived, and then on order again: nothing is left to say until the goods come.
  const mine = await want(ama, 2); await purchasing.tick(); only().frozen = true; await requests.withdraw(ama, mine.request.id); await purchasing.tick();
  only().status = 'arrived'; mode = 'no-told'; await assert.rejects(purchasing.tick(), { name: 'LineNobodyWantsNotTakenBack' }); mode = 'ok';
  only().status = 'on_order'; hour(); await purchasing.tick(); assert.equal((await lines())[0].retry_at, null);
});

test('when only purchasing knows how many are ordered, nothing more is bought until staff say the number', async () => {
  await doubt(); only().frozen = true;
  hour(); await want(ama, 60); await purchasing.tick(); await purchasing.tick(); await purchasing.tick();
  assert.equal(book.size, 1, 'not 58 more on top of 50');
  const state = await seen(); assert.deepEqual([state.unsure, book.has(state.reference)], [true, true]);
  assert.equal((await requests.demand(staff)).topics[0]!.needsAnswer, true);
  for (const wrong of [0, -1, 1.5, '50', null, 100_001]) await assert.rejects(ordered(wrong), { status: 400 });
  await assert.rejects(ordered(50, ama), { status: 403 });
  await ordered(50); assert.equal((await seen()).unsure, false);
  await assert.rejects(ordered(50), { status: 409 }, 'said once');
  await purchasing.tick(); await purchasing.tick();
  assert.deepEqual([...book.values()].map((l) => l.quantity), [50, 10]);
  const audit = (await sql.query("SELECT metadata FROM audit_events WHERE action='shop.request_ordered'")).rows as any[];
  assert.deepEqual(audit.map((row) => row.metadata), [{ quantity: 50 }]);
});

test('a repeat that is answered "ordered" says nothing about the number, so staff are asked', async () => {
  strict = true;
  await want(ama, 2); await purchasing.tick(); await want(ama, 5); mode = 'lost'; await assert.rejects(purchasing.tick()); mode = 'ok';
  only().frozen = true; await purchasing.tick(); assert.equal((await seen()).unsure, true);
  await want(kofi, 4); await purchasing.tick(); assert.equal(book.size, 1);
  await ordered(5); await purchasing.tick(); assert.deepEqual([...book.values()].map((l) => l.quantity), [5, 4]);
});

test('an unknown number needs nobody once nobody waits, and a smaller number than thought is made up', async () => {
  const mine = await doubt(); only().frozen = true; hour(); await want(ama, 60); await purchasing.tick();
  await requests.withdraw(ama, mine.request.id); await purchasing.tick(); await purchasing.tick();
  assert.equal((await lines()).length, 1, 'kept until the goods come, without an alert');
  await want(kofi, 3); await purchasing.tick(); assert.deepEqual([(await seen()).unsure, book.size], [true, 1]);
  await ordered(1); await purchasing.tick(); assert.deepEqual([...book.values()].map((l) => l.quantity), [50, 2]);
  book.clear(); await purchasing.tick(); assert.equal((await seen()).unsure, false, 'deleted there: the number no longer matters');
});

test('a line that Matlao took back itself is never read as closed by purchasing', async () => {
  // Kofi's part finds room in what Ama gave up, so his own line is taken back, and that answer is lost.
  await want(ama, 5); await purchasing.tick(); only().frozen = true;
  await want(kofi, 3); await purchasing.tick(); await purchasing.tick(); assert.equal(book.size, 2);
  await want(ama, 2); mode = 'lost'; await assert.rejects(purchasing.tick()); mode = 'ok';
  assert.equal([...book.values()][1]!.status, 'closed');
  await want(ama, 5); await want(kofi, 6); await purchasing.tick(); await purchasing.tick();
  assert.equal([...book.values()].filter((l) => l.status !== 'closed').reduce((sum, l) => sum + l.quantity, 0), 11);
});

test('refused for ever, deleted, closed, ordered or given up: no wrong number goes unseen and every alert ends', async () => {
  const runs = Number(process.env.PURCHASING_RUNS ?? 60); const from = Number(process.env.PURCHASING_SEED ?? 1);
  const start = clock; let asked = 0; let gone = 0; let limited = 0;
  for (let run = from; run < from + runs; run++) {
    let seed = run * 7919 + 13; const random = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
    clock = start; limit = Infinity; strict = random(2) === 1; let ended = false;
    await sql.query('DELETE FROM shop_requests'); await sql.query('DELETE FROM shop_purchasing_lines'); book.clear(); const story: string[] = [strict ? 'strict' : 'loose'];
    // What Matlao believes for certain is what stands there; anything else is shown to staff.
    const honest = async () => {
      for (const row of await lines()) {
        const there = book.get(row.ref);
        if (row.pending_quantity !== null || !there || ['closed', 'told'].includes(there.status)) continue;
        if (row.customers > 0) assert.equal(row.quantity, there.quantity, `run ${run}: ${story.join('; ')}`);
      }
    };
    const answerStaff = async () => { const state = await seen(); if (!state?.unsure) return; asked += 1; story.push('staff say ' + book.get(state.reference)!.quantity); await ordered(book.get(state.reference)!.quantity); };
    for (let step = 0; step < 14; step++) {
      const who = [ama, kofi, esi][random(3)]!;
      const { rows: [mine] } = await sql.query("SELECT id FROM shop_requests WHERE account_id=$1 AND status='open'", [who.accountId]) as any;
      if (mine && !random(3)) { await requests.withdraw(who, mine.id); story.push(`${who.displayName} gone`); }
      else { const n = 1 + random(9); await want(who, n); story.push(`${who.displayName} ${n}`); }
      if (!random(5)) { limit = random(2) ? 1 + random(8) : Infinity; limited += 1; story.push('limit ' + limit); }
      const live = [...book].filter(([, l]) => l.status === 'on_order'); const one = live[random(live.length || 1)];
      if (one) { const does = random(9); if (does < 2) { one[1].frozen = true; story.push('ordered'); } else if (does === 2) { book.delete(one[0]); ended = true; gone += 1; story.push('deleted'); } else if (does === 3) { one[1].status = 'closed'; ended = true; story.push('closed'); } }
      mode = (['ok', 'ok', 'lost', 'lost', 'refuse', 'silent-send', 'odd', 'stumble'] as const)[random(8)]!; story.push(mode); await purchasing.tick().catch(() => undefined);
      await honest(); if (!random(4)) await answerStaff();
      if (random(2)) hour();
    }
    mode = 'ok'; limit = Infinity;
    for (let i = 0; i < 6; i++) { hour(); await purchasing.tick(); await honest(); await answerStaff(); }
    const words = `run ${run}: ${story.join('; ')}`;
    const needed = ((await sql.query("SELECT coalesce(sum(quantity),0)::int AS n FROM shop_requests WHERE status='open'")).rows[0] as any).n;
    const live = [...book.values()].filter((l) => l.status === 'on_order'); const total = (some: Line[]) => some.reduce((sum, l) => sum + l.quantity, 0);
    const known = new Set((await lines()).map((row) => row.ref));
    for (const [ref, line] of book) if (line.status === 'on_order') assert.ok(known.has(ref), 'on order and forgotten, ' + words);
    if (!ended) assert.equal(total(live), Math.max(needed, total(live.filter((l) => l.frozen))), words);
    else assert.ok(total(live) <= Math.max(needed, total(live.filter((l) => l.frozen))), words);
    // Everybody gives up: what is not ordered is taken back, and nothing raises an alert.
    await sql.query('DELETE FROM shop_requests'); await purchasing.tick(); await purchasing.tick();
    assert.ok([...book.values()].every((l) => l.frozen || l.status === 'closed'), 'left on order, ' + words);
    for (const line of book.values()) if (line.status === 'on_order') line.status = 'arrived';
    await purchasing.tick(); assert.equal((await lines()).length, 0, words);
  }
  clock = start; assert.ok(asked && gone && limited, 'the runs reach all of it');
});
