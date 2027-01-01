import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHmac, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { DEFAULT_SALES_COUNTRIES } from '../dist/billing/sales-countries.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { DEFAULT_PLAN_SETTINGS, parseBillingSettings, parsePlanSettings } from '../dist/billing/plan-settings.js';
import { changeOutcome, dueAt, effectivePlan } from '../dist/billing/terms.js';
import { billingMode } from '../dist/billing/woocommerce.js';

// M-052: plans, prices and WooCommerce billing, including manual MoMo via WooCommerce.
const DAY = 86_400_000;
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
const admin = actor('Billing admin');
const ama = actor('Ama Mensah');
const kofi = actor('Kofi Owusu');
const editor = { ...actor('Editor'), accountId: ama.accountId };
const curated = actor('Curated account');
const SECRET = 'webhook-secret';
const env = { MATLAO_BILLING_MODE: 'test', WOOCOMMERCE_URL: 'https://staging-headless.example.test', WOOCOMMERCE_CONSUMER_KEY: 'ck_x', WOOCOMMERCE_CONSUMER_SECRET: 'cs_x', WOOCOMMERCE_WEBHOOK_SECRET: SECRET, APP_ORIGIN: 'https://staging.example.test' };

// A small in-memory WooCommerce.
const orders = new Map<number, any>();
let nextOrder = 100;
let wooDown = false;
const fetcher = async (url: string, init: any) => {
  if (wooDown) return new Response('down', { status: 503 });
  assert.match(init.headers.Authorization, /^Basic /);
  const path = new URL(url).pathname.replace('/wp-json/wc/v3', '');
  if (init.method === 'POST' && path === '/orders') {
    const body = JSON.parse(init.body);
    const order = { id: nextOrder++, status: 'pending', currency: body.currency, total: body.fee_lines[0].total, order_key: 'wc_order_' + nextOrder, meta_data: body.meta_data, payment_method: '', payment_method_title: '' };
    orders.set(order.id, order);
    return Response.json(order, { status: 201 });
  }
  const match = /^\/orders\/(\d+)$/.exec(path);
  if (match && orders.has(Number(match[1]))) {
    const order = orders.get(Number(match[1]));
    if (init.method === 'PUT') Object.assign(order, JSON.parse(init.body));
    return Response.json(order);
  }
  return new Response('missing', { status: 404 });
};
let clock = Date.UTC(2027, 0, 15, 10);
const billing = new BillingService(database as any, { env, fetcher: fetcher as any, now: () => clock });
const closed = new BillingService(database as any, { env: { APP_ORIGIN: 'https://staging.example.test' }, now: () => clock });

function sign(body: string, secret = SECRET) { return createHmac('sha256', secret).update(body).digest('base64'); }
async function deliver(orderId: number, delivery = randomUUID(), secret = SECRET) {
  const body = JSON.stringify({ id: orderId, status: orders.get(orderId)?.status });
  return billing.webhook(Buffer.from(body), { 'x-wc-webhook-signature': sign(body, secret), 'x-wc-webhook-delivery-id': delivery, 'x-wc-webhook-topic': 'order.updated' });
}
async function plan(account: { accountId: string }) {
  return (await sql.query('SELECT plan FROM accounts WHERE id=$1', [account.accountId])).rows[0].plan;
}

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0010_account_profiles.sql', '0015_moderation.sql', '0016_article_keywords.sql', '0182_transcript_versions.sql', '0018_live_first_articles.sql', '0017_managed_accounts.sql', '0035_plans_billing.sql', '0072_paystack_billing.sql', '0043_write_limits.sql', '0050_offering_price_duration.sql', '0055_places_catalogue.sql', '0058_places_import.sql', '0064_member_names_staff_requests.sql', '0076_member_country.sql', '0079_invoice_shown_currency.sql', '0078_business_ladder.sql', '0133_home_visits_and_asks.sql', '0138_whatsapp_numbers.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  // Checkout write limits (M-065) are tested in write-limits.test.ts.
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const [index, account] of [admin, ama, kofi, curated].entries()) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, `person${index}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [editor.identityId, 'https://users.example.test', editor.identityId, ama.accountId, 'Editor']);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'editor')", [editor.identityId, ama.accountId]);
  await sql.query('UPDATE accounts SET managed=true WHERE id=$1', [curated.accountId]);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
});

test('renewal dates keep the anniversary, including short months', () => {
  const term = { anchor: Date.UTC(2027, 0, 31), anniversaryDay: 31, interval: 'monthly' as const };
  assert.equal(new Date(dueAt(term, 1)).toISOString().slice(0, 10), '2027-02-28');
  assert.equal(new Date(dueAt(term, 2)).toISOString().slice(0, 10), '2027-03-31');
  assert.equal(new Date(dueAt({ ...term, interval: 'annual' }, 1)).toISOString().slice(0, 10), '2028-01-31');
});

test('upgrades are prorated, downgrades wait, and a late return pays only the rest of the period', () => {
  const now = Date.UTC(2027, 0, 15);
  const fresh = changeOutcome(null, 'Max', 'monthly', now, DEFAULT_PLAN_SETTINGS);
  assert.equal(fresh.action, 'pay');
  assert.equal(fresh.action === 'pay' && fresh.quote.amount, 300);
  const term = { plan: 'Plus' as const, interval: 'monthly' as const, anchor: Date.UTC(2027, 0, 1), anniversaryDay: 1, paidPeriods: 1, scheduledPlan: null, scheduledInterval: null };
  const upgrade = changeOutcome(term, 'Pro', 'monthly', Date.UTC(2027, 0, 16, 12), DEFAULT_PLAN_SETTINGS);
  assert.equal(upgrade.action === 'pay' && upgrade.quote.kind, 'upgrade');
  assert.equal(upgrade.action === 'pay' && upgrade.quote.amount, 35); // (150-80) x half the month
  assert.equal(changeOutcome(term, 'Basic', 'monthly', now, DEFAULT_PLAN_SETTINGS).action, 'schedule');
  assert.equal(changeOutcome(term, 'Ultra', 'annual', now, DEFAULT_PLAN_SETTINGS).action, 'schedule');
  // Paid late on 4 February: renews the period that was due, anchor unchanged.
  const late = changeOutcome(term, 'Plus', 'monthly', Date.UTC(2027, 1, 4), DEFAULT_PLAN_SETTINGS);
  assert.equal(late.action === 'pay' && late.quote.kind, 'renewal');
  assert.equal(late.action === 'pay' && new Date(late.quote.periodEnd).toISOString().slice(0, 10), '2027-03-01');
  // Back on 16 March after missing February: prorated reactivation to 1 April, no arrears.
  const back = changeOutcome(term, 'Plus', 'monthly', Date.UTC(2027, 2, 16, 12), DEFAULT_PLAN_SETTINGS);
  assert.equal(back.action === 'pay' && back.quote.kind, 'reactivation');
  assert.ok(back.action === 'pay' && back.quote.amount < 80 && back.quote.amount > 35);
  assert.equal(effectivePlan(term, Date.UTC(2027, 1, 5), 7), 'Plus');
  assert.equal(effectivePlan(term, Date.UTC(2027, 1, 9), 7), 'Free');
});

test('admins edit prices and rules within safe limits', async () => {
  const draft = structuredClone(DEFAULT_PLAN_SETTINGS);
  draft.plans.Max.prices.monthly = 320;
  const next = parsePlanSettings(draft, DEFAULT_PLAN_SETTINGS);
  assert.equal(next.termsVersion, 2);
  assert.equal(parsePlanSettings(DEFAULT_PLAN_SETTINGS, DEFAULT_PLAN_SETTINGS).termsVersion, 1);
  // 19.99 * 100 is 1998.9999999999998, and was refused as having more than two decimals.
  const cents = structuredClone(DEFAULT_PLAN_SETTINGS); cents.plans.Basic.prices.monthly = 19.99;
  assert.equal(parsePlanSettings(cents, DEFAULT_PLAN_SETTINGS).plans.Basic.prices.monthly, 19.99);
  cents.plans.Basic.prices.monthly = 19.995;
  assert.throws(() => parsePlanSettings(cents, DEFAULT_PLAN_SETTINGS), /two decimals/);
  const bad = structuredClone(DEFAULT_PLAN_SETTINGS); bad.plans.Free.prices.monthly = 5;
  assert.throws(() => parsePlanSettings(bad, DEFAULT_PLAN_SETTINGS), /Free must cost GHS 0/);
  const order = structuredClone(DEFAULT_PLAN_SETTINGS); order.plans.Pro.prices.annual = 100;
  assert.throws(() => parsePlanSettings(order, DEFAULT_PLAN_SETTINGS), /must cost more/);
  assert.throws(() => parseBillingSettings({ reminderDays: [-7], graceDays: 7, cleanupDays: 5, intervals: { monthly: true, quarterly: true, annual: true }, checkoutEnabled: true }), /after the grace/);
  await assert.rejects(billing.updatePlans(ama, draft), /admin role/);
  await billing.updatePlans(admin, draft);
  assert.equal(((await billing.catalog()) as any).plans.find((p: any) => p.plan === 'Max').prices.monthly, 320);
  // M-095: what each plan unlocks comes from the enforcing rules and settings.
  const features = Object.fromEntries(((await billing.catalog()) as any).features.map((f: any) => [f.key, f.from]));
  assert.deepEqual(features, { privatePosts: 'Basic', chosenPeople: 'Plus', privateLink: 'Pro', privateNarration: 'Pro', shortNarration: 'Ultra', attachOthers: 'Plus', attachSameArea: 'Max', controlAttachments: 'Pro', offeringVideo: 'Pro', profileLinks: 'Max', bookingHours: 'Plus', bookingCapacity: 'Pro', bookingWhatsapp: 'Max', featured: 'Max', insights: 'Basic', insightsTrends: 'Plus', insightsAudience: 'Pro', insightsHistory: 'Ultra' });
  draft.plans.Max.prices.monthly = 300;
  await billing.updatePlans(admin, draft);
  const audit = await sql.query("SELECT count(*)::int AS n FROM audit_events WHERE action='admin.plans_changed'");
  assert.equal(audit.rows[0].n, 2);
});

test('business ladder settings (M-131): Promote credit and seat price are admin-set and shown on the plans page', async () => {
  let catalog: any = await billing.catalog();
  assert.deepEqual([catalog.business.promoteCreditMinor, catalog.business.extraSeatMinor, catalog.business.seatsCharged], [{ Pro: 3000, Max: 10000, Ultra: 25000 }, 2000, false]);
  assert.equal(catalog.plans.find((p: any) => p.plan === 'Free').allowances.activeServices, 3);
  await assert.rejects(billing.updateBusiness(ama, { promoteCreditMinor: { Pro: 1, Max: 2, Ultra: 3 }, extraSeatMinor: 0 }), /admin role/);
  await assert.rejects(billing.updateBusiness(admin, { promoteCreditMinor: { Pro: -1, Max: 2, Ultra: 3 }, extraSeatMinor: 0 }), /Pro Promote credit/);
  await billing.updateBusiness(admin, { promoteCreditMinor: { Pro: 5000, Max: 10000, Ultra: 25000 }, extraSeatMinor: 2500 });
  catalog = await billing.catalog();
  assert.deepEqual([catalog.business.promoteCreditMinor.Pro, catalog.business.extraSeatMinor], [5000, 2500]);
  assert.equal((await sql.query("SELECT 1 FROM audit_events WHERE action='admin.business_changed'")).rows.length, 1);
  await billing.updateBusiness(admin, { reset: true });
  assert.equal(((await billing.catalog()) as any).business.promoteCreditMinor.Pro, 3000);
});

test('checkout stays closed until the server, WooCommerce and the admin switch all allow it', async () => {
  await assert.rejects(closed.choose(ama, { plan: 'Max', interval: 'monthly' }), /not switched on/);
  await assert.rejects(billing.choose(ama, { plan: 'Max', interval: 'monthly' }), /paused by an admin/);
  const settings: any = await billing.adminView(admin);
  await billing.updateBilling(admin, { ...settings.billing, checkoutEnabled: true });
  assert.equal(((await billing.catalog()) as any).checkout.available, true);
  await assert.rejects(billing.choose(editor, { plan: 'Max', interval: 'monthly' }), /Only the account owner/);
  await assert.rejects(billing.choose(curated, { plan: 'Max', interval: 'monthly' }), /Curated accounts/);
});

test('a paid WooCommerce order activates the plan once; forged, duplicate and unpaid deliveries change nothing', async () => {
  const chosen: any = await billing.choose(ama, { plan: 'Max', interval: 'monthly' });
  assert.equal(chosen.action, 'pay');
  assert.equal(chosen.amount, 300);
  assert.match(chosen.paymentUrl, /^https:\/\/staging-headless\.example\.test\/checkout\/order-pay\/\d+\/\?pay_for_order=true&key=/);
  const orderId = [...orders.keys()].at(-1)!;
  await assert.rejects(deliver(orderId, randomUUID(), 'wrong-secret'), /Signature/);
  // Manual MoMo: the order waits on-hold until staff confirm the transfer in WooCommerce.
  orders.get(orderId).status = 'on-hold';
  await deliver(orderId);
  assert.equal(await plan(ama), 'Free');
  orders.get(orderId).status = 'processing';
  orders.get(orderId).payment_method_title = 'Mobile Money (manual)';
  const delivery = randomUUID();
  await deliver(orderId, delivery);
  assert.equal(await plan(ama), 'Max');
  assert.deepEqual(await deliver(orderId, delivery), { received: true, duplicate: true });
  await deliver(orderId);
  const sub = (await sql.query('SELECT * FROM account_subscriptions WHERE account_id=$1', [ama.accountId])).rows[0];
  assert.equal(sub.version, 1);
  assert.equal(new Date(sub.paid_through).toISOString().slice(0, 10), '2027-02-15');
  const invoice: any = await billing.invoice(ama, chosen.invoice);
  assert.equal(invoice.status, 'paid');
  assert.equal(invoice.paymentMethod, 'Mobile Money (manual)');
  const mine: any = await billing.mine(ama);
  assert.equal(mine.term.plan, 'Max');
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM notifications WHERE account_id=$1 AND kind='billing'", [ama.accountId])).rows[0].n, 1);
  // WooCommerce's unsigned ping when a webhook is saved.
  assert.deepEqual(await billing.webhook(Buffer.from('webhook_id=12'), {}), { received: true });
});

test('a wrong amount or money for a replaced invoice is held for staff instead of applied', async () => {
  const first: any = await billing.choose(kofi, { plan: 'Basic', interval: 'monthly' });
  const firstOrder = [...orders.keys()].at(-1)!;
  const second: any = await billing.choose(kofi, { plan: 'Plus', interval: 'monthly' });
  const secondOrder = [...orders.keys()].at(-1)!;
  assert.equal(orders.get(firstOrder).status, 'cancelled');
  orders.get(firstOrder).status = 'completed';
  await deliver(firstOrder);
  assert.equal(await plan(kofi), 'Free');
  assert.equal((await sql.query('SELECT status FROM billing_invoices WHERE id=$1', [first.invoice])).rows[0].status, 'needs_review');
  orders.get(secondOrder).status = 'processing';
  orders.get(secondOrder).total = '8.00';
  await deliver(secondOrder);
  assert.equal(await plan(kofi), 'Free');
  assert.equal((await sql.query('SELECT status FROM billing_invoices WHERE id=$1', [second.invoice])).rows[0].status, 'needs_review');
  await assert.rejects(billing.resolveInvoice(admin, second.invoice, {}), /Say what was done/);
  await billing.resolveInvoice(admin, second.invoice, { note: 'Refunded in WooCommerce' });
  assert.equal((await sql.query('SELECT status FROM billing_invoices WHERE id=$1', [second.invoice])).rows[0].status, 'void');
});

test('when WooCommerce is down nothing is charged and the invoice closes', async () => {
  wooDown = true;
  await assert.rejects(billing.choose(kofi, { plan: 'Plus', interval: 'monthly' }), /did not answer/);
  wooDown = false;
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM billing_invoices WHERE account_id=$1 AND status IN ('open','awaiting_payment')", [kofi.accountId])).rows[0].n, 0);
});

test('reminders, seven days of grace, then Free; paying late keeps the anniversary', async () => {
  clock = Date.UTC(2027, 1, 8, 12); // 7 days before 15 February
  let run: any = await billing.runCycle();
  assert.equal(run.reminders, 1);
  assert.equal((await billing.runCycle() as any).reminders, 0);
  clock = Date.UTC(2027, 1, 15, 12);
  run = await billing.runCycle();
  assert.equal(run.grace, 1);
  assert.equal(await plan(ama), 'Max');
  clock = Date.UTC(2027, 1, 22, 12);
  run = await billing.runCycle();
  assert.equal(run.lapsed, 1);
  assert.equal(await plan(ama), 'Free');
  const keys = (await sql.query("SELECT event_key FROM notifications WHERE account_id=$1 AND event_key LIKE 'billing:reminder:%' ORDER BY created_at", [ama.accountId])).rows.map((r: any) => r.event_key.split(':').at(-1));
  assert.deepEqual(keys, ['-7', '0']);
  // Paying on 24 February restores the period that was due, through 15 March.
  const quote: any = await billing.quote(ama, { plan: 'Max', interval: 'monthly' });
  assert.equal(quote.kind, 'renewal');
  assert.equal(quote.amount, 300);
  const chosen: any = await billing.choose(ama, { plan: 'Max', interval: 'monthly' });
  const orderId = [...orders.keys()].at(-1)!;
  orders.get(orderId).status = 'processing';
  await deliver(orderId);
  assert.equal(await plan(ama), 'Max');
  const sub = (await sql.query('SELECT * FROM account_subscriptions WHERE account_id=$1', [ama.accountId])).rows[0];
  assert.equal(new Date(sub.paid_through).toISOString().slice(0, 10), '2027-03-15');
  assert.equal(sub.status, 'active');
  assert.ok(chosen.invoice);
});

test('a downgrade waits for the period end and staff-given plans are left alone', async () => {
  const scheduled: any = await billing.choose(ama, { plan: 'Plus', interval: 'monthly' });
  assert.equal(scheduled.action, 'schedule');
  assert.equal(await plan(ama), 'Max');
  clock = Date.UTC(2027, 2, 15, 12);
  await billing.runCycle();
  assert.equal(await plan(ama), 'Plus');
  const quote: any = await billing.quote(ama, { plan: 'Plus', interval: 'monthly' });
  assert.equal(quote.amount, 80);
  // Staff give Ultra by hand; the lapse no longer touches the plan.
  await sql.query("UPDATE accounts SET plan='Ultra' WHERE id=$1", [ama.accountId]);
  clock = Date.UTC(2027, 2, 23, 12);
  await billing.runCycle();
  assert.equal(await plan(ama), 'Ultra');
  // Cleanup is recorded when due, never executed here.
  clock = Date.UTC(2027, 3, 15, 12);
  const run: any = await billing.runCycle();
  assert.equal(run.cleanupDue, 1);
});

test('staging can simulate a payment like v10; the production origin refuses simulation (M-056)', async () => {
  const sim = new BillingService(database as any, { env: { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test' }, now: () => clock });
  const prod = new BillingService(database as any, { env: { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://matlao.com' }, now: () => clock });
  assert.equal(((await prod.catalog()) as any).checkout.available, false);
  await assert.rejects(prod.choose(kofi, { plan: 'Pro', interval: 'monthly' }), /not switched on/);
  assert.equal(((await sim.catalog()) as any).checkout.simulated, true);
  const chosen: any = await sim.choose(kofi, { plan: 'Pro', interval: 'monthly' });
  assert.equal(chosen.simulated, true);
  assert.equal(chosen.paymentUrl, null);
  assert.equal(await plan(kofi), 'Free');
  await assert.rejects(billing.simulatePayment(kofi, chosen.invoice), /only available on staging/);
  await assert.rejects(sim.simulatePayment(ama, chosen.invoice), /can no longer/);
  const paid: any = await sim.simulatePayment(kofi, chosen.invoice);
  assert.equal(paid.status, 'paid');
  assert.equal(paid.simulated, true);
  assert.equal(await plan(kofi), 'Pro');
  await assert.rejects(sim.simulatePayment(kofi, chosen.invoice), /can no longer/);
  const audit = await sql.query("SELECT metadata FROM audit_events WHERE action='billing.paid' AND account_id=$1", [kofi.accountId]);
  assert.equal(audit.rows[0].metadata.simulated, true);
});


test('an account being deleted gets no renewal reminders or new plans, and billing ends once it is deleted (M-063)', async () => {
  // Same shape as migration 0042 (account deletion), which may land separately.
  await pg.exec(`CREATE TABLE IF NOT EXISTS account_deletions (id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts(id), requested_by uuid,
    requested_at timestamptz NOT NULL DEFAULT now(), due_at timestamptz NOT NULL, cancelled_at timestamptz, completed_at timestamptz)`);
  const esi = actor('Esi Boateng');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Pro')", [esi.accountId, esi.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [esi.identityId, 'https://users.example.test', esi.identityId, esi.accountId, esi.displayName]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [esi.identityId, esi.accountId]);
  const due = clock + 3 * DAY;
  await sql.query(`INSERT INTO account_subscriptions(account_id,plan,billing_interval,anchor_at,anniversary_day,paid_periods,paid_through)
    VALUES($1,'Pro','monthly',$2,$3,1,$4)`, [esi.accountId, new Date(due - 31 * DAY).toISOString(), new Date(due).getUTCDate(), new Date(due).toISOString()]);
  const request = randomUUID();
  await sql.query("INSERT INTO account_deletions(id,account_id,due_at) VALUES($1,$2,now()+interval '30 days')", [request, esi.accountId]);
  clock = due - 3 * DAY + 3_600_000;
  await billing.runCycle();
  const reminders = await sql.query("SELECT 1 FROM notifications WHERE account_id=$1 AND event_key LIKE 'billing:reminder:%'", [esi.accountId]);
  assert.equal(reminders.rows.length, 0);
  await assert.rejects(billing.choose(esi, { plan: 'Max', interval: 'monthly' }), /being deleted/);
  await sql.query('UPDATE account_deletions SET completed_at=now() WHERE id=$1', [request]);
  const run: any = await billing.runCycle();
  assert.equal(run.deleted, 1);
  assert.equal((await sql.query('SELECT status FROM account_subscriptions WHERE account_id=$1', [esi.accountId])).rows[0].status, 'ended');
  assert.equal((await billing.runCycle() as any).deleted, 0);
  await sql.query('DROP TABLE account_deletions');
});

test('readiness fixes: early renewal, a renewal paid after the due date, webhook retries and the staging guard', async () => {
  await sql.query("UPDATE commercial_settings SET value=jsonb_set(value::jsonb,'{checkoutEnabled}','true'::jsonb) WHERE key='billing'");
  const yaw = actor('Yaw Asante');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [yaw.accountId, yaw.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [yaw.identityId, 'https://users.example.test', yaw.identityId, yaw.accountId, yaw.displayName]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [yaw.identityId, yaw.accountId]);
  clock = Date.UTC(2027, 5, 10, 9);
  const first: any = await billing.choose(yaw, { plan: 'Pro', interval: 'monthly' });
  orders.get([...orders.keys()].at(-1)!).status = 'processing';
  await deliver([...orders.keys()].at(-1)!);
  assert.equal(await plan(yaw), 'Pro');
  assert.ok(first.invoice);
  // Before the reminder window the current plan has nothing to pay; inside it, it renews early.
  assert.equal((await billing.quote(yaw, { plan: 'Pro', interval: 'monthly' }) as any).action, 'none');
  clock = Date.UTC(2027, 6, 5, 9);
  const renewal: any = await billing.choose(yaw, { plan: 'Pro', interval: 'monthly' });
  assert.equal(renewal.action, 'pay');
  const renewalOrder = [...orders.keys()].at(-1)!;
  // The due date passes and the member lapses before staff confirm the manual MoMo transfer.
  clock = Date.UTC(2027, 6, 10, 12);
  await billing.runCycle();
  assert.equal((await sql.query('SELECT status FROM account_subscriptions WHERE account_id=$1', [yaw.accountId])).rows[0].status, 'grace');
  clock = Date.UTC(2027, 6, 18, 12);
  await billing.runCycle();
  assert.equal(await plan(yaw), 'Free');
  // WooCommerce is briefly unreachable: the delivery is answered 503 and forgotten, so its retry counts.
  orders.get(renewalOrder).status = 'processing';
  const delivery = randomUUID();
  wooDown = true;
  await assert.rejects(deliver(renewalOrder, delivery), /retry/);
  wooDown = false;
  await deliver(renewalOrder, delivery);
  const sub = (await sql.query('SELECT * FROM account_subscriptions WHERE account_id=$1', [yaw.accountId])).rows[0];
  assert.equal(sub.status, 'active');
  assert.equal(new Date(sub.paid_through).toISOString().slice(0, 10), '2027-08-10');
  assert.equal(await plan(yaw), 'Pro');
  assert.equal((await sql.query("SELECT status FROM billing_invoices WHERE id=$1", [renewal.invoice])).rows[0].status, 'paid');
  // Simulation needs a plainly non-production origin.
  assert.equal(billingMode({ MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.matlao.com' }), 'simulate');
  assert.equal(billingMode({ MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://matlao.app' }), 'off');
  assert.equal(billingMode({ MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://www.matlao.com' }), 'off');
  assert.equal(billingMode({ MATLAO_BILLING_MODE: 'simulate' }), 'off');
});

test('a staff-set plan is never "downgraded" by paying for a lower plan; simulation obeys the admin switch', async () => {
  await sql.query("UPDATE accounts SET plan='Ultra' WHERE id=$1", [admin.accountId]);
  await sql.query('DELETE FROM account_subscriptions WHERE account_id=$1', [admin.accountId]);
  const quote: any = await billing.quote(admin, { plan: 'Basic', interval: 'monthly' });
  assert.equal(quote.action, 'none');
  assert.match(quote.message, /set by Matlao staff/);
  const chosen: any = await billing.choose(admin, { plan: 'Basic', interval: 'monthly' });
  assert.equal(chosen.action, 'none');
  assert.equal(await plan(admin), 'Ultra');
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM billing_invoices WHERE account_id=$1 AND status IN ('open','awaiting_payment')", [admin.accountId])).rows[0].n, 0);
  await sql.query("UPDATE accounts SET plan='Free' WHERE id=$1", [admin.accountId]);

  const sim = new BillingService(database as any, { env: { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test' }, now: () => clock });
  await sql.query("UPDATE commercial_settings SET value=jsonb_set(value::jsonb,'{checkoutEnabled}','false'::jsonb) WHERE key='billing'");
  assert.equal(((await sim.catalog()) as any).checkout.available, false);
  await assert.rejects(sim.choose(ama, { plan: 'Ultra', interval: 'monthly' }), /paused by an admin/);
  await sql.query("UPDATE commercial_settings SET value=jsonb_set(value::jsonb,'{checkoutEnabled}','true'::jsonb) WHERE key='billing'");
  assert.equal(((await sim.catalog()) as any).checkout.available, true);
});

test('M-129: a member abroad sees hand-set dollar prices and is charged their cedi equivalent', async () => {
  const sim = new BillingService(database as any, { env: { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test' }, now: () => clock });
  const abroad = actor('Abena in London');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,country) VALUES($1,'personal',$2,'Free','GB')", [abroad.accountId, abroad.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [abroad.identityId, 'https://users.example.test', abroad.identityId, abroad.accountId, abroad.displayName, 'abena@example.test']);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [abroad.identityId, abroad.accountId]);
  // Plans are sold in Ghana only until an admin opens another country (M-235).
  await sql.query("INSERT INTO commercial_settings(key,value) VALUES('sales_countries',$1::jsonb)", [JSON.stringify({ ...DEFAULT_SALES_COUNTRIES, open: { ...DEFAULT_SALES_COUNTRIES.open, plans: ['GB', 'GH'] } })]);
  // No rate yet: GHS prices, exactly as before.
  const before: any = await sim.quote(abroad, { plan: 'Basic', interval: 'monthly' });
  assert.deepEqual([before.amount, before.currency, before.shownAmount, before.shownCurrency], [40, 'GHS', 40, 'GHS']);
  await sql.query("INSERT INTO commercial_settings(key,value) VALUES('countries',$1::jsonb) ON CONFLICT (key) DO UPDATE SET value=excluded.value",
    [JSON.stringify({ currencies: ['GHS', 'USD'], defaultCurrency: 'USD', unknownAccess: 'default', rules: { GH: { access: 'default', currency: 'GHS' } }, rates: { USD: 15.5 } })]);
  const quote: any = await sim.quote(abroad, { plan: 'Basic', interval: 'monthly' });
  assert.deepEqual([quote.amount, quote.currency, quote.shownAmount, quote.shownCurrency], [62, 'GHS', 4, 'USD']);
  const view: any = await sim.mine(abroad);
  assert.equal(view.shownCurrency, 'USD');
  assert.equal(view.shownPrices.Ultra.annual, 460);
  assert.equal(view.plans.find((p: any) => p.plan === 'Ultra').prices.annual, 7130);
  // A member in Ghana is unchanged.
  assert.equal(((await sim.quote(kofi, { plan: 'Max', interval: 'monthly' })) as any).shownCurrency, 'GHS');
  const chosen: any = await sim.choose(abroad, { plan: 'Basic', interval: 'monthly' });
  assert.equal(chosen.amount, 62);
  const invoice = (await sql.query('SELECT amount,currency,shown_currency,shown_amount,fx_rate FROM billing_invoices WHERE id=$1', [chosen.invoice])).rows[0];
  assert.deepEqual([Number(invoice.amount), invoice.currency, invoice.shown_currency, Number(invoice.shown_amount), Number(invoice.fx_rate)], [62, 'GHS', 'USD', 4, 15.5]);
  const paid: any = await sim.simulatePayment(abroad, chosen.invoice);
  assert.equal(paid.status, 'paid');
  // The member may choose to see cedis instead.
  await sql.query("UPDATE accounts SET currency='GHS' WHERE id=$1", [abroad.accountId]);
  assert.equal(((await sim.mine(abroad)) as any).shownCurrency, 'GHS');
  await sql.query("DELETE FROM commercial_settings WHERE key IN ('countries','sales_countries')");
});

test('M-129: prices in other currencies are checked like cedi prices', () => {
  const base = { plans: DEFAULT_PLAN_SETTINGS.plans };
  assert.deepEqual(parsePlanSettings(base, DEFAULT_PLAN_SETTINGS).localPrices, DEFAULT_PLAN_SETTINGS.localPrices, 'kept when not sent');
  const usd = structuredClone(DEFAULT_PLAN_SETTINGS.localPrices);
  usd.USD.Plus.monthly = 3;
  assert.throws(() => parsePlanSettings({ ...base, localPrices: usd }, DEFAULT_PLAN_SETTINGS), /Plus must cost more than Basic/);
  assert.throws(() => parsePlanSettings({ ...base, localPrices: { GHS: DEFAULT_PLAN_SETTINGS.localPrices.USD } }, DEFAULT_PLAN_SETTINGS), /another currency/);
  const raised = structuredClone(DEFAULT_PLAN_SETTINGS.localPrices);
  raised.USD.Ultra.annual = 500;
  const next = parsePlanSettings({ ...base, localPrices: raised }, DEFAULT_PLAN_SETTINGS);
  assert.equal(next.termsVersion, DEFAULT_PLAN_SETTINGS.termsVersion + 1, 'a dollar price change is a new terms version');
});
