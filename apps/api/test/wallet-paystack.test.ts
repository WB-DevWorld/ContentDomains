import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createHmac, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { WalletService } from '../dist/wallet/wallet.service.js';

// M-142: wallet top-ups through Paystack's hosted page. Credit only after Matlao verified the
// transaction with Paystack, with the same amount and currency, once.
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
const ama = actor('Ama Mensah');
const kofi = actor('Kofi Owusu');
const noMail = actor('No email');
const SECRET = 'sk_test_walletsecret';
const env = { MATLAO_BILLING_MODE: 'test', MATLAO_BILLING_PROVIDER: 'paystack', PAYSTACK_SECRET_KEY: SECRET, APP_ORIGIN: 'https://staging.example.test' };

// A fake Paystack: initialize stores the transaction; verify answers what the test set.
const txns = new Map<string, any>();
const calls: string[] = [];
let down = false;
const fetcher = async (url: string, init: any) => {
  const path = new URL(url).pathname;
  calls.push(`${init.method} ${path}`);
  if (down) return new Response('down', { status: 503 });
  if (init.method === 'POST' && path === '/transaction/initialize') {
    const body = JSON.parse(init.body);
    txns.set(body.reference, { id: txns.size + 1, status: 'abandoned', reference: body.reference, amount: Number(body.amount), currency: body.currency, domain: 'test', channel: null, callback: body.callback_url, metadata: body.metadata });
    return Response.json({ status: true, data: { authorization_url: `https://checkout.paystack.com/${body.reference}`, access_code: 'x', reference: body.reference } });
  }
  const verify = /^\/transaction\/verify\/(.+)$/.exec(path);
  if (verify) {
    const txn = txns.get(decodeURIComponent(verify[1]));
    return txn ? Response.json({ status: true, data: txn }) : Response.json({ status: false }, { status: 404 });
  }
  return new Response('missing', { status: 404 });
};
const billing = new BillingService(database as any, { env, fetcher: fetcher as any });
const wallet = new WalletService(database as any, billing, { env, fetcher: fetcher as any });

const sign = (body: string) => createHmac('sha512', SECRET).update(body).digest('hex');
const hook = (reference: string) => {
  const body = JSON.stringify({ event: 'charge.success', data: { reference } });
  return billing.paystackWebhook(Buffer.from(body), { 'x-paystack-signature': sign(body) });
};
const pay = (reference: string, patch: Record<string, unknown> = {}) => Object.assign(txns.get(reference), { status: 'success', channel: 'mobile_money', ...patch });
const balance = async (who: { accountId: string }) => ((await wallet.view(who as any)) as any).balanceMinor;
const ref = (topUp: { id: string }) => `mtl-wallet-${topUp.id}`;

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const account of [ama, kofi, noMail]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)',
      [account.identityId, 'https://w.example.test', account.identityId, account.accountId, account.displayName, account === noMail ? null : `${account.identityId.slice(0, 8)}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
});

test('with Paystack as the provider, top-ups are open and go to Paystack’s hosted page', async () => {
  const view = await wallet.view(ama as any) as any;
  assert.equal(view.topUp.available, true);
  assert.equal(view.topUp.reason, null);
  const top = await wallet.startTopUp(ama as any, { amount: '50', acceptRules: true }) as any;
  assert.equal(top.status, 'awaiting_payment');
  assert.equal(top.simulated, false);
  assert.match(top.paymentUrl, /^https:\/\/checkout\.paystack\.com\//);
  const txn = txns.get(ref(top));
  assert.equal(txn.amount, 5000);
  assert.equal(txn.currency, 'GHS');
  assert.equal(txn.callback, 'https://staging.example.test/api/wallet/paystack/callback');
  assert.equal(await balance(ama), 0, 'nothing is credited before payment');
});

test('a browser return before payment credits nothing; a verified payment credits once', async () => {
  const top = (await wallet.view(ama as any) as any).pending[0];
  assert.equal(await wallet.paystackReturn(ref(top)), 'abandoned');
  assert.equal(wallet.returnUrl('abandoned'), 'https://staging.example.test/wallet/?payment=pending');
  pay(ref(top));
  assert.equal(await wallet.paystackReturn(ref(top)), 'paid');
  assert.equal(await balance(ama), 5000);
  const again = await hook(ref(top)) as any;
  assert.equal(again.received, true);
  assert.equal(await balance(ama), 5000, 'a repeated webhook changes nothing');
  const row = (await sql.query('SELECT status,payment_method FROM wallet_topups WHERE id=$1', [top.id])).rows[0];
  assert.deepEqual(row, { status: 'paid', payment_method: 'Mobile Money (Paystack)' });
});

test('a signed webhook credits a top-up; a forged signature is refused', async () => {
  const top = await wallet.startTopUp(kofi as any, { amount: 20, acceptRules: true }) as any;
  const body = JSON.stringify({ event: 'charge.success', data: { reference: ref(top) } });
  await assert.rejects(billing.paystackWebhook(Buffer.from(body), { 'x-paystack-signature': 'a'.repeat(128) }), /Signature/);
  pay(ref(top), { channel: 'card' });
  await hook(ref(top));
  assert.equal(await balance(kofi), 2000);
});

test('a payment that does not match the top-up is held for staff, not credited', async () => {
  const top = await wallet.startTopUp(kofi as any, { amount: 30, acceptRules: true }) as any;
  pay(ref(top), { amount: 100 });
  await hook(ref(top));
  assert.equal(await balance(kofi), 2000);
  const row = (await sql.query('SELECT status,note FROM wallet_topups WHERE id=$1', [top.id])).rows[0];
  assert.equal(row.status, 'needs_review');
  assert.match(row.note, /does not match/);
});

test('a live-mode payment never credits a test server', async () => {
  const top = await wallet.startTopUp(ama as any, { amount: 10, acceptRules: true }) as any;
  pay(ref(top), { domain: 'live' });
  await wallet.paystackReturn(ref(top));
  assert.equal(await balance(ama), 5000);
  assert.equal((await sql.query('SELECT status FROM wallet_topups WHERE id=$1', [top.id])).rows[0].status, 'needs_review');
});

test('a failed payment closes the top-up; Paystack being down changes nothing', async () => {
  const top = await wallet.startTopUp(kofi as any, { amount: 15, acceptRules: true }) as any;
  down = true;
  assert.equal(await wallet.paystackReturn(ref(top)), 'unavailable');
  down = false;
  pay(ref(top), { status: 'failed' });
  assert.equal(await wallet.paystackReturn(ref(top)), 'failed');
  assert.equal((await sql.query('SELECT status FROM wallet_topups WHERE id=$1', [top.id])).rows[0].status, 'void');
});

test('unknown or foreign references are not the wallet’s', async () => {
  assert.equal(await wallet.paystackReference('mtl-intel-123456'), null);
  assert.equal(await wallet.paystackReturn(`mtl-wallet-${randomUUID()}`), 'unknown');
  assert.equal(await wallet.paystackReturn('../etc'), 'unknown');
});

test('the worker verifies waiting top-ups and closes ones nobody paid within a day', async () => {
  const top = await wallet.startTopUp(ama as any, { amount: 12, acceptRules: true }) as any;
  pay(ref(top));
  await sql.query("UPDATE wallet_topups SET updated_at=now()-interval '5 minutes' WHERE id=$1", [top.id]);
  const done = await wallet.tick();
  assert.equal(done.reconciled, 1);
  assert.equal(await balance(ama), 6200);
  const stale = await wallet.startTopUp(ama as any, { amount: 8, acceptRules: true }) as any;
  await sql.query("UPDATE wallet_topups SET created_at=now()-interval '2 days',updated_at=now()-interval '5 minutes' WHERE id=$1", [stale.id]);
  await wallet.tick();
  assert.equal((await sql.query('SELECT status FROM wallet_topups WHERE id=$1', [stale.id])).rows[0].status, 'void');
});

test('without an email Paystack cannot start, and nothing is left open', async () => {
  await assert.rejects(wallet.startTopUp(noMail as any, { amount: 10, acceptRules: true }), /email address/);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM wallet_topups WHERE account_id=$1 AND status IN ('open','awaiting_payment')", [noMail.accountId])).rows[0].n, 0);
});

test('with WooCommerce as the provider, Paystack is not used for new top-ups', async () => {
  const woo = new WalletService(database as any, null, { env: { ...env, MATLAO_BILLING_PROVIDER: 'woocommerce' }, fetcher: fetcher as any });
  const view = await woo.view(kofi as any) as any;
  assert.equal(view.topUp.available, false);
  assert.match(view.topUp.reason, /not connected/);
});

test('while plans go through Medusa, Paystack still takes test top-ups, and real ones stay closed', async () => {
  const medusa = { ...env, MATLAO_BILLING_PROVIDER: 'medusa' };
  const test = new WalletService(database as any, null, { env: medusa, fetcher: fetcher as any });
  assert.equal(((await test.view(kofi as any)) as any).topUp.available, true);
  for (const change of [{ MATLAO_BILLING_MODE: 'live', PAYSTACK_SECRET_KEY: SECRET.replace('sk_test_', 'sk_live_') }, { PAYSTACK_SECRET_KEY: '' }]) {
    const closed = new WalletService(database as any, null, { env: { ...medusa, ...change }, fetcher: fetcher as any });
    assert.match(((await closed.view(kofi as any)) as any).topUp.reason, /not connected/);
    await assert.rejects(closed.startTopUp(kofi as any, { amount: 10, acceptRules: true }), /not connected/);
  }
});
