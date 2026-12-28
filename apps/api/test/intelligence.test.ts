import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHmac, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { IntelligenceService, addMonths, intelQuote } from '../dist/intelligence/intelligence.service.js';
import { DEFAULT_INTELLIGENCE_SETTINGS, parseIntelligenceSettings } from '../dist/intelligence/intelligence-settings.js';
import { PilotService, parsePilotSettings } from '../dist/intelligence/pilot.service.js';

// M-135: Data & Intelligence plans (Paystack checkout, invoices, prepaid terms) and the
// business pilot offer, against a real Postgres (PGlite) and a fake Paystack.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const actor = (displayName: string, kind: 'personal' | 'organization' = 'personal') => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName, email: `${randomUUID()}@example.test`, kind });
const admin = actor('Admin');
const agency = actor('Adwoa Agency', 'organization');
const analyst = actor('Kwame Analyst');
const salon = actor('Esi Salon', 'organization');
const salon2 = actor('Yaa Salon', 'organization');
const salon3 = actor('Abena Salon', 'organization');
const person = actor('Kofi Person');
const SECRET = 'sk_test_' + 'a1b2c3d4e5f6';
const env = { MATLAO_BILLING_MODE: 'test', MATLAO_BILLING_PROVIDER: 'paystack', PAYSTACK_SECRET_KEY: SECRET, PAYSTACK_PUBLIC_KEY: 'pk_test_x1y2', APP_ORIGIN: 'https://staging.example.test' };

const txns = new Map<string, any>();
const fetcher = async (url: string, init: any) => {
  const { pathname } = new URL(url);
  if (init.method === 'POST' && pathname === '/transaction/initialize') {
    const body = JSON.parse(init.body);
    txns.set(body.reference, { id: 1000 + txns.size, domain: 'test', status: 'abandoned', reference: body.reference, amount: Number(body.amount), currency: body.currency, channel: null, email: body.email, callback: body.callback_url });
    return Response.json({ status: true, data: { authorization_url: `https://checkout.paystack.com/i${txns.size}`, access_code: 'x', reference: body.reference } });
  }
  const verify = /^\/transaction\/verify\/(.+)$/.exec(pathname);
  if (init.method === 'GET' && verify) {
    const txn = txns.get(decodeURIComponent(verify[1]));
    if (!txn) return Response.json({ status: false }, { status: 400 });
    return Response.json({ status: true, data: txn });
  }
  return new Response('missing', { status: 404 });
};
const DAY = 86_400_000;
let clock = Date.UTC(2027, 0, 15, 10);
const billing = new BillingService(database as any, { env, fetcher: fetcher as any, now: () => clock });
const intel = new IntelligenceService(database as any, { env, fetcher: fetcher as any, now: () => clock });
billing.onPaystackReference((reference: string) => intel.paystackReference(reference));
const pilot = new PilotService(database as any, { now: () => clock });
const sign = (body: string) => createHmac('sha512', SECRET).update(body).digest('hex');
const billTo = { name: 'Adwoa Mensah', organisation: 'Adwoa Agency Ltd', address: 'Osu, Accra', taxId: 'C0012345678', email: 'accounts@adwoa.example' };
const pay = (reference: string, change: Record<string, unknown> = {}) => Object.assign(txns.get(reference), { status: 'success', channel: 'mobile_money' }, change);

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0010_account_profiles.sql', '0015_moderation.sql', '0017_managed_accounts.sql', '0021_organisation_accounts.sql', '0035_plans_billing.sql', '0043_write_limits.sql', '0050_offering_price_duration.sql', '0055_places_catalogue.sql', '0058_places_import.sql', '0064_member_names_staff_requests.sql', '0072_paystack_billing.sql', '0076_member_country.sql', '0079_invoice_shown_currency.sql', '0098_intelligence_plans.sql', '0099_business_pilot.sql', '0133_home_visits_and_asks.sql', '0138_whatsapp_numbers.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  // Repeatable.
  await pg.exec(await readFile(new URL('../migrations/0098_intelligence_plans.sql', import.meta.url), 'utf8'));
  await pg.exec(await readFile(new URL('../migrations/0099_business_pilot.sql', import.meta.url), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const account of [admin, agency, analyst, salon, salon2, salon3, person]) {
    await sql.query('INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,$2,$3,\'Free\')', [account.accountId, account.kind, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, account.email]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
});

test('settings: defaults parse, prices must rise with the plan, and live test prices never charge', async () => {
  assert.deepEqual(parseIntelligenceSettings(DEFAULT_INTELLIGENCE_SETTINGS), DEFAULT_INTELLIGENCE_SETTINGS);
  const cheapPro = structuredClone(DEFAULT_INTELLIGENCE_SETTINGS);
  cheapPro.plans.pro.prices.monthly = 1000;
  assert.throws(() => parseIntelligenceSettings(cheapPro), /Insight Pro must cost more than Insight Reports/);
  const html = structuredClone(DEFAULT_INTELLIGENCE_SETTINGS);
  html.plans.reports.summary = '<b>hi</b>';
  assert.throws(() => parseIntelligenceSettings(html), /plain text/);
  const plans: any = await intel.catalog();
  assert.deepEqual(plans.plans.map((p: any) => [p.plan, p.prices.monthly]), [['reports', 1500], ['pro', 5000], ['enterprise', 15000]]);
  assert.equal(plans.testPrices, true);
  assert.equal(plans.checkout.available, true);
  const live = new IntelligenceService(database as any, { env: { ...env, MATLAO_BILLING_MODE: 'live', APP_ORIGIN: 'https://matlao.com', PAYSTACK_SECRET_KEY: 'sk_live_abc', PAYSTACK_PUBLIC_KEY: 'pk_live_abc' }, fetcher: fetcher as any });
  const closed: any = await live.catalog();
  assert.equal(closed.checkout.available, false);
  assert.match(closed.checkout.reason, /prices are confirmed/);
  await assert.rejects(live.checkout(agency, { plan: 'reports', months: 1, billTo }), /prices are confirmed/);
});

test('quotes: new, renewal after the paid date, upgrade carries days over, downgrade waits', () => {
  const s = DEFAULT_INTELLIGENCE_SETTINGS;
  const now = Date.UTC(2027, 0, 31);
  assert.equal(new Date(addMonths(now, 1)).toISOString().slice(0, 10), '2027-02-28');
  const fresh: any = intelQuote(s, null, 'pro', 3, now);
  assert.equal(fresh.kind, 'new');
  assert.equal(fresh.amount, 15000);
  const sub: any = { account_id: 'x', plan: 'reports', started_at: now, paid_through: new Date(now + 30 * DAY), status: 'active', version: 1 };
  const renew: any = intelQuote(s, sub, 'reports', 1, now);
  assert.equal(renew.kind, 'renewal');
  assert.equal(renew.periodStart, now + 30 * DAY);
  const up: any = intelQuote(s, sub, 'pro', 1, now);
  assert.equal(up.kind, 'upgrade');
  assert.equal(up.periodStart, now);
  assert.equal(up.carriedDays, 9); // 30 days of Reports at 1,500/5,000 = 9 days of Pro
  const down: any = intelQuote(s, { ...sub, plan: 'pro' }, 'reports', 1, now);
  assert.equal(down.action, 'none');
  assert.match(down.message, /once it ends/);
});

test('checkout: Paystack invoice with a number and bill-to; the webhook activates it once', async () => {
  await assert.rejects(intel.checkout(agency, { plan: 'pro', months: 1, billTo: { ...billTo, email: 'nope' } }), /email address/);
  await assert.rejects(intel.checkout(agency, { plan: 'gold', months: 1, billTo }), /Choose Insight Reports/);
  const started: any = await intel.checkout(agency, { plan: 'pro', months: 1, billTo });
  assert.equal(started.action, 'pay');
  assert.match(started.number, /^MDI-2027-\d{6}$/);
  assert.match(started.paymentUrl, /^https:\/\/checkout\.paystack\.com\//);
  const reference = `mtl-intel-${started.invoice}`;
  assert.equal(txns.get(reference).amount, 500000);
  assert.equal(txns.get(reference).email, billTo.email);
  assert.equal(txns.get(reference).callback, 'https://staging.example.test/api/intelligence/paystack/callback');
  // Unpaid: nothing changes, and the callback says pending.
  assert.equal(await intel.paystackReturn(reference), 'abandoned');
  assert.equal(intel.returnUrl('abandoned'), 'https://staging.example.test/intelligence/?payment=pending');
  pay(reference);
  const body = JSON.stringify({ event: 'charge.success', data: { reference } });
  assert.deepEqual(await billing.paystackWebhook(Buffer.from(body), { 'x-paystack-signature': sign(body) }), { received: true });
  const mine: any = await intel.mine(agency);
  assert.equal(mine.subscription.plan, 'pro');
  assert.equal(mine.subscription.status, 'active');
  assert.equal(mine.subscription.paidThrough, '2027-02-15T10:00:00.000Z');
  assert.equal(mine.invoices[0].status, 'paid');
  assert.equal(mine.invoices[0].paymentMethod, 'Paystack (Mobile Money)');
  assert.deepEqual(mine.billTo, billTo);
  // Member plans are untouched.
  assert.equal((await sql.query('SELECT plan FROM accounts WHERE id=$1', [agency.accountId])).rows[0].plan, 'Free');
  // A repeated delivery and the callback change nothing more.
  assert.deepEqual(await billing.paystackWebhook(Buffer.from(body), { 'x-paystack-signature': sign(body) }), { received: true, duplicate: true });
  assert.equal(await intel.paystackReturn(reference), 'paid');
  const invoice: any = await intel.invoice(agency, started.invoice);
  assert.equal(invoice.issuer.name, 'Matlao');
  assert.equal(invoice.billTo.organisation, 'Adwoa Agency Ltd');
  assert.equal(invoice.total, 5000);
  assert.match(invoice.lines[0].description, /^Insight Pro, 1 month prepaid/);
  // Other accounts cannot read it; admins can.
  await assert.rejects(intel.invoice(analyst, started.invoice), /Invoice not found/);
  assert.equal(((await intel.invoice(admin, started.invoice)) as any).number, started.number);
});

test('a payment of the wrong amount goes to staff review, never activates', async () => {
  const started: any = await intel.checkout(analyst, { plan: 'reports', months: 3, billTo: { ...billTo, email: 'kwame@example.test' } });
  const reference = `mtl-intel-${started.invoice}`;
  pay(reference, { amount: 100 });
  assert.equal(await intel.paystackReturn(reference), 'needs_review');
  const mine: any = await intel.mine(analyst);
  assert.equal(mine.subscription, null);
  const view: any = await intel.adminView(admin);
  const flagged = view.invoices.find((row: any) => row.id === started.invoice);
  assert.equal(flagged.status, 'needs_review');
  assert.match(flagged.note, /does not match/);
  await assert.rejects(intel.resolveInvoice(admin, started.invoice, {}), /Say what was done/);
  assert.deepEqual(await intel.resolveInvoice(admin, started.invoice, { note: 'Refunded in Paystack.' }), { resolved: true });
});

test('renewal extends from the paid date; reminders, then lapse; a new checkout replaces an open one', async () => {
  const first: any = await intel.checkout(agency, { plan: 'pro', months: 3, billTo });
  const second: any = await intel.checkout(agency, { plan: 'pro', months: 1, billTo });
  pay(`mtl-intel-${first.invoice}`);
  assert.equal(await intel.paystackReturn(`mtl-intel-${first.invoice}`), 'needs_review'); // replaced, then paid: staff credit or refund
  pay(`mtl-intel-${second.invoice}`);
  assert.equal(await intel.paystackReturn(`mtl-intel-${second.invoice}`), 'paid');
  let mine: any = await intel.mine(agency);
  assert.equal(mine.subscription.paidThrough, '2027-03-15T10:00:00.000Z');
  clock = Date.UTC(2027, 2, 9, 10);
  assert.equal((await intel.tick()).reminders, 1);
  assert.equal((await intel.tick()).reminders, 0);
  clock = Date.UTC(2027, 2, 15, 0);
  assert.equal((await intel.tick()).reminders, 1); // the one-day reminder
  clock = Date.UTC(2027, 2, 16);
  assert.equal((await intel.tick()).lapsed, 1);
  mine = await intel.mine(agency);
  assert.equal(mine.subscription.status, 'lapsed');
  const notes = (await sql.query("SELECT title FROM notifications WHERE account_id=$1 AND event_key LIKE 'intel:%' ORDER BY created_at", [agency.accountId])).rows.map((r: any) => r.title);
  assert.ok(notes.includes('Insight Pro has ended'));
});

test('simulate mode on staging records a labelled simulated payment', async () => {
  const sim = new IntelligenceService(database as any, { env: { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.matlao.com' }, now: () => clock });
  const started: any = await sim.checkout(analyst, { plan: 'enterprise', months: 12, billTo: { ...billTo, email: 'kwame@example.test' } });
  assert.equal(started.simulated, true);
  assert.equal(started.amount, 150000);
  await assert.rejects(intel.simulatePayment(analyst, started.invoice), /only available on staging/);
  const paid: any = await sim.simulatePayment(analyst, started.invoice);
  assert.equal(paid.status, 'paid');
  assert.equal(paid.simulated, true);
  const view: any = await sim.adminView(admin);
  assert.equal(view.totals.simulated, 150000);
  assert.equal(view.totals.paid, 10000); // two paid Pro months; the replaced invoice went to review
  // simulate is refused on matlao.com
  const prod = new IntelligenceService(database as any, { env: { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://matlao.com' } });
  assert.equal(((await prod.catalog()) as any).checkout.available, false);
});

test('admin settings need the admin role and are validated and audited', async () => {
  await assert.rejects(intel.updateSettings(agency, DEFAULT_INTELLIGENCE_SETTINGS), /admin role/);
  const next = structuredClone(DEFAULT_INTELLIGENCE_SETTINGS);
  next.plans.reports.prices.monthly = 1800;
  next.issuer.taxId = 'P000000000';
  await intel.updateSettings(admin, next);
  assert.equal(((await intel.catalog()) as any).plans[0].prices.monthly, 1800);
  const audits = (await sql.query("SELECT 1 FROM audit_events WHERE action='admin.intelligence_changed'")).rows;
  assert.equal(audits.length, 1);
});

test('pilot: businesses claim a free month of Pro, once, first come first served', async () => {
  assert.throws(() => parsePilotSettings({ enabled: true, plan: 'Free', months: 1, cap: 100, endsOn: null, who: 'organisations' }), /paid plan/);
  const offer: any = await pilot.mine(salon);
  assert.equal(offer.canClaim, true);
  assert.equal(offer.offer.left, 100);
  const notBusiness: any = await pilot.mine(person);
  assert.equal(notBusiness.canClaim, false);
  assert.match(notBusiness.reason, /list a service first/);
  clock = Date.UTC(2027, 3, 10, 9);
  const claimed: any = await pilot.claim(salon);
  assert.equal(claimed.plan, 'Pro');
  assert.equal(claimed.paidThrough, '2027-05-10T09:00:00.000Z');
  assert.equal((await sql.query('SELECT plan FROM accounts WHERE id=$1', [salon.accountId])).rows[0].plan, 'Pro');
  const term = (await sql.query('SELECT plan,status,paid_periods FROM account_subscriptions WHERE account_id=$1', [salon.accountId])).rows[0];
  assert.deepEqual(term, { plan: 'Pro', status: 'active', paid_periods: 1 });
  await assert.rejects(pilot.claim(salon), /already used the pilot offer/);
  // Membership sees an ordinary paid term: an upgrade pays only the difference for the rest of it.
  const quote: any = await billing.quote(salon, { plan: 'Max', interval: 'monthly' });
  assert.equal(quote.action, 'pay');
  assert.equal(quote.kind, 'upgrade');
  assert.equal(quote.amount, 150);
  // Cap: admin lowers it to 2, one more claims, the third is refused.
  await assert.rejects(pilot.updateSettings(salon, {}), /admin role/);
  await pilot.updateSettings(admin, { enabled: true, plan: 'Pro', months: 1, cap: 2, endsOn: null, who: 'organisations' });
  await pilot.claim(salon2);
  await assert.rejects(pilot.claim(salon3), /All 2 pilot places have been taken/);
  // An end date closes it.
  await pilot.updateSettings(admin, { enabled: true, plan: 'Pro', months: 1, cap: 100, endsOn: '2027-04-09', who: 'organisations' });
  assert.match(((await pilot.mine(salon3)) as any).reason, /has closed/);
  const view: any = await pilot.adminView(admin);
  assert.equal(view.taken, 2);
  assert.deepEqual(view.claims.map((c: any) => [c.place, c.displayName]), [[1, 'Esi Salon'], [2, 'Yaa Salon']]);
});

test('pilot: the free month ends like any unpaid term, through grace to Free', async () => {
  clock = Date.UTC(2027, 4, 10, 9) + 8 * DAY;
  await billing.runCycle();
  assert.equal((await sql.query('SELECT plan FROM accounts WHERE id=$1', [salon.accountId])).rows[0].plan, 'Free');
});
