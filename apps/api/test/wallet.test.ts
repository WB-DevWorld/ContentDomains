import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createHmac, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { WalletService } from '../dist/wallet/wallet.service.js';
import { parseWalletSettings, DEFAULT_WALLET_SETTINGS } from '../dist/wallet/wallet-ledger.js';

// M-100: the Matlao wallet. Credit for plans and Promote; no withdrawal, no refund.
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
const staff = actor('Wallet admin');
const ama = actor('Ama Mensah');
const kofi = actor('Kofi Owusu');
const editor = { ...actor('Editor'), accountId: ama.accountId };
const curated = actor('Curated account');
const SECRET = 'webhook-secret';
const wooEnv = { MATLAO_BILLING_MODE: 'test', WOOCOMMERCE_URL: 'https://staging-headless.example.test', WOOCOMMERCE_CONSUMER_KEY: 'ck_x', WOOCOMMERCE_CONSUMER_SECRET: 'cs_x', WOOCOMMERCE_WEBHOOK_SECRET: SECRET, APP_ORIGIN: 'https://staging.example.test' };
const simEnv = { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test' };

const orders = new Map<number, any>();
let nextOrder = 500;
const fetcher = async (url: string, init: any) => {
  const path = new URL(url).pathname.replace('/wp-json/wc/v3', '');
  if (init.method === 'POST' && path === '/orders') {
    const body = JSON.parse(init.body);
    const order = { id: nextOrder++, status: 'pending', currency: body.currency, total: body.fee_lines[0].total, order_key: 'wc_order_' + nextOrder, meta_data: body.meta_data, payment_method: 'momo', payment_method_title: 'Mobile money' };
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
const billing = new BillingService(database as any, { env: wooEnv, fetcher: fetcher as any });
const wooWallet = new WalletService(database as any, billing, { env: wooEnv, fetcher: fetcher as any });
const simBilling = new BillingService(database as any, { env: simEnv });
const simWallet = new WalletService(database as any, simBilling, { env: simEnv });
const prodWallet = new WalletService(database as any, null, { env: { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://matlao.com' } });

function sign(body: string) { return createHmac('sha256', SECRET).update(body).digest('base64'); }
async function deliver(orderId: number, delivery = randomUUID()) {
  const body = JSON.stringify({ id: orderId });
  return billing.webhook(Buffer.from(body), { 'x-wc-webhook-signature': sign(body), 'x-wc-webhook-delivery-id': delivery, 'x-wc-webhook-topic': 'order.updated' });
}
const balance = async (who: { accountId: string }) => ((await simWallet.view(who as any)) as any).balanceMinor;

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const account of [staff, ama, kofi, curated]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://w.example.test', account.identityId, account.accountId, account.displayName, `${account.identityId.slice(0, 8)}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [editor.identityId, 'https://w.example.test', editor.identityId, ama.accountId, 'Editor']);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'editor')", [editor.identityId, ama.accountId]);
  await sql.query('UPDATE accounts SET managed=true WHERE id=$1', [curated.accountId]);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [staff.identityId]);
});

test('settings are validated; the wallet is on by default', () => {
  assert.equal(DEFAULT_WALLET_SETTINGS.enabled, true);
  assert.throws(() => parseWalletSettings({ ...DEFAULT_WALLET_SETTINGS, maximumBalanceMinor: 100 }), /maximumBalanceMinor/);
  assert.throws(() => parseWalletSettings({ ...DEFAULT_WALLET_SETTINGS, presetsMinor: [1] }), /preset/);
});

test('a simulated top-up on staging needs the rules accepted, then credits once', async () => {
  const view: any = await simWallet.view(ama as any);
  assert.deepEqual([view.balanceMinor, view.topUp.available, view.topUp.simulated], [0, true, true]);
  assert.match(view.rules.join(' '), /cannot be withdrawn/);
  await assert.rejects(simWallet.startTopUp(ama as any, { amount: '50' }), /cannot be withdrawn or refunded/);
  await assert.rejects(simWallet.startTopUp(ama as any, { amount: '1', acceptRules: true }), /Top up between/);
  await assert.rejects(simWallet.startTopUp(editor as any, { amount: '50', acceptRules: true }), /Only the account owner/);
  await assert.rejects(simWallet.startTopUp(curated as any, { amount: '50', acceptRules: true }), /account manager/);
  const top: any = await simWallet.startTopUp(ama as any, { amount: '50', acceptRules: true });
  assert.deepEqual([top.status, top.amountMinor, top.simulated], ['awaiting_payment', 5000, true]);
  assert.equal(await balance(ama), 0, 'nothing is credited before payment');
  await simWallet.simulateTopUp(ama as any, top.id);
  await assert.rejects(simWallet.simulateTopUp(ama as any, top.id), /can no longer/);
  assert.equal(await balance(ama), 5000);
  const after: any = await simWallet.view(editor as any);
  assert.deepEqual([after.balanceMinor, after.canTopUp, after.entries[0].kind, after.entries[0].simulated], [5000, false, 'top_up', true]);
});

test('production refuses simulation, and a wallet has a maximum balance', async () => {
  await assert.rejects(prodWallet.startTopUp(kofi as any, { amount: '50', acceptRules: true }), /not switched on/);
  await assert.rejects(prodWallet.simulateTopUp(kofi as any, randomUUID()), /only available on staging/);
  await simWallet.updateSettings(staff as any, { ...DEFAULT_WALLET_SETTINGS, maximumBalanceMinor: 200000 });
  await assert.rejects(simWallet.startTopUp(ama as any, { amount: '2000', acceptRules: true }), /can hold up to GHS 2000.00. You can add GHS 1950.00 more/);
  await assert.rejects(simWallet.updateSettings(ama as any, DEFAULT_WALLET_SETTINGS), /admin role/);
  await simWallet.updateSettings(staff as any, DEFAULT_WALLET_SETTINGS);
});

test('plans can be paid from the wallet without the payment service; a short balance is refused', async () => {
  await assert.rejects(simBilling.choose(kofi as any, { plan: 'Basic', interval: 'monthly', payWith: 'wallet' }), /Your wallet has GHS 0.00/);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM billing_invoices WHERE account_id=$1", [kofi.accountId])).rows[0].n, 0, 'a refused payment leaves no invoice');
  // The plan checkout switch is off here; the wallet does not need it.
  const paid: any = await simBilling.choose(ama as any, { plan: 'Basic', interval: 'monthly', payWith: 'wallet' });
  assert.deepEqual([paid.action, paid.paidFrom], ['paid', 'wallet']);
  assert.equal((await sql.query('SELECT plan FROM accounts WHERE id=$1', [ama.accountId])).rows[0].plan, 'Basic');
  const invoice = (await sql.query("SELECT status,payment_method,simulated FROM billing_invoices WHERE id=$1", [paid.invoice])).rows[0];
  assert.deepEqual([invoice.status, invoice.payment_method, invoice.simulated], ['paid', 'Matlao wallet', true]);
  assert.equal(await balance(ama), 5000 - 4000);
  await assert.rejects(simBilling.choose(editor as any, { plan: 'Plus', interval: 'monthly', payWith: 'wallet' }), /account owner/);
});

test('a WooCommerce top-up is credited only after the paid order is read back, once', async () => {
  const top: any = await wooWallet.startTopUp(kofi as any, { amount: '20.50', acceptRules: true });
  assert.ok(top.paymentUrl);
  const order = [...orders.values()].find((o) => o.meta_data.some((m: any) => m.key === '_matlao_wallet_topup' && m.value === top.id));
  assert.equal(order.total, '20.50');
  await deliver(order.id);
  assert.equal(await balance(kofi), 0, 'pending is not paid');
  Object.assign(order, { status: 'on-hold' });
  await deliver(order.id);
  assert.equal(await balance(kofi), 0, 'manual MoMo on hold is not paid');
  Object.assign(order, { status: 'processing' });
  await deliver(order.id);
  await deliver(order.id);
  assert.equal(await balance(kofi), 2050);
  const entry = (await sql.query("SELECT simulated FROM wallet_entries WHERE account_id=$1", [kofi.accountId])).rows;
  assert.deepEqual(entry.map((e: any) => e.simulated), [false]);
  // A wrong amount goes to staff, never to the balance.
  const wrong: any = await wooWallet.startTopUp(kofi as any, { amount: '10', acceptRules: true });
  const wrongOrder = [...orders.values()].find((o) => o.meta_data.some((m: any) => m.value === wrong.id));
  Object.assign(wrongOrder, { status: 'processing', total: '1.00' });
  await deliver(wrongOrder.id);
  assert.equal(await balance(kofi), 2050);
  assert.equal((await sql.query('SELECT status FROM wallet_topups WHERE id=$1', [wrong.id])).rows[0].status, 'needs_review');
});

test('admins see totals and can correct a balance with a reason; members cannot', async () => {
  await assert.rejects(simWallet.adminView(ama as any), /staff role/);
  await assert.rejects(simWallet.adjust(staff as any, { accountId: kofi.accountId, amount: '5', reason: 'x' }), /reason/);
  await assert.rejects(simWallet.adjust(staff as any, { accountId: kofi.accountId, amount: '-100', reason: 'Correcting a test' }), /holds GHS 20.50/);
  const view: any = await simWallet.adjust(staff as any, { accountId: kofi.accountId, amount: '-0.50', reason: 'Correcting a test' });
  assert.equal(await balance(kofi), 2000);
  assert.ok(view.totals.length >= 1);
  assert.equal(view.recent[0].kind, 'adjustment');
  const audit = await sql.query("SELECT count(*)::int AS n FROM audit_events WHERE action='wallet.adjusted' AND actor_id=$1", [staff.identityId]);
  assert.equal(audit.rows[0].n, 1);
});
