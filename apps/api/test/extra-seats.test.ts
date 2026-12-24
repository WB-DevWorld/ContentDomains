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
  assert.equal(await extraSeatsView(sql as any, team, clock), null);
  assert.equal((await billing.catalog()).business.seatsCharged, false);
  await assert.rejects(buy({}), /not on sale yet/);
  // Settings saved before this existed stay off.
  await billing.updateBusiness(as(admin), settings({}));
  await assert.rejects(buy({}), /not on sale yet/);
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
  const view: any = await extraSeatsView(sql as any, team, clock);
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
  assert.equal(((await extraSeatsView(sql as any, team, clock)) as any).lots.length, 1);
  assert.equal(addMonths(Date.parse('2027-01-31T10:00:00Z'), 1), Date.parse('2027-02-28T10:00:00Z'));
});

test('owners are told before and when seats end; after 3 days the last to join leave, never an owner', async () => {
  await join(late, 'viewer', '2027-02-01T00:00:00Z');
  await join(last, 'owner', '2027-02-02T00:00:00Z');
  const end = Date.parse('2027-03-28T10:00:00Z');
  // The renewed seats end without a word: the renewal took over.
  assert.deepEqual(await extraSeatsTick(database, Date.parse('2027-03-01T00:00:00Z')), { reminders: 0, ended: 0, freed: 0 });
  assert.equal((await extraSeatsTick(database, end - 6 * DAY)).reminders, 1);
  assert.equal((await extraSeatsTick(database, end - 5 * DAY)).reminders, 0);
  assert.equal((await extraSeatsTick(database, end - DAY / 2)).reminders, 1);
  // The worker was down for a week: the 3 days count from the notice.
  const told = end + 7 * DAY;
  assert.deepEqual(await extraSeatsTick(database, told), { reminders: 0, ended: 1, freed: 0 });
  assert.match((await notices()).at(-1)!.body, /has 2 people more than your seats\. Buy seats or free some in Account by 7 April 2027/);
  assert.equal(((await extraSeatsView(sql as any, team, told)) as any).graceUntil, new Date(told + 3 * DAY).toISOString());
  assert.deepEqual(await extraSeatsTick(database, told + 2 * DAY), { reminders: 0, ended: 0, freed: 0 });
  assert.equal((await members()).length, 4);
  await sql.query("INSERT INTO push_subscriptions(id,account_id,identity_id,endpoint,p256dh,auth) VALUES(gen_random_uuid(),$1,$2,'https://push.test/x',repeat('a',87),repeat('b',22))", [team, late.identityId]);
  assert.deepEqual(await extraSeatsTick(database, told + 3 * DAY), { reminders: 0, ended: 0, freed: 2 });
  assert.deepEqual(await members(), [owner.identityId, last.identityId].sort());
  assert.equal((await sql.query('SELECT 1 FROM push_subscriptions')).rows.length, 0);
  assert.equal((await sql.query("SELECT 1 FROM audit_events WHERE action='organization.seat_freed' AND actor_id IS NULL AND metadata->>'reason'='extra_seats_ended'")).rows.length, 2);
  assert.deepEqual(await extraSeatsTick(database, told + 4 * DAY), { reminders: 0, ended: 0, freed: 0 });
});

test('only as many people leave as seats ended, and buying again during the 3 days keeps everyone', async () => {
  await sql.query('DELETE FROM account_memberships WHERE account_id=$1', [team]);
  await join(owner, 'owner', '2027-01-01T00:00:00Z');
  for (const [who, at] of [[early, '2027-01-02'], [late, '2027-01-03'], [last, '2027-01-04']] as const) await join(who, 'viewer', `${at}T00:00:00Z`);
  await walletCredit(sql as any, { accountId: team, kind: 'adjustment', amountMinor: 20_00, currency: 'GHS', referenceType: 'test', referenceId: 'more', simulated: false });
  clock = Date.parse('2027-05-01T10:00:00Z');
  await buy({});
  const end = Date.parse('2027-06-01T10:00:00Z');
  await extraSeatsTick(database, end + 1000);
  clock = end + DAY;
  await buy({});
  assert.deepEqual(await extraSeatsTick(database, end + 4 * DAY), { reminders: 0, ended: 0, freed: 0 });
  assert.equal((await members()).length, 4);
  // That one ends too and nothing replaces it: one seat ended, so one person leaves, though the plan has room for one.
  const later = Date.parse('2027-07-02T10:00:00Z');
  assert.equal((await extraSeatsTick(database, later + 1000)).ended, 1);
  assert.equal((await extraSeatsTick(database, later + 4 * DAY)).freed, 1);
  assert.deepEqual(await members(), [owner, early, late].map((who) => who.identityId).sort());
});

test('seats already paid for stay when selling is switched off', async () => {
  await billing.updateBusiness(as(admin), settings({}));
  const view: any = await extraSeatsView(sql as any, team, clock);
  assert.deepEqual([view.onSale, view.lots.length, await limit()], [false, 1, 2]);
  await assert.rejects(buy({ renews: view.lots[0].id }), /not on sale yet/);
});
