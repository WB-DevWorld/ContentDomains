import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { extraSeatsTick, extraSeatsView } from '../dist/billing/extra-seats.js';
import { addMonths } from '../dist/billing/terms.js';
import { teamSeats } from '../dist/auth/team-seats.js';
import { DEFAULT_WALLET_SETTINGS, walletBalance, walletCredit } from '../dist/wallet/wallet-ledger.js';
import { RevenueService } from '../dist/commerce/revenue.js';

// M-156: extra team seats, bought from the organisation's wallet.
const pg = new PGlite();
const client = (connection: any) => ({ query: async (statement: string, params: unknown[] = []) => {
  const result = await connection.query(statement, params);
  return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
} });
const sql = client(pg);
const database: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const DAY = 86_400_000;
const tick = (at: number) => extraSeatsTick(database, () => at);
let clock = Date.parse('2027-01-31T10:00:00Z');
const billing: any = new BillingService(database, { env: { MATLAO_BILLING_MODE: 'off', APP_ORIGIN: 'https://matlao.test' }, now: () => clock });
const team = randomUUID();
const person = (name: string) => ({ identityId: randomUUID(), accountId: randomUUID(), name });
const admin = person('Admin'), owner = person('Owner'), early = person('Early'), late = person('Late'), last = person('Last');
const as = (who: typeof owner, accountId = team) => ({ identityId: who.identityId, accountId, plan: 'Free', displayName: who.name });
const settings = (extra: object) => ({ promoteCreditMinor: { Pro: 3000, Max: 10000, Ultra: 25000 }, extraSeatMinor: 2000, ...extra });
const buy = (body: object, who = owner) => billing.buyExtraSeats(as(who), { id: randomUUID(), seats: 1, months: 1, totalMinor: 2000, ...body });
const balance = async () => (await walletBalance(sql as any, team)).balanceMinor;
const join = (who: typeof owner, role: string, at: string) => sql.query('INSERT INTO account_memberships(identity_id,account_id,role,joined_at) VALUES($1,$2,$3,$4)', [who.identityId, team, role, at]);
const members = async () => (await sql.query('SELECT identity_id FROM account_memberships WHERE account_id=$1', [team])).rows.map((row: any) => row.identity_id).sort();
const limit = async (at = clock) => (await teamSeats(sql as any, team, at)).limit;
const notices = async () => (await sql.query("SELECT title,body FROM notifications WHERE account_id=$1 ORDER BY created_at,event_key", [team])).rows as { title: string; body: string }[];

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  // Running it again is harmless.
  await pg.exec(await readFile(new URL('0121_extra_team_seats.sql', dir), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const who of [admin, owner, early, late, last]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [who.accountId, who.name]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [who.identityId, 'https://s.example.test', who.identityId, who.accountId, who.name]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [who.identityId, who.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,accesslobby_organization_id) VALUES($1,'organization','Guild','Free',$2)", [team, randomUUID()]);
  await join(owner, 'owner', '2027-01-01T00:00:00Z');
  await walletCredit(sql as any, { accountId: team, kind: 'adjustment', amountMinor: 100_00, currency: 'GHS', referenceType: 'test', referenceId: 'start', simulated: false });
});

test('extra seats are not on sale until an admin says so, and never without a price', async () => {
  assert.equal(await extraSeatsView(sql as any, { accountId: team }, clock), null);
  assert.equal((await billing.catalog()).business.seatsCharged, false);
  await assert.rejects(buy({}), /not on sale now/);
  // Settings saved before this existed stay off.
  await billing.updateBusiness(as(admin), settings({}));
  await assert.rejects(buy({}), /not on sale now/);
  await assert.rejects(billing.updateBusiness(as(owner), settings({ extraSeatsOnSale: true })), /admin role/);
  await assert.rejects(billing.updateBusiness(as(admin), settings({ extraSeatMinor: 0, extraSeatsOnSale: true })), /price above 0/);
  await billing.updateBusiness(as(admin), settings({ extraSeatsOnSale: true }));
  assert.equal((await billing.catalog()).business.seatsCharged, true);
  assert.equal(await balance(), 10_000);
});

test('only an owner buys, for the organisation, at the price shown, within the wallet', async () => {
  await join(early, 'editor', '2027-01-02T00:00:00Z');
  await assert.rejects(buy({}, early), /Only an owner/);
  await assert.rejects(billing.buyExtraSeats(as(owner, owner.accountId), { id: randomUUID(), seats: 1, months: 1, totalMinor: 2000 }), /Switch to the organisation/);
  for (const seats of [0, 1.5, -2, 101, '3']) await assert.rejects(buy({ seats }), /Choose 1 to 100 seats/);
  await assert.rejects(buy({ months: 2 }), /1, 3 or 12 months/);
  await assert.rejects(buy({ id: 'x' }), /Refresh/);
  await assert.rejects(buy({ totalMinor: 1 }), /price has changed. It is now GHS 20.00/);
  await assert.rejects(buy({ seats: 6, totalMinor: 12000 }), /Your wallet has GHS 100.00/);
  await sql.query("INSERT INTO commercial_settings(key,value) VALUES('wallet',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [JSON.stringify({ ...DEFAULT_WALLET_SETTINGS, payPlans: false })]);
  await assert.rejects(buy({}), /paying from the wallet is paused/);
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='wallet'", [JSON.stringify(DEFAULT_WALLET_SETTINGS)]);
  assert.equal(await balance(), 10_000);
  assert.equal((await sql.query('SELECT 1 FROM extra_team_seats')).rows.length, 0);
});

let first = '';
test('a purchase adds seats at once, is paid once, and is plan money in the revenue report', async () => {
  first = randomUUID();
  assert.equal(await limit(), 1);
  const [one, two] = await Promise.all([buy({ id: first, seats: 2, totalMinor: 4000 }), buy({ id: first, seats: 2, totalMinor: 4000 })]);
  assert.deepEqual(one, two);
  assert.match(one.message, /2 extra seats until 28 February 2027/);
  assert.deepEqual([await balance(), await limit()], [6000, 3]);
  const view: any = await extraSeatsView(sql as any, { accountId: team }, clock);
  assert.deepEqual([view.onSale, view.balanceMinor, view.lots], [true, 6000, [{ id: first, seats: 2, until: '2027-02-28T10:00:00.000Z' }]]);
  const today = new Date().toISOString().slice(0, 10);
  const report: any = await new RevenueService(database, { status: () => ({}), products: async () => [] } as any, {}).report(as(admin) as any, today, today);
  assert.equal(report.revenue[0].plans, 40);
});

test('keeping seats for longer starts when they end and cannot be done twice', async () => {
  const kept = await buy({ renews: first, totalMinor: 4000 });
  assert.equal(kept.until, '2027-03-28T10:00:00.000Z');
  await assert.rejects(buy({ renews: first, totalMinor: 4000 }), /already kept for longer/);
  assert.deepEqual([await balance(), await limit(), await limit(Date.parse('2027-03-01T00:00:00Z')), await limit(Date.parse('2027-03-28T10:00:00Z'))], [2000, 3, 3, 1]);
  assert.equal(((await extraSeatsView(sql as any, { accountId: team }, clock)) as any).lots.length, 1);
  assert.equal(addMonths(Date.parse('2027-01-31T10:00:00Z'), 1), Date.parse('2027-02-28T10:00:00Z'));
});

test('owners are told before and when seats end; after 3 days the last to join leave, never an owner', async () => {
  await join(late, 'viewer', '2027-02-01T00:00:00Z');
  await join(last, 'owner', '2027-02-02T00:00:00Z');
  const end = Date.parse('2027-03-28T10:00:00Z');
  // The renewed seats end without a word: the renewal took over.
  assert.deepEqual(await tick(Date.parse('2027-03-01T00:00:00Z')), { reminders: 0, ended: 0, freed: 0 });
  assert.equal((await tick(end - 6 * DAY)).reminders, 1);
  assert.equal((await tick(end - 5 * DAY)).reminders, 0);
  assert.equal((await tick(end - DAY / 2)).reminders, 1);
  // The worker was down for a week: the 3 days count from the notice.
  const told = end + 7 * DAY;
  assert.deepEqual(await tick(told), { reminders: 0, ended: 1, freed: 0 });
  assert.match((await notices()).at(-1)!.body, /is 2 people over its seats\. Buy seats or free some in Account by the end of 7 April 2027\./);
  assert.equal(((await extraSeatsView(sql as any, { accountId: team }, told)) as any).graceUntil, '2027-04-07T23:59:59.999Z');
  assert.deepEqual(await tick(told + 2 * DAY), { reminders: 0, ended: 0, freed: 0 });
  assert.equal((await members()).length, 4);
  await sql.query("INSERT INTO push_subscriptions(id,account_id,identity_id,endpoint,p256dh,auth) VALUES(gen_random_uuid(),$1,$2,'https://push.test/x',repeat('a',87),repeat('b',22))", [team, late.identityId]);
  assert.deepEqual(await tick(told + 3 * DAY), { reminders: 0, ended: 0, freed: 0 });
  assert.deepEqual(await tick(told + 4 * DAY), { reminders: 0, ended: 0, freed: 2 });
  assert.deepEqual(await members(), [owner.identityId, last.identityId].sort());
  assert.equal((await sql.query('SELECT 1 FROM push_subscriptions')).rows.length, 0);
  assert.match((await sql.query('SELECT body FROM notifications WHERE account_id=$1', [late.accountId])).rows[0].body as string, /no longer act for Guild/);
  assert.equal((await sql.query("SELECT 1 FROM audit_events WHERE action='organization.seat_freed' AND actor_id IS NULL AND metadata->>'reason'='extra_seats_ended'")).rows.length, 2);
  assert.deepEqual(await tick(told + 5 * DAY), { reminders: 0, ended: 0, freed: 0 });
});

test('only as many people leave as seats ended, and buying again during the 3 days keeps everyone', async () => {
  await sql.query('DELETE FROM account_memberships WHERE account_id=$1', [team]);
  await join(owner, 'owner', '2027-01-01T00:00:00Z');
  for (const [who, at] of [[early, '2027-01-02'], [late, '2027-01-03'], [last, '2027-01-04']] as const) await join(who, 'viewer', `${at}T00:00:00Z`);
  await walletCredit(sql as any, { accountId: team, kind: 'adjustment', amountMinor: 20_00, currency: 'GHS', referenceType: 'test', referenceId: 'more', simulated: false });
  clock = Date.parse('2027-05-01T10:00:00Z');
  await buy({});
  const end = Date.parse('2027-06-01T10:00:00Z');
  await tick(end + 1000);
  clock = end + DAY;
  await buy({});
  assert.deepEqual(await tick(end + 4 * DAY), { reminders: 0, ended: 0, freed: 0 });
  assert.equal((await members()).length, 4);
  // That one ends too and nothing replaces it: one seat ended, so one person leaves, though the plan has room for one.
  const later = Date.parse('2027-07-02T10:00:00Z');
  assert.equal((await tick(later + 1000)).ended, 1);
  assert.equal((await tick(later + 4 * DAY)).freed, 1);
  assert.deepEqual(await members(), [owner, early, late].map((who) => who.identityId).sort());
});

test('seats already paid for stay when selling is switched off', async () => {
  await billing.updateBusiness(as(admin), settings({}));
  const view: any = await extraSeatsView(sql as any, { accountId: team }, clock);
  assert.deepEqual([view.onSale, view.lots.length, await limit()], [false, 1, 2]);
  await assert.rejects(buy({ renews: view.lots[0].id }), /not on sale now/);
});

/** A new organisation on Free (1 seat) with its owner, an even worker and money to spend. */
async function guild() {
  const id = randomUUID();
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,accesslobby_organization_id) VALUES($1,'organization','Other','Free',$2)", [id, randomUUID()]);
  await walletCredit(sql as any, { accountId: id, kind: 'adjustment', amountMinor: 5000_00, currency: 'GHS', referenceType: 'test', referenceId: id, simulated: false });
  let joined = 0;
  const add = async (count: number, role = 'viewer') => { for (let i = 0; i < count; i++) {
    const who = person('P');
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','P','Free')", [who.accountId]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [who.identityId, 'https://s.example.test', who.identityId, who.accountId, 'P']);
    await sql.query('INSERT INTO account_memberships(identity_id,account_id,role,joined_at) VALUES($1,$2,$3,$4)', [who.identityId, id, role, new Date(Date.parse('2027-01-01') + ++joined * 1000).toISOString()]);
    if (role === 'owner') head = who;
  } };
  let head = owner;
  await add(1, 'owner');
  return { id, add, people: async () => (await teamSeats(sql as any, id, clock)).used,
    buy: (seats: number, at: string) => { clock = Date.parse(at); return billing.buyExtraSeats(as(head, id), { id: randomUUID(), seats, months: 1, totalMinor: seats * 2000 }); },
    plan: (plan: string) => sql.query('UPDATE accounts SET plan=$2 WHERE id=$1', [id, plan]),
    until: async (from: string, to: string) => { for (let at = Date.parse(from); at <= Date.parse(to); at += DAY / 2) await tick(at); } };
}

test('several purchases are settled together: seats bought in place of others count once', async () => {
  await billing.updateBusiness(as(admin), settings({ extraSeatsOnSale: true }));
  // More seats bought in the last week are extra ones, not a replacement.
  const growing = await guild();
  await growing.buy(2, '2028-05-01T00:00:00Z'); await growing.add(2);
  await growing.buy(2, '2028-05-27T00:00:00Z'); await growing.add(2);
  await growing.until('2028-06-01T00:00:00Z', '2028-06-10T00:00:00Z');
  assert.equal(await growing.people(), 3);
  await growing.until('2028-06-27T00:00:00Z', '2028-07-10T00:00:00Z');
  assert.equal(await growing.people(), 1);
  // Ten single seats end; one is bought again during the grace: nine leave, as with one purchase of ten.
  for (const parts of [[10], Array(10).fill(1)]) {
    const team = await guild();
    for (const seats of parts) await team.buy(seats, '2028-08-01T00:00:00Z');
    await team.add(10);
    await team.until('2028-09-01T00:00:00Z', '2028-09-02T00:00:00Z');
    await team.buy(1, '2028-09-02T12:00:00Z');
    await team.until('2028-09-03T00:00:00Z', '2028-09-10T00:00:00Z');
    assert.equal(await team.people(), 2, parts.join());
    await team.until('2028-10-02T12:00:00Z', '2028-10-10T00:00:00Z');
    assert.equal(await team.people(), 1, parts.join());
  }
});

test('people over the limit because of a smaller plan stay when replaced seats end', async () => {
  const team = await guild();
  await team.plan('Ultra'); await team.add(19);
  await team.buy(2, '2029-01-01T00:00:00Z'); await team.add(2);
  await team.plan('Free');
  await team.until('2029-02-01T00:00:00Z', '2029-02-02T00:00:00Z');
  await team.buy(2, '2029-02-02T12:00:00Z');
  await team.until('2029-02-03T00:00:00Z', '2029-02-20T00:00:00Z');
  assert.equal(await team.people(), 22);
  await team.until('2029-03-02T12:00:00Z', '2029-03-20T00:00:00Z');
  assert.equal(await team.people(), 20);
});

test('a purchase that ends later gives no more time to seats that ended before it', async () => {
  const team = await guild();
  await team.buy(9, '2030-01-01T00:00:00Z'); await team.add(9);
  await team.buy(1, '2030-01-03T12:00:00Z'); await team.add(1);
  // Nine end on 1 February and may stay until the end of the 4th; one ends on the 3rd and may stay until the end of the 6th.
  await team.until('2030-02-01T00:00:00Z', '2030-02-04T12:00:00Z');
  assert.equal(await team.people(), 11);
  const said = (await sql.query("SELECT body FROM notifications WHERE account_id=$1 AND event_key LIKE 'seats:ended:%' ORDER BY event_key", [team.id])).rows.map((row: any) => row.body as string);
  assert.equal(said.length, 2);
  assert.ok(said.some((body) => /by the end of 4 February 2030/.test(body) && !/earlier/.test(body)));
  assert.ok(said.some((body) => /by the end of 6 February 2030.*ended earlier still have only until 4 February 2030/.test(body)));
  assert.equal(((await extraSeatsView(sql as any, { accountId: team.id }, Date.parse('2030-02-04T12:00:00Z'))) as any).graceUntil, '2030-02-04T23:59:59.999Z');
  await team.until('2030-02-05T00:00:00Z', '2030-02-06T12:00:00Z');
  assert.equal(await team.people(), 2);
  await team.until('2030-02-07T00:00:00Z', '2030-02-08T00:00:00Z');
  assert.equal(await team.people(), 1);
});

test('buying one seat every two days never keeps eighty unpaid ones', async () => {
  const team = await guild();
  await team.buy(80, '2031-01-01T00:00:00Z'); await team.add(80);
  for (let at = Date.parse('2031-01-15T00:00:00Z'); at < Date.parse('2031-03-20T00:00:00Z'); at += 2 * DAY) {
    await team.buy(1, new Date(at).toISOString());
    for (const moment of [at, at + DAY]) await tick(moment);
    if (at > Date.parse('2031-02-05T00:00:00Z')) assert.ok(await team.people() <= 18, `${new Date(at).toISOString()}: ${await team.people()}`);
  }
});

test('seats bought while the worker is running keep the people they pay for', async () => {
  const team = await guild();
  await team.buy(3, '2032-01-01T00:00:00Z'); await team.add(3);
  await team.until('2032-02-01T00:00:00Z', '2032-02-04T12:00:00Z');
  // The worker's clock is read again once it holds the team, after the purchase.
  await team.buy(3, '2032-02-05T00:00:20Z');
  const times = [Date.parse('2032-02-05T00:00:00Z'), Date.parse('2032-02-05T00:00:30Z')];
  await extraSeatsTick(database, () => times.shift() ?? Date.parse('2032-02-05T00:00:30Z'));
  assert.equal(await team.people(), 4);
});

test('a team that cannot be settled never holds up the others', async () => {
  const [broken, fine] = [await guild(), await guild()];
  for (const team of [broken, fine]) { await team.buy(1, '2033-01-01T00:00:00Z'); await team.add(1); }
  const partly: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => {
    const real = client(tx);
    return fn({ query: async (statement: string, params: unknown[] = []) => { if (params[0] === broken.id) throw new Error('broken'); return real.query(statement, params); } });
  }) };
  for (const day of ['2033-02-01T00:00:00Z', '2033-02-05T00:00:00Z']) await extraSeatsTick(partly, () => Date.parse(day));
  assert.deepEqual([await broken.people(), await fine.people()], [2, 1]);
});
