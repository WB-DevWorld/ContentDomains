import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHmac, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { billingProvider } from '../dist/billing/paystack.js';
import { medusaPlansConfig, medusaPlansProblem, medusaPlansStartupProblem, verifyMedusaSignature } from '../dist/billing/medusa-plans.js';

// M-150: plan payments through CETECH's Medusa, with a fake Medusa that follows its written
// contract (CETECH_Medusa docs/handover/MATLAO-PLAN-PAYMENTS.md, CM-032).
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const actor = (displayName: string, email: string | null = `${randomUUID()}@example.test`) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName, email });
const admin = actor('Billing admin');
const people = Object.fromEntries(['ama', 'kofi', 'esi', 'yaw', 'abena', 'kwame', 'adjoa', 'kojo', 'efua', 'akua', 'yaa', 'fiifi', 'araba', 'nana', 'adwoa', 'mansa', 'kobby'].map((name) => [name, actor(name)]));
const noEmail = actor('No Email', null);
const SECRET = 'plans-secret-'.padEnd(48, 'x');
const env = { MATLAO_BILLING_MODE: 'test', MATLAO_BILLING_PROVIDER: 'medusa', MATLAO_PLANS_MEDUSA_URL: 'https://medusa.example.test/', MATLAO_PLANS_SECRET: SECRET, APP_ORIGIN: 'https://staging.example.test' };

const payments = new Map<string, any>();
const calls: { path: string; body: any }[] = [];
let down = 0;
const broken = new Set<string>();
let says: unknown = 'test';
let pageHost = 'https://checkout.paystack.com';
const fetcher = async (url: string, init: any) => {
  const { origin, pathname } = new URL(url);
  assert.equal(origin, 'https://medusa.example.test');
  assert.equal(init.headers.Authorization, `Bearer ${SECRET}`);
  calls.push({ path: pathname, body: init.body ? JSON.parse(init.body) : null });
  if (down > 0) { down -= 1; return new Response('down', { status: 502 }); }
  if (pathname === '/matlao/plan-payments') {
    const body = JSON.parse(init.body);
    if (!payments.has(body.invoice_id)) {
      const n = payments.size + 1;
      payments.set(body.invoice_id, { invoice_id: body.invoice_id, status: 'awaiting_payment', plan: body.plan, interval: body.interval, kind: body.kind, amount_minor: body.amount_minor, currency: 'GHS',
        payment_url: `${pageHost}/ac${n}`, reference: `psref${1000 + n}`, order: null, captured_minor: 0, refunded_minor: 0, ...(says === undefined ? {} : { payment_mode: says }) });
    }
    return Response.json({ plan_payment: payments.get(body.invoice_id) });
  }
  const check = /^\/matlao\/plan-payments\/([^/]+)\/check$/.exec(pathname);
  if (check && broken.has(check[1])) return new Response('broken', { status: 500 });
  const found = check && payments.get(check[1]);
  return found ? Response.json({ plan_payment: found }) : Response.json({ type: 'not_found', message: 'No plan payment for this invoice.' }, { status: 404 });
};
let clock = Date.now();
const billing = new BillingService(database as any, { env, fetcher: fetcher as any, now: () => clock });

const set = (invoice: string, change: Record<string, unknown>) => Object.assign(payments.get(invoice), change);
const pay = (invoice: string, change: Record<string, unknown> = {}) => set(invoice, { status: 'paid', payment_url: null, order: { id: `order_${invoice}`, display_id: 42 }, captured_minor: payments.get(invoice).amount_minor, ...change });
async function message(invoice: string, topic = 'plan.paid', { secret = SECRET, at = clock, id = randomUUID() } = {}) {
  const body = JSON.stringify({ id, topic, occurred_at: new Date(at).toISOString(), invoice_id: invoice });
  const stamp = String(Math.floor(at / 1000));
  return billing.medusaWebhook(Buffer.from(body), { 'x-medusa-timestamp': stamp, 'x-medusa-signature': createHmac('sha256', secret).update(`${stamp}.${body}`).digest('base64') });
}
const planOf = async (who: any) => (await sql.query('SELECT plan FROM accounts WHERE id=$1', [who.accountId])).rows[0].plan;
const row = async (id: string) => (await sql.query('SELECT * FROM billing_invoices WHERE id=$1', [id])).rows[0];
const version = async (who: any) => (await sql.query('SELECT version FROM account_subscriptions WHERE account_id=$1', [who.accountId])).rows[0]?.version;
const age = (id: string, interval: string) => sql.query('UPDATE billing_invoices SET updated_at=now()-$2::interval,provider_checked_at=NULL WHERE id=$1', [id, interval]);

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0010_account_profiles.sql', '0015_moderation.sql', '0017_managed_accounts.sql', '0035_plans_billing.sql', '0043_write_limits.sql', '0050_offering_price_duration.sql', '0055_places_catalogue.sql', '0058_places_import.sql', '0064_member_names_staff_requests.sql', '0072_paystack_billing.sql', '0076_member_country.sql', '0079_invoice_shown_currency.sql', '0078_business_ladder.sql', '0118_medusa_plan_payments.sql', '0118_medusa_plan_payments.sql', '0133_home_visits_and_asks.sql', '0138_whatsapp_numbers.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const account of [admin, ...Object.values(people), noEmail]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, account.email]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
  const settings: any = await billing.adminView(admin);
  await billing.updateBilling(admin, { ...settings.billing, checkoutEnabled: true });
});

test('the settings: off unless chosen, no Paystack key needed, and wrong ones are named without their value', () => {
  assert.equal(billingProvider({}), 'woocommerce');
  assert.equal(billingProvider(env), 'medusa');
  assert.deepEqual(medusaPlansConfig(env), { baseUrl: 'https://medusa.example.test', secret: SECRET, mode: 'test' });
  assert.equal(medusaPlansStartupProblem({ MATLAO_BILLING_MODE: 'live' }), null);
  assert.equal(medusaPlansStartupProblem({ ...env, MATLAO_BILLING_MODE: 'off' }), null);
  for (const [change, expected] of [[{ MATLAO_PLANS_MEDUSA_URL: '' }, /URL is not set/], [{ MATLAO_PLANS_MEDUSA_URL: 'http://medusa.example.test' }, /https/], [{ MATLAO_PLANS_MEDUSA_URL: 'http://localhost:9000', NODE_ENV: 'production' }, /https/],
    [{ MATLAO_PLANS_SECRET: '' }, /SECRET is not set/], [{ MATLAO_PLANS_SECRET: 'short-one' }, /at least 32/]] as const) {
    assert.match(medusaPlansProblem({ ...env, ...change })!, expected);
    assert.match(medusaPlansStartupProblem({ ...env, ...change })!, /^Plan payments through Medusa refused/);
    assert.equal(medusaPlansProblem({ ...env, ...change })!.includes('short-one'), false);
  }
  const now = Date.now(); const stamp = String(Math.floor(now / 1000));
  const signed = createHmac('sha256', SECRET).update(`${stamp}.{}`).digest('base64');
  assert.equal(verifyMedusaSignature(Buffer.from('{}'), stamp, signed, SECRET, now), true);
  assert.equal(verifyMedusaSignature(Buffer.from('{ }'), stamp, signed, SECRET, now), false);
  assert.equal(verifyMedusaSignature(Buffer.from('{}'), stamp, signed, SECRET, now + 301_000), false);
  assert.equal(verifyMedusaSignature(Buffer.from('{}'), undefined, signed, SECRET, now), false);
  assert.equal(verifyMedusaSignature(Buffer.from('{}'), stamp, '', SECRET, now), false);
});

test('a purchase: exact amount to Medusa, nothing on the return alone, then one start however often it is told', async () => {
  const { ama } = people;
  const chosen: any = await billing.choose(ama, { plan: 'Plus', interval: 'monthly' });
  assert.match(chosen.paymentUrl, /^https:\/\/checkout\.paystack\.com\//);
  const sent = calls.at(-1)!.body;
  assert.deepEqual(Object.keys(sent).sort(), ['amount_minor', 'currency', 'email', 'interval', 'invoice_id', 'kind', 'name', 'plan']);
  assert.deepEqual([sent.invoice_id, sent.plan, sent.interval, sent.kind, sent.amount_minor, sent.currency, sent.email], [chosen.invoice, 'Plus', 'monthly', 'new', Math.round(chosen.amount * 100), 'GHS', ama.email]);
  const reference = payments.get(chosen.invoice).reference;
  assert.equal(await billing.medusaReturn(reference), 'awaiting_payment');
  assert.equal(billing.returnUrl('awaiting_payment'), 'https://staging.example.test/plans/?payment=pending');
  await assert.rejects(message(chosen.invoice, 'plan.paid', { secret: 'wrong'.repeat(10) }), /Signature/);
  await assert.rejects(billing.medusaWebhook(Buffer.from('{}'), {}), /Signature/);
  // A genuine message about a payment Medusa does not call paid changes nothing.
  const id = randomUUID();
  await message(chosen.invoice, 'plan.paid', { id });
  assert.equal(await planOf(ama), 'Free');
  pay(chosen.invoice);
  // The same message sent again is looked at again, because it was not settled.
  assert.deepEqual(await message(chosen.invoice, 'plan.paid', { id }), { received: true });
  assert.equal(await planOf(ama), 'Plus');
  assert.deepEqual(await message(chosen.invoice, 'plan.paid', { id }), { received: true, duplicate: true });
  await message(chosen.invoice);
  assert.equal(await billing.medusaReturn(reference), 'paid');
  assert.equal(await version(ama), 1);
  const invoice: any = await billing.invoice(ama, chosen.invoice);
  assert.deepEqual([invoice.status, invoice.paymentMethod, invoice.paymentUrl, invoice.confirming], ['paid', 'Paystack', null, false]);
  const view: any = await billing.adminView(admin);
  const listed = view.invoices.find((i: any) => i.id === chosen.invoice);
  assert.deepEqual([listed.provider, listed.medusaOrder, listed.paystackReference], ['medusa', 42, reference]);
  assert.deepEqual(view.server.medusa, { ready: true, problem: null, webhookPath: '/api/billing/medusa/webhook', returnPath: '/api/billing/medusa/return' });
  assert.equal(JSON.stringify(view).includes(SECRET), false);
  assert.equal(JSON.stringify(chosen).includes(SECRET), false);
  assert.equal(await billing.medusaReturn('not-a-matlao-ref'), 'unknown');
  assert.equal(await billing.medusaReturn('../../etc'), 'unknown');
  await message(randomUUID());
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM billing_events WHERE source='medusa' AND outcome='not_matlao'")).rows[0].n, 1);

  // An upgrade part-way costs the difference, and a renewal is a new payment.
  clock += 10 * 86_400_000;
  const upgrade: any = await billing.choose(ama, { plan: 'Max', interval: 'monthly' });
  assert.equal(calls.at(-1)!.body.kind, 'upgrade');
  assert.equal(calls.at(-1)!.body.amount_minor, Math.round(upgrade.amount * 100));
  assert.ok(upgrade.amount > 0 && upgrade.amount < 300);
  pay(upgrade.invoice);
  await message(upgrade.invoice);
  assert.equal(await planOf(ama), 'Max');
  clock += 20 * 86_400_000;
  const renewal: any = await billing.choose(ama, { plan: 'Max', interval: 'monthly' });
  assert.equal(calls.at(-1)!.body.kind, 'renewal');
  const before = (await sql.query('SELECT paid_through FROM account_subscriptions WHERE account_id=$1', [ama.accountId])).rows[0].paid_through;
  pay(renewal.invoice);
  await message(renewal.invoice);
  const after = (await sql.query('SELECT paid_through FROM account_subscriptions WHERE account_id=$1', [ama.accountId])).rows[0].paid_through;
  assert.ok(new Date(after) > new Date(before));
  clock = Date.now();
});

test('two confirmations at the same moment start the plan once', async () => {
  const { abena } = people;
  const chosen: any = await billing.choose(abena, { plan: 'Basic', interval: 'monthly' });
  pay(chosen.invoice);
  await Promise.all([message(chosen.invoice), message(chosen.invoice), billing.medusaReturn(payments.get(chosen.invoice).reference), billing.invoice(abena, chosen.invoice)]);
  assert.equal(await planOf(abena), 'Basic');
  assert.equal(await version(abena), 1);
});

test('paid but not finished: no plan yet, no second payment, and Medusa is asked to tell us again', async () => {
  const { kofi } = people;
  const chosen: any = await billing.choose(kofi, { plan: 'Pro', interval: 'monthly' });
  set(chosen.invoice, { status: 'confirming', payment_url: null });
  await assert.rejects(message(chosen.invoice), /retry/);
  const invoice: any = await billing.invoice(kofi, chosen.invoice);
  assert.deepEqual([invoice.status, invoice.paymentUrl, invoice.confirming], ['awaiting_payment', null, true]);
  assert.equal(billing.returnUrl(await billing.medusaReturn(payments.get(chosen.invoice).reference)), 'https://staging.example.test/plans/?payment=confirming');
  await assert.rejects(billing.choose(kofi, { plan: 'Plus', interval: 'monthly' }), /Do not pay again/);
  await assert.rejects(billing.cancelInvoice(kofi, chosen.invoice), /Do not pay again/);
  await assert.rejects(billing.choose(kofi, { plan: 'Free' }), /Do not pay again/);
  // Even two weeks later the worker never closes an invoice whose money has arrived.
  await sql.query("UPDATE billing_invoices SET created_at=now()-interval '20 days',updated_at=now()-interval '10 minutes' WHERE id=$1", [chosen.invoice]);
  await billing.runCycle();
  assert.equal((await row(chosen.invoice)).status, 'awaiting_payment');
  assert.equal(await planOf(kofi), 'Free');
  pay(chosen.invoice);
  await age(chosen.invoice, '10 minutes');
  assert.equal((await billing.runCycle() as any).reconciled, 1);
  assert.equal(await planOf(kofi), 'Pro');
});

test('paid on an old page, then another choice: the first payment counts and nothing new is charged', async () => {
  const { esi } = people;
  const chosen: any = await billing.choose(esi, { plan: 'Basic', interval: 'monthly' });
  pay(chosen.invoice);
  const asked = calls.filter((c) => c.path === '/matlao/plan-payments').length;
  await assert.rejects(billing.choose(esi, { plan: 'Plus', interval: 'monthly' }), /earlier payment has arrived, so Basic is active/);
  assert.equal(calls.filter((c) => c.path === '/matlao/plan-payments').length, asked);
  assert.equal(await planOf(esi), 'Basic');
});

test('a wrong amount or currency never starts a plan', async () => {
  const { yaw } = people;
  for (const change of [{ captured_minor: 100 }, { amount_minor: 100, captured_minor: 100 }, { currency: 'NGN' }]) {
    const chosen: any = await billing.choose(yaw, { plan: 'Basic', interval: 'monthly' });
    pay(chosen.invoice, change);
    await message(chosen.invoice);
    assert.match((await row(chosen.invoice)).note, /does not match/);
    assert.equal(await billing.medusaReturn(payments.get(chosen.invoice).reference), 'needs_review');
    await billing.resolveInvoice(admin, chosen.invoice, { note: 'Refunded in Medusa.' });
    // Once a person has dealt with it, a repeat does not bring it back, and nobody is told the plan is active.
    await message(chosen.invoice);
    assert.equal((await row(chosen.invoice)).status, 'void');
    assert.equal(billing.returnUrl(await billing.medusaReturn(payments.get(chosen.invoice).reference)).endsWith('payment=paid'), false);
  }
  const refused: any = await billing.choose(yaw, { plan: 'Basic', interval: 'monthly' });
  set(refused.invoice, { status: 'refused', payment_url: null });
  await billing.medusaReturn(payments.get(refused.invoice).reference);
  assert.deepEqual([(await row(refused.invoice)).status, await planOf(yaw)], ['needs_review', 'Free']);
});

test('refunds and cancellations go to staff; the plan is not changed behind their back', async () => {
  const { kwame } = people;
  const chosen: any = await billing.choose(kwame, { plan: 'Plus', interval: 'monthly' });
  pay(chosen.invoice);
  await message(chosen.invoice);
  set(chosen.invoice, { status: 'partially_refunded', refunded_minor: 1000 });
  await message(chosen.invoice, 'plan.refunded');
  assert.match((await row(chosen.invoice)).note, /Partly refunded in Medusa \(GHS 10\.00\)/);
  assert.equal((await row(chosen.invoice)).status, 'needs_review');
  assert.equal(await planOf(kwame), 'Plus');
  // A refund whose message is lost is still found by the worker.
  const { adjoa } = people;
  const second: any = await billing.choose(adjoa, { plan: 'Plus', interval: 'monthly' });
  pay(second.invoice);
  await message(second.invoice);
  set(second.invoice, { status: 'refunded', refunded_minor: payments.get(second.invoice).amount_minor });
  await age(second.invoice, '20 minutes');
  await billing.runCycle();
  assert.match((await row(second.invoice)).note, /Refunded in Medusa/);
});

test('a replaced payment that is paid late reaches staff, even when Medusa’s message is lost', async () => {
  const { kojo } = people;
  const old: any = await billing.choose(kojo, { plan: 'Basic', interval: 'monthly' });
  const newer: any = await billing.choose(kojo, { plan: 'Plus', interval: 'monthly' });
  assert.equal((await row(old.invoice)).status, 'void');
  pay(old.invoice);
  await age(old.invoice, '20 minutes');
  await billing.runCycle();
  assert.match((await row(old.invoice)).note, /Paid after it was replaced/);
  assert.equal(await planOf(kojo), 'Free');
  pay(newer.invoice);
  await message(newer.invoice);
  assert.equal(await planOf(kojo), 'Plus');
  // Checked at most every six hours.
  const before = calls.length;
  await age(newer.invoice, '20 minutes');
  await billing.runCycle();
  await billing.runCycle();
  assert.equal(calls.slice(before).filter((c) => c.path.includes(newer.invoice)).length, 1);
});

test('Medusa down: one retry, then a plain answer and nothing left open; messages are sent again', async () => {
  const { efua } = people;
  down = 1;
  const chosen: any = await billing.choose(efua, { plan: 'Basic', interval: 'monthly' });
  assert.ok(chosen.paymentUrl);
  pay(chosen.invoice);
  down = 1;
  await assert.rejects(message(chosen.invoice), /retry/);
  assert.equal(await planOf(efua), 'Free');
  await message(chosen.invoice);
  assert.equal(await planOf(efua), 'Basic');
  down = 2;
  await assert.rejects(billing.choose(efua, { plan: 'Plus', interval: 'monthly' }), /Nothing was charged/);
  // A payment page that is not Paystack's is never shown.
  pageHost = 'https://checkout.paystack.com.evil.example';
  await assert.rejects(billing.choose(efua, { plan: 'Plus', interval: 'monthly' }), /Nothing was charged/);
  pageHost = 'https://checkout.paystack.com';
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM billing_invoices WHERE account_id=$1 AND status IN ('open','awaiting_payment')", [efua.accountId])).rows[0].n, 0);
  await assert.rejects(billing.choose(noEmail, { plan: 'Basic', interval: 'monthly' }), /email address/);
});

test('switched off, checkout is closed, but payments already started still finish', async () => {
  const who = people.yaw;
  await billing.resolveInvoice(admin, (await sql.query("SELECT id FROM billing_invoices WHERE account_id=$1 AND status='needs_review'", [who.accountId])).rows[0].id, { note: 'Refunded.' });
  const chosen: any = await billing.choose(who, { plan: 'Basic', interval: 'monthly' });
  const unset = new BillingService(database as any, { env: { ...env, MATLAO_PLANS_SECRET: '' }, fetcher: fetcher as any, now: () => clock });
  await assert.rejects(unset.choose(who, { plan: 'Plus', interval: 'monthly' }), /cannot check your earlier payment/);
  await assert.rejects(unset.choose(people.ama, { plan: 'Ultra', interval: 'monthly' }), /not connected/);
  const woo = new BillingService(database as any, { env: { ...env, MATLAO_BILLING_PROVIDER: '' }, fetcher: fetcher as any, now: () => clock });
  assert.equal(((await woo.catalog()) as any).checkout.available, false);
  pay(chosen.invoice);
  await age(chosen.invoice, '10 minutes');
  await woo.runCycle();
  assert.equal(await planOf(who), 'Basic');
});

const DAY_OLD = "UPDATE billing_invoices SET provider_unsettled_since=now()-interval '25 hours',updated_at=now()-interval '10 minutes' WHERE id=$1";

test('Medusa down while a payment waits: nothing is replaced or cancelled, by card or wallet', async () => {
  const { akua } = people;
  const chosen: any = await billing.choose(akua, { plan: 'Basic', interval: 'monthly' });
  const attempts = [
    () => billing.choose(akua, { plan: 'Plus', interval: 'monthly' }),
    () => billing.choose(akua, { plan: 'Plus', interval: 'monthly', payWith: 'wallet' }),
    () => billing.cancelInvoice(akua, chosen.invoice),
  ];
  broken.add(chosen.invoice);
  await sql.query("INSERT INTO commercial_settings(key,value) VALUES('wallet',$1::jsonb) ON CONFLICT(key) DO NOTHING", [JSON.stringify({ enabled: true, payPlans: true })]);
  for (const attempt of attempts) await assert.rejects(attempt(), /cannot check your earlier payment/);
  // Once the money is known to have arrived, an outage does not make Matlao forget it.
  broken.delete(chosen.invoice);
  set(chosen.invoice, { status: 'confirming', payment_url: null });
  await billing.invoice(akua, chosen.invoice);
  broken.add(chosen.invoice);
  for (const attempt of attempts) await assert.rejects(attempt(), /Do not pay again/);
  assert.equal((await row(chosen.invoice)).status, 'awaiting_payment');
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM billing_invoices WHERE account_id=$1', [akua.accountId])).rows[0].n, 1);
  // The money arriving between the check and the change is caught by the change itself.
  const guarded = billing as any;
  const settle = guarded.settleMedusaFirst;
  guarded.settleMedusaFirst = async () => undefined;
  try {
    await assert.rejects(attempts[0](), /Do not pay again/);
    await assert.rejects(attempts[2](), /can no longer be cancelled/);
  } finally { guarded.settleMedusaFirst = settle; }
  broken.delete(chosen.invoice);
  pay(chosen.invoice);
  await message(chosen.invoice);
  assert.equal(await planOf(akua), 'Basic');
});

test('no final answer for a day goes to staff, and the member can choose again', async () => {
  const { yaa } = people;
  const chosen: any = await billing.choose(yaa, { plan: 'Basic', interval: 'monthly' });
  broken.add(chosen.invoice);
  await age(chosen.invoice, '10 minutes');
  await billing.runCycle();
  assert.equal((await row(chosen.invoice)).status, 'awaiting_payment');
  await sql.query(DAY_OLD, [chosen.invoice]);
  await billing.runCycle();
  assert.deepEqual([(await row(chosen.invoice)).status, (await row(chosen.invoice)).paid_at], ['needs_review', null]);
  assert.match((await row(chosen.invoice)).note, /not been able to say/);
  // Staff find no payment and close it; if the old page is then paid, it comes back to them, once.
  await billing.resolveInvoice(admin, chosen.invoice, { note: 'Not paid in Paystack.' });
  broken.delete(chosen.invoice);
  pay(chosen.invoice);
  await age(chosen.invoice, '20 minutes');
  await billing.runCycle();
  assert.equal((await row(chosen.invoice)).note, 'Paid after staff closed it. Check what was done before crediting or refunding it. Staff wrote: Not paid in Paystack.');
  await billing.resolveInvoice(admin, chosen.invoice, { note: 'Refunded in Medusa.' });
  await message(chosen.invoice);
  assert.deepEqual([(await row(chosen.invoice)).status, await planOf(yaa)], ['void', 'Free']);
  const next: any = await billing.choose(yaa, { plan: 'Plus', interval: 'monthly' });
  set(next.invoice, { status: 'confirming', payment_url: null });
  await age(next.invoice, '10 minutes');
  await billing.runCycle();
  await sql.query(DAY_OLD, [next.invoice]);
  await billing.runCycle();
  assert.match((await row(next.invoice)).note, /Paystack has the money/);
  assert.ok((await row(next.invoice)).paid_at);
  // An answer in between starts the day again.
  const { fiifi } = people;
  const third: any = await billing.choose(fiifi, { plan: 'Basic', interval: 'monthly' });
  await sql.query(DAY_OLD, [third.invoice]);
  await billing.runCycle();
  assert.deepEqual([(await row(third.invoice)).status, (await row(third.invoice)).provider_unsettled_since], ['awaiting_payment', null]);
});

test('one closed payment Medusa cannot answer for does not hold up the others', async () => {
  const { araba } = people;
  const old: any = await billing.choose(araba, { plan: 'Basic', interval: 'monthly' });
  const late: any = await billing.choose(araba, { plan: 'Plus', interval: 'monthly' });
  await billing.cancelInvoice(araba, late.invoice);
  broken.add(old.invoice);
  pay(late.invoice);
  await sql.query("UPDATE billing_invoices SET provider_checked_at=now() WHERE id<>ALL($1::uuid[])", [[old.invoice, late.invoice]]);
  await age(old.invoice, '20 minutes');
  await age(late.invoice, '20 minutes');
  await billing.runCycle();
  assert.equal((await row(late.invoice)).status, 'needs_review');
  assert.ok((await row(old.invoice)).provider_checked_at);
});

test('test money never starts a real plan, and real money never starts one in test mode', async () => {
  const { nana } = people;
  const live = new BillingService(database as any, { env: { ...env, MATLAO_BILLING_MODE: 'live' }, fetcher: fetcher as any, now: () => clock });
  const open = async () => (await sql.query("SELECT count(*)::int AS n FROM billing_invoices WHERE account_id=$1 AND status IN ('open','awaiting_payment')", [nana.accountId])).rows[0].n;
  try {
    // Live: only a payment Medusa calls live gets a payment page. Test, unknown and an older Medusa do not.
    for (const answer of ['test', null, 'something else', undefined]) {
      says = answer;
      await assert.rejects(live.choose(nana, { plan: 'Basic', interval: 'monthly' }), /Nothing was charged/);
      assert.equal(await open(), 0);
    }
    // Test: a live page is refused too.
    says = 'live';
    await assert.rejects(billing.choose(nana, { plan: 'Basic', interval: 'monthly' }), /Nothing was charged/);
    // The page said live, but the payment read back does not: staff, and no plan.
    for (const [answer, note] of [['test', /^This was a test payment.*This payment started no plan\.$/], [null, /cannot say whether this was real money/], [undefined, /cannot say whether this was real money/]] as const) {
      says = 'live';
      const chosen: any = await live.choose(nana, { plan: 'Basic', interval: 'monthly' });
      pay(chosen.invoice, { payment_mode: answer });
      await live.medusaReturn(payments.get(chosen.invoice).reference);
      assert.equal((await row(chosen.invoice)).status, 'needs_review');
      assert.match((await row(chosen.invoice)).note, note);
      assert.equal(await planOf(nana), 'Free');
      await live.resolveInvoice(admin, chosen.invoice, { note: 'Checked.' });
    }
    const real: any = await live.choose(nana, { plan: 'Basic', interval: 'monthly' });
    pay(real.invoice);
    await live.medusaReturn(payments.get(real.invoice).reference);
    assert.equal(await planOf(nana), 'Basic');
    // Real money paid while Matlao is in test mode goes to staff as well.
    const { adwoa } = people;
    says = 'test';
    const odd: any = await billing.choose(adwoa, { plan: 'Basic', interval: 'monthly' });
    pay(odd.invoice, { payment_mode: 'live' });
    await message(odd.invoice);
    assert.match((await row(odd.invoice)).note, /real money, but Matlao is in test mode/);
    assert.equal(await planOf(adwoa), 'Free');
  } finally { says = 'test'; }
});

test('an older Medusa that does not say the mode still works in test mode, and a started plan is only questioned on a clear answer', async () => {
  const { mansa } = people;
  says = undefined;
  let chosen: any;
  try { chosen = await billing.choose(mansa, { plan: 'Basic', interval: 'monthly' }); } finally { says = 'test'; }
  pay(chosen.invoice);
  await message(chosen.invoice);
  assert.equal(await planOf(mansa), 'Basic');
  const live = new BillingService(database as any, { env: { ...env, MATLAO_BILLING_MODE: 'live' }, fetcher: fetcher as any, now: () => clock });
  for (const answer of [undefined, null]) {
    set(chosen.invoice, { payment_mode: answer });
    await live.reconcileInvoice(await row(chosen.invoice));
    assert.equal((await row(chosen.invoice)).status, 'paid');
  }
  // Real plans are left alone when a server is put in test mode by mistake.
  set(chosen.invoice, { payment_mode: 'live' });
  await billing.reconcileInvoice(await row(chosen.invoice));
  assert.equal((await row(chosen.invoice)).status, 'paid');
  // A plan started with test money before the switch to live comes to staff; the plan itself is left alone.
  set(chosen.invoice, { payment_mode: 'test' });
  await live.reconcileInvoice(await row(chosen.invoice));
  assert.match((await row(chosen.invoice)).note, /test payment.*already started/);
  assert.equal(await planOf(mansa), 'Basic');
  // What staff wrote stays in view when a payment they closed as unpaid turns out to be doubtful.
  const { kobby } = people;
  const closed: any = await billing.choose(kobby, { plan: 'Basic', interval: 'monthly' });
  broken.add(closed.invoice);
  await billing.reconcileInvoice(await row(closed.invoice));
  await sql.query(DAY_OLD, [closed.invoice]);
  await billing.runCycle();
  await billing.resolveInvoice(admin, closed.invoice, { note: 'Plan given by hand.' });
  broken.delete(closed.invoice);
  pay(closed.invoice, { payment_mode: null });
  await billing.reconcileInvoice(await row(closed.invoice));
  assert.match((await row(closed.invoice)).note, /cannot say whether.*started no plan\. Staff closed it before and wrote: Plan given by hand\.$/);
});
