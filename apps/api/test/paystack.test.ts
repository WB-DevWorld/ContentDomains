import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHmac, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { billingProvider, paystackConfig, paystackKeyProblem, paystackStartupProblem, verifyPaystackSignature } from '../dist/billing/paystack.js';

// M-119: plan payments through Paystack's hosted checkout, with a fake Paystack.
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
const ama = actor('Ama Mensah');
const kofi = actor('Kofi Owusu');
const esi = actor('Esi Boateng');
const yaw = actor('Yaw Darko');
const noEmail = actor('No Email', null);
const SECRET = 'sk_test_' + 'a1b2c3d4e5f6';
const env = { MATLAO_BILLING_MODE: 'test', MATLAO_BILLING_PROVIDER: 'paystack', PAYSTACK_SECRET_KEY: SECRET, PAYSTACK_PUBLIC_KEY: 'pk_test_x1y2', APP_ORIGIN: 'https://staging.example.test' };

// A small in-memory Paystack: initialize and verify, as https://paystack.com/docs/api/transaction/ describes.
const txns = new Map<string, any>();
const requests: any[] = [];
let paystackDown = false;
const fetcher = async (url: string, init: any) => {
  if (paystackDown) return new Response('down', { status: 503 });
  assert.equal(init.headers.Authorization, `Bearer ${SECRET}`);
  const { origin, pathname } = new URL(url);
  assert.equal(origin, 'https://api.paystack.co');
  if (init.method === 'POST' && pathname === '/transaction/initialize') {
    const body = JSON.parse(init.body);
    requests.push(body);
    if (txns.has(body.reference)) return Response.json({ status: false, message: 'Duplicate Transaction Reference' }, { status: 400 });
    const code = 'ac' + txns.size;
    txns.set(body.reference, { id: 1000 + txns.size, domain: 'test', status: 'abandoned', reference: body.reference, amount: Number(body.amount), currency: body.currency, channel: null, gateway_response: 'The transaction was not completed', paid_at: null });
    return Response.json({ status: true, message: 'Authorization URL created', data: { authorization_url: `https://checkout.paystack.com/${code}`, access_code: code, reference: body.reference } });
  }
  const verify = /^\/transaction\/verify\/(.+)$/.exec(pathname);
  if (init.method === 'GET' && verify) {
    const txn = txns.get(decodeURIComponent(verify[1]));
    if (!txn) return Response.json({ status: false, message: 'Transaction reference not found' }, { status: 400 });
    return Response.json({ status: true, message: 'Verification successful', data: txn });
  }
  return new Response('missing', { status: 404 });
};
let clock = Date.UTC(2027, 0, 15, 10);
const billing = new BillingService(database as any, { env, fetcher: fetcher as any, now: () => clock });

const pay = (reference: string, change: Record<string, unknown> = {}) => Object.assign(txns.get(reference), { status: 'success', channel: 'mobile_money', gateway_response: 'Approved', paid_at: '2027-01-15T10:05:00.000Z' }, change);
const sign = (body: string, secret = SECRET) => createHmac('sha512', secret).update(body).digest('hex');
async function deliver(reference: string, event = 'charge.success', secret = SECRET, data: Record<string, unknown> = {}) {
  const body = JSON.stringify({ event, data: { id: txns.get(reference)?.id, reference, status: 'success', amount: txns.get(reference)?.amount, currency: 'GHS', ...data } });
  return billing.paystackWebhook(Buffer.from(body), { 'x-paystack-signature': sign(body, secret) });
}
async function plan(account: { accountId: string }) {
  return (await sql.query('SELECT plan FROM accounts WHERE id=$1', [account.accountId])).rows[0].plan;
}
const referenceOf = (invoice: string) => `mtl-plan-${invoice}`;

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0010_account_profiles.sql', '0015_moderation.sql', '0017_managed_accounts.sql', '0035_plans_billing.sql', '0043_write_limits.sql', '0050_offering_price_duration.sql', '0055_places_catalogue.sql', '0058_places_import.sql', '0064_member_names_staff_requests.sql', '0072_paystack_billing.sql', '0076_member_country.sql', '0079_invoice_shown_currency.sql', '0078_business_ladder.sql', '0133_home_visits_and_asks.sql', '0138_whatsapp_numbers.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  // Repeatable: running 0072 again changes nothing.
  await pg.exec(await readFile(new URL('../migrations/0072_paystack_billing.sql', import.meta.url), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const account of [admin, ama, kofi, esi, yaw, noEmail]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, account.email]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
  const settings: any = await billing.adminView(admin);
  await billing.updateBilling(admin, { ...settings.billing, checkoutEnabled: true });
});

test('the provider switch defaults to WooCommerce and keys must match the billing mode', () => {
  assert.equal(billingProvider({}), 'woocommerce');
  assert.equal(billingProvider({ MATLAO_BILLING_PROVIDER: 'Paystack' }), 'paystack');
  assert.equal(paystackKeyProblem(env), null);
  assert.ok(paystackConfig(env));
  const live = { ...env, MATLAO_BILLING_MODE: 'live', APP_ORIGIN: 'https://matlao.com' };
  assert.match(paystackKeyProblem(live)!, /live but PAYSTACK_SECRET_KEY is a test key/);
  assert.equal(paystackConfig(live), null);
  assert.match(paystackStartupProblem(live)!, /^Paystack plan payments refused/);
  assert.match(paystackKeyProblem({ ...env, PAYSTACK_SECRET_KEY: 'sk_live_abc' })!, /test but PAYSTACK_SECRET_KEY is a live key/);
  assert.equal(paystackKeyProblem({ ...live, PAYSTACK_SECRET_KEY: 'sk_live_abc', PAYSTACK_PUBLIC_KEY: 'pk_live_abc' }), null);
  assert.match(paystackKeyProblem({ ...live, PAYSTACK_SECRET_KEY: 'sk_live_abc', PAYSTACK_PUBLIC_KEY: 'pk_test_abc' })!, /PAYSTACK_PUBLIC_KEY is not a live key/);
  assert.match(paystackKeyProblem({ ...env, PAYSTACK_SECRET_KEY: 'pk_test_abc' })!, /not a Paystack secret key/);
  assert.match(paystackKeyProblem({ ...env, PAYSTACK_SECRET_KEY: '' })!, /not set/);
  assert.match(paystackKeyProblem({ ...env, MATLAO_BILLING_MODE: 'off' })!, /only in test or live/);
  assert.equal(paystackStartupProblem({ MATLAO_BILLING_MODE: 'live' }), null); // WooCommerce: nothing to say
  // Signatures: hex HMAC-SHA512 of the raw body.
  assert.equal(verifyPaystackSignature(Buffer.from('{}'), sign('{}'), SECRET), true);
  assert.equal(verifyPaystackSignature(Buffer.from('{}'), sign('{}', 'sk_test_other'), SECRET), false);
  assert.equal(verifyPaystackSignature(Buffer.from('{}'), undefined, SECRET), false);
  assert.equal(verifyPaystackSignature(Buffer.from('{}'), 'zz', SECRET), false);
});

test('a mismatched key keeps checkout closed, and simulation is refused on matlao.com', async () => {
  const mismatched = new BillingService(database as any, { env: { ...env, PAYSTACK_SECRET_KEY: 'sk_live_abc' }, fetcher: fetcher as any, now: () => clock });
  await assert.rejects(mismatched.choose(kofi, { plan: 'Max', interval: 'monthly' }), /not connected/);
  const view: any = await mismatched.adminView(admin);
  assert.equal(view.server.provider, 'paystack');
  assert.equal(view.server.paystack.ready, false);
  assert.match(view.server.paystack.problem, /live key/);
  assert.equal(JSON.stringify(view).includes('sk_live_abc'), false);
  // Simulation (M-056) still never reaches Paystack, and production refuses it.
  const prod = new BillingService(database as any, { env: { ...env, MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://matlao.com' }, fetcher: fetcher as any, now: () => clock });
  assert.equal(((await prod.catalog()) as any).checkout.simulated, false);
  await assert.rejects(prod.choose(kofi, { plan: 'Max', interval: 'monthly' }), /not switched on/);
  const sim = new BillingService(database as any, { env: { ...env, MATLAO_BILLING_MODE: 'simulate' }, now: () => clock });
  const chosen: any = await sim.choose(kofi, { plan: 'Basic', interval: 'monthly' });
  assert.equal(chosen.simulated, true);
  assert.equal(requests.length, 0);
  await sim.cancelInvoice(kofi, chosen.invoice);
});

test('checkout starts a Paystack transaction; the return and a signed webhook verify it before the plan changes', async () => {
  const chosen: any = await billing.choose(ama, { plan: 'Max', interval: 'monthly' });
  assert.equal(chosen.action, 'pay');
  assert.equal(chosen.amount, 300);
  assert.match(chosen.paymentUrl, /^https:\/\/checkout\.paystack\.com\/ac\d+$/);
  const sent = requests.at(-1);
  assert.deepEqual({ amount: sent.amount, currency: sent.currency, email: sent.email, reference: sent.reference, callback: sent.callback_url, channels: sent.channels },
    { amount: '30000', currency: 'GHS', email: ama.email, reference: referenceOf(chosen.invoice), callback: 'https://staging.example.test/api/billing/paystack/callback', channels: ['card', 'mobile_money'] });
  assert.equal(JSON.parse(sent.metadata).matlao_invoice, chosen.invoice);
  assert.equal(JSON.stringify(chosen).includes(SECRET), false);
  const reference = referenceOf(chosen.invoice);
  // Back from Paystack without paying: nothing changes.
  assert.equal(await billing.paystackReturn(reference), 'abandoned');
  assert.equal(billing.returnUrl('abandoned'), 'https://staging.example.test/plans/?payment=pending');
  assert.equal(await plan(ama), 'Free');
  // A signed charge.success whose transaction Paystack does not confirm changes nothing.
  await deliver(reference);
  assert.equal(await plan(ama), 'Free');
  // Forged signature.
  await assert.rejects(deliver(reference, 'charge.success', 'sk_test_forged'), /Signature/);
  // Paid: the return verifies it and applies once.
  pay(reference);
  assert.equal(await billing.paystackReturn(reference), 'paid');
  assert.equal(billing.returnUrl('paid'), 'https://staging.example.test/plans/?payment=paid');
  assert.equal(await plan(ama), 'Max');
  // The webhook that follows is applied once; an exact repeat is a recorded duplicate.
  const body = JSON.stringify({ event: 'charge.success', data: { id: txns.get(reference).id, reference, status: 'success', amount: 30000, currency: 'GHS', paid_at: '2027-01-15T10:05:00.000Z' } });
  assert.deepEqual(await billing.paystackWebhook(Buffer.from(body), { 'x-paystack-signature': sign(body) }), { received: true });
  assert.deepEqual(await billing.paystackWebhook(Buffer.from(body), { 'x-paystack-signature': sign(body) }), { received: true, duplicate: true });
  const sub = (await sql.query('SELECT * FROM account_subscriptions WHERE account_id=$1', [ama.accountId])).rows[0];
  assert.equal(sub.version, 1);
  assert.equal(new Date(sub.paid_through).toISOString().slice(0, 10), '2027-02-15');
  const invoice: any = await billing.invoice(ama, chosen.invoice);
  assert.equal(invoice.status, 'paid');
  assert.equal(invoice.paymentMethod, 'Paystack (Mobile Money)');
  const txn = (await sql.query('SELECT * FROM paystack_transactions WHERE reference=$1', [reference])).rows[0];
  assert.equal(txn.status, 'success');
  assert.equal(txn.channel, 'mobile_money');
  assert.equal(txn.mode, 'test');
  const events = (await sql.query("SELECT topic,outcome,reference FROM billing_events WHERE source='paystack' AND reference=$1 ORDER BY received_at", [reference])).rows;
  // Recorded for audit: the unconfirmed delivery, then the one after payment.
  assert.deepEqual(events.map((e: any) => [e.topic, e.outcome]), [['charge.success', 'abandoned'], ['charge.success', 'already_handled']]);
  // A repeat of the unconfirmed delivery is checked again; once final, a repeat is a duplicate.
  assert.deepEqual(await deliver(reference), { received: true });
  assert.deepEqual(await deliver(reference), { received: true, duplicate: true });
  assert.equal((await sql.query('SELECT version FROM account_subscriptions WHERE account_id=$1', [ama.accountId])).rows[0].version, 1);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM notifications WHERE account_id=$1 AND kind='billing'", [ama.accountId])).rows[0].n, 1);
  // Other events and unknown references are recorded and ignored.
  const other = JSON.stringify({ event: 'transfer.success', data: { reference: 'someone-elses-ref' } });
  assert.deepEqual(await billing.paystackWebhook(Buffer.from(other), { 'x-paystack-signature': sign(other) }), { received: true });
  const unknown = JSON.stringify({ event: 'charge.success', data: { reference: 'not-a-matlao-ref' } });
  await billing.paystackWebhook(Buffer.from(unknown), { 'x-paystack-signature': sign(unknown) });
  assert.equal((await sql.query("SELECT outcome FROM billing_events WHERE source='paystack' AND reference='not-a-matlao-ref'")).rows[0].outcome, 'not_matlao');
  assert.equal(await billing.paystackReturn('../../etc'), 'unknown');
});

test('a wrong amount, currency or mode is held for staff and never applied', async () => {
  const first: any = await billing.choose(kofi, { plan: 'Basic', interval: 'monthly' });
  pay(referenceOf(first.invoice), { amount: 100 });
  await deliver(referenceOf(first.invoice));
  assert.equal(await plan(kofi), 'Free');
  let invoice = (await sql.query('SELECT status,note FROM billing_invoices WHERE id=$1', [first.invoice])).rows[0];
  assert.equal(invoice.status, 'needs_review');
  assert.match(invoice.note, /GHS 1.00 does not match/);
  assert.equal((await sql.query('SELECT status FROM paystack_transactions WHERE reference=$1', [referenceOf(first.invoice)])).rows[0].status, 'mismatch');
  await billing.resolveInvoice(admin, first.invoice, { note: 'Refunded in Paystack.' });

  const second: any = await billing.choose(kofi, { plan: 'Basic', interval: 'monthly' });
  pay(referenceOf(second.invoice), { currency: 'NGN' });
  await deliver(referenceOf(second.invoice));
  assert.equal(await plan(kofi), 'Free');
  await billing.resolveInvoice(admin, second.invoice, { note: 'Refunded in Paystack.' });

  const third: any = await billing.choose(kofi, { plan: 'Basic', interval: 'monthly' });
  pay(referenceOf(third.invoice), { domain: 'live' });
  await deliver(referenceOf(third.invoice));
  assert.equal(await plan(kofi), 'Free');
  invoice = (await sql.query('SELECT status,note FROM billing_invoices WHERE id=$1', [third.invoice])).rows[0];
  assert.match(invoice.note, /live mode/);
  await billing.resolveInvoice(admin, third.invoice, { note: 'Checked.' });

  // Money for a replaced invoice goes to staff review too.
  const replaced: any = await billing.choose(kofi, { plan: 'Basic', interval: 'monthly' });
  const newer: any = await billing.choose(kofi, { plan: 'Plus', interval: 'monthly' });
  pay(referenceOf(replaced.invoice));
  await deliver(referenceOf(replaced.invoice));
  assert.equal((await sql.query('SELECT status FROM billing_invoices WHERE id=$1', [replaced.invoice])).rows[0].status, 'needs_review');
  assert.equal(await plan(kofi), 'Free');
  pay(referenceOf(newer.invoice));
  await deliver(referenceOf(newer.invoice));
  assert.equal(await plan(kofi), 'Plus');
});

test('Paystack down: nothing is charged on checkout, and a webhook is retried', async () => {
  paystackDown = true;
  await assert.rejects(billing.choose(esi, { plan: 'Basic', interval: 'monthly' }), /did not answer/);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM billing_invoices WHERE account_id=$1 AND status IN ('open','awaiting_payment')", [esi.accountId])).rows[0].n, 0);
  paystackDown = false;
  const chosen: any = await billing.choose(esi, { plan: 'Basic', interval: 'monthly' });
  pay(referenceOf(chosen.invoice));
  paystackDown = true;
  await assert.rejects(deliver(referenceOf(chosen.invoice)), /retry/);
  assert.equal(await plan(esi), 'Free');
  paystackDown = false;
  // The retried delivery (same body) is processed, not treated as a duplicate.
  await deliver(referenceOf(chosen.invoice));
  assert.equal(await plan(esi), 'Basic');
  // No email for the receipt: checkout explains, nothing is left open.
  await assert.rejects(billing.choose(noEmail, { plan: 'Basic', interval: 'monthly' }), /email address/);
});

test('the worker verifies waiting Paystack payments and closes them after 14 days', async () => {
  const chosen: any = await billing.choose(yaw, { plan: 'Pro', interval: 'monthly' });
  await sql.query("UPDATE billing_invoices SET updated_at=now()-interval '10 minutes' WHERE id=$1", [chosen.invoice]);
  pay(referenceOf(chosen.invoice));
  const result: any = await billing.runCycle();
  assert.equal(result.reconciled, 1);
  assert.equal(await plan(yaw), 'Pro');
  // An unpaid one, two weeks old, is closed.
  await sql.query("UPDATE accounts SET plan='Free' WHERE id=$1", [yaw.accountId]);
  await sql.query("DELETE FROM account_subscriptions WHERE account_id=$1", [yaw.accountId]);
  const stale: any = await billing.choose(yaw, { plan: 'Basic', interval: 'monthly' });
  await sql.query("UPDATE billing_invoices SET created_at=now()-interval '20 days',updated_at=now()-interval '10 minutes' WHERE id=$1", [stale.invoice]);
  clock = Date.now();
  const closed: any = await billing.runCycle();
  assert.equal(closed.voided, 1);
  assert.equal((await sql.query('SELECT status FROM billing_invoices WHERE id=$1', [stale.invoice])).rows[0].status, 'void');
});

test('admins see which provider is active and whether keys are set, never the keys', async () => {
  const view: any = await billing.adminView(admin);
  assert.equal(view.server.provider, 'paystack');
  assert.deepEqual(view.server.paystack, { secretKeySet: true, publicKeySet: true, ready: true, problem: null, webhookPath: '/api/billing/paystack/webhook', callbackPath: '/api/billing/paystack/callback' });
  assert.equal(JSON.stringify(view).includes(SECRET), false);
  const row = view.invoices.find((i: any) => i.provider === 'paystack');
  assert.match(row.paystackReference, /^mtl-plan-/);
  const woo = new BillingService(database as any, { env: { MATLAO_BILLING_MODE: 'test', APP_ORIGIN: 'https://staging.example.test' }, now: () => clock });
  const plain: any = await woo.adminView(admin);
  assert.equal(plain.server.provider, 'woocommerce');
  assert.deepEqual([plain.server.paystack.secretKeySet, plain.server.paystack.ready, plain.server.paystack.problem], [false, false, null]);
  assert.equal(((await billing.catalog()) as any).checkout.provider, 'paystack');
});

test('EA-056: only Paystack checkout pages count as payment pages, wherever the address comes from', async () => {
  const { isPaystackCheckoutUrl } = await import('../dist/billing/paystack.js');
  for (const good of ['https://checkout.paystack.com/abc', 'https://paystack.com/pay/x', 'https://checkout.paystack.co/abc']) assert.equal(isPaystackCheckoutUrl(good), true, good);
  for (const bad of ['http://checkout.paystack.com/abc', 'https://checkout.paystack.com.evil.example/abc', 'https://evilpaystack.com/x', 'https://evil.example/checkout.paystack.com',
    'https://user:pw@checkout.paystack.com/abc', 'https://checkout.paystack.com:8443/abc', 'javascript:alert(1)', '', null, 42]) assert.equal(isPaystackCheckoutUrl(bad), false, String(bad));
});

test('EA-051: refunds are listed per transaction, newest first, and other transactions are dropped', async () => {
  const { PaystackClient } = await import('../dist/billing/paystack.js');
  const seen: string[] = [];
  const paystack = new PaystackClient({ secretKey: 'sk_test_x', publicKey: null, mode: 'test', baseUrl: 'https://api.paystack.co' }, (async (url: string) => {
    seen.push(url);
    return Response.json({ status: true, data: [
      { id: 3, status: 'pending', amount: 500, currency: 'GHS', transaction: 77, created_at: '2027-01-02T00:00:00Z' },
      { id: 9, status: 'processed', amount: 500, currency: 'GHS', transaction: 77, refunded_at: '2027-01-03T00:00:00Z' },
      { id: 12, status: 'processed', amount: 500, currency: 'GHS', transaction: 78 },
    ] });
  }) as any);
  const list = await paystack.refunds(77);
  assert.deepEqual(list.map((r: any) => [r.id, r.status]), [[9, 'processed'], [3, 'pending']]);
  assert.match(seen[0], /\/refund\?transaction=77&/);
  assert.deepEqual(await paystack.refunds(0), []);
});
