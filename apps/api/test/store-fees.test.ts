import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { PAID_CLICKS_PER_SOURCE, ShopController } from '../dist/shop/shop.controller.js';
import { ShopService } from '../dist/shop/shop.service.js';
import { parseTerms, rateAmount } from '../dist/shop/store-billing.js';

// M-117 addendum (owner, 14 Dec 2026 20:51 and 21:00 UTC): connected stores pay a monthly
// fee and commission, prepaid from the owner's wallet. Send-out stores pay per click, on
// tracked sales, or both, each with a percentage or fixed rate.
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
const staff = actor('Matlao Admin');
const wigOwner = actor('Wig House owner');
const cetechOwner = actor('CETECH owner');
const buyer = actor('Esi Buyer');

const U = (n: number) => String(n).padStart(26, '0').replace(/^0/, 'A');
const P1 = `prod_${U(1)}`; const V1 = `variant_${U(11)}`;
const medusaProducts = [
  { id: P1, title: 'Cordless drill 18 V', status: 'published', handle: 'cordless-drill', metadata: { company: 'cb', company_name: 'Consolidated Businesses', owner: 'cetech', owner_name: 'CETECH' }, options: [{ id: 'o1', title: 'Default', values: [{ value: 'Default' }] }],
    variants: [{ id: V1, manage_inventory: true, inventory_quantity: 40, calculated_price: { calculated_amount: 450, currency_code: 'ghs' }, options: [{ value: 'Default', option: { title: 'Default' } }] }] },
];
const wooStoreProducts = [
  { id: 7, name: 'Lace wig', permalink: 'https://wigs.example.test/product/lace-wig/', is_in_stock: true, prices: { price: '125000', currency_code: 'GHS', currency_minor_unit: 2 } },
];
let cartNo = 0;
let complete: any = { type: 'cart', error: { message: 'not yet' } };
const fetcher = async (url: string, init: any = {}) => {
  const parsed = new URL(url);
  const method = init.method ?? 'GET';
  if (parsed.host === 'cetech.example.test') {
    if (parsed.pathname === '/store/regions') return Response.json({ regions: [{ id: 'reg_gh', currency_code: 'ghs' }] });
    if (parsed.pathname === '/store/products') return Response.json({ products: medusaProducts, count: 1 });
    if (parsed.pathname === '/store/carts' && method === 'POST') return Response.json({ cart: { id: `cart_${++cartNo}`, total: 0 } });
    if (parsed.pathname === '/store/shipping-options') return Response.json({ shipping_options: [{ id: 'so_cp', name: 'Pickup', amount: 0, type: { code: 'cb-pickup' } }] });
    if (/\/shipping-methods$/.test(parsed.pathname)) return Response.json({ cart: { id: parsed.pathname.split('/')[3], total: 450, shipping_total: 0 } });
    if (parsed.pathname === '/store/payment-collections') return Response.json({ payment_collection: { id: 'pay_1' } });
    if (/payment-sessions$/.test(parsed.pathname)) return Response.json({ payment_collection: { payment_sessions: [{ provider_id: 'pp_matlao-paystack_paystack', data: { paystackTxAuthorizationUrl: 'https://checkout.paystack.com/x' } }] } });
    if (/\/complete$/.test(parsed.pathname)) return Response.json(complete);
  }
  if (parsed.host === 'wigs.example.test' && parsed.pathname === '/wp-json/wc/store/v1/products') return Response.json(wooStoreProducts);
  return new Response('missing', { status: 404 });
};
const env = {
  MATLAO_BILLING_MODE: 'test', APP_ORIGIN: 'https://staging.example.test',
  MATLAO_SHOP_STORES: JSON.stringify([
    { key: 'cetech', kind: 'medusa', mode: 'sell', label: 'CETECH', url: 'https://cetech.example.test', publishableKey: 'pk_0123456789abcdef0123' },
    { key: 'wigs', kind: 'woocommerce', mode: 'redirect', label: 'Wig House', url: 'https://wigs.example.test' },
  ]),
};
let clock = Date.parse('2026-12-14T12:00:00Z');
const fresh = () => new ShopService(database as any, null, { env, fetcher: fetcher as any, now: () => clock });
const none = { kind: 'fixed', value: 0 };

async function topUp(accountId: string, minor: number) {
  await sql.query("INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id,simulated) VALUES($1,$2,'top_up',$3,'GHS','test',$4,false)", [randomUUID(), accountId, minor, randomUUID()]);
}
async function balance(accountId: string) {
  return Number(((await sql.query('SELECT coalesce(sum(amount_minor),0)::text AS b FROM wallet_entries WHERE account_id=$1', [accountId])).rows[0] as any).b);
}
async function listedIds(shop: any) { return (await shop.catalog()).products.map((p: any) => p.id); }

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  const all = (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort();
  // Every migration, then this feature's again: they must be safe to run twice.
  for (const name of [...all, '0068_shop_medusa.sql', '0069_store_fees.sql', '0070_store_sales_tracking.sql']) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const [index, account] of [staff, wigOwner, cetechOwner, buyer].entries()) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, `fees${index}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [staff.identityId]);
});

test('rates: a percentage in basis points or a fixed amount; the form refuses nonsense', () => {
  assert.equal(rateAmount({ kind: 'percent', value: 500 }, 125000), 6250);
  assert.equal(rateAmount({ kind: 'percent', value: 333 }, 1001), 33);
  assert.equal(rateAmount({ kind: 'fixed', value: 50 }, 125000), 50);
  assert.equal(rateAmount({ kind: 'percent', value: 0 }, 125000), 0);
  const ok = parseTerms({ ownerAccountId: null, monthlyFeeMinor: 0, saleRate: none, outModel: 'both', clickRate: none, trackedRate: { kind: 'percent', value: 10000 } });
  assert.equal(ok.outModel, 'both');
  assert.throws(() => parseTerms({ monthlyFeeMinor: 0, saleRate: { kind: 'percent', value: 10001 }, outModel: 'none', clickRate: none, trackedRate: none }), /more than 100%/);
  assert.throws(() => parseTerms({ monthlyFeeMinor: -1, saleRate: none, outModel: 'none', clickRate: none, trackedRate: none }), /monthly fee/);
  assert.throws(() => parseTerms({ monthlyFeeMinor: 0, saleRate: none, outModel: 'sometimes', clickRate: none, trackedRate: none }), /how a send-out store pays/);
});

test('only an admin sees or sets store terms', async () => {
  await assert.rejects(fresh().adminStores(buyer as any), /admin role/);
  await assert.rejects(fresh().saveStoreTerms(buyer as any, 'wigs', {}), /admin role/);
  await assert.rejects(fresh().saveStoreTerms(staff as any, 'nostore', {}), /not connected/);
  const listed: any = await fresh().adminStores(staff as any);
  assert.deepEqual(listed.stores.map((s: any) => [s.key, s.terms]), [['cetech', null], ['wigs', null]]);
});

test('monthly fee: prepaid from the owner wallet; an unpaid month hides the store until paid', async () => {
  const shop = fresh();
  // No owner yet: a fee cannot be paid, so the store is not listed.
  await shop.saveStoreTerms(staff as any, 'wigs', { ownerAccountId: null, monthlyFeeMinor: 10000, saleRate: none, outModel: 'none', clickRate: none, trackedRate: none });
  assert.ok(!(await listedIds(shop)).includes('wcs-wigs-7'));
  // An owner with an empty wallet: told once, still hidden.
  const saved: any = await shop.saveStoreTerms(staff as any, 'wigs', { ownerAccountId: wigOwner.accountId, monthlyFeeMinor: 10000, saleRate: none, outModel: 'none', clickRate: none, trackedRate: none });
  assert.equal(saved.standing.listed, false);
  assert.match(saved.standing.reason, /connection fee is not paid/);
  await shop.storeBilling.renewDue();
  const notes = (await sql.query("SELECT title FROM notifications WHERE account_id=$1", [wigOwner.accountId])).rows;
  assert.equal(notes.length, 1);
  // Topped up: the next renewal takes the fee once and lists the store for a month.
  await topUp(wigOwner.accountId, 25000);
  assert.equal(await shop.storeBilling.renewDue(), 1);
  assert.equal(await shop.storeBilling.renewDue(), 0);
  assert.equal(await balance(wigOwner.accountId), 15000);
  assert.ok((await listedIds(shop)).includes('wcs-wigs-7'));
  const terms: any = (await shop.adminStores(staff as any)).stores.find((s: any) => s.key === 'wigs');
  assert.equal(terms.terms.paidUntil, '2027-01-14T12:00:00.000Z');
  assert.equal(terms.collectedMinor, 10000);
  // A month later the next month is taken; after that the wallet is short and the store hides.
  clock = Date.parse('2027-01-14T12:00:01Z');
  shop.storeBilling.forget();
  assert.equal(await shop.storeBilling.renewDue(), 1);
  assert.equal(await balance(wigOwner.accountId), 5000);
  clock = Date.parse('2027-02-14T12:00:01Z');
  shop.storeBilling.forget();
  assert.equal(await shop.storeBilling.renewDue(), 0);
  assert.ok(!(await listedIds(shop)).includes('wcs-wigs-7'));
  await topUp(wigOwner.accountId, 20000);
  assert.equal((await shop.storeStep(staff as any, 'wigs', { action: 'renew' }) as any).renewed, 1);
  assert.ok((await listedIds(shop)).includes('wcs-wigs-7'));
});

test('pay per click: charged once per visitor and product in 30 minutes; a short wallet hides the store', async () => {
  const shop = fresh();
  // Percentage per click is a share of the product's listed price: 1% of GHS 1,250 = GHS 12.50.
  await shop.saveStoreTerms(staff as any, 'wigs', { ownerAccountId: wigOwner.accountId, monthlyFeeMinor: 0, saleRate: none, outModel: 'click', clickRate: { kind: 'percent', value: 100 }, trackedRate: none });
  const start = await balance(wigOwner.accountId);
  const out = await shop.outbound('wcs-wigs-7');
  assert.equal(out?.priceMinor, 125000);
  const first = await shop.storeBilling.click({ storeKey: 'wigs', productId: 'wcs-wigs-7', priceMinor: 125000, accountId: null, visitorHash: 'v1' });
  const again = await shop.storeBilling.click({ storeKey: 'wigs', productId: 'wcs-wigs-7', priceMinor: 125000, accountId: null, visitorHash: 'v1' });
  assert.equal(again.clickId, first.clickId);
  assert.equal(first.tracked, false);
  await shop.storeBilling.click({ storeKey: 'wigs', productId: 'wcs-wigs-7', priceMinor: 125000, accountId: buyer.accountId, visitorHash: 'v2' });
  assert.equal(await balance(wigOwner.accountId), start - 2500);
  // A robot following the link is sent on, but the store pays nothing and no click is kept; a person's click still counts.
  const kept = async () => Number(((await sql.query('SELECT count(*)::text AS n FROM shop_store_clicks')).rows[0] as any).n);
  const clicksBefore = await kept();
  let counted = 0;
  const signedOut = { requireAccount: async () => { throw new Error('signed out'); } };
  const events = { salt: { hash: (address: string, agent: string) => address + agent }, budget: { allow: () => true }, record: async () => { counted += 1; return true; } };
  const controller = new ShopController(shop, signedOut as any, events as any);
  const follow = async (agent?: string) => {
    let sent: unknown[] = [];
    await controller.outbound({ headers: { 'user-agent': agent }, socket: { remoteAddress: '10.0.0.5' } } as any, { redirect: (...args: unknown[]) => { sent = args; } } as any, 'wcs-wigs-7', 'shop');
    return sent;
  };
  for (const agent of ['Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)', undefined]) assert.deepEqual(await follow(agent), [302, 'https://wigs.example.test/product/lace-wig/']);
  assert.deepEqual([counted, await kept(), await balance(wigOwner.accountId)], [0, clicksBefore, start - 2500]);
  assert.deepEqual(await follow('Mozilla/5.0 (Linux; Android 10; K) Chrome/131.0.0.0 Mobile Safari/537.36'), [302, 'https://wigs.example.test/product/lace-wig/']);
  assert.deepEqual([counted, await kept(), await balance(wigOwner.accountId)], [1, clicksBefore + 1, start - 3750]);
  // One connection costs a store a few clicks an hour, whatever browser it says it is; the rest are kept free (M-193).
  const beforeMany = await balance(wigOwner.accountId);
  await topUp(wigOwner.accountId, 50000);
  process.env.AUTH_TRUST_CF_CONNECTING_IP = 'true';
  for (let i = 0; i < 25; i++) assert.equal((await follow(`Mozilla/5.0 (Linux; Android 10; K) Chrome/${100 + i}.0.0.0 Mobile Safari/537.36`))[0], 302);
  assert.equal(await balance(wigOwner.accountId), beforeMany + 50000 - PAID_CLICKS_PER_SOURCE * 1250);
  delete process.env.AUTH_TRUST_CF_CONNECTING_IP;
  assert.equal(await kept(), clicksBefore + 26);
  await topUp(wigOwner.accountId, beforeMany - await balance(wigOwner.accountId));
  // Spend the rest; the next click is owed and the store disappears until settled.
  const clicksLeft = Math.floor((start - 3750) / 1250);
  for (let i = 0; i < clicksLeft + 1; i++) await shop.storeBilling.click({ storeKey: 'wigs', productId: 'wcs-wigs-7', priceMinor: 125000, accountId: null, visitorHash: `w${i}` });
  shop.storeBilling.forget();
  const standing = await shop.storeBilling.standing('wigs');
  assert.equal(standing.listed, false);
  assert.equal(standing.owedMinor, 1250);
  assert.ok(!(await listedIds(shop)).includes('wcs-wigs-7'));
  await topUp(wigOwner.accountId, 5000);
  const settled: any = await shop.storeStep(staff as any, 'wigs', { action: 'settle' });
  assert.equal(settled.owedMinor, 0);
  assert.equal(settled.standing.listed, true);
});

test('tracked sales: the store reports orders from Matlao clicks with its own token; refunds give the commission back', async () => {
  const shop = fresh();
  await topUp(wigOwner.accountId, 10000);
  await shop.saveStoreTerms(staff as any, 'wigs', { ownerAccountId: wigOwner.accountId, monthlyFeeMinor: 0, saleRate: none, outModel: 'tracked', clickRate: none, trackedRate: { kind: 'percent', value: 500 } });
  await assert.rejects(shop.storeBilling.conversion('wigs', 'Bearer nothing', {}), /tracking token/);
  const { token } = await shop.storeStep(staff as any, 'wigs', { action: 'token' }) as any;
  assert.match(token, /^mts_/);
  const stored = (await sql.query("SELECT tracking_token_hash FROM shop_store_terms WHERE store_key='wigs'")).rows[0] as any;
  assert.notEqual(stored.tracking_token_hash, token);
  const click = await shop.storeBilling.click({ storeKey: 'wigs', productId: 'wcs-wigs-7', priceMinor: 125000, accountId: null, visitorHash: 't1' });
  assert.equal(click.tracked, true);
  const auth = `Bearer ${token}`;
  await assert.rejects(shop.storeBilling.conversion('wigs', 'Bearer mts_wrong', { orderId: '1', clickId: click.clickId, status: 'paid', currency: 'GHS', totalMinor: 1 }), /not valid/);
  await assert.rejects(shop.storeBilling.conversion('wigs', auth, { orderId: '501', clickId: randomUUID(), status: 'paid', currency: 'GHS', totalMinor: 125000 }), /did not come from Matlao/);
  await assert.rejects(shop.storeBilling.conversion('wigs', auth, { orderId: '501', clickId: click.clickId, status: 'paid', currency: 'USD', totalMinor: 125000 }), /in GHS/);
  const before = await balance(wigOwner.accountId);
  const paid: any = await shop.storeBilling.conversion('wigs', auth, { orderId: '501', clickId: click.clickId, status: 'paid', currency: 'GHS', totalMinor: 125000 });
  assert.equal(paid.recorded, true);
  assert.equal(paid.commissionMinor, 6250);
  assert.equal(await balance(wigOwner.accountId), before - 6250);
  const repeat: any = await shop.storeBilling.conversion('wigs', auth, { orderId: '501', clickId: click.clickId, status: 'paid', currency: 'GHS', totalMinor: 125000 });
  assert.equal(repeat.recorded, false);
  assert.equal(await balance(wigOwner.accountId), before - 6250);
  const refunded: any = await shop.storeBilling.conversion('wigs', auth, { orderId: '501', clickId: click.clickId, status: 'refunded', currency: 'GHS', totalMinor: 125000 });
  assert.equal(refunded.status, 'refunded');
  assert.equal(await balance(wigOwner.accountId), before);
  // Clicks older than 30 days are not attributed.
  const old = await shop.storeBilling.click({ storeKey: 'wigs', productId: 'wcs-wigs-7', priceMinor: 125000, accountId: null, visitorHash: 't-old' });
  clock += 31 * 86400_000;
  const late: any = await shop.storeBilling.conversion('wigs', auth, { orderId: '502', clickId: old.clickId, status: 'paid', currency: 'GHS', totalMinor: 125000 });
  assert.equal(late.recorded, false);
  assert.match(late.reason, /older than 30 days/);
});

test('sell-here commission is charged when Matlao confirms payment; a short wallet hides the store until settled', async () => {
  const shop = fresh();
  await shop.saveStoreTerms(staff as any, 'cetech', { ownerAccountId: cetechOwner.accountId, monthlyFeeMinor: 0, saleRate: { kind: 'percent', value: 1000 }, outModel: 'none', clickRate: none, trackedRate: none });
  await shop.setQuantity(buyer, `med-cetech-${V1}`, { quantity: 1 });
  const order: any = await shop.checkout(buyer, { method: 'pickup', market: 'GH', accept: true });
  complete = { type: 'order', order: { id: 'order_9', total: 450, currency_code: 'ghs' } };
  assert.equal(await shop.completeMedusa(order.id), 'paid');
  const charge = (await sql.query("SELECT amount_minor::text AS a,status FROM shop_store_charges WHERE store_key='cetech' AND kind='sale_commission'")).rows[0] as any;
  assert.deepEqual([charge.a, charge.status], ['4500', 'owed']);
  shop.storeBilling.forget();
  assert.ok(!(await listedIds(shop)).some((id: string) => id.startsWith('med-cetech-')));
  await topUp(cetechOwner.accountId, 4500);
  await shop.storeStep(staff as any, 'cetech', { action: 'settle' });
  assert.ok((await listedIds(shop)).includes(`med-cetech-${V1}`));
  // Paying again does not charge again.
  assert.equal(await shop.completeMedusa(order.id), 'paid');
  const count = (await sql.query("SELECT count(*)::text AS n FROM shop_store_charges WHERE store_key='cetech'")).rows[0] as any;
  assert.equal(count.n, '1');
});
