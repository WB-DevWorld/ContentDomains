import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { DEFAULT_PLAN_SETTINGS } from '../dist/billing/plan-settings.js';
import { DEFAULT_INTELLIGENCE_SETTINGS } from '../dist/intelligence/intelligence-settings.js';
import { lossEffects, planChanges, loadPlanParts } from '../dist/billing/plan-review.js';
import { IntelligenceService } from '../dist/intelligence/intelligence.service.js';
import { PilotService } from '../dist/intelligence/pilot.service.js';

// M-190: a plan changes only as the member saw it. The preview and the change share one
// calculation, one confirmation acts once, and anything that moved in between stops it.
// Every migration is applied, so the sentences about what a member has run on the real tables.
const DAY = 86_400_000;
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) } as any;
let clock = Date.UTC(2027, 0, 15, 10);
const now = () => clock;
const simulated = { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test' };
const billing = new BillingService(database, { env: simulated, now });
const pilot = new PilotService(database, { now });
const intelligence = new IntelligenceService(database, { env: simulated, now });

async function member(name: string, plan = 'Free', kind = 'personal') {
  const account = { identityId: randomUUID(), accountId: randomUUID(), plan, displayName: name };
  await sql.query('INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,$2,$3,$4)', [account.accountId, kind, name, plan]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, name, `${account.identityId}@example.test`]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  return account;
}
type Member = Awaited<ReturnType<typeof member>>;
const planOf = async (who: Member) => (await sql.query('SELECT plan FROM accounts WHERE id=$1', [who.accountId])).rows[0].plan;
const termRow = async (who: Member) => (await sql.query('SELECT * FROM account_subscriptions WHERE account_id=$1', [who.accountId])).rows[0];
const invoices = async (who: Member) => (await sql.query('SELECT * FROM billing_invoices WHERE account_id=$1 ORDER BY created_at', [who.accountId])).rows;
const look = (who: Member, plan: string, interval = 'monthly'): Promise<any> => billing.quote(who, { plan, interval });
const confirm = (who: Member, plan: string, agreed: unknown, interval = 'monthly', extra = {}): Promise<any> => billing.choose(who, { plan, interval, agreed, ...extra }, true);
/** Looks, confirms and pays, as a member does. */
async function buy(who: Member, plan: string, interval = 'monthly') {
  const chosen = await confirm(who, plan, (await look(who, plan, interval)).agreed, interval);
  assert.equal(chosen.action, 'pay');
  await billing.simulatePayment(who, chosen.invoice);
  assert.equal(await planOf(who), plan);
}
const refused = (error: any) => error.status === 409 && error.getResponse().error === 'plan_preview_changed';
const row = (rows: any[], key: string) => rows.find((item) => item.key === key);
const price = (plan: string, interval = 'monthly') => (DEFAULT_PLAN_SETTINGS.plans as any)[plan].prices[interval];

before(async () => {
  const folder = new URL('../migrations/', import.meta.url);
  await pg.exec("DO $$ BEGIN CREATE ROLE matlao_runtime; EXCEPTION WHEN duplicate_object THEN NULL; END $$");
  for (const name of (await readdir(folder)).filter((file) => file.endsWith('.sql')).sort()) {
    try { await pg.exec(await readFile(new URL(name, folder), 'utf8')); } catch (error) { throw new Error(`${name}: ${(error as Error).message}`); }
  }
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  await sql.query("UPDATE commercial_settings SET value=jsonb_set(value::jsonb,'{checkoutEnabled}','true'::jsonb) WHERE key='billing'");
});

test('joining a plan: what it adds, what it costs now and when the next payment falls', async () => {
  const who = await member('Ama');
  const seen = await look(who, 'Plus');
  assert.equal(seen.review.type, 'start');
  assert.deepEqual([seen.review.from.plan, seen.review.to.plan, seen.review.to.per], ['Free', 'Plus', 'a month']);
  assert.equal(seen.review.payNow.amount, price('Plus'));
  assert.equal(seen.review.payNow.whole, null);
  assert.equal(seen.review.starts, 'payment');
  assert.equal(seen.review.nextPayment.at, seen.review.covers.to);
  assert.equal(seen.review.nextPayment.price.amount, price('Plus'));
  assert.deepEqual(seen.review.losses, []);
  assert.deepEqual(row(seen.review.gains, 'activeServices').to, DEFAULT_PLAN_SETTINGS.plans.Plus.allowances.activeServices);
  assert.equal(row(seen.review.gains, 'privatePosts').to, true);
  assert.equal(row(seen.review.gains, 'offeringVideo'), undefined, 'Plus has no listing video, so it is not promised');
  assert.equal(await planOf(who), 'Free');
  assert.equal((await invoices(who)).length, 0, 'looking changes nothing');
  await buy(who, 'Plus');
});

test('an upgrade charges exactly the part-period price that was shown, even minutes later', async () => {
  const who = await member('Kofi');
  await buy(who, 'Plus');
  clock += 10 * DAY;
  const seen = await look(who, 'Pro');
  const { payNow } = seen.review;
  assert.equal(seen.review.type, 'upgrade');
  assert.equal(payNow.whole.amount, price('Pro') - price('Plus'));
  assert.deepEqual([payNow.daysLeft, payNow.daysInPeriod], [21, 31]);
  assert.equal(payNow.amount, Math.round((price('Pro') - price('Plus')) * 21 / 31 * 100) / 100);
  assert.equal(seen.review.nextPayment.price.amount, price('Pro'));
  clock += 14 * 60_000;
  const chosen = await confirm(who, 'Pro', seen.agreed);
  assert.equal(chosen.amount, payNow.amount);
  assert.equal(await planOf(who), 'Plus', 'nothing changes until the payment is confirmed');
  await billing.simulatePayment(who, chosen.invoice);
  assert.equal(await planOf(who), 'Pro');
});

test('stepping down waits for the paid period and says what is over the new limits', async () => {
  const who = await member('Efua');
  await buy(who, 'Max');
  for (let n = 0; n < 41; n++) await sql.query("INSERT INTO content_offerings(id,client_request_id,request_fingerprint,account_id,kind,name,description,place_id,status) VALUES($1,$2,'x',$3,'product',$4,'',(SELECT id FROM places LIMIT 1),'active')", [randomUUID(), randomUUID(), who.accountId, `Oil ${n}`]);
  await sql.query("UPDATE accounts SET bio=$2 WHERE id=$1", [who.accountId, `See https://example.test ${'x'.repeat(400)}`]);
  const seen = await look(who, 'Basic');
  assert.equal(seen.action, 'schedule');
  assert.equal(seen.review.type, 'downgrade');
  assert.equal(seen.review.payNow, null);
  assert.equal(seen.review.starts, 'date');
  assert.equal(seen.review.startsAt, new Date((await termRow(who)).paid_through).toISOString());
  assert.deepEqual(seen.review.gains, []);
  for (const key of ['storageGb', 'offeringVideo', 'profileLinks', 'featuredPosts', 'promoteCredit']) assert.ok(row(seen.review.losses, key), key);
  assert.ok(seen.effects.some((line: string) => line === `You list 41 products and Basic allows ${DEFAULT_PLAN_SETTINGS.plans.Basic.allowances.activeProducts}. They all stay listed, but you can’t add another until you are below the limit.`), seen.effects.join('\n'));
  assert.ok(seen.effects.some((line: string) => /profile text/.test(line)));
  assert.ok(!seen.effects.some((line: string) => /booked|opening hours|by someone else/.test(line)), 'nothing is said about things this member does not have');
  const done = await confirm(who, 'Basic', seen.agreed);
  assert.equal(done.action, 'schedule');
  assert.equal(await planOf(who), 'Max');
  assert.equal((await termRow(who)).scheduled_plan, 'Basic');
  // Pressing twice, or sending it again after a lost answer, is harmless.
  assert.equal((await confirm(who, 'Basic', seen.agreed)).action, 'none');
  // Going back keeps the plan and costs nothing.
  const back = await look(who, 'Max');
  assert.equal(back.review.type, 'keep');
  assert.deepEqual(back.review.replaces.scheduled, { plan: 'Basic', per: 'a month' });
  await confirm(who, 'Max', back.agreed);
  assert.equal((await termRow(who)).scheduled_plan, null);
});

test('every count behind the sentences runs on the real tables', async () => {
  // A count that fails gives a general sentence instead of silence, so a broken one would never show itself.
  const who = await member('Counted', 'Ultra', 'organization');
  const failures: string[] = [];
  const watched = { query: (statement: string, params?: unknown[]) => sql.query(statement, params ?? []).catch((error: Error) => { failures.push(`${error.message}: ${statement}`); throw error; }) };
  for (const to of ['Free', 'Basic', 'Plus', 'Pro', 'Max'] as const) {
    const losses = planChanges('Ultra', to, DEFAULT_PLAN_SETTINGS, await loadPlanParts(database), true).filter((change: any) => Number(change.to) < Number(change.from));
    const effects = await lossEffects(watched as any, who.accountId, { losses, startsAt: null, to: { plan: to, per: null, price: null } });
    assert.ok(effects.every((line: string) => line.length > 20 && !/undefined|NaN/.test(line)), effects.join('\n'));
  }
  assert.deepEqual(failures, []);
});

test('cancelling: active until the paid date, nothing deleted, and the date from which things can go', async () => {
  const who = await member('Yaw');
  await buy(who, 'Pro');
  const through = new Date((await termRow(who)).paid_through).getTime();
  const seen = await look(who, 'Free');
  assert.equal(seen.review.type, 'cancel');
  assert.equal(seen.review.startsAt, new Date(through).toISOString());
  assert.equal(seen.review.nextPayment, null);
  assert.equal(new Date(seen.review.keepUntil).getTime() > through, true);
  await confirm(who, 'Free', seen.agreed);
  assert.equal(await planOf(who), 'Pro');
  await billing.runCycle();
  assert.equal(await planOf(who), 'Pro', 'still active before the date');
  clock = through + 60_000;
  await billing.runCycle();
  assert.equal(await planOf(who), 'Free');
});

test('cancelling after the due date starts now, never "on" a day that has passed', async () => {
  const who = await member('Adwoa');
  await buy(who, 'Pro');
  clock = new Date((await termRow(who)).paid_through).getTime() + DAY;
  await billing.runCycle();
  const seen = await look(who, 'Free');
  assert.deepEqual([seen.review.starts, seen.review.startsAt, seen.effectiveAt], ['now', null, null]);
});

test('monthly to annual shows the cost of a year either way and starts at the renewal', async () => {
  const who = await member('Esi');
  await buy(who, 'Pro');
  const seen = await look(who, 'Pro', 'annual');
  assert.equal(seen.review.type, 'interval');
  assert.deepEqual([seen.review.overYear.from.amount, seen.review.overYear.to.amount], [price('Pro') * 12, price('Pro', 'annual')]);
  assert.deepEqual([seen.review.gains, seen.review.losses], [[], []]);
  assert.equal(seen.review.nextPayment.at, seen.review.startsAt);
  assert.equal(seen.review.nextPayment.price.amount, price('Pro', 'annual'));
  // A higher plan on another billing period starts only once it is paid.
  assert.equal((await look(who, 'Max', 'annual')).review.starts, 'date_and_payment');
});

test('one confirmation pays once: a double press or a lost answer finds the first payment', async () => {
  const who = await member('Abena');
  const seen = await look(who, 'Plus');
  const [first, second] = await Promise.allSettled([confirm(who, 'Plus', seen.agreed), confirm(who, 'Plus', seen.agreed)]);
  assert.equal(first.status, 'fulfilled');
  if (second.status === 'rejected') assert.equal((second.reason as any).getResponse().error, 'plan_payment_preparing');
  const again = await confirm(who, 'Plus', seen.agreed);
  assert.equal(again.invoice, seen.agreed.id);
  assert.equal(again.simulated, true);
  assert.equal((await invoices(who)).length, 1);
  await billing.simulatePayment(who, again.invoice);
  assert.equal((await confirm(who, 'Plus', seen.agreed)).action, 'paid');
  assert.equal((await invoices(who)).length, 1);
  // Nobody else can use, or learn about, that confirmation.
  await assert.rejects(confirm(await member('Other'), 'Plus', seen.agreed), /Refresh this page/);
  await assert.rejects(confirm(who, 'Max', seen.agreed), /Refresh this page/);
});

test('the wallet is debited once for one confirmation', async () => {
  const who = await member('Kojo');
  await sql.query("INSERT INTO commercial_settings(key,value) VALUES('wallet',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=commercial_settings.value||excluded.value", [JSON.stringify({ enabled: true, payPlans: true })]);
  await sql.query("INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id) VALUES($1,$2,'top_up',100000,'GHS','test',$3)", [randomUUID(), who.accountId, randomUUID()]);
  const seen = await look(who, 'Plus');
  const paid = await confirm(who, 'Plus', seen.agreed, 'monthly', { payWith: 'wallet' });
  assert.equal(paid.action, 'paid');
  assert.equal((await confirm(who, 'Plus', seen.agreed, 'monthly', { payWith: 'wallet' })).action, 'paid');
  const balance = Number((await sql.query('SELECT sum(amount_minor) AS n FROM wallet_entries WHERE account_id=$1', [who.accountId])).rows[0].n);
  assert.equal(balance, 100000 - price('Plus') * 100);
  assert.equal(await planOf(who), 'Plus');
});

test('starting by card and then confirming the same review from the wallet takes nothing and says so', async () => {
  const who = await member('Switcher');
  await sql.query("INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id) VALUES($1,$2,'top_up',100000,'GHS','test',$3)", [randomUUID(), who.accountId, randomUUID()]);
  const seen = await look(who, 'Plus');
  await confirm(who, 'Plus', seen.agreed);
  await assert.rejects(confirm(who, 'Plus', seen.agreed, 'monthly', { payWith: 'wallet' }), refused);
  assert.equal(await planOf(who), 'Free');
  const fresh = await look(who, 'Plus');
  assert.equal(fresh.review.replaces.payment.plan, 'Plus');
  assert.equal((await confirm(who, 'Plus', fresh.agreed, 'monthly', { payWith: 'wallet' })).action, 'paid');
  assert.deepEqual((await invoices(who)).map((invoice) => invoice.status).sort(), ['paid', 'void']);
  assert.equal(Number((await sql.query('SELECT sum(amount_minor) AS n FROM wallet_entries WHERE account_id=$1', [who.accountId])).rows[0].n), 100000 - price('Plus') * 100);
});

test('the last minutes of a period, and a late period that ends meanwhile, are never sold', async () => {
  const who = await member('Late');
  await buy(who, 'Plus');
  const due = new Date((await termRow(who)).paid_through).getTime();
  clock = due - 1000;
  const last = await look(who, 'Pro');
  assert.equal(last.action, 'none');
  assert.match(last.message, /about to end/);
  clock = due + 2 * DAY;
  const late = await look(who, 'Plus');
  assert.equal(late.review.type, 'renew');
  clock = Date.parse(late.review.covers.to) - 10 * 60_000;
  const atTheEnd = await look(who, 'Plus');
  clock += 11 * 60_000;
  await assert.rejects(confirm(who, 'Plus', atTheEnd.agreed), refused);
});

test('a member who pays for the plan staff gave is told it is a price difference', async () => {
  const who = await member('Upgraded');
  await buy(who, 'Plus');
  await sql.query("UPDATE accounts SET plan='Max' WHERE id=$1", [who.accountId]);
  const { review } = await look(who, 'Max');
  assert.deepEqual([review.payNow.kind, review.from.setByStaff], ['upgrade', true]);
});

test('team seats an organisation bought count before saying nobody can join', async () => {
  const salon = await member('Big salon', 'Free', 'organization');
  await buy(salon, 'Pro');
  for (let n = 0; n < 3; n++) { const person = await member(`Stylist ${n}`); await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'editor')", [person.identityId, salon.accountId]); }
  const told = async () => (await look(salon, 'Basic')).effects.find((line: string) => /^Your team has/.test(line));
  assert.match(await told(), /4 people and Basic includes 2 seats\. Nobody is removed/);
  const seats = (count: number) => sql.query("INSERT INTO extra_team_seats(id,account_id,bought_by,seats,months,seat_minor,total_minor,currency,simulated,starts_at,ends_at) VALUES($1,$2,$3,$4,3,2000,$5,'GHS',true,$6,$7)", [randomUUID(), salon.accountId, salon.identityId, count, count * 6000, new Date(clock).toISOString(), new Date(clock + 90 * DAY).toISOString()]);
  await seats(1);
  assert.match(await told(), /includes 2 seats, plus 1 you bought/);
  await seats(1);
  assert.equal(await told(), undefined);
});

test('nothing changes without a fresh, honest preview', async () => {
  const who = await member('Akosua');
  await assert.rejects(billing.choose(who, { plan: 'Plus', interval: 'monthly' }, true), refused);
  const seen = await look(who, 'Plus');
  await assert.rejects(confirm(who, 'Plus', { ...seen.agreed, digest: '0'.repeat(64) }), refused);
  await assert.rejects(confirm(who, 'Pro', seen.agreed), refused, 'a preview of one plan never buys another');
  await assert.rejects(confirm(who, 'Plus', { ...seen.agreed, at: new Date(clock + DAY).toISOString() }), refused);
  await assert.rejects(confirm(who, 'Plus', { id: 'x' }), /Refresh this page/);
  clock += 16 * 60_000;
  await assert.rejects(confirm(who, 'Plus', seen.agreed), refused);
  assert.equal((await invoices(who)).length, 0);
});

test('a price, plan or payment that moved in between stops the change', async () => {
  const who = await member('Kwame');
  const seen = await look(who, 'Plus');
  const saved = (await sql.query("SELECT value FROM commercial_settings WHERE key='plans'")).rows[0]?.value;
  const dearer = structuredClone(DEFAULT_PLAN_SETTINGS); dearer.plans.Plus.prices.monthly += 5;
  await sql.query("INSERT INTO commercial_settings(key,value) VALUES('plans',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [JSON.stringify(dearer)]);
  await assert.rejects(confirm(who, 'Plus', seen.agreed), refused);
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='plans'", [JSON.stringify(saved ?? DEFAULT_PLAN_SETTINGS)]);
  // Two tabs: the second preview was made before the first tab's payment, so it is shown again.
  const other = await look(who, 'Pro');
  await confirm(who, 'Plus', (await look(who, 'Plus')).agreed);
  await assert.rejects(confirm(who, 'Pro', other.agreed), refused);
  const fresh = await look(who, 'Pro');
  assert.equal(fresh.review.replaces.payment.plan, 'Plus');
  await confirm(who, 'Pro', fresh.agreed);
  assert.deepEqual((await invoices(who)).map((invoice) => invoice.status).sort(), ['awaiting_payment', 'void']);
});

test('a scheduled change closes the payment it replaces, and a closed payment is never opened again', async () => {
  const who = await member('Afia');
  await buy(who, 'Plus');
  const seen = await look(who, 'Pro');
  await confirm(who, 'Pro', seen.agreed);
  const cancel = await look(who, 'Free');
  assert.equal(cancel.review.replaces.payment.plan, 'Pro');
  await confirm(who, 'Free', cancel.agreed);
  assert.equal((await invoices(who)).at(-1).status, 'void');
  await assert.rejects(confirm(who, 'Pro', seen.agreed), refused);
  assert.equal(await planOf(who), 'Plus');
});

test('a period that ends between looking and confirming is worked out again', async () => {
  const who = await member('Nana');
  await buy(who, 'Plus');
  const due = new Date((await termRow(who)).paid_through).getTime();
  clock = due - 5 * 60_000;
  const seen = await look(who, 'Pro');
  clock = due + 60_000;
  await assert.rejects(confirm(who, 'Pro', seen.agreed), refused);
});

test('a failed payment service leaves the plan alone and the next look is a new confirmation', async () => {
  const who = await member('Mansa');
  const env = { MATLAO_BILLING_MODE: 'test', MATLAO_BILLING_PROVIDER: 'paystack', PAYSTACK_SECRET_KEY: 'sk_test_example', APP_ORIGIN: 'https://staging.example.test' };
  const down = new BillingService(database, { env, now, fetcher: (async () => new Response('down', { status: 503 })) as any });
  const seen: any = await down.quote(who, { plan: 'Plus', interval: 'monthly' });
  await assert.rejects(down.choose(who, { plan: 'Plus', interval: 'monthly', agreed: seen.agreed }, true), /Nothing was charged/);
  assert.equal(await planOf(who), 'Free');
  assert.equal((await invoices(who))[0].status, 'void');
  await assert.rejects(down.choose(who, { plan: 'Plus', interval: 'monthly', agreed: seen.agreed }, true), refused);
  assert.notEqual((await look(who, 'Plus')).agreed.id, seen.agreed.id);
});

test('a plan staff set is not stopped or stepped down by billing, and the page says so', async () => {
  const given = await member('Given', 'Ultra');
  for (const plan of ['Free', 'Pro']) {
    const seen = await look(given, plan);
    assert.equal(seen.action, 'none');
    assert.match(seen.message, /set by Matlao staff/);
  }
  // Staff gave more than the member pays for: stopping the paid term would not end it.
  const paying = await member('Paying');
  await buy(paying, 'Plus');
  await sql.query("UPDATE accounts SET plan='Max' WHERE id=$1", [paying.accountId]);
  assert.match((await look(paying, 'Free')).message, /set by Matlao staff/);
  assert.match((await look(paying, 'Plus')).message, /set by Matlao staff/);
  assert.equal((await look(paying, 'Ultra')).action, 'pay');
});

test('the pilot month shows the same review: free now, the price after, and one claim', async () => {
  const salon = await member('Salon', 'Free', 'organization');
  // A waiting plan payment would buy nothing once the free month has started, so it is settled first.
  const open = await confirm(salon, 'Plus', (await look(salon, 'Plus')).agreed);
  assert.match((await pilot.mine(salon) as any).reason, /payment waiting/);
  await assert.rejects(pilot.claim(salon), /payment waiting/);
  await billing.cancelInvoice(salon, open.invoice);
  for (const given of ['Max', 'Pro'] as const) await assert.rejects(pilot.claim(await member(`Given ${given}`, given, 'organization')), new RegExp(`already have ${given}`));
  const seen: any = await pilot.mine(salon);
  assert.equal(seen.canClaim, true);
  assert.equal(seen.review.payNow.amount, 0);
  assert.equal(seen.review.starts, 'now');
  assert.equal(seen.review.nextPayment.price.amount, price('Pro'));
  await assert.rejects(pilot.claim(salon, undefined, true), refused);
  const claimed: any = await pilot.claim(salon, { agreed: seen.agreed }, true);
  assert.equal(claimed.paidThrough, seen.review.nextPayment.at);
  assert.equal((await pilot.mine(salon) as any).review, undefined);
});

test('Data & Intelligence plans ask for the same confirmation', async () => {
  await sql.query("INSERT INTO commercial_settings(key,value) VALUES('intelligence',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [JSON.stringify({ ...DEFAULT_INTELLIGENCE_SETTINGS, checkoutEnabled: true })]);
  const who = await member('Analyst');
  const billTo = { name: 'Analyst', email: 'analyst@example.test' };
  const seen: any = await intelligence.quote(who, { plan: 'reports', months: 1 });
  assert.equal(seen.review.type, 'start');
  assert.equal(seen.review.nextPayment, null);
  await assert.rejects(intelligence.checkout(who, { plan: 'reports', months: 1, billTo }, true), refused);
  const first: any = await intelligence.checkout(who, { plan: 'reports', months: 1, billTo, agreed: seen.agreed }, true);
  const second: any = await intelligence.checkout(who, { plan: 'reports', months: 1, billTo, agreed: seen.agreed }, true);
  assert.equal(first.invoice, second.invoice);
  assert.equal(first.amount, seen.review.payNow.amount);
  await intelligence.simulatePayment(who, first.invoice);
  clock += 5 * DAY;
  const up: any = await intelligence.quote(who, { plan: 'pro', months: 1 });
  assert.equal(up.review.type, 'upgrade');
  assert.equal(up.effects.length, 1);
  assert.match(up.effects[0], /carries over and adds/);
});
