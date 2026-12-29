import 'reflect-metadata';
import test, { before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createHmac, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { walletThroughMedusa } from '../dist/billing/medusa-plans.js';
import { WalletService } from '../dist/wallet/wallet.service.js';

// M-150 addendum: wallet top-ups through CETECH's Medusa, with a fake Medusa that follows the plan
// payment contract. Credit only after the exact amount was read back as paid, once.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const SECRET = 'plans-secret-'.padEnd(48, 'x');
const env = { MATLAO_BILLING_MODE: 'test', MATLAO_BILLING_PROVIDER: 'medusa', MATLAO_WALLET_TOPUPS: 'test', MATLAO_PLANS_MEDUSA_URL: 'https://medusa.example.test', MATLAO_PLANS_SECRET: SECRET, APP_ORIGIN: 'https://staging.example.test' };

const payments = new Map<string, any>();
const starts: any[] = [];
let down = false;
let mode = 'test';
let refuseStart = false;
const fetcher = async (url: string, init: any) => {
  const { pathname } = new URL(url);
  if (down) return new Response('down', { status: 502 });
  if (pathname === '/matlao/plan-payments') {
    const body = JSON.parse(init.body);
    starts.push(body);
    if (refuseStart) return Response.json({ message: 'interval must be one of monthly, quarterly, annual.' }, { status: 400 });
    if (!payments.has(body.invoice_id)) {
      const n = payments.size + 1;
      payments.set(body.invoice_id, { ...body, status: 'awaiting_payment', payment_url: `https://checkout.paystack.com/ac${n}`, reference: `psref${1000 + n}`, order: null, captured_minor: 0, refunded_minor: 0, payment_mode: mode });
    }
    return Response.json({ plan_payment: payments.get(body.invoice_id) });
  }
  const found = payments.get(/^\/matlao\/plan-payments\/([^/]+)\/check$/.exec(pathname)?.[1] ?? '');
  return found ? Response.json({ plan_payment: found }) : Response.json({ message: 'No plan payment for this invoice.' }, { status: 404 });
};
const make = (changes: Record<string, string> = {}) => {
  const billing = new BillingService(database as any, { env: { ...env, ...changes }, fetcher: fetcher as any });
  return { billing, wallet: new WalletService(database as any, billing, { env: { ...env, ...changes }, fetcher: fetcher as any }) };
};
const { billing, wallet } = make();

const set = (id: string, change: Record<string, unknown>) => Object.assign(payments.get(id), change);
const pay = (id: string, change: Record<string, unknown> = {}) => set(id, { status: 'paid', payment_url: null, order: { id: `order_${id}`, display_id: 77 }, captured_minor: payments.get(id).amount_minor, ...change });
const message = (id: string, topic = 'plan.paid') => {
  const body = JSON.stringify({ id: randomUUID(), topic, occurred_at: new Date().toISOString(), invoice_id: id });
  const stamp = String(Math.floor(Date.now() / 1000));
  return billing.medusaWebhook(Buffer.from(body), { 'x-medusa-timestamp': stamp, 'x-medusa-signature': createHmac('sha256', SECRET).update(`${stamp}.${body}`).digest('base64') });
};
const row = async (id: string) => (await sql.query('SELECT * FROM wallet_topups WHERE id=$1', [id])).rows[0];
const age = (id: string, updated: string, created = updated) => sql.query('UPDATE wallet_topups SET updated_at=now()-$2::interval,created_at=now()-$3::interval,provider_checked_at=NULL WHERE id=$1', [id, updated, created]);
let who: any;
const top = (amount = 50, from = wallet) => from.startTopUp(who, { amount, acceptRules: true }) as Promise<any>;
const balance = async () => ((await wallet.view(who)) as any).balanceMinor;
const newMember = async (email: string | null) => {
  const member = { identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName: 'Ama Mensah' };
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [member.accountId, member.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [member.identityId, 'https://users.example.test', member.identityId, member.accountId, member.displayName, email]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [member.identityId, member.accountId]);
  return member;
};

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await pg.exec(await readFile(new URL('0165_wallet_topups_medusa.sql', dir), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
});
beforeEach(async () => { down = false; mode = 'test'; refuseStart = false; who = await newMember(`${randomUUID()}@example.test`); });

test('a top-up asks Medusa for the exact amount and is credited once, however often it is reported', async () => {
  const started = await top(50);
  assert.match(started.paymentUrl, /^https:\/\/checkout\.paystack\.com\//);
  const { email, ...asked } = starts.at(-1);
  assert.deepEqual(asked, { invoice_id: started.id, plan: 'Wallet', interval: 'once', kind: 'top_up', amount_minor: 5000, currency: 'GHS', name: 'Ama Mensah' });
  assert.match(email, /@example\.test$/);
  assert.equal(await balance(), 0);
  pay(started.id);
  await Promise.all([message(started.id), message(started.id), wallet.topUpOf(who, started.id)]);
  assert.equal(await billing.medusaReturnUrl(payments.get(started.id).reference), 'https://staging.example.test/wallet/?payment=paid');
  assert.equal(await balance(), 5000);
  assert.equal(Number((await row(started.id)).medusa_display_id), 77);
});

test('the return page never credits an unpaid top-up, and an unknown reference stays with plans', async () => {
  const started = await top();
  assert.match(await billing.medusaReturnUrl(payments.get(started.id).reference), /\/wallet\/\?payment=pending$/);
  assert.equal(await balance(), 0);
  assert.match(await billing.medusaReturnUrl('nobodys-reference'), /\/plans\/\?payment=unknown$/);
});

test('a lost message is found by the worker', async () => {
  const started = await top();
  pay(started.id);
  await age(started.id, '5 minutes');
  assert.equal((await wallet.tick()).reconciled, 1);
  assert.equal(await balance(), 5000);
});

test('while Medusa confirms, the payment link goes away and nothing can be replaced or cancelled', async () => {
  const started = await top();
  set(started.id, { status: 'confirming' });
  await assert.rejects(message(started.id), /Please retry/);
  const pending = ((await wallet.view(who)) as any).pending[0];
  assert.deepEqual([pending.confirming, pending.paymentUrl], [true, null]);
  await assert.rejects(top(20), /do not pay again/);
  await assert.rejects(wallet.cancelTopUp(who, started.id), /do not pay again/);
  await sql.query("UPDATE wallet_topups SET updated_at=now()-interval '5 minutes',provider_unsettled_since=now()-interval '25 hours' WHERE id=$1", [started.id]);
  await wallet.tick();
  assert.equal((await row(started.id)).status, 'needs_review');
});

test('a top-up that was just paid is credited before another starts, and an outage changes nothing', async () => {
  const started = await top();
  down = true;
  await assert.rejects(top(20), /nothing was changed/);
  await assert.rejects(wallet.cancelTopUp(who, started.id), /nothing was changed/);
  assert.equal((await row(started.id)).status, 'awaiting_payment');
  down = false;
  pay(started.id);
  await assert.rejects(top(20), /has arrived/);
  assert.equal(await balance(), 5000);
});

test('paid after it was cancelled, or a day too late, goes to staff and is not credited', async () => {
  const cancelled = await top();
  await wallet.cancelTopUp(who, cancelled.id);
  pay(cancelled.id);
  await age(cancelled.id, '20 minutes');
  await wallet.tick();
  assert.match((await row(cancelled.id)).note, /Paid after it was replaced or cancelled/);
  who = await newMember('late@example.test');
  const late = await top();
  await age(late.id, '5 minutes', '25 hours');
  await wallet.tick();
  assert.equal((await row(late.id)).status, 'void');
  pay(late.id);
  await message(late.id);
  assert.equal((await row(late.id)).status, 'needs_review');
  assert.equal(await balance(), 0);
});

test('wrong amounts, wrong money and refused payments go to staff', async () => {
  for (const [change, note] of [
    [{ captured_minor: 4900 }, /does not match/], [{ amount_minor: 4900, captured_minor: 4900 }, /does not match/], [{ currency: 'USD' }, /does not match/],
    [{ payment_mode: 'live' }, /real money, but Matlao is in test mode/], [{ payment_mode: null }, /cannot say/], [{ status: 'refused', order: null, captured_minor: 0 }, /another amount/],
  ] as const) {
    who = await newMember(`${randomUUID()}@example.test`);
    const started = await top();
    pay(started.id, change);
    await message(started.id);
    const now = await row(started.id);
    assert.equal(now.status, 'needs_review');
    assert.match(now.note, note);
    assert.equal(await balance(), 0);
  }
});

test('a refund after the credit goes to staff; one before it closes the top-up', async () => {
  const credited = await top();
  pay(credited.id);
  await message(credited.id);
  set(credited.id, { status: 'refunded', refunded_minor: 5000 });
  await age(credited.id, '20 minutes');
  await wallet.tick();
  assert.match((await row(credited.id)).note, /Refunded in Medusa \(GHS 50\.00\) after the wallet was credited/);
  who = await newMember('early@example.test');
  const early = await top();
  pay(early.id, { status: 'refunded', refunded_minor: 5000 });
  await message(early.id, 'plan.refunded');
  assert.equal((await row(early.id)).status, 'void');
  assert.equal(await balance(), 0);
});

test('nothing is left open when Medusa refuses, answers with the wrong money, or there is no email', async () => {
  refuseStart = true;
  await assert.rejects(top(), /Nothing was charged/);
  refuseStart = false; mode = 'live';
  await assert.rejects(top(), /Nothing was charged/);
  mode = 'test';
  const member = who;
  who = await newMember(null);
  await assert.rejects(top(), /email address/);
  for (const m of [member, who]) assert.equal((await sql.query("SELECT 1 FROM wallet_topups WHERE account_id=$1 AND status<>'void'", [m.accountId])).rows.length, 0);
});

test('live billing does not open real top-ups by itself, and a mistyped setting keeps them closed', async () => {
  const paystack = { PAYSTACK_SECRET_KEY: 'sk_test_walletsecret' };
  for (const changes of [{ MATLAO_BILLING_MODE: 'live' }, { MATLAO_WALLET_TOPUPS: 'live' }, { MATLAO_WALLET_TOPUPS: 'yes', ...paystack }, { MATLAO_PLANS_SECRET: '' }]) {
    const other = make(changes).wallet;
    assert.equal(((await other.view(who)) as any).topUp.available, false);
    await assert.rejects(top(50, other), /not open yet/);
  }
  assert.equal(walletThroughMedusa({ ...env, MATLAO_BILLING_MODE: 'live', MATLAO_WALLET_TOPUPS: 'live' } as any), 'open');
  assert.equal(walletThroughMedusa({ ...env, MATLAO_WALLET_TOPUPS: '' } as any), 'off');
});

test('an order cancelled without a refund always goes to staff, also after the top-up was closed', async () => {
  for (const step of ['waiting', 'closed', 'credited']) {
    who = await newMember(`${randomUUID()}@example.test`);
    const started = await top();
    if (step === 'closed') await wallet.cancelTopUp(who, started.id);
    if (step === 'credited') { pay(started.id); await message(started.id); }
    pay(started.id, { status: 'cancelled' });
    await message(started.id, 'plan.cancelled');
    const now = await row(started.id);
    assert.equal(now.status, 'needs_review', step);
    assert.match(now.note, step === 'credited' ? /cancelled after the wallet was credited/ : /cancelled without a refund/);
  }
});

test('money that arrives for a closed top-up and is never finished reaches staff after a day', async () => {
  const started = await top();
  await wallet.cancelTopUp(who, started.id);
  set(started.id, { status: 'confirming' });
  await age(started.id, '20 minutes');
  await wallet.tick();
  assert.equal((await row(started.id)).status, 'void');
  await sql.query("UPDATE wallet_topups SET provider_checked_at=NULL,provider_unsettled_since=now()-interval '25 hours' WHERE id=$1", [started.id]);
  await wallet.tick();
  assert.match((await row(started.id)).note, /has not finished the order for a day/);
});

test('a test credit is questioned once the server takes real money', async () => {
  const started = await top();
  pay(started.id);
  await message(started.id);
  await age(started.id, '20 minutes');
  await make({ MATLAO_BILLING_MODE: 'live', MATLAO_WALLET_TOPUPS: 'live' }).wallet.tick();
  assert.match((await row(started.id)).note, /test payment, but the wallet was credited/);
});
