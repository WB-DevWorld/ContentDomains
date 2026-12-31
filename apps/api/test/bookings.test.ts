import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createHmac, randomUUID } from 'node:crypto';
import { AdminService } from '../dist/admin/admin.service.js';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { findFaults } from '../dist/alerts/watch.js';
import { BookingService } from '../dist/bookings/booking.service.js';
import { AccountDataService, purgeDueAccounts } from '../dist/content/account-data.js';
import { DEFAULT_BOOKING_SETTINGS, parseBookingSettings } from '../dist/bookings/booking-settings.js';
import { effectiveCapacity, placesLeft } from '../dist/bookings/booking-capacity.js';
import { instantOf } from '../dist/bookings/booking-schedule.js';
import { diary, pickFreeTimes, workingSlots } from '../dist/bookings/free-times.js';
import { bookingFeeFor, matlaoFee, owedSummary, parseFees, monthStart, splitCharge } from '../dist/bookings/booking-fees.js';

// M-133: bookings with a seller-set fee and Matlao's new-client fee (owner, 21 Dec 2026).
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
let clock = Date.parse('2027-01-15T10:00:00Z');
const now = () => clock;
const HOUR = 3_600_000;

const SECRET = 'sk_test_' + 'b00k1ngs';
const psEnv = { MATLAO_BILLING_MODE: 'test', PAYSTACK_SECRET_KEY: SECRET, APP_ORIGIN: 'https://staging.example.test' };
const simEnv = { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://staging.example.test' };

// A small in-memory Paystack: subaccounts, banks, split initialize, verify, refund.
const txns = new Map<string, any>();
const inits: any[] = [];
const refunds: any[] = [];
const paystackRefunds: { id: number; status: string; amount: number; currency: string; transaction: number; created_at: string }[] = [];
let paystackDown = false;
let loseRefundAnswer = false;
/** Runs while a POST /refund is in flight: before Paystack makes the refund, or after it made it but before it answers. */
let duringRefund: { when: 'before' | 'after'; run: () => Promise<void> } | null = null;
const fetcher = async (url: string, init: any) => {
  if (paystackDown) return new Response('down', { status: 503 });
  assert.equal(init.headers.Authorization, `Bearer ${SECRET}`);
  const { pathname, searchParams } = new URL(url);
  const body = init.body ? JSON.parse(init.body) : null;
  if (init.method === 'GET' && pathname === '/bank') {
    const type = searchParams.get('type');
    return Response.json({ status: true, data: type === 'mobile_money' ? [{ code: 'MTN', name: 'MTN', active: true }] : [{ code: '300303', name: 'Absa Bank Ghana', active: true }, { code: 'X', name: 'Gone', active: false }] });
  }
  if (init.method === 'POST' && pathname === '/subaccount') {
    if (body.account_number === '0000000000') return Response.json({ status: false, message: 'Account details are invalid' }, { status: 400 });
    assert.equal(body.percentage_charge, 0);
    return Response.json({ status: true, data: { subaccount_code: 'ACCT_' + body.account_number.slice(-6), settlement_bank: 'MTN' } });
  }
  if (init.method === 'POST' && pathname === '/transaction/initialize') {
    inits.push(body);
    txns.set(body.reference, { id: 5000 + txns.size, domain: 'test', status: 'abandoned', reference: body.reference, amount: Number(body.amount), currency: body.currency, subaccount: { subaccount_code: body.subaccount } });
    return Response.json({ status: true, data: { authorization_url: `https://checkout.paystack.com/b${txns.size}`, access_code: 'b' + txns.size, reference: body.reference } });
  }
  const verify = /^\/transaction\/verify\/(.+)$/.exec(pathname);
  if (init.method === 'GET' && verify) {
    const txn = txns.get(decodeURIComponent(verify[1]));
    return txn ? Response.json({ status: true, data: txn }) : Response.json({ status: false }, { status: 400 });
  }
  if (init.method === 'POST' && pathname === '/refund') {
    refunds.push(body);
    const hook = duringRefund; duringRefund = null;
    if (hook?.when === 'before') await hook.run();
    const txn = txns.get(body.transaction);
    // Paystack's own clock: real time, like the database's now() that stamps Matlao's claims.
    const made = { id: 9000 + refunds.length, status: 'pending', amount: txn?.amount ?? 0, currency: 'GHS', transaction: txn?.id ?? 0, created_at: new Date().toISOString() };
    paystackRefunds.push(made);
    if (hook?.when === 'after') await hook.run();
    // The refund reaches Paystack but its answer is lost on the way back.
    if (loseRefundAnswer) throw new TypeError('socket hang up');
    return Response.json({ status: true, data: { ...made, transaction: { id: made.transaction, reference: body.transaction } } });
  }
  if (init.method === 'GET' && pathname === '/refund') {
    const id = Number(searchParams.get('transaction'));
    return Response.json({ status: true, data: paystackRefunds.filter((r) => r.transaction === id) });
  }
  return new Response('missing', { status: 404 });
};

const billing = new BillingService(database as any, { env: psEnv, fetcher: fetcher as any, now });
const sim = new BookingService(database as any, null, { env: simEnv, now });
const live = new BookingService(database as any, billing, { env: psEnv, fetcher: fetcher as any, now });
const prodSim = new BookingService(database as any, null, { env: { MATLAO_BILLING_MODE: 'simulate', APP_ORIGIN: 'https://www.matlao.com' }, now });

const actor = (displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName });
const salon = actor('Adwoa Salon');
const creator = actor('Kuukua Creator');
const staff = actor('Booking staff');
const clients = Array.from({ length: 8 }, (_, i) => actor(`Client ${i}`));
const osu = randomUUID();
let unpriced: string; let braids: string; let twists: string; let creatorService: string; let product: string;

async function offering(owner: { accountId: string }, kind: 'service' | 'product', name: string, priceMinor: number | null) {
  const id = randomUUID();
  await sql.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id,price_minor,price_currency)
    VALUES($1,$2,$3,'x',$4,$5,'A service.',$6,$7,'GHS')`, [id, owner.accountId, randomUUID(), kind, name, osu, priceMinor]);
  return id;
}
// Most tests here share one salon, and refunds that it owes back (M-211) would pause its bookings half way.
// So the rule is off for them; its own tests, at the end, switch it on for sellers of their own.
async function setSettings(patch: Record<string, unknown>) {
  await sql.query(`INSERT INTO commercial_settings(key,value) VALUES('bookings',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [JSON.stringify({ ...DEFAULT_BOOKING_SETTINGS, sellerOwesRefunds: false, ...patch })]);
}
const later = (hours = 48) => new Date(clock + hours * HOUR).toISOString();
// A seller's time belongs to one client at a time (M-167), so each test booking takes the next free hour.
let slot = 0; let slotClock = clock;
const freeTime = () => { if (slotClock !== clock) { slot = 0; slotClock = clock; } return later(48 + slot++); };
const book = (svc: BookingService, who: typeof salon, offeringId: string, extra: Record<string, unknown> = {}) =>
  svc.create(who, { offeringId, mode: 'salon', startsAt: freeTime(), clientRequestId: randomUUID(), acceptRules: true, ...extra }) as Promise<any>;
const row = async (id: string) => (await sql.query('SELECT * FROM bookings WHERE id=$1', [id])).rows[0];

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const account of [salon, creator, staff, ...clients]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://book.example.test', account.identityId, account.accountId, account.displayName, `${account.identityId.slice(0, 8)}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [staff.identityId]);
  await sql.query(`INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source) VALUES($1,'Osu','Accra','GH','neighbourhood',true,'approved','test-fixture')`, [osu]);
  braids = await offering(salon, 'service', 'Knotless braids', 40000);
  twists = await offering(salon, 'service', 'Twists', 15000);
  unpriced = await offering(salon, 'service', 'Consultation', null);
  creatorService = await offering(creator, 'service', 'Bridal styling', 150000);
  product = await offering(salon, 'product', 'Edge control', 3000);
  await setSettings({});
});
after(async () => { await pg.close(); });

test('Matlao fee: returning and own-link clients free; first N, then monthly free; then 10% of the service price to GHS 1,000 and 7% above, at least GHS 5, no cap unless set', () => {
  const s = DEFAULT_BOOKING_SETTINGS;
  const base = { returning: false, viaSellerLink: false, introUsed: 50, monthlyUsed: 5, basisMinor: 40000 };
  assert.deepEqual(matlaoFee({ ...base, returning: true }, s), { reason: 'returning', newClient: false, dueMinor: 0 });
  assert.deepEqual(matlaoFee({ ...base, viaSellerLink: true }, s), { reason: 'seller_link', newClient: true, dueMinor: 0 });
  assert.equal(matlaoFee({ ...base, introUsed: 49 }, s).reason, 'intro_free');
  assert.equal(matlaoFee({ ...base, monthlyUsed: 4 }, s).reason, 'monthly_free');
  assert.deepEqual(matlaoFee(base, s), { reason: 'charged', newClient: true, dueMinor: 4000 }); // 10% of 400
  assert.equal(matlaoFee({ ...base, basisMinor: 100000 }, s).dueMinor, 10000); // 10% of 1,000 = 100
  assert.equal(matlaoFee({ ...base, basisMinor: 300000 }, s).dueMinor, 24000); // 100 + 7% of 2,000, no cap
  assert.equal(matlaoFee({ ...base, basisMinor: 300000 }, { ...s, newClientMaximumMinor: 3000 }).dueMinor, 3000); // an admin cap still applies
  assert.equal(matlaoFee({ ...base, basisMinor: 2000 }, s).dueMinor, 500); // 10% of 20 = 2 → min 5
  assert.deepEqual([0, 3000].map((m) => parseBookingSettings({ ...s, newClientMaximumMinor: m }).newClientMaximumMinor), [0, 3000]);
  assert.equal(monthStart(Date.parse('2027-01-15T10:00:00Z')).toISOString(), '2027-01-01T00:00:00.000Z');
});

test('split: Matlao takes its fee from the booking fee as far as it goes, then earlier debt; the rest is owed', () => {
  const s = DEFAULT_BOOKING_SETTINGS;
  // Matlao pays Paystack: the whole fee is available.
  assert.deepEqual(splitCharge({ feeMinor: 4000, dueMinor: 4000, debtMinor: 0, sellerBearsPaystack: false }, s), { chargeMinor: 4000, coveredMinor: 4000, recoveredMinor: 0, shortfallMinor: 0 });
  // Seller pays Paystack: 3% of the fee stays with them for Paystack's charge.
  assert.deepEqual(splitCharge({ feeMinor: 4000, dueMinor: 4000, debtMinor: 0, sellerBearsPaystack: true }, s), { chargeMinor: 3880, coveredMinor: 3880, recoveredMinor: 0, shortfallMinor: 120 });
  // A 5% booking fee on a GHS 400 service: GHS 20 paid, Matlao's GHS 40 → GHS 20 owed.
  assert.deepEqual(splitCharge({ feeMinor: 2000, dueMinor: 4000, debtMinor: 0, sellerBearsPaystack: false }, s), { chargeMinor: 2000, coveredMinor: 2000, recoveredMinor: 0, shortfallMinor: 2000 });
  // A free (returning) booking pays off earlier debt.
  assert.deepEqual(splitCharge({ feeMinor: 5000, dueMinor: 0, debtMinor: 2000, sellerBearsPaystack: false }, s), { chargeMinor: 2000, coveredMinor: 0, recoveredMinor: 2000, shortfallMinor: 0 });
  assert.deepEqual(splitCharge({ feeMinor: 5000, dueMinor: 0, debtMinor: -300, sellerBearsPaystack: false }, s).chargeMinor, 0); // credit never charged
  assert.equal(bookingFeeFor(40000, 1250, s), 5000); // 12.5% of GHS 400
  assert.equal(bookingFeeFor(4000, 500, s), 500); // 5% of GHS 40 = 2 → GHS 5 minimum
  assert.equal(bookingFeeFor(300, 500, s), 300); // never more than the price
  assert.equal(bookingFeeFor(40000, 10000, { ...s, maximumFeeMinor: 10000 }), 10000); // admin cap
  const day = 86_400_000;
  assert.deepEqual(owedSummary([{ amountMinor: 500, at: 1 * day }, { amountMinor: -500, at: 2 * day }, { amountMinor: 300, at: 3 * day }, { amountMinor: 200, at: 4 * day }]), { owedMinor: 500, owedSince: 3 * day });
  assert.deepEqual(owedSummary([{ amountMinor: -200, at: day }]), { owedMinor: -200, owedSince: null });
});

test('fees: seller sets a percentage of the price for salon and/or home; home must be higher when both are offered; admin range applies', () => {
  const s = DEFAULT_BOOKING_SETTINGS;
  assert.deepEqual(parseFees({ salonPercent: '20', homePercent: '50' }, s), { salonFeeBps: 2000, homeFeeBps: 5000, enabled: true });
  assert.deepEqual(parseFees({ homePercent: 12.5 }, s), { salonFeeBps: null, homeFeeBps: 1250, enabled: true });
  assert.deepEqual(parseFees({ salonPercent: '15%' }, s).salonFeeBps, 1500);
  assert.throws(() => parseFees({ salonPercent: '50', homePercent: '50' }, s), /home-service booking fee must be higher/);
  assert.throws(() => parseFees({}, s), /Set a booking fee/);
  assert.throws(() => parseFees({ salonPercent: '2' }, s), /from 5% to 100% of the price/);
  assert.throws(() => parseFees({ salonPercent: '101' }, s), /from 5% to 100%/);
  assert.throws(() => parseFees({ salonPercent: 'ten' }, s), /percentage/);
  assert.doesNotThrow(() => parseFees({ salonPercent: '50', homePercent: '40' }, { ...s, homeMustExceedSalon: false }));
});

test('set-up (staging): payout account, fees on services, creators too; products refused; options read', async () => {
  await assert.rejects(sim.setFees(salon, product, { salonPercent: '20' }), /Only services/);
  await assert.rejects(sim.setFees(clients[0], braids, { salonPercent: '20' }), /not found/);
  await sim.setFees(salon, braids, { salonPercent: '12.5', homePercent: '20' }); // GHS 50 and GHS 80 of GHS 400
  await sim.setFees(salon, twists, { salonPercent: '5' }); // GHS 7.50 of GHS 150: less than Matlao's GHS 15
  // No price, no bookings.
  await assert.rejects(sim.setFees(salon, unpriced, { salonPercent: '20' }), /Add a price/);
  await sim.setFees(creator, creatorService, { homePercent: '10' }); // GHS 150 of GHS 1,500
  // Not bookable until the seller says where to be paid.
  assert.deepEqual((await sim.options(`${braids},${creatorService}`) as any).services, {});
  await assert.rejects(book(sim, clients[0], braids), /not taking bookings yet/);
  await assert.rejects(sim.setPayout(salon, { settlementKind: 'mobile_money', bankCode: 'MTN', accountNumber: '12', businessName: 'Adwoa' }), /Mobile Money number/);
  const view: any = await sim.setPayout(salon, { settlementKind: 'mobile_money', bankCode: 'MTN', accountNumber: '024 123 4567', businessName: 'Adwoa Salon' });
  assert.equal(view.payout.accountLast4, '4567');
  assert.equal(view.payout.simulated, true);
  assert.match(view.payout.linkPath, /^\/book\/\?seller=.+&key=[A-Za-z0-9_-]{16,}$/);
  assert.equal(view.matlaoFee.introLeft, 50);
  await sim.setPayout(creator, { settlementKind: 'bank', bankCode: 'SIM-BANK', accountNumber: '1234567890', businessName: 'Kuukua' });
  const options: any = await sim.options(`${braids},${twists},${creatorService},${product}`);
  assert.deepEqual(options.services[braids], { salonFeeBps: 1250, homeFeeBps: 2000, salonFeeMinor: 5000, homeFeeMinor: 8000, currency: 'GHS' });
  assert.deepEqual(options.services[creatorService], { salonFeeBps: null, homeFeeBps: 1000, salonFeeMinor: null, homeFeeMinor: 15000, currency: 'GHS' });
  assert.equal(options.services[product], undefined);
});

test('booking (staging): simulated payment, seller sees the split; refused on production; own service, rules and timing checked', async () => {
  await assert.rejects(book(prodSim, clients[0], braids), /not switched on/);
  await assert.rejects(book(sim, salon, braids), /own service/);
  await assert.rejects(book(sim, clients[0], braids, { acceptRules: false }), /not refundable/);
  await assert.rejects(book(sim, clients[0], braids, { startsAt: later(1) }), /at least 2 hours/);
  await assert.rejects(book(sim, clients[0], creatorService), /not offered at the salon/);
  const b: any = await book(sim, clients[0], braids, { mode: 'home' });
  assert.equal(b.status, 'awaiting_payment');
  assert.equal(b.feeMinor, 8000);
  assert.deepEqual(b.actions, ['simulate', 'cancel']);
  const paid: any = await sim.simulatePayment(clients[0], b.id);
  assert.equal(paid.status, 'requested');
  assert.equal(paid.simulated, true);
  const r = await row(b.id);
  assert.equal(r.fee_reason, 'intro_free');
  assert.equal(Number(r.matlao_fee_minor), 0);
  const seller: any = await sim.mine(salon);
  assert.equal(seller.asSeller[0].sellerGetsMinor, 8000);
  assert.deepEqual(seller.asSeller[0].actions, ['confirm', 'decline']);
  const notes = (await sql.query("SELECT title FROM notifications WHERE account_id=$1 AND kind='booking'", [salon.accountId])).rows;
  assert.ok(notes.some((n: any) => n.title === 'New booking'));
  // The same request twice is one booking.
  const again: any = await sim.create(clients[0], { offeringId: braids, mode: 'home', startsAt: later(), clientRequestId: r.client_request_id, acceptRules: true });
  assert.equal(again.id, b.id);
});

test('allowance: first N new clients free, then N a month, then charged; returning and own-link clients free', async () => {
  await setSettings({ introFreeNewClients: 2, monthlyFreeNewClients: 1 });
  // clients[0] already used one intro slot above.
  const second: any = await book(sim, clients[1], braids); await sim.simulatePayment(clients[1], second.id);
  assert.equal((await row(second.id)).fee_reason, 'intro_free');
  const third: any = await book(sim, clients[2], braids); await sim.simulatePayment(clients[2], third.id);
  assert.equal((await row(third.id)).fee_reason, 'monthly_free');
  const fourth: any = await book(sim, clients[3], braids); await sim.simulatePayment(clients[3], fourth.id);
  const charged = await row(fourth.id);
  assert.equal(charged.fee_reason, 'charged');
  assert.equal(Number(charged.matlao_fee_minor), 4000); // 10% of GHS 400
  const twistBooking: any = await book(sim, clients[4], twists); await sim.simulatePayment(clients[4], twistBooking.id);
  // Matlao's fee is 10% of the GHS 150 price (GHS 15); the 5% booking fee (GHS 7.50, less 3% left
  // for Paystack's charge) covers GHS 7.27, and GHS 7.73 stays on the seller's record as owed.
  const tb = await row(twistBooking.id);
  assert.deepEqual([Number(tb.matlao_due_minor), Number(tb.matlao_fee_minor), tb.fee_bps], [1500, 727, 500]);
  assert.equal((await sim.sellerView(salon) as any).owed.owedMinor, 773);
  await sim.simulatePayment(clients[4], twistBooking.id); // a repeat never records twice
  assert.equal((await sim.sellerView(salon) as any).owed.owedMinor, 773);
  // A returning client's booking carries no Matlao fee, so it pays off the debt instead.
  const returning: any = await book(sim, clients[3], twists); await sim.simulatePayment(clients[3], returning.id);
  const ret = await row(returning.id);
  assert.equal(ret.fee_reason, 'returning');
  assert.deepEqual([Number(ret.matlao_due_minor), Number(ret.debt_recovered_minor), Number(ret.matlao_fee_minor)], [0, 727, 727]);
  assert.equal((await sim.sellerView(salon) as any).owed.owedMinor, 46);
  const key = (await sql.query('SELECT link_key FROM booking_payouts WHERE account_id=$1', [salon.accountId])).rows[0].link_key;
  await assert.rejects(sim.sellerLink(salon.accountId, 'wrong-key'), /not valid/);
  assert.equal((await sim.sellerLink(salon.accountId, key) as any).services.length, 2);
  const viaLink: any = await book(sim, clients[5], braids, { linkKey: key }); await sim.simulatePayment(clients[5], viaLink.id);
  assert.equal((await row(viaLink.id)).fee_reason, 'seller_link');
  const wrongKey: any = await book(sim, clients[6], braids, { linkKey: 'nope' });
  assert.equal((await row(wrongKey.id)).fee_reason, 'charged');
  // A new month brings the monthly free allowance back.
  clock = Date.parse('2027-02-02T10:00:00Z');
  const nextMonth: any = await book(sim, clients[7], braids);
  assert.equal((await row(nextMonth.id)).fee_reason, 'monthly_free');
  await setSettings({});
});

test('refunds: seller decline or cancel refunds; client cancel keeps the fee; no-show report goes to staff', async () => {
  const [declined, sellerCancel, clientCancel, noShow] = await Promise.all([0, 1, 2, 3].map(async (i) => {
    const b: any = await book(sim, clients[i], twists); await sim.simulatePayment(clients[i], b.id); return b.id as string;
  }));
  await assert.rejects(sim.act(salon, declined, { action: 'decline' }), /Tell the client why/);
  const d: any = await sim.act(salon, declined, { action: 'decline', reason: 'Fully booked that day' });
  assert.equal(d.status, 'declined');
  assert.equal(d.refundStatus, 'simulated');
  await sim.act(salon, sellerCancel, { action: 'confirm' });
  const c: any = await sim.act(salon, sellerCancel, { action: 'cancel', reason: 'I am ill' });
  assert.equal(c.refundStatus, 'simulated');
  await sim.act(salon, clientCancel, { action: 'confirm' });
  const cc: any = await sim.act(clients[2], clientCancel, { action: 'cancel' });
  assert.equal(cc.status, 'cancelled_by_client');
  assert.equal(cc.refundStatus, 'none');
  await sim.act(salon, noShow, { action: 'confirm' });
  await assert.rejects(sim.act(clients[3], noShow, { action: 'report_no_show', reason: 'x' }), /not available/); // not yet started
  clock += 72 * HOUR;
  await assert.rejects(sim.act(clients[0], noShow, { action: 'cancel' }), /not found/); // not their booking
  const reported: any = await sim.act(clients[3], noShow, { action: 'report_no_show', reason: 'Nobody was at the salon' });
  assert.equal(reported.status, 'disputed');
  await assert.rejects(sim.staffAct(clients[3], noShow, { action: 'seller_no_show' }), /staff role/);
  // Staff never decide about their own booking (M-193).
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator')", [clients[3].identityId]);
  await assert.rejects(sim.staffAct(clients[3], noShow, { action: 'seller_no_show' }), /another staff member/);
  await sql.query('DELETE FROM staff_roles WHERE identity_id=$1', [clients[3].identityId]);
  // An account Matlao deactivated books nobody.
  await sql.query("UPDATE accounts SET deactivated_at=now(),deactivated_by='moderation' WHERE id=$1", [clients[1].accountId]);
  await assert.rejects(book(sim, clients[1], braids), /cannot contact other members/);
  await sql.query('UPDATE accounts SET deactivated_at=NULL,deactivated_by=NULL WHERE id=$1', [clients[1].accountId]);
  const decided: any = await sim.staffAct(staff, noShow, { action: 'seller_no_show', note: 'Seller confirmed absence' });
  assert.equal(decided.booking.status, 'seller_no_show');
  assert.equal(decided.booking.refundStatus, 'simulated');
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM notifications WHERE event_key IN ($1,$2)", [`booking:decided:${noShow}`, `booking:decided-seller:${noShow}`])).rows[0].n, 2, 'both sides hear the decision');
  const admin: any = await sim.adminView(staff);
  assert.ok(admin.totals.find((t: any) => t.simulated).refundedMinor >= 2250);
  // Refunded bookings give back the debt they paid off: the ledger always adds up.
  const ledger = await sql.query('SELECT coalesce(sum(amount_minor),0)::int AS n FROM booking_seller_ledger WHERE seller_account_id=$1', [salon.accountId]);
  assert.equal((await sim.sellerView(salon) as any).owed.owedMinor, Math.max(0, ledger.rows[0].n));
  const reversed = await sql.query("SELECT count(*)::int AS n FROM booking_seller_ledger WHERE booking_id = ANY($1::uuid[]) AND kind LIKE 'reversed_%'", [[declined, sellerCancel, noShow]]);
  const recovered = await sql.query("SELECT count(*)::int AS n FROM booking_seller_ledger WHERE booking_id = ANY($1::uuid[]) AND kind IN ('shortfall','recovered')", [[declined, sellerCancel, noShow]]);
  assert.equal(reversed.rows[0].n, recovered.rows[0].n);
});

test('worker: unpaid bookings expire; a booking the seller never answers is declined and refunded', async () => {
  const unpaid: any = await book(sim, clients[4], twists);
  const unanswered: any = await book(sim, clients[5], twists); await sim.simulatePayment(clients[5], unanswered.id);
  clock += 25 * HOUR;
  await sim.tick();
  assert.equal((await row(unpaid.id)).status, 'expired');
  const r = await row(unanswered.id);
  assert.equal(r.status, 'declined');
  assert.equal(r.refund_status, 'simulated');
});

test('owed: bookings pause over the limit or after too long; the seller pays it off; staff can adjust with a reason', async () => {
  await sql.query("INSERT INTO booking_seller_ledger(id,seller_account_id,kind,amount_minor,note,created_at) VALUES($1,$2,'adjusted',30000,'test debt',$3)", [randomUUID(), salon.accountId, new Date(clock).toISOString()]);
  const view: any = await sim.sellerView(salon);
  assert.equal(view.owed.paused, true);
  assert.match(view.owed.pauseReason, /more than GHS 200.00/);
  await assert.rejects(book(sim, clients[6], braids), /not taking new bookings right now/);
  await assert.rejects(sim.staffAdjustOwed(clients[0], salon.accountId, { amountMinor: -100, note: 'x' }), /review role|admin/i);
  await assert.rejects(sim.staffAdjustOwed(staff, salon.accountId, { amountMinor: -100 }), /Say why/);
  await assert.rejects(sim.staffAdjustOwed(staff, staff.accountId, { amountMinor: -100, note: 'Mine' }), /another staff member/);
  await sim.staffAdjustOwed(staff, salon.accountId, { amountMinor: -15000, note: 'Goodwill for the pilot' });
  const lower: any = await sim.sellerView(salon);
  assert.equal(lower.owed.paused, false); // under the limit and recent
  clock += 31 * 86_400_000;
  assert.match((await sim.sellerView(salon) as any).owed.pauseReason, /more than 30 days/);
  await assert.rejects(sim.payOwed(clients[0]), /do not owe/);
  const paid: any = await sim.payOwed(salon);
  assert.equal(paid.owedMinor, 0);
  assert.equal(paid.paused, false);
  const admin: any = await sim.adminView(staff);
  assert.equal(admin.owing.find((o: any) => o.sellerAccountId === salon.accountId), undefined);
});

test('Paystack (test mode): subaccount, split with Matlao’s fee, verified payment by return and webhook, mismatch to staff, refund', async () => {
  clock = Date.parse('2027-03-01T10:00:00Z');
  await assert.rejects(live.setPayout(salon, { settlementKind: 'bank', bankCode: '300303', accountNumber: '0000000000', businessName: 'Adwoa Salon' }), /could not use these payout details/);
  const banks: any = await live.banks();
  assert.deepEqual(banks.bank, [{ code: '300303', name: 'Absa Bank Ghana' }]);
  await live.setPayout(salon, { settlementKind: 'mobile_money', bankCode: 'MTN', accountNumber: '0241234567', businessName: 'Adwoa Salon' });
  // Simulated subaccounts are never used for real payments: the creator has none in test mode.
  await assert.rejects(book(live, clients[1], creatorService, { mode: 'home' }), /not taking bookings yet/);
  await setSettings({ introFreeNewClients: 0, monthlyFreeNewClients: 0 });
  const fresh = actor('Paying Client');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [fresh.accountId, fresh.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [fresh.identityId, 'https://book.example.test', fresh.identityId, fresh.accountId, fresh.displayName, 'payer@example.test']);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [fresh.identityId, fresh.accountId]);
  const b: any = await book(live, fresh, braids);
  assert.match(b.paymentUrl, /^https:\/\/checkout\.paystack\.com\//);
  const init = inits.at(-1);
  assert.deepEqual({ amount: init.amount, subaccount: init.subaccount, charge: init.transaction_charge, bearer: init.bearer, callback: init.callback_url },
    { amount: '5000', subaccount: 'ACCT_234567', charge: 4000, bearer: 'subaccount', callback: 'https://staging.example.test/api/bookings/paystack/callback' });
  const reference = `mtl-book-${b.id}`;
  assert.deepEqual(await live.paystackReturn(reference), { outcome: 'abandoned', bookingId: b.id });
  Object.assign(txns.get(reference), { status: 'success', paid_at: '2027-03-01T10:05:00.000Z' });
  const body = JSON.stringify({ event: 'charge.success', data: { reference } });
  assert.deepEqual(await billing.paystackWebhook(Buffer.from(body), { 'x-paystack-signature': createHmac('sha512', SECRET).update(body).digest('hex') }), { received: true });
  assert.equal((await row(b.id)).status, 'requested');
  assert.equal((await sql.query("SELECT outcome FROM billing_events WHERE reference=$1", [reference])).rows[0].outcome, 'paid');
  assert.match(live.returnUrl(await live.paystackReturn(reference)), /\/bookings\/\?payment=paid&booking=/);
  // Seller declines: Paystack refund requested.
  await live.act(salon, b.id, { action: 'decline', reason: 'Closed that day' });
  assert.equal((await row(b.id)).refund_status, 'requested');
  assert.equal(refunds.at(-1).transaction, reference);
  // Wrong amount: never a booking, staff review.
  const m: any = await book(live, fresh, twists);
  Object.assign(txns.get(`mtl-book-${m.id}`), { status: 'success', amount: 100 });
  assert.equal((await live.paystackReturn(`mtl-book-${m.id}`)).outcome, 'needs_review');
  assert.equal((await row(m.id)).status, 'needs_review');
  // Staff refund it in Paystack and close it here, with a note, once (EA-253). The seller's balance is not touched.
  await assert.rejects(live.staffAct(staff, m.id, { action: 'mark_refunded' }), /how the refund was made/);
  const closed: any = await live.staffAct(staff, m.id, { action: 'mark_refunded', note: 'Refunded in the Paystack dashboard' });
  assert.deepEqual([closed.booking.status, closed.booking.refundStatus], ['declined', 'refunded']);
  assert.equal(closed.booking.statusLabel, 'Payment did not match (refunded)');
  assert.match((await sql.query('SELECT body FROM notifications WHERE event_key=$1', [`booking:refunded:${m.id}`])).rows[0].body, /did not match the booking fee, so it is refunded/);
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM booking_seller_ledger WHERE booking_id=$1', [m.id])).rows[0].n, 0);
  await assert.rejects(live.staffAct(staff, m.id, { action: 'mark_refunded', note: 'Again' }), /no refund waiting/);
  // Paystack down while starting: nothing charged, booking closed.
  paystackDown = true;
  await assert.rejects(book(live, fresh, twists), /did not answer/);
  paystackDown = false;
  // The seller pays off what they owe: Paystack to Matlao with no split, recorded once by webhook.
  await sql.query("INSERT INTO booking_seller_ledger(id,seller_account_id,kind,amount_minor,note) VALUES($1,$2,'adjusted',2500,'test debt')", [randomUUID(), salon.accountId]);
  const started: any = await live.payOwed(salon);
  assert.match(started.paymentUrl, /^https:\/\/checkout\.paystack\.com\//);
  const payInit = inits.at(-1);
  assert.equal(payInit.amount, '2500');
  assert.equal(payInit.subaccount, undefined);
  assert.equal((await live.payOwed(salon) as any).paymentUrl, started.paymentUrl); // one pay-off at a time
  Object.assign(txns.get(payInit.reference), { status: 'success' });
  const payBody = JSON.stringify({ event: 'charge.success', data: { reference: payInit.reference } });
  assert.deepEqual(await billing.paystackWebhook(Buffer.from(payBody), { 'x-paystack-signature': createHmac('sha512', SECRET).update(payBody).digest('hex') }), { received: true });
  assert.equal((await live.sellerView(salon) as any).owed.owedMinor, 0);
  assert.match(live.returnUrl(await live.paystackReturn(payInit.reference)), /\/bookings\/\?tab=setup&owed=paid$/);
  await setSettings({});
});

// ---------- Money safety (EA-051, EA-052, EA-053) ----------

async function payingClient(name: string) {
  const who = actor(name);
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [who.accountId, who.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [who.identityId, 'https://book.example.test', who.identityId, who.accountId, who.displayName, `${who.identityId.slice(0, 8)}@pay.example.test`]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [who.identityId, who.accountId]);
  return who;
}
/** A booking paid through (mock) Paystack and verified. */
async function paidLive(who: typeof salon) {
  const b: any = await book(live, who, twists);
  const reference = `mtl-book-${b.id}`;
  Object.assign(txns.get(reference), { status: 'success', paid_at: new Date(clock).toISOString() });
  assert.equal((await live.paystackReturn(reference)).outcome, 'paid');
  return { id: b.id as string, reference };
}
const signed = (payload: unknown) => {
  const body = JSON.stringify(payload);
  return billing.paystackWebhook(Buffer.from(body), { 'x-paystack-signature': createHmac('sha512', SECRET).update(body).digest('hex') });
};
const refundOf = (reference: string) => paystackRefunds.filter((r) => r.transaction === txns.get(reference).id);
const notes = async (accountId: string, title: string) => (await sql.query('SELECT body FROM notifications WHERE account_id=$1 AND title=$2', [accountId, title])).rows;

test('EA-053: the same booking request sent twice at once is one booking, never a server error', async () => {
  clock = Date.parse('2027-03-02T10:00:00Z');
  const who = await payingClient('Double Tap');
  const requestId = randomUUID();
  const at = freeTime();
  const send = () => live.create(who, { offeringId: twists, mode: 'salon', startsAt: at, clientRequestId: requestId, acceptRules: true }) as Promise<any>;
  const [a, b] = await Promise.all([send(), send()]);
  assert.equal(a.id, b.id);
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM bookings WHERE client_account_id=$1', [who.accountId])).rows[0].n, 1);
  // A race the seller's lock cannot see ends on the unique key, and still answers with the first booking.
  let hidden = 2;
  const blind = { ...database, query: async (statement: string, params: unknown[] = []) => {
    if (hidden > 0 && /client_request_id=\$2/.test(statement)) { hidden--; return { rows: [], rowCount: 0 }; }
    return sql.query(statement, params);
  }, transaction: (fn: any) => pg.transaction((tx) => { const inner = client(tx); return fn({ query: async (statement: string, params: unknown[] = []) => {
    if (hidden > 0 && /client_request_id=\$2/.test(statement)) { hidden--; return { rows: [], rowCount: 0 }; }
    return inner.query(statement, params);
  } }); }) };
  const racer = new BookingService(blind as any, null, { env: psEnv, fetcher: fetcher as any, now });
  const again: any = await racer.create(who, { offeringId: twists, mode: 'salon', startsAt: at, clientRequestId: requestId, acceptRules: true });
  assert.equal(again.id, a.id);
  assert.equal(hidden, 0);
});

test('EA-052: a refund is sent to Paystack once, even when the seller, staff and the worker reach it together', async () => {
  const who = await payingClient('Race Client');
  const { id, reference } = await paidLive(who);
  paystackDown = true;
  await live.act(salon, id, { action: 'decline', reason: 'Closed' });
  paystackDown = false;
  assert.equal((await row(id)).refund_status, 'due'); // no answer: the claim was given back
  const before = refunds.length;
  await Promise.all([live.tick(), live.tick(), live.staffAct(staff, id, { action: 'retry_refund' })]);
  assert.equal(refunds.length - before, 1);
  const r = await row(id);
  assert.equal(r.refund_status, 'requested');
  assert.equal(r.refund_reference, String(refundOf(reference)[0].id));
});

test('M-172: a refund the provider never takes is told after an hour, although the worker keeps trying', async () => {
  const { id } = await paidLive(await payingClient('Stuck Refund'));
  const told = async () => (await findFaults(database as any)).some((fault) => fault.key === 'payments:refunds');
  paystackDown = true;
  try {
    await live.act(salon, id, { action: 'decline', reason: 'Closed' });
    assert.equal(await told(), false);
    await sql.query("UPDATE bookings SET refund_waiting_since=refund_waiting_since-interval '61 minutes' WHERE id=$1", [id]);
    await live.tick();
    assert.equal((await row(id)).refund_status, 'due');
    assert.equal(await told(), true, 'a retry must not start the hour again');
  } finally { paystackDown = false; }
  await live.tick();
  assert.equal((await row(id)).refund_status, 'requested');
  assert.equal(await told(), false);
});

test('EA-052: a refund whose answer was lost is found at Paystack before asking again', async () => {
  const who = await payingClient('Lost Answer');
  const { id, reference } = await paidLive(who);
  loseRefundAnswer = true;
  try { await live.act(salon, id, { action: 'decline', reason: 'Closed' }); } finally { loseRefundAnswer = false; }
  assert.equal((await row(id)).refund_status, 'due');
  assert.equal(refundOf(reference).length, 1); // Paystack has it
  const before = refunds.length;
  await live.tick();
  assert.equal(refunds.length, before); // not asked twice
  assert.equal((await row(id)).refund_status, 'requested');
  // A claim left behind by a crash is checked with Paystack, not re-sent.
  await sql.query("UPDATE bookings SET refund_status='requesting',refund_claimed_at=now()-interval '1 hour' WHERE id=$1", [id]);
  await live.tick();
  assert.equal(refunds.length, before);
  assert.equal((await row(id)).refund_status, 'requested');
});

test('EA-051: refund.processed and refund.failed webhooks settle the booking, tell the client and are checked with Paystack', async () => {
  const who = await payingClient('Webhook Client');
  const { id, reference } = await paidLive(who);
  await live.act(salon, id, { action: 'decline', reason: 'Closed' });
  assert.equal((await row(id)).refund_status, 'requested');
  // A forged or early "processed" body changes nothing while Paystack still says pending.
  assert.deepEqual(await signed({ event: 'refund.processed', data: { status: 'processed', transaction_reference: reference } }), { received: true });
  assert.equal((await row(id)).refund_status, 'requested');
  refundOf(reference)[0].status = 'processed';
  assert.deepEqual(await signed({ event: 'refund.processed', data: { status: 'processed', transaction_reference: reference, refund_reference: null } }), { received: true });
  const done = await row(id);
  assert.equal(done.refund_status, 'refunded');
  assert.ok(done.refunded_at);
  assert.equal((await notes(who.accountId, 'Booking fee refunded')).length, 1);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM audit_events WHERE resource_id=$1 AND action='booking.refund_processed'", [id])).rows[0].n, 1);
  assert.equal((await sql.query("SELECT outcome FROM billing_events WHERE topic='refund.processed' AND reference=$1 ORDER BY received_at DESC LIMIT 1", [reference])).rows[0].outcome, 'refunded');
  // A repeat is harmless.
  await signed({ event: 'refund.processed', data: { status: 'processed', transaction_reference: reference, refund_reference: null } });
  assert.equal((await notes(who.accountId, 'Booking fee refunded')).length, 1);

  // refund.failed: staff are shown it, the client is told, and a retry asks Paystack for a new refund.
  const other = await payingClient('Failed Refund');
  const failed = await paidLive(other);
  await live.act(salon, failed.id, { action: 'decline', reason: 'Closed' });
  refundOf(failed.reference)[0].status = 'failed';
  await signed({ event: 'refund.failed', data: { status: 'failed', transaction_reference: failed.reference } });
  assert.equal((await row(failed.id)).refund_status, 'failed');
  assert.equal((await notes(other.accountId, 'Refund delayed')).length, 1);
  const before = refunds.length;
  await live.staffAct(staff, failed.id, { action: 'retry_refund' });
  assert.equal(refunds.length - before, 1);
  assert.equal((await row(failed.id)).refund_status, 'requested');
  // Refunds of transactions Matlao did not make for bookings are recorded and ignored.
  await signed({ event: 'refund.processed', data: { status: 'processed', transaction_reference: 'someone-elses-ref' } });
  assert.equal((await sql.query("SELECT outcome FROM billing_events WHERE reference='someone-elses-ref'")).rows[0].outcome, 'ignored');
});

test('EA-051: the worker checks refunds still waiting after some hours (a missed webhook)', async () => {
  const who = await payingClient('Missed Webhook');
  const { id, reference } = await paidLive(who);
  await live.act(salon, id, { action: 'decline', reason: 'Closed' });
  refundOf(reference)[0].status = 'processed';
  await live.tick();
  assert.equal((await row(id)).refund_status, 'requested'); // too early to ask
  await sql.query("UPDATE bookings SET refund_requested_at=now()-interval '7 hours' WHERE id=$1", [id]);
  await live.tick();
  assert.equal((await row(id)).refund_status, 'refunded');
  assert.equal((await notes(who.accountId, 'Booking fee refunded')).length, 1);
});

test('EA-052: a webhook or a staff check during the claim holder\'s refund request never releases the claim (no second refund)', async () => {
  for (const when of ['before', 'after'] as const) {
    const who = await payingClient(`In Flight ${when}`);
    const { id, reference } = await paidLive(who);
    // An earlier refund failed and Paystack still lists it; staff press Try refund again.
    await live.act(salon, id, { action: 'decline', reason: 'Closed' });
    refundOf(reference)[0].status = 'failed';
    await signed({ event: 'refund.failed', data: { status: 'failed', transaction_reference: reference } });
    assert.equal((await row(id)).refund_status, 'failed');
    const before = refunds.length;
    const seen: string[] = [];
    duringRefund = { when, run: async () => {
      // While the POST is in flight: Paystack re-delivers the old refund.failed, staff press
      // Check refund with Paystack, and the worker runs. None of them may touch the claim.
      await signed({ event: 'refund.failed', data: { status: 'failed', transaction_reference: reference } });
      await live.staffAct(staff, id, { action: 'check_payment' });
      await live.tick();
      seen.push((await row(id)).refund_status);
    } };
    await live.staffAct(staff, id, { action: 'retry_refund' });
    assert.equal(duringRefund, null);
    // Before Paystack has the new refund the claim stays; once Paystack lists it, a check may record it.
    assert.deepEqual(seen, [when === 'before' ? 'requesting' : 'requested']);
    assert.equal(refunds.length - before, 1);
    const done = await row(id);
    assert.equal(done.refund_status, 'requested');
    assert.equal(done.refund_claimed_at, null);
    assert.equal(done.refund_reference, String(refundOf(reference).at(-1)!.id));
    assert.equal((await notes(who.accountId, 'Refund delayed')).length, 1); // the old failure only, once
    assert.equal((await sql.query("SELECT count(*)::int AS n FROM audit_events WHERE resource_id=$1 AND action='booking.refund_requested'", [id])).rows[0].n, when === 'before' ? 2 : 1);
    // Later worker runs and checks send nothing more.
    await live.tick();
    await live.staffAct(staff, id, { action: 'check_payment' });
    assert.equal(refunds.length - before, 1);
  }
});

test('EA-052: only the exact claim moves a requesting booking; a stale claim is recovered by the worker only', async () => {
  const who = await payingClient('Claim Owner');
  const { id, reference } = await paidLive(who);
  await live.act(salon, id, { action: 'decline', reason: 'Closed' });
  Object.assign(refundOf(reference)[0], { status: 'failed', created_at: new Date(Date.now() - HOUR).toISOString() });
  await signed({ event: 'refund.failed', data: { status: 'failed', transaction_reference: reference } });
  // A fresh claim (as if a holder were sending its request now) with only the old failed refund at Paystack.
  await sql.query("UPDATE bookings SET refund_status='requesting',refund_claimed_at=date_trunc('milliseconds',now()) WHERE id=$1", [id]);
  await signed({ event: 'refund.failed', data: { status: 'failed', transaction_reference: reference } });
  await live.staffAct(staff, id, { action: 'check_payment' });
  await live.tick();
  assert.equal((await row(id)).refund_status, 'requesting');
  // The same claim gone stale: the old failed refund came before it, so the claim's request never
  // reached Paystack and the booking goes back to due, then the worker asks once.
  await sql.query("UPDATE bookings SET refund_claimed_at=date_trunc('milliseconds',now())-interval '20 minutes' WHERE id=$1", [id]);
  const before = refunds.length;
  await live.tick();
  assert.equal((await row(id)).refund_status, 'due');
  await live.tick();
  assert.equal(refunds.length - before, 1);
  assert.equal((await row(id)).refund_status, 'requested');
});

test('refund.needs-attention: listed first for staff with a note to use Paystack\'s Retry Refund with the client\'s account details', async () => {
  const who = await payingClient('Needs Attention');
  const { id, reference } = await paidLive(who);
  await live.act(salon, id, { action: 'decline', reason: 'Closed' });
  refundOf(reference)[0].status = 'needs-attention';
  await signed({ event: 'refund.needs-attention', data: { status: 'needs-attention', transaction_reference: reference } });
  const r = await row(id);
  assert.equal(r.refund_status, 'requested');
  assert.match(r.refund_note, /Retry Refund/);
  assert.match(r.refund_note, /account details/);
  const view: any = await live.adminView(staff);
  assert.equal(view.bookings[0].id, id);
  assert.match(view.bookings[0].refundNote, /Retry Refund/);
  assert.equal(view.bookings[0].needsStaff, true, 'M-215: the page shows it under Needs a decision');
});

test('M-215: the Overview counts exactly the bookings the page puts under Needs a decision', async () => {
  const overview: any = new AdminService(database);
  const { id } = await paidLive(await payingClient('Counted Client'));
  const count = async () => (await overview.attentionSummary(staff)).bookings.total;
  const flagged = async () => (await live.adminView(staff) as any).bookings.find((b: any) => b.id === id).needsStaff;
  const quiet = await count();
  assert.equal(await flagged(), false);
  for (const [status, refund, waits] of [['disputed', 'none', 1], ['needs_review', 'none', 1], ['declined', 'due', 1], ['declined', 'failed', 1],
    ['declined', 'requesting', 0], ['declined', 'requested', 0], ['declined', 'refunded', 0]] as const) {
    await sql.query('UPDATE bookings SET status=$2,refund_status=$3,refund_note=NULL WHERE id=$1', [id, status, refund]);
    assert.deepEqual([await count(), await flagged()], [quiet + waits, waits === 1], `${status}, refund ${refund}`);
  }
  // A refund that Paystack accepted and never paid out is told in Alerts (M-172), which sends staff to this page (M-191).
  for (const [days, waits] of [[13, 0], [15, 1]] as const) {
    await sql.query("UPDATE bookings SET refund_status='requested',refund_requested_at=now()-make_interval(days => $2) WHERE id=$1", [id, days]);
    assert.deepEqual([await count(), await flagged()], [quiet + waits, waits === 1], `accepted ${days} days ago`);
  }
  await sql.query("UPDATE bookings SET refund_status='refunded' WHERE id=$1", [id]);
  assert.equal((await live.adminView(staff) as any).bookings.filter((b: any) => b.needsStaff).length, quiet);
  // Finance decides nothing in review or messages, so those stay closed to them.
  const finance = clients[6];
  await assert.rejects(overview.attentionSummary(finance), { status: 403 });
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'finance')", [finance.identityId]);
  assert.deepEqual(await overview.attentionSummary(finance), { review: null, moderation: null, contact: null, bookings: { total: quiet }, shop: null });
  await sql.query("UPDATE staff_roles SET role='shop' WHERE identity_id=$1", [finance.identityId]);
  assert.equal((await overview.attentionSummary(finance)).bookings, null, 'shop staff do not see bookings');
  await sql.query('DELETE FROM staff_roles WHERE identity_id=$1', [finance.identityId]);
});


// ---------- M-167: one client per seller's time ----------
async function timedSeller(name: string, durationMinutes: number | null) {
  const seller = actor(name);
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [seller.accountId, name]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [seller.identityId, 'https://book.example.test', seller.identityId, seller.accountId, name, `${seller.accountId}@example.test`]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [seller.identityId, seller.accountId]);
  const service = await offering(seller, 'service', 'Timed braids', 40000);
  await sql.query('UPDATE content_offerings SET duration_minutes=$2 WHERE id=$1', [service, durationMinutes]);
  await sql.query("INSERT INTO offering_booking_fees(offering_id,enabled,salon_fee_bps,currency) VALUES($1,true,1000,'GHS')", [service]);
  await sql.query(`INSERT INTO booking_payouts(account_id,business_name,settlement_kind,bank_code,bank_name,account_last4,subaccount_code,mode,link_key)
    VALUES($1,$2,'mobile_money','MTN','MTN','4567',$3,'test',$4)`, [seller.accountId, name, 'ACCT_' + seller.accountId.slice(0, 8), randomUUID().replace(/-/g, '')]);
  return { seller, service };
}
const MINUTE = 60_000;
const start = (minutes = 0) => new Date(clock + 96 * HOUR + minutes * MINUTE).toISOString();
const settle = (id: string) => Object.assign(txns.get('mtl-book-' + id), { status: 'success', paid_at: new Date(clock).toISOString() });

test('a time is held by one client: overlapping bookings are refused, the hours before and after stay open', async () => {
  clock = Date.parse('2027-05-01T10:00:00Z');
  const { seller, service } = await timedSeller('Three hour salon', 180);
  const first: any = await book(live, clients[0], service, { startsAt: start() });
  // Held while the first client pays, and after.
  await assert.rejects(book(live, clients[1], service, { startsAt: start() }), /already booked that time.*Nothing was charged/);
  await assert.rejects(book(live, clients[0], service, { startsAt: start(30) }), /You already have a booking with this seller at that time/);
  settle(first.id);
  assert.deepEqual(await live.paystackReturn('mtl-book-' + first.id), { outcome: 'paid', bookingId: first.id });
  for (const minutes of [-179, -30, 0, 60, 179]) await assert.rejects(book(live, clients[1], service, { startsAt: start(minutes) }), /already booked that time/, `${minutes} minutes`);
  await sim.act(seller, first.id, { action: 'confirm' });
  await assert.rejects(book(live, clients[1], service, { startsAt: start(10) }), /already booked that time/);
  assert.equal((await book(live, clients[1], service, { startsAt: start(-180) }) as any).status, 'awaiting_payment', 'ends as the next one starts');
  assert.equal((await book(live, clients[2], service, { startsAt: start(180) }) as any).status, 'awaiting_payment', 'starts as the last one ends');
  // Another service of the same seller shares the seller's time; another seller does not.
  const other = await offering(seller, 'service', 'Quick trim', 10000);
  await sql.query("INSERT INTO offering_booking_fees(offering_id,enabled,salon_fee_bps,currency) VALUES($1,true,1000,'GHS')", [other]);
  await assert.rejects(book(live, clients[3], other, { startsAt: start(60) }), /already booked that time/);
  const elsewhere = await timedSeller('Another salon', null);
  const free: any = await book(live, clients[3], elsewhere.service, { startsAt: start(60) });
  assert.equal(new Date((await row(free.id)).ends_at).toISOString(), start(120), 'a service without a length holds one hour');
  // A cancelled booking frees its time.
  await sim.act(clients[0], first.id, { action: 'cancel' });
  assert.equal((await book(live, clients[4], service, { startsAt: start() }) as any).status, 'awaiting_payment');
});

test('an unpaid hold ends with its payment window; a payment that arrives too late is refunded in full, never a second booking', async () => {
  clock = Date.parse('2027-05-20T10:00:00Z');
  const { seller, service } = await timedSeller('Late payment salon', 60);
  const late: any = await book(live, clients[0], service, { startsAt: start() });
  const alone: any = await book(live, clients[2], service, { startsAt: start(300) });
  const at = start();
  // Paid in time but reported a little late: the time is still held for a few minutes.
  clock += 33 * MINUTE;
  await assert.rejects(book(live, clients[1], service, { startsAt: at }), /already booked that time/);
  // The worker does not give the time away early either.
  await sim.tick();
  assert.equal((await row(late.id)).status, 'awaiting_payment');
  await assert.rejects(book(live, clients[1], service, { startsAt: at }), /already booked that time/);
  clock += 3 * MINUTE;
  const winner: any = await book(live, clients[1], service, { startsAt: at });
  settle(late.id); settle(alone.id);
  const refundsBefore = refunds.length;
  // Paystack's return and its webhook arrive together: everyone hears the same, and one refund is sent.
  const together = await Promise.all([1, 2, 3].map(() => live.paystackReturn('mtl-book-' + late.id)));
  const result = together[0];
  for (const answer of together) assert.deepEqual(answer, { outcome: 'time_taken', bookingId: late.id });
  assert.match(live.returnUrl(result), /payment=taken/);
  const r = await row(late.id);
  assert.deepEqual([r.status, r.refund_status, r.payment_status], ['declined', 'requested', 'time_taken']);
  assert.equal((await live.mine(clients[0]) as any).asClient.find((b: any) => b.id === late.id).statusLabel, 'Time already taken (fee refunded)');
  assert.equal(refunds.length, refundsBefore + 1);
  assert.match(refunds.at(-1).customer_note, /time was taken/);
  assert.equal((await sim.mine(seller) as any).asSeller.length, 0, 'the seller does not see it');
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM booking_seller_ledger WHERE booking_id=$1', [late.id])).rows[0].n, 0, 'the seller owes nothing for it');
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM notifications WHERE event_key=$1', ['booking:new:' + late.id])).rows[0].n, 0, 'the seller is not told of a new booking');
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM notifications WHERE event_key=$1', ['booking:time_taken:' + late.id])).rows[0].n, 1);
  // Seen again (page reload, repeated webhook): the same answer, no second refund.
  assert.equal((await live.paystackReturn('mtl-book-' + late.id)).outcome, 'time_taken');
  assert.equal(refunds.length, refundsBefore + 1);
  settle(winner.id);
  assert.equal((await live.paystackReturn('mtl-book-' + winner.id)).outcome, 'paid');
  assert.equal((await row(winner.id)).status, 'requested');
  // Late, but nobody took the time: still a booking, as before.
  assert.equal((await live.paystackReturn('mtl-book-' + alone.id)).outcome, 'paid');
  assert.equal((await row(alone.id)).status, 'requested');
  assert.equal((await sim.mine(seller) as any).asSeller.filter((b: any) => b.status === 'requested').length, 2);
});

test('the database refuses two paid bookings for one time; an old pair can be confirmed once', async () => {
  clock = Date.parse('2027-06-10T10:00:00Z');
  const { seller, service } = await timedSeller('Rule salon', 60);
  const insert = (who: typeof seller, status: string) => {
    const id = randomUUID();
    return sql.query(`INSERT INTO bookings(id,client_account_id,seller_account_id,offering_id,client_request_id,offering_snapshot,mode,starts_at,status,currency,fee_minor,basis_minor,fee_reason,new_client,simulated,paid_at,payment_expires_at)
      VALUES($1,$2,$3,$4,$5,'{"name":"Timed braids","durationMinutes":90}'::jsonb,'salon',$6,$7,'GHS',4000,40000,'intro_free',true,true,now(),now())`,
      [id, who.accountId, seller.accountId, service, randomUUID(), start(), status]).then(() => id);
  };
  const first = await insert(clients[0], 'requested');
  assert.equal(new Date((await row(first)).ends_at).toISOString(), start(90), 'the end is filled in for an older release');
  await assert.rejects(insert(clients[1], 'requested'), (error: any) => error.code === '23P01');
  await assert.rejects(insert(clients[1], 'confirmed'), (error: any) => error.code === '23P01');
  const waiting = await insert(clients[1], 'expired');
  await assert.rejects(sql.query("UPDATE bookings SET status='requested' WHERE id=$1", [waiting]), (error: any) => error.code === '23P01');
  // Two bookings paid before this rule existed.
  await sql.query('ALTER TABLE bookings DISABLE TRIGGER bookings_time_free');
  await sql.query("UPDATE bookings SET status='requested' WHERE id=$1", [waiting]);
  await sql.query('ALTER TABLE bookings ENABLE TRIGGER bookings_time_free');
  assert.equal((await sim.act(seller, first, { action: 'confirm' }) as any).status, 'confirmed');
  await assert.rejects(sim.act(seller, waiting, { action: 'confirm' }), /already confirmed another booking at that time/);
  const declined: any = await sim.act(seller, waiting, { action: 'decline', reason: 'Two people booked this time' });
  assert.equal(declined.refundStatus, 'simulated');
});

/** Same database; `seen` gets every statement of a transaction, and `stop` may end one the way PostgreSQL ends a deadlock. */
const watched = (seen: string[], stop: (statement: string) => boolean = () => false) => ({ ...sql, transaction: (fn: any) => pg.transaction((tx) => fn({
  query: (statement: string, params: unknown[] = []) => {
    seen.push(statement);
    if (stop(statement)) throw Object.assign(new Error('deadlock detected'), { code: '40P01' });
    return client(tx).query(statement, params);
  },
})) });

test('a payment, a confirmation and an account deletion lock the payout row before any booking', async () => {
  clock = Date.parse('2027-07-01T10:00:00Z');
  const { seller, service } = await timedSeller('Closing salon', 60);
  const payoutFirst = (seen: string[], what: string) => {
    const payout = seen.findIndex((s) => /FROM booking_payouts .*FOR UPDATE/.test(s));
    const booking = seen.findIndex((s) => /^UPDATE bookings /.test(s.trim()));
    assert.ok(payout >= 0 && booking > payout, `${what}: payout row ${payout}, booking ${booking}`);
  };
  const paid: any = await book(live, clients[0], service, { startsAt: start() });
  settle(paid.id);
  let seen: string[] = [];
  const watching = (statements: string[]) => new BookingService(watched(statements) as any, billing, { env: psEnv, fetcher: fetcher as any, now });
  assert.equal((await watching(seen).paystackReturn('mtl-book-' + paid.id)).outcome, 'paid');
  payoutFirst(seen, 'payment');
  seen = [];
  await watching(seen).act(seller, paid.id, { action: 'confirm' });
  payoutFirst(seen, 'confirmation');
  await sql.query("INSERT INTO account_deletions(id,account_id,requested_by,requested_at,due_at) VALUES($1,$2,$3,now()-interval '15 days',now()-interval '1 day')", [randomUUID(), seller.accountId, seller.identityId]);
  seen = [];
  assert.equal((await purgeDueAccounts(watched(seen) as any)).length, 1);
  payoutFirst(seen, 'deletion');
  assert.equal((await row(paid.id)).status, 'cancelled_by_seller');
});

test('a payment that the database stopped is recorded on the next try, also after the seller is gone', async () => {
  clock = Date.parse('2027-07-05T10:00:00Z');
  const { seller, service } = await timedSeller('Leaving salon', 60);
  let stops = 0;
  const stopping = new BookingService(watched([], (s) => stops > 0 && /^UPDATE bookings /.test(s.trim()) && stops-- > 0) as any, billing, { env: psEnv, fetcher: fetcher as any, now });
  const first: any = await book(live, clients[0], service, { startsAt: start() });
  settle(first.id);
  stops = 1;
  assert.equal((await stopping.paystackReturn('mtl-book-' + first.id)).outcome, 'unavailable');
  assert.equal(stops, 0);
  assert.equal((await row(first.id)).paid_at, null, 'nothing half recorded');
  // The worker asks again when the payment window ends.
  clock = new Date((await row(first.id)).payment_expires_at).getTime() + MINUTE;
  await stopping.tick();
  assert.equal((await row(first.id)).status, 'requested');
  assert.ok((await row(first.id)).paid_at);

  // Stopped by the deletion of the seller's account: that booking is closed, so Paystack's next message records it.
  const second: any = await book(live, clients[1], service, { startsAt: start(120) });
  settle(second.id);
  await sql.query("INSERT INTO account_deletions(id,account_id,requested_by,requested_at,due_at) VALUES($1,$2,$3,now()-interval '15 days',now()-interval '1 day')", [randomUUID(), seller.accountId, seller.identityId]);
  await purgeDueAccounts(database as any);
  assert.equal((await row(second.id)).status, 'expired');
  const message = { event: 'charge.success', data: { reference: 'mtl-book-' + second.id } };
  const { transaction } = database;
  database.transaction = async () => { throw Object.assign(new Error('deadlock detected'), { code: '40P01' }); };
  await assert.rejects(signed(message), (error: any) => error.getStatus() === 503).finally(() => { database.transaction = transaction; });
  assert.equal((await row(second.id)).paid_at, null);
  await signed(message);
  assert.ok((await row(second.id)).paid_at, 'the money is on record');
  assert.equal((await notes(clients[1].accountId, 'Booking sent')).length > 0, true);
  // Nobody can answer it any more: it is declined and paid back in time.
  clock += (DEFAULT_BOOKING_SETTINGS.sellerAnswerHours + 1) * HOUR;
  await live.tick();
  const back = await row(second.id);
  assert.equal(back.status, 'declined');
  assert.equal(back.refund_status, 'requested');
});

// ---------- M-169: several clients at once ----------
async function plan(seller: typeof salon, name: string) { await sql.query('UPDATE accounts SET plan=$2 WHERE id=$1', [seller.accountId, name]); }
const capacity = (seller: typeof salon, service: string, teamSize: number, clientsAtOnce: number, peoplePerClient = 1) =>
  live.setFees(seller, service, { salonPercent: 10, capacity: { teamSize, clientsAtOnce, peoplePerClient } });
const pay = async (id: string) => { settle(id); return (await live.paystackReturn('mtl-book-' + id)).outcome; };

test('capacity: the fullest moment counts, not every booking that touches the time', () => {
  const held = [{ offeringId: 'a', startsAt: 0, endsAt: 30, people: 1 }, { offeringId: 'a', startsAt: 30, endsAt: 60, people: 1 }, { offeringId: 'b', startsAt: 60, endsAt: 90, people: 2 }];
  const want = (startsAt: number, endsAt: number, offeringId = 'a') => ({ offeringId, startsAt, endsAt });
  assert.equal(placesLeft(want(0, 60), { team: 2, clients: 2, people: 1 }, held), 1, 'two short bookings one after the other use one person');
  assert.equal(placesLeft(want(0, 90), { team: 2, clients: 2, people: 1 }, held), 0, 'both people are busy later on');
  assert.equal(placesLeft(want(0, 90), { team: 4, clients: 5, people: 2 }, held), 1);
  assert.equal(placesLeft(want(0, 30), { team: 9, clients: 1, people: 1 }, held), 0, 'the service has its own limit');
  assert.equal(placesLeft(want(0, 30, 'b'), { team: 9, clients: 1, people: 1 }, held), 1);
  assert.deepEqual(effectiveCapacity('Plus', { team: 5, clients: 5, people: 1 }, DEFAULT_BOOKING_SETTINGS), { team: 1, clients: 1, people: 1 });
  assert.deepEqual(effectiveCapacity('Pro', { team: 2, clients: 5, people: 3 }, DEFAULT_BOOKING_SETTINGS), { team: 2, clients: 5, people: 2 }, 'a smaller team still serves one client');
});

test('a salon with staff takes several clients at once, up to its limits, on Pro and above', async () => {
  clock = Date.parse('2027-07-01T10:00:00Z');
  const { seller, service } = await timedSeller('Big salon', 60);
  await assert.rejects(capacity(seller, service, 3, 2), /part of Pro, Max, Ultra/);
  await plan(seller, 'Plus');
  await assert.rejects(capacity(seller, service, 3, 2), /part of Pro, Max, Ultra/);
  await plan(seller, 'Pro');
  for (const bad of [[0, 1, 1], [1.5, 1, 1], [51, 1, 1], [2, 1, 3]]) await assert.rejects(capacity(seller, service, bad[0], bad[1], bad[2]), /must be a whole number|more people than you have/);
  await capacity(seller, service, 3, 2);
  const view: any = await live.sellerView(seller);
  assert.deepEqual([view.capacity.allowed, view.capacity.teamSize, view.services[0].clientsAtOnce, view.services[0].peoplePerClient], [true, 3, 2, 1]);
  // Saving only the fee leaves the numbers alone.
  await live.setFees(seller, service, { salonPercent: 12 });
  assert.equal((await live.sellerView(seller) as any).services[0].clientsAtOnce, 2);

  const a: any = await book(live, clients[0], service, { startsAt: start() });
  const free: any = await live.availability(clients[1], service, start(30));
  assert.deepEqual([free.time.open, free.time.placesLeft], [true, 1]);
  const b: any = await book(live, clients[1], service, { startsAt: start(30) });
  await assert.rejects(book(live, clients[2], service, { startsAt: start(45) }), /That time is fully booked.*Nothing was charged/);
  const again: any = await live.availability(clients[0], service, start(30));
  assert.deepEqual([again.time.open, again.time.yours, again.time.nextOpenAt], [false, true, null], 'a client who already holds the time is told so and not sent to a second booking');
  assert.match(again.time.reason, /You already have a booking/);
  const full: any = await live.availability(clients[2], service, start(45));
  assert.deepEqual([full.time.open, full.time.reason, full.time.nextOpenAt], [false, 'That time is fully booked.', start(60)]);
  await assert.rejects(book(live, clients[0], service, { startsAt: start(10) }), /You already have a booking/);
  // One person is left, for another service that needs one.
  const other = await offering(seller, 'service', 'Wash', 10000);
  await live.setFees(seller, other, { salonPercent: 10, capacity: { teamSize: 3, clientsAtOnce: 3, peoplePerClient: 1 } });
  const c: any = await book(live, clients[2], other, { startsAt: start(30) });
  await assert.rejects(book(live, clients[3], other, { startsAt: start(30) }), /fully booked/, 'all three people are busy');
  for (const booking of [a, b, c]) assert.equal(await pay(booking.id), 'paid');
  for (const booking of [c, b, a]) assert.equal((await sim.act(seller, booking.id, { action: 'confirm' }) as any).status, 'confirmed');
  // Stepping down: what is booked stays, new bookings are one at a time again, the numbers wait.
  await plan(seller, 'Plus');
  await assert.rejects(book(live, clients[3], other, { startsAt: start(30) }), /already booked that time/);
  assert.equal((await live.sellerView(seller) as any).capacity.teamSize, 3);
});

test('numbers changed while a client pays: a held time is kept, a late payment meets the new numbers', async () => {
  clock = Date.parse('2027-07-20T10:00:00Z');
  const { seller, service } = await timedSeller('Changing salon', 60);
  await plan(seller, 'Max');
  await capacity(seller, service, 2, 2);
  const [first, second]: any[] = [await book(live, clients[0], service, { startsAt: start() }), await book(live, clients[1], service, { startsAt: start() })];
  await capacity(seller, service, 1, 1);
  assert.equal(await pay(first.id), 'paid');
  assert.equal(await pay(second.id), 'paid', 'paid in time');
  for (const booking of [first, second]) assert.equal((await sim.act(seller, booking.id, { action: 'confirm' }) as any).status, 'confirmed');
  // Booked under one client at a time, then the seller raises the numbers and more clients join.
  const old: any = await book(live, clients[2], service, { startsAt: start(300) });
  await capacity(seller, service, 3, 3);
  const joined: any[] = [await book(live, clients[3], service, { startsAt: start(300) }), await book(live, clients[4], service, { startsAt: start(330) })];
  for (const booking of [...joined, old]) assert.equal(await pay(booking.id), 'paid');
  for (const booking of [...joined, old]) assert.equal((await sim.act(seller, booking.id, { action: 'confirm' }) as any).status, 'confirmed', 'the oldest is confirmed last');
  // Late: the hold is over and the seller now takes one at a time.
  const late: any = await book(live, clients[5], service, { startsAt: start(600) });
  clock += 40 * MINUTE;
  const at = new Date((await row(late.id)).starts_at).toISOString();
  await capacity(seller, service, 1, 1);
  await book(live, clients[6], service, { startsAt: at });
  assert.equal(await pay(late.id), 'time_taken');
});

test('the database holds the accepted limits', async () => {
  clock = Date.parse('2027-08-10T10:00:00Z');
  const { seller, service } = await timedSeller('Trigger salon', 60);
  const insert = (who: typeof seller, from: number, minutes: number, team: number, limit: number, people = 1) => sql.query(
    `INSERT INTO bookings(id,client_account_id,seller_account_id,offering_id,client_request_id,offering_snapshot,mode,starts_at,ends_at,status,currency,fee_minor,basis_minor,fee_reason,new_client,simulated,paid_at,payment_expires_at,team_size,clients_at_once,people_needed)
     VALUES($1,$2,$3,$4,$5,'{"name":"Timed braids"}'::jsonb,'salon',$6,$7,'requested','GHS',4000,40000,'intro_free',true,true,now(),now(),$8,$9,$10)`,
    [randomUUID(), who.accountId, seller.accountId, service, randomUUID(), start(from), start(from + minutes), team, limit, people]);
  const refused = (error: any) => error.code === '23P01';
  await insert(clients[0], 0, 30, 2, 2);
  await insert(clients[1], 30, 30, 2, 2);
  await insert(clients[2], 0, 60, 2, 2);
  await assert.rejects(insert(clients[3], 0, 60, 2, 2), refused);
  await assert.rejects(insert(clients[3], 45, 60, 5, 2), refused, 'the service limit');
  await assert.rejects(insert(clients[3], 45, 60, 3, 5, 2), refused, 'the people');
  await insert(clients[3], 45, 60, 3, 3);
});

// ---------- M-170: opening hours and days off ----------
const week = (open: Record<number, unknown>) => Array.from({ length: 7 }, (_, i) => open[i] ?? null);
test('opening hours: weekday, closing time, break, time zone, days off and public holidays', async () => {
  clock = Date.parse('2027-02-28T10:00:00Z'); // a Sunday
  const { seller, service } = await timedSeller('Hours salon', 120);
  const at = (day: string, time: string) => `2027-03-${day}T${time}:00.000Z`;
  const day = { opens: '08:00', closes: '18:00', breakFrom: '13:00', breakTo: '14:00' };
  const hours = { timeZone: 'Africa/Accra', finishByClose: true, closedOnHolidays: true, days: week({ 1: day, 2: day, 5: day, 6: { opens: '10:00', closes: '00:00' } }) };
  await assert.rejects(live.setSchedule(seller, hours), /part of Plus, Pro, Max, Ultra/);
  await assert.rejects(live.addDayOff(seller, { from: '2027-03-02' }), /part of Plus/);
  assert.equal((await live.sellerView(seller) as any).schedule.set, false);
  await plan(seller, 'Plus');
  await assert.rejects(live.setSchedule(clients[0], hours), /cannot change|part of/);
  await assert.rejects(live.setSchedule(seller, { ...hours, days: week({}) }), /at least one day/);
  await assert.rejects(live.setSchedule(seller, { ...hours, days: week({ 1: { opens: '18:00', closes: '08:00' } }) }), /Monday: closing time must be after/);
  await assert.rejects(live.setSchedule(seller, { ...hours, days: week({ 1: { ...day, breakTo: '19:00' } }) }), /break must be inside/);
  await assert.rejects(live.setSchedule(seller, { ...hours, timeZone: 'Mars/Base' }), /time zone/);
  const saved: any = await live.setSchedule(seller, hours);
  assert.deepEqual([saved.schedule.days[0], saved.schedule.days[1], saved.schedule.days[6].closes], [null, day, '24:00']);
  const refuse = (time: string, reason: RegExp) => assert.rejects(book(live, clients[0], service, { startsAt: time }), reason, time);
  await refuse(at('03', '10:00'), /closed on Wednesdays.*Nothing was charged/);
  await refuse(at('01', '07:59'), /open from 08:00 to 18:00/);
  await refuse(at('01', '18:00'), /open from 08:00 to 18:00/);
  await refuse(at('01', '13:30'), /break from 13:00 to 14:00/);
  await refuse(at('01', '16:30'), /latest start for this service is 16:00/);
  await refuse(at('06', '12:00'), /closed that day \(Independence Day\)/);
  assert.equal((await live.availability(clients[0], service, at('01', '13:30')) as any).time.nextOpenAt, at('01', '14:00'));
  assert.equal((await live.availability(clients[0], service, at('01', '17:00')) as any).time.nextOpenAt, at('02', '08:00'));
  const through: any = await book(live, clients[0], service, { startsAt: at('01', '12:30') });
  assert.equal(through.status, 'awaiting_payment', 'a booking may carry on through the break');
  assert.equal(await pay(through.id), 'paid');
  // A day off added over a booking keeps it and says so.
  const off: any = await live.addDayOff(seller, { from: '2027-03-01', to: '2027-03-02', note: 'Private reason' });
  await live.addDayOff(seller, { from: '2027-03-01', to: '2027-03-02' });
  assert.deepEqual(off.schedule.daysOff.map((d: any) => [d.from, d.to, d.bookings]), [['2027-03-01', '2027-03-02', 1]]);
  assert.equal((await live.sellerView(seller) as any).schedule.daysOff.length, 1, 'the same days once');
  // A booking that runs past midnight is counted on the day it runs into.
  const ends = (await row(through.id)).ends_at;
  await sql.query("UPDATE bookings SET ends_at='2027-03-03T02:00:00Z' WHERE id=$1", [through.id]);
  const next: any = await live.addDayOff(seller, { from: '2027-03-03' });
  assert.equal(next.schedule.daysOff.find((d: any) => d.from === '2027-03-03').bookings, 1);
  await live.removeDayOff(seller, next.schedule.daysOff.find((d: any) => d.from === '2027-03-03').id);
  await sql.query('UPDATE bookings SET ends_at=$2 WHERE id=$1', [through.id, ends]);
  await refuse(at('02', '09:00'), /The seller is off that day/);
  const asked: any = await live.availability(clients[1], service, at('02', '09:00'));
  assert.equal(asked.time.nextOpenAt, at('05', '08:00'));
  assert.ok(!JSON.stringify(asked).includes('Private reason'), 'the note stays with the seller');
  assert.equal((await live.availability(clients[1], service, undefined) as any).time, null);
  // Ending after closing time, and hours in another time zone.
  await live.setSchedule(seller, { ...hours, finishByClose: false, closedOnHolidays: false, timeZone: 'America/New_York' });
  await refuse(at('05', '08:00'), /open from|closed on/);
  assert.equal((await book(live, clients[1], service, { startsAt: at('05', '22:30') }) as any).status, 'awaiting_payment', '17:30 in New York');
  // Stepping down keeps the hours in force; they can be removed, not changed.
  await plan(seller, 'Basic');
  await assert.rejects(live.setSchedule(seller, hours), /part of Plus/);
  await refuse(at('09', '03:00'), /open from|closed on/);
  await live.removeDayOff(seller, off.schedule.daysOff[0].id);
  const removed: any = await live.removeSchedule(seller);
  assert.deepEqual([removed.schedule.set, removed.schedule.daysOff.length], [false, 0]);
  assert.equal((await book(live, clients[2], service, { startsAt: at('09', '03:00') }) as any).status, 'awaiting_payment');
});

test('clock changes: hours follow the seller’s own clock', () => {
  assert.equal(new Date(instantOf('2027-03-13', 480, 'America/New_York')).toISOString(), '2027-03-13T13:00:00.000Z');
  assert.equal(new Date(instantOf('2027-03-15', 480, 'America/New_York')).toISOString(), '2027-03-15T12:00:00.000Z');
});

test('settings: the plans and holidays are admin-set and checked', () => {
  const base = { ...DEFAULT_BOOKING_SETTINGS } as Record<string, unknown>;
  assert.throws(() => parseBookingSettings({ ...base, capacityFromPlan: 'Gold' }), /capacityFromPlan/);
  assert.throws(() => parseBookingSettings({ ...base, publicHolidays: [{ date: '2027-02-30', name: 'No day' }] }), /public holiday/);
  const { capacityFromPlan, maximumTeam, hoursFromPlan, publicHolidays, ...older } = base;
  assert.deepEqual([capacityFromPlan, maximumTeam, hoursFromPlan], ['Pro', 50, 'Plus']);
  assert.equal(parseBookingSettings(older).whatsappFromPlan, 'Max');
  assert.deepEqual(parseBookingSettings(older).publicHolidays, publicHolidays, 'settings saved earlier keep working');
});

test('a mistyped day is refused with words, never a server error (M-170)', async () => {
  const { isDay, parseHolidays } = await import('../dist/bookings/booking-schedule.js');
  assert.equal(isDay('2027-02-28'), true);
  for (const day of ['2027-13-40', '2027-02-30', '27-02-01', '', null]) assert.equal(isDay(day), false);
  assert.throws(() => parseHolidays([{ date: '2027-13-40', name: 'No such day' }]), /needs a date such as/);
});

test('a long booking may not run into a day off or a closed holiday (M-170)', async () => {
  const { closedReason } = await import('../dist/bookings/booking-schedule.js');
  const schedule = { timeZone: 'Africa/Accra', days: null, finishByClose: false, closedOnHolidays: true, daysOff: [{ from: '2027-07-06', to: '2027-07-06' }] };
  const from = (day: string, hours: number) => closedReason(Date.parse(day), Date.parse(day) + hours * 3_600_000, schedule as any, [{ date: '2027-07-10', name: 'Test day' }]);
  assert.match(from('2027-07-05T23:30:00Z', 10)!, /run into a day the seller is off/);
  assert.equal(from('2027-07-05T14:00:00Z', 10), null, 'ending at midnight is fine');
  assert.match(from('2027-07-06T10:00:00Z', 1)!, /off that day/);
  assert.match(from('2027-07-09T20:00:00Z', 6)!, /Test day/);
});

test('WhatsApp: only the client of a paid, standing booking gets the number, and only of a seller on Max or above (M-178)', async () => {
  const { seller, service } = await timedSeller('Esi WhatsApp', 60);
  const client = clients[7];
  const number = '233241234567';
  const booked = await sim.create(client, { offeringId: service, mode: 'salon', startsAt: start(), clientRequestId: randomUUID(), acceptRules: true }) as any;
  const offered = async () => ((await sim.mine(client)) as any).asClient.find((b: any) => b.id === booked.id).whatsapp === true;
  const refused = () => assert.rejects(sim.whatsapp(client, booked.id), (e: any) => e.getStatus() === 409);
  await sql.query('UPDATE accounts SET whatsapp_number=$2 WHERE id=$1', [seller.accountId, number]);
  await plan(seller, 'Max');
  assert.equal(await offered(), false, 'not paid yet'); await refused();
  await sim.simulatePayment(client, booked.id);
  assert.equal(await offered(), true);
  assert.deepEqual(await sim.whatsapp(client, booked.id), { url: `https://wa.me/${number}`, timeZone: 'Africa/Accra' });
  await plan(seller, 'Ultra'); assert.equal(await offered(), true);
  for (const lower of ['Free', 'Pro']) { await plan(seller, lower); assert.equal(await offered(), false, lower); await refused(); }
  await plan(seller, 'Max');
  await setSettings({ whatsappFromPlan: 'Ultra' }); assert.equal(await offered(), false, 'the admin setting decides'); await refused();
  await setSettings({}); assert.equal(await offered(), true);
  await assert.rejects(sim.whatsapp(clients[6], booked.id), (e: any) => e.getStatus() === 404, 'someone else');
  await assert.rejects(sim.whatsapp(seller, booked.id), (e: any) => e.getStatus() === 404, 'the seller has no use for it');
  assert.ok(!JSON.stringify([await sim.mine(client), await sim.mine(seller), await sim.options(service)]).includes(number), 'no list holds the number');
  for (const pair of [[seller, client], [client, seller]]) {
    await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', pair.map((a) => a.accountId));
    assert.equal(await offered(), false); await refused();
    await sql.query('DELETE FROM account_blocks');
  }
  await sql.query('UPDATE accounts SET deactivated_at=now() WHERE id=$1', [seller.accountId]);
  assert.equal(await offered(), false, 'a deactivated seller'); await refused();
  await sql.query('UPDATE accounts SET deactivated_at=NULL WHERE id=$1', [seller.accountId]);
  await sql.query('UPDATE accounts SET whatsapp_number=NULL WHERE id=$1', [seller.accountId]);
  assert.equal(await offered(), false); await refused();
  await sql.query('UPDATE accounts SET whatsapp_number=$2 WHERE id=$1', [seller.accountId, number]);
  await sim.act(client, booked.id, { action: 'cancel' });
  assert.equal(await offered(), false, 'cancelled'); await refused();
});

// ---------- M-179: reminders before an appointment ----------
const reminders = async (id: string) => (await sql.query("SELECT account_id,event_key,body FROM notifications WHERE event_key LIKE 'booking:reminder-%' AND event_key LIKE '%' || $1 ORDER BY event_key", [id])).rows;
async function confirmed(seller: typeof salon, service: string, who: typeof salon, startsAt: string) {
  const made: any = await book(live, who, service, { startsAt });
  settle(made.id);
  await live.paystackReturn('mtl-book-' + made.id);
  await sim.act(seller, made.id, { action: 'confirm' });
  // The database stamps real time; the tests run on their own clock.
  await sql.query('UPDATE bookings SET updated_at=$2 WHERE id=$1', [made.id, new Date(clock).toISOString()]);
  return made.id as string;
}

test('both sides of a confirmed booking are reminded two days and two hours before, once each', async () => {
  clock = Date.parse('2027-06-07T08:00:00Z');
  const { seller, service } = await timedSeller('Reminder salon', 60);
  const at = '2027-06-11T14:30:00.000Z';
  const id = await confirmed(seller, service, clients[0], at);
  const unconfirmed: any = await book(live, clients[1], service, { startsAt: '2027-06-11T17:00:00.000Z' });
  settle(unconfirmed.id);
  await live.paystackReturn('mtl-book-' + unconfirmed.id);

  clock = Date.parse(at) - 48 * HOUR - MINUTE;
  await sim.tick();
  assert.equal((await reminders(id)).length, 0, 'not before its time');
  clock = Date.parse(at) - 47 * HOUR;
  await Promise.all([sim.tick(), sim.tick()]);
  await sim.tick();
  const first = await reminders(id);
  assert.deepEqual(first.map((n: any) => [n.account_id, n.event_key.split(':')[1]]), [[clients[0].accountId, 'reminder-first'], [seller.accountId, 'reminder-seller-first']]);
  assert.match(first[0].body, /^Timed braids with Reminder salon, Friday 11 June at 14:30 \(salon visit\)\.$/);
  assert.match(first[1].body, new RegExp(`^Timed braids for ${clients[0].displayName}, Friday 11 June at 14:30`));

  clock = Date.parse(at) - 90 * MINUTE;
  await sim.tick(); await sim.tick();
  assert.equal((await reminders(id)).length, 4);
  clock = Date.parse(at) + MINUTE;
  await sim.tick();
  assert.equal((await reminders(id)).length, 4, 'nothing after it began');
  assert.equal((await reminders(unconfirmed.id)).length, 0, 'only confirmed bookings');
});

test('no reminder repeats a confirmation just given, follows a cancelled booking, or goes out when staff switch it off', async () => {
  clock = Date.parse('2027-06-14T08:00:00Z');
  const { seller, service } = await timedSeller('Late booker salon', 60);
  const soon = await confirmed(seller, service, clients[0], new Date(clock + 20 * HOUR).toISOString());
  await sim.tick();
  assert.equal((await reminders(soon)).length, 0, 'booked inside the two days: the confirmation said it');
  const cancelled = await confirmed(seller, service, clients[1], new Date(clock + 72 * HOUR).toISOString());
  await sim.act(clients[1], cancelled, { action: 'cancel' });
  const off = await confirmed(seller, service, clients[2], new Date(clock + 76 * HOUR).toISOString());
  const before = (await sql.query("SELECT value FROM commercial_settings WHERE key='bookings'")).rows[0];
  const save = (value: unknown) => sql.query("INSERT INTO commercial_settings(key,value) VALUES('bookings',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [JSON.stringify(value)]);
  const current = { ...DEFAULT_BOOKING_SETTINGS, ...(before ? (typeof before.value === 'string' ? JSON.parse(before.value) : before.value) : {}) };
  await save({ ...current, firstReminderHours: 0 });
  clock += 18.5 * HOUR;
  await sim.tick();
  assert.equal((await reminders(soon)).length, 2, 'the two-hour reminder still helps');
  clock += 20 * HOUR; // 33.5 and 37.5 hours before the other two
  await sim.tick();
  assert.equal((await reminders(off)).length, 0, 'the first reminder is switched off');
  await save(current);
  await sim.tick();
  assert.equal((await reminders(off)).length, 2);
  assert.equal((await reminders(cancelled)).length, 0);
});

test('a reminder names the time on the seller’s clock', async () => {
  clock = Date.parse('2027-06-21T08:00:00Z');
  const { seller, service } = await timedSeller('Lagos salon', 60);
  await sql.query("INSERT INTO booking_schedules(account_id,time_zone,days) VALUES($1,'Africa/Lagos',$2::jsonb)", [seller.accountId, JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { opens: 0, closes: 1440 }])))]);
  const id = await confirmed(seller, service, clients[3], '2027-06-24T23:30:00.000Z');
  clock = Date.parse('2027-06-23T08:00:00Z');
  await sim.tick();
  assert.match((await reminders(id))[0].body, /Friday 25 June at 00:30/);
});

test('reminder settings: older saved settings get the defaults, and the two must be in order', () => {
  const { firstReminderHours: _f, lastReminderHours: _l, ...older } = DEFAULT_BOOKING_SETTINGS;
  assert.deepEqual([parseBookingSettings(older).firstReminderHours, parseBookingSettings(older).lastReminderHours], [48, 2]);
  assert.throws(() => parseBookingSettings({ ...DEFAULT_BOOKING_SETTINGS, firstReminderHours: 2 }), /earlier than the last/);
  assert.equal(parseBookingSettings({ ...DEFAULT_BOOKING_SETTINGS, firstReminderHours: 0 }).firstReminderHours, 0);
  assert.equal(parseBookingSettings({ ...DEFAULT_BOOKING_SETTINGS, lastReminderHours: 0 }).lastReminderHours, 0);
});

// ---------- M-200: moving a booking to another time ----------
const suggest = (who: typeof salon, id: string, startsAt: string) => sim.suggestMove(who, id, { startsAt }) as Promise<any>;
const answer = (who: typeof salon, id: string, move: string, how: string) => sim.answerMove(who, id, move, { answer: how }) as Promise<any>;
const moveNotices = async (id: string) => (await sql.query("SELECT n.account_id,n.title,n.body FROM notifications n JOIN booking_moves m ON split_part(n.event_key,':',3)=m.id::text WHERE m.booking_id=$1 ORDER BY n.created_at,n.id", [id])).rows as any[];

test('a booking moves only when the other side accepts; the fee and the length stay, and the old time opens (M-200)', async () => {
  clock = Date.parse('2027-07-05T08:00:00Z');
  const { seller, service } = await timedSeller('Moving salon', 90);
  const id = await confirmed(seller, service, clients[0], '2027-07-09T10:00:00.000Z');
  const before = await row(id);
  const asked = await suggest(clients[0], id, '2027-07-10T14:00:00.000Z');
  assert.equal(asked.startsAt, '2027-07-09T10:00:00.000Z', 'nothing moves yet');
  assert.equal(asked.move.mine, true); assert.equal(asked.canMove, false);
  assert.equal((await suggest(clients[0], id, '2027-07-10T14:00:00.000Z')).move.id, asked.move.id, 'a double tap is one suggestion');
  await assert.rejects(suggest(clients[0], id, '2027-07-10T16:00:00.000Z'), /Take it back first/);
  await assert.rejects(suggest(seller, id, '2027-07-10T16:00:00.000Z'), /client already suggested a time/);
  await assert.rejects(answer(clients[0], id, asked.move.id, 'accept'), /not found/, 'nobody accepts their own suggestion');
  await assert.rejects(answer(clients[1], id, asked.move.id, 'accept'), /Booking not found/);
  await assert.rejects(answer(seller, id, asked.move.id, 'maybe'), /Accept the new time/);
  assert.equal(((await sim.mine(seller)) as any).asSeller.find((b: any) => b.id === id).move.mine, false);

  const moved = await answer(seller, id, asked.move.id, 'accept');
  assert.equal(moved.startsAt, '2027-07-10T14:00:00.000Z');
  assert.equal(moved.moved.from, '2027-07-09T10:00:00.000Z');
  await answer(seller, id, asked.move.id, 'accept');
  const after = await row(id);
  assert.equal(new Date(after.ends_at).toISOString(), '2027-07-10T15:30:00.000Z');
  for (const key of ['fee_minor', 'matlao_fee_minor', 'matlao_due_minor', 'paystack_reference', 'refund_status', 'status']) assert.deepEqual(after[key], before[key], key);
  assert.equal(after.version, before.version + 1, 'accepted once');
  assert.deepEqual((await moveNotices(id)).map((n) => [n.account_id, n.title]), [[seller.accountId, 'New time suggested'], [clients[0].accountId, 'New time accepted']]);
  assert.match((await moveNotices(id))[0].body, /from Friday 9 July at 10:00 to Saturday 10 July at 14:00/);
  // The old time is free for someone else, the new one is not.
  await assert.rejects(book(live, clients[1], service, { startsAt: '2027-07-10T14:30:00.000Z' }), /already booked that time/);
  assert.ok(await confirmed(seller, service, clients[1], '2027-07-09T10:00:00.000Z'));
});

test('a new time that is taken, closed, past or too far is refused, and one taken meanwhile cannot be accepted (M-200)', async () => {
  clock = Date.parse('2027-07-12T08:00:00Z');
  const { seller, service } = await timedSeller('Full salon', 60);
  await sql.query("INSERT INTO booking_schedules(account_id,time_zone,days) VALUES($1,'Africa/Accra',$2::jsonb)", [seller.accountId, JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, { opens: 480, closes: 1080 }])))]);
  const id = await confirmed(seller, service, clients[0], '2027-07-15T10:00:00.000Z');
  await confirmed(seller, service, clients[1], '2027-07-15T12:00:00.000Z');
  await assert.rejects(suggest(clients[0], id, '2027-07-15T10:00:00.000Z'), /already booked/);
  await assert.rejects(suggest(clients[0], id, '2027-07-11T10:00:00.000Z'), /has passed/);
  await assert.rejects(suggest(clients[0], id, '2028-07-11T10:00:00.000Z'), /in the next/);
  await assert.rejects(suggest(clients[0], id, 'soon'), /Choose a date/);
  // An account staff deactivated reaches nobody, not with a new time either (M-193).
  await sql.query("UPDATE accounts SET deactivated_at=now(),deactivated_by='moderation' WHERE id=$1", [clients[0].accountId]);
  await assert.rejects(suggest(clients[0], id, '2027-07-16T10:00:00.000Z'), /Matlao deactivated this account/);
  await sql.query('UPDATE accounts SET deactivated_at=NULL,deactivated_by=NULL WHERE id=$1', [clients[0].accountId]);
  await assert.rejects(suggest(clients[0], id, '2027-07-15T12:30:00.000Z'), /fully booked/);
  await assert.rejects(suggest(clients[0], id, '2027-07-17T10:00:00.000Z'), /closed on Saturdays/);
  const check: any = await sim.moveCheck(clients[0], id, '2027-07-15T12:30:00.000Z');
  assert.deepEqual([check.open, check.nextOpenAt], [false, '2027-07-15T13:00:00.000Z']);
  // Its own time is not in its way: half an hour later is fine.
  assert.equal(((await sim.moveCheck(clients[0], id, '2027-07-15T10:30:00.000Z')) as any).open, true);
  await assert.rejects(sim.moveCheck(clients[2], id, '2027-07-15T10:30:00.000Z'), /Booking not found/);
  // The seller may offer a time outside their own hours, and is told that it is one.
  const evening: any = await sim.moveCheck(seller, id, '2027-07-15T19:00:00.000Z');
  assert.deepEqual([evening.open, evening.outsideHours], [true, true]);

  const { move } = await suggest(clients[0], id, '2027-07-16T09:00:00.000Z');
  await book(live, clients[2], service, { startsAt: '2027-07-16T09:30:00.000Z' }); // unpaid, holds the time
  await assert.rejects(answer(seller, id, move.id, 'accept'), /no longer free/);
  assert.equal(new Date((await row(id)).starts_at).toISOString(), '2027-07-15T10:00:00.000Z');
  const kept = await answer(seller, id, move.id, 'decline');
  assert.deepEqual([kept.move, kept.startsAt], [null, '2027-07-15T10:00:00.000Z']);
  assert.equal((await moveNotices(id)).at(-1).title, 'New time not accepted');
  await assert.rejects(answer(seller, id, move.id, 'accept'), /closed/);
});

test('agreeing on a time confirms a booking the seller had not answered, and their suggestion keeps it waiting only so long (M-200)', async () => {
  clock = Date.parse('2027-07-19T08:00:00Z');
  const { seller, service } = await timedSeller('Busy salon', 60);
  const paid = async (who: typeof salon, startsAt: string) => {
    const made: any = await book(live, who, service, { startsAt }); settle(made.id);
    await live.paystackReturn('mtl-book-' + made.id);
    await sql.query('UPDATE bookings SET paid_at=$2 WHERE id=$1', [made.id, new Date(clock).toISOString()]);
    return made.id as string;
  };
  const first = await paid(clients[0], '2027-07-26T10:00:00.000Z');
  const second = await paid(clients[1], '2027-07-26T12:00:00.000Z');
  const { move } = await suggest(clients[0], first, '2027-07-27T10:00:00.000Z');
  assert.equal((await answer(seller, first, move.id, 'accept')).status, 'confirmed');

  // A seller who keeps the booked time has answered the booking too.
  const kept = await paid(clients[3], '2027-07-26T14:00:00.000Z');
  assert.equal((await answer(seller, kept, (await suggest(clients[3], kept, '2027-07-27T14:00:00.000Z')).move.id, 'decline')).status, 'confirmed');
  assert.match((await moveNotices(kept)).at(-1).body, /is confirmed for Monday 26 July at 14:00/);

  // The seller suggests just before the answer time ends; the client keeps the booked time after it.
  const third = await paid(clients[2], '2027-07-26T16:00:00.000Z');
  const paidAt = clock;
  clock += 23 * HOUR;
  const waiting = await suggest(seller, second, '2027-07-27T12:00:00.000Z');
  const late = await suggest(seller, third, '2027-07-27T16:00:00.000Z');
  assert.equal(waiting.move.confirmBy, new Date(paidAt + 48 * HOUR).toISOString());
  assert.equal(waiting.move.expiresAt, new Date(paidAt + 36 * HOUR).toISOString(), 'half an answer time is left to confirm');
  clock += 2 * HOUR;
  await live.tick();
  assert.equal((await row(second)).status, 'requested', 'the seller has answered with another time');
  await answer(clients[1], second, waiting.move.id, 'decline');
  assert.match((await moveNotices(second)).at(-1).body, /stays on Monday 26 July at 12:00\. Confirm it by Wednesday 21 July at 08:00, or the client gets the fee back/);
  await live.tick();
  assert.equal((await row(second)).status, 'requested', 'keeping the time leaves the seller time to confirm it');
  assert.equal(((await live.act(seller, second, { action: 'confirm' })) as any).status, 'confirmed');
  // Ignored, the suggestion lapses first and the booking later; more suggestions do not stretch it.
  clock = Date.parse(late.move.expiresAt) + 1000;
  await assert.rejects(answer(clients[2], third, late.move.id, 'accept'), /not answered in time/);
  await live.tick();
  assert.equal((await row(third)).status, 'requested');
  const canMove = async (who: typeof salon, id: string) => { const all: any = await live.mine(who); return [...all.asClient, ...all.asSeller].find((b: any) => b.id === id).canMove; };
  assert.equal(await canMove(seller, third), false, 'nothing is offered that would be refused');
  await assert.rejects(suggest(seller, third, '2027-07-28T16:00:00.000Z'), /Confirm or decline this booking first/);
  assert.equal(await canMove(clients[2], third), true);
  clock = paidAt + 48 * HOUR + 1000;
  await live.tick();
  assert.equal((await row(third)).status, 'declined', 'nobody agreed: the fee goes back');
  assert.notEqual((await row(third)).refund_status, 'none');
  // Without a suggestion from the seller the answer time is the usual one, whatever the client suggested.
  const plain = await paid(clients[4], '2027-08-02T10:00:00.000Z');
  assert.equal((await suggest(clients[4], plain, '2027-08-03T10:00:00.000Z')).move.confirmBy, new Date(clock + 24 * HOUR).toISOString());
  clock += 24 * HOUR + 1000;
  await live.tick();
  assert.equal((await row(plain)).status, 'declined');

  // A client whose suggestion lapses first is told that the booked time is not confirmed, with the true deadline.
  await setSettings({ moveAnswerHours: 6 });
  for (const sellerAsked of [false, true]) {
    const open = await paid(clients[5], sellerAsked ? '2027-08-09T12:00:00.000Z' : '2027-08-09T10:00:00.000Z');
    const until = clock + (sellerAsked ? 30 : 24) * HOUR;
    if (sellerAsked) await answer(clients[5], open, (await suggest(seller, open, '2027-08-10T12:00:00.000Z')).move.id, 'decline');
    const { move: unanswered } = await suggest(clients[5], open, '2027-08-10T14:00:00.000Z');
    assert.deepEqual([Date.parse(unanswered.expiresAt), Date.parse(unanswered.confirmBy)], [clock + 6 * HOUR, until]);
    clock += 6 * HOUR + 1000;
    await live.tick();
    const told = (await moveNotices(open)).at(-1);
    assert.equal(told.title, 'New time not answered');
    const day = new Date(until);
    assert.ok(told.body.includes(`The seller still has to confirm it by ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][day.getUTCDay()]} ${day.getUTCDate()} `) && told.body.includes(`at ${day.toISOString().slice(11, 16)}. Otherwise you get the whole fee back.`), told.body);
    assert.equal((await row(open)).status, 'requested');
    clock = until + 1000;
    await live.tick();
    assert.equal((await row(open)).status, 'declined');
  }
  await setSettings({});
});

test('the next free time is never the booked one, a block stops suggestions, and the export has the changes (M-200)', async () => {
  clock = Date.parse('2027-07-29T08:00:00Z');
  const { seller, service } = await timedSeller('Full morning salon', 60);
  await confirmed(seller, service, clients[1], '2027-08-05T10:00:00.000Z');
  const id = await confirmed(seller, service, clients[0], '2027-08-05T11:00:00.000Z');
  assert.equal(((await sim.moveCheck(clients[0], id, '2027-08-05T10:00:00.000Z')) as any).nextOpenAt, '2027-08-05T12:00:00.000Z', 'right after its own time');
  await confirmed(seller, service, clients[2], '2027-08-05T12:00:00.000Z');
  assert.equal(((await sim.moveCheck(clients[0], id, '2027-08-05T10:00:00.000Z')) as any).nextOpenAt, '2027-08-05T13:00:00.000Z');
  // The seller's payout row is locked before the booking when suggesting and when accepting, as everywhere else.
  const lockedFirst = (seen: string[]) => {
    const payout = seen.findIndex((s) => /FROM booking_payouts .*FOR UPDATE/.test(s)); const booking = seen.findIndex((s) => /FROM bookings WHERE id=\$1 FOR UPDATE|^UPDATE bookings/.test(s.trim()));
    assert.ok(payout >= 0 && booking > payout, `payout row ${payout}, booking ${booking}`);
  };
  const watching = (seen: string[]) => new BookingService(watched(seen) as any, null, { env: simEnv, now });
  let seen: string[] = [];
  const asked: any = await watching(seen).suggestMove(clients[0], id, { startsAt: '2027-08-06T10:00:00.000Z' });
  lockedFirst(seen); seen = [];
  await watching(seen).answerMove(seller, id, asked.move.id, { answer: 'accept' });
  lockedFirst(seen);
  const exported = async (who: typeof salon) => ((await new AccountDataService(database as any).exportData(who as any)) as any).bookings.timeChanges.filter((m: any) => m.bookingId === id);
  assert.deepEqual((await exported(clients[0])).map((m: any) => [m.suggestedBy, m.status]), [['you', 'accepted']]);
  assert.deepEqual((await exported(seller)).map((m: any) => [m.suggestedBy, m.status]), [['the other side', 'accepted']]);
  await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [seller.accountId, clients[0].accountId]);
  await assert.rejects(suggest(clients[0], id, '2027-08-07T10:00:00.000Z'), /cannot suggest/);
  await assert.rejects(sim.moveCheck(clients[0], id, '2027-08-07T10:00:00.000Z'), /cannot suggest/);
  assert.equal(((await sim.mine(clients[0])) as any).asClient.find((b: any) => b.id === id).canMove, false);
  await sql.query('DELETE FROM account_blocks');
});

test('suggestions are limited, lapse unanswered, end with the booking, and can be switched off (M-200)', async () => {
  clock = Date.parse('2027-08-09T08:00:00Z');
  const { seller, service } = await timedSeller('Patient salon', 60);
  const id = await confirmed(seller, service, clients[3], '2027-08-20T10:00:00.000Z');
  for (const day of ['21', '22']) await answer(clients[3], id, (await suggest(clients[3], id, `2027-08-${day}T10:00:00.000Z`)).move.id, 'withdraw');
  const last = await suggest(clients[3], id, '2027-08-23T10:00:00.000Z');
  clock += 25 * HOUR;
  await Promise.all([sim.tick(), sim.tick()]);
  const lapsed = (await moveNotices(id)).filter((n) => n.title === 'New time not answered');
  assert.deepEqual(lapsed.map((n) => n.account_id), [clients[3].accountId]);
  const mine: any = ((await sim.mine(clients[3])) as any).asClient.find((b: any) => b.id === id);
  assert.deepEqual([mine.move, mine.canMove], [null, false]);
  await assert.rejects(suggest(clients[3], id, '2027-08-24T10:00:00.000Z'), /3 times/);
  await assert.rejects(answer(seller, id, last.move.id, 'accept'), /closed/);
  const other = await suggest(seller, id, '2027-08-24T10:00:00.000Z');
  await sim.act(clients[3], id, { action: 'cancel' });
  await assert.rejects(answer(clients[3], id, other.move.id, 'accept'), /closed/);
  await assert.rejects(suggest(seller, id, '2027-08-25T10:00:00.000Z'), /can no longer be moved/);
  const started = await confirmed(seller, service, clients[4], '2027-08-12T10:00:00.000Z');
  clock = Date.parse('2027-08-12T10:00:01Z');
  await assert.rejects(suggest(clients[4], started, '2027-08-13T10:00:00.000Z'), /can no longer be moved/);
  const off = await confirmed(seller, service, clients[5], '2027-08-18T10:00:00.000Z');
  await setSettings({ movesPerSide: 0 });
  await assert.rejects(suggest(clients[5], off, '2027-08-19T10:00:00.000Z'), /switched off/);
  const promised = async () => [((await sim.mine(clients[5])) as any).rules.some((rule: string) => /another time/.test(rule)), ((await sim.sellerView(seller)) as any).moving];
  assert.deepEqual(await promised(), [false, false]);
  await setSettings({});
  assert.deepEqual(await promised(), [true, true]);
  assert.equal(parseBookingSettings({ ...DEFAULT_BOOKING_SETTINGS, movesPerSide: undefined, moveAnswerHours: undefined }).movesPerSide, 3);
});

test('a moved booking is reminded of its new time, also when the old reminder had gone out (M-200)', async () => {
  clock = Date.parse('2027-08-30T08:00:00Z');
  const { seller, service } = await timedSeller('Reminded salon', 60);
  const id = await confirmed(seller, service, clients[0], '2027-09-02T10:00:00.000Z');
  clock = Date.parse('2027-08-31T12:00:00Z');
  await sim.tick();
  assert.equal((await reminders(id)).length, 2);
  await answer(seller, id, (await suggest(clients[0], id, '2027-09-08T10:00:00.000Z')).move.id, 'accept');
  await sql.query('UPDATE bookings SET updated_at=$2 WHERE id=$1', [id, new Date(clock).toISOString()]);
  await sim.tick();
  assert.equal((await reminders(id)).length, 2, 'nothing about the old time');
  clock = Date.parse('2027-09-06T12:00:00Z');
  await sim.tick(); await sim.tick();
  const sent = (await sql.query("SELECT body FROM notifications WHERE event_key LIKE 'booking:reminder-%' AND event_key LIKE $1", [`%${id}%`])).rows as any[];
  assert.equal(sent.length, 4);
  assert.equal(sent.filter((n) => /Wednesday 8 September at 10:00/.test(n.body)).length, 2);
});

test('M-211: nothing that may be paid is closed while payments are switched off, and it is settled when they come back', async () => {
  clock = Date.parse('2027-07-05T08:00:00Z');
  const off = new BookingService(database as any, null, { env: { MATLAO_BILLING_MODE: '', APP_ORIGIN: psEnv.APP_ORIGIN }, fetcher: fetcher as any, now });
  const paying = await payingClient('Paid before the switch');
  const leaving = await payingClient('Never paid');
  const paid: any = await book(live, paying, braids);
  const unpaid: any = await book(live, leaving, braids);
  // Money arrives, but its message does not reach Matlao before payments are switched off.
  Object.assign(txns.get(`mtl-book-${paid.id}`), { status: 'success', paid_at: new Date(clock).toISOString() });
  await sql.query("INSERT INTO booking_seller_ledger(id,seller_account_id,kind,amount_minor,note,created_at) VALUES($1,$2,'adjusted',1200,'test debt',$3)", [randomUUID(), salon.accountId, new Date(clock).toISOString()]);
  await live.payOwed(salon);
  const debt = inits.at(-1).reference;
  const debtStatus = async () => (await sql.query('SELECT status FROM booking_debt_payments WHERE paystack_reference=$1', [debt])).rows[0].status;
  Object.assign(txns.get(debt), { status: 'success' });
  clock += 3 * HOUR;
  for (const svc of [off, sim]) {
    await svc.tick();
    assert.deepEqual([(await row(paid.id)).status, (await row(unpaid.id)).status, await debtStatus()], ['awaiting_payment', 'awaiting_payment', 'pending']);
  }
  // The client cannot close it unseen either, is not asked to pay any more, and the time is free for others.
  await assert.rejects(off.act(paying, paid.id, { action: 'cancel' }), (error: any) => error.getStatus() === 409 && /cannot check right now whether you have paid/.test(error.message));
  assert.equal((await off.mine(paying) as any).asClient[0].paymentUrl, null);
  assert.equal((await off.availability(leaving, braids, (await row(paid.id)).starts_at.toISOString()) as any).time.open, true);
  // Bookings that cannot be checked never hold up the ones that can.
  const simulated: any = await book(sim, clients[0], braids);
  clock += 3 * HOUR;
  await sql.query(`INSERT INTO bookings SELECT (jsonb_populate_record(b, jsonb_build_object('id', gen_random_uuid(), 'client_request_id', 'copy-' || n, 'paystack_reference', 'mtl-book-copy-' || n))).*
    FROM bookings b, generate_series(1,110) n WHERE b.id=$1`, [unpaid.id]);
  await off.tick();
  assert.equal((await row(simulated.id)).status, 'expired');
  await sql.query("DELETE FROM bookings WHERE client_request_id LIKE 'copy-%'");
  await live.tick();
  assert.deepEqual([(await row(paid.id)).status, (await row(unpaid.id)).status, await debtStatus()], ['requested', 'expired', 'paid']);
});

test('M-211: cancelling an unpaid booking asks Paystack first, so a payment is never closed away', async () => {
  const who = await payingClient('Cancels after paying');
  const paid: any = await book(live, who, braids);
  Object.assign(txns.get(`mtl-book-${paid.id}`), { status: 'success', paid_at: new Date(clock).toISOString() });
  paystackDown = true;
  await assert.rejects(live.act(who, paid.id, { action: 'cancel' }), /stays open/);
  paystackDown = false;
  assert.equal((await live.act(who, paid.id, { action: 'cancel' }) as any).status, 'requested');
  const unpaid: any = await book(live, who, twists);
  assert.equal((await live.act(who, unpaid.id, { action: 'cancel' }) as any).status, 'expired');
  // A wrong amount arrives between Paystack's "not paid" and the closing: it stays with staff.
  const wrong: any = await book(live, who, twists);
  const reference = `mtl-book-${wrong.id}`;
  let asked = false;
  const racing = new BookingService(database as any, null, { env: psEnv, now, fetcher: (async (url: string, init: any) => {
    const answer = await fetcher(url, init);
    if (!asked && url.includes('/transaction/verify/')) {
      asked = true;
      Object.assign(txns.get(reference), { status: 'success', amount: 100 });
      assert.equal((await live.paystackReturn(reference)).outcome, 'needs_review');
    }
    return answer;
  }) as any });
  await assert.rejects(racing.act(who, wrong.id, { action: 'cancel' }), /changed meanwhile/);
  assert.equal((await row(wrong.id)).status, 'needs_review');
});

test('M-211: a test booking closes on live keys, a live one waits on test keys', async () => {
  const who = await payingClient('Other keys');
  const nothing = async () => Response.json({ status: false }, { status: 400 });
  const real = new BookingService(database as any, null, { env: { MATLAO_BILLING_MODE: 'live', PAYSTACK_SECRET_KEY: 'sk_live_' + 'b00k1ngs', APP_ORIGIN: 'https://www.matlao.com' }, fetcher: nothing as any, now });
  const [testRow, liveRow]: any[] = [await book(live, who, braids), await book(live, who, twists)];
  await sql.query("UPDATE bookings SET paystack_mode='live' WHERE id=$1", [liveRow.id]);
  clock += 3 * HOUR;
  await live.tick();
  assert.equal((await row(liveRow.id)).status, 'awaiting_payment');
  await sql.query("UPDATE bookings SET status='awaiting_payment' WHERE id=$1", [testRow.id]);
  await real.tick();
  assert.deepEqual([(await row(testRow.id)).status, (await row(liveRow.id)).status], ['expired', 'expired']);
});

test('M-211: a seller who closes a booking first does not take away the client’s report', async () => {
  clock = Date.parse('2027-08-02T08:00:00Z');
  const { seller, service } = await timedSeller('Closing first salon', 60);
  for (const [n, action] of ['complete', 'client_no_show'].entries()) {
    const id = await confirmed(seller, service, clients[n], new Date(clock + 24 * HOUR).toISOString());
    clock += 26 * HOUR;
    // The second is closed a week late: the client's time then counts from the closing.
    if (n === 1) clock += 7 * 24 * HOUR;
    await sim.act(seller, id, { action });
    await sql.query('UPDATE bookings SET updated_at=$2 WHERE id=$1', [id, new Date(clock).toISOString()]);
    const asClient = async () => (await sim.mine(clients[n]) as any).asClient.find((b: any) => b.id === id);
    assert.deepEqual((await asClient()).actions, ['report_no_show']);
    await assert.rejects(sim.act(clients[n], id, { action: 'report_no_show' }), /what happened/);
    clock += 49 * HOUR;
    assert.deepEqual((await asClient()).actions, [], 'the time to report is over');
    await assert.rejects(sim.act(clients[n], id, { action: 'report_no_show', reason: 'Closed door' }), /not available/);
    clock -= 49 * HOUR;
    assert.equal((await sim.act(clients[n], id, { action: 'report_no_show', reason: 'Closed door' }) as any).status, 'disputed');
    // Staff decide once: refund the first, keep the second.
    const decided: any = await live.staffAct(staff, id, { action: n === 0 ? 'seller_no_show' : 'client_kept' });
    assert.deepEqual([decided.booking.status, decided.booking.refundStatus], n === 0 ? ['seller_no_show', 'requested'] : ['completed', 'none']);
    assert.deepEqual((await asClient()).actions, []);
  }
});

test('a stylist’s page: fees and a few next free times in one read, without saying who booked (M-202)', async () => {
  await setSettings({});
  const seller = actor('Page Seller'); const client = actor('Page Client'); const stranger = actor('Page Stranger');
  for (const account of [seller, client, stranger]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Plus')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://book.example.test', account.identityId, account.accountId, account.displayName, `${account.identityId.slice(0, 8)}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  const service = await offering(seller, 'service', 'Page braids', 40000);
  const enquiryOnly = await offering(seller, 'service', 'Page advice', 5000);
  await sql.query('UPDATE content_offerings SET duration_minutes=240 WHERE id=$1', [service]);
  assert.deepEqual((await sim.sellerPage(seller.accountId) as any).services, {}, 'no payout account yet');
  await sql.query(`INSERT INTO booking_payouts(account_id,business_name,settlement_kind,bank_code,account_last4,subaccount_code,mode,link_key) VALUES($1,'Page','mobile_money','MTN','0000','ACCT_page','simulate','page-link-key-0123456789')`, [seller.accountId]);
  await sql.query('INSERT INTO offering_booking_fees(offering_id,salon_fee_bps) VALUES($1,1000)', [service]);

  // Without opening hours a client can book, but no time is claimed to be free.
  let page: any = await sim.sellerPage(seller.accountId);
  assert.deepEqual(Object.keys(page.services), [service]);
  assert.equal(page.services[enquiryOnly], undefined);
  assert.equal(page.services[service].salonFeeMinor, 4000);
  assert.equal(page.hoursSet, false);
  assert.deepEqual(page.times, {});
  assert.equal(page.linkKey, undefined);
  assert.equal(((await sim.sellerPage(seller.accountId, client)) as any).linkKey, undefined, 'the key is the seller’s to give');
  assert.equal(((await sim.sellerPage(seller.accountId, seller)) as any).linkKey, 'page-link-key-0123456789');

  const day = { opens: '08:00', closes: '18:00' };
  await sim.setSchedule(seller, { timeZone: 'Africa/Accra', days: [null, day, day, day, day, day, null], finishByClose: true, closedOnHolidays: false });
  const before = clock;
  clock = Date.parse('2027-01-22T07:10:00Z'); // a Friday
  try {
    page = await sim.sellerPage(seller.accountId);
    assert.deepEqual(page.times[service], ['2027-01-22T09:30:00.000Z', '2027-01-22T12:30:00.000Z', '2027-01-25T08:00:00.000Z', '2027-01-25T11:00:00.000Z']);
    // Every time it offers can really be booked, and is then offered to nobody.
    const booked = await sim.create(client, { offeringId: service, mode: 'salon', startsAt: page.times[service][0], clientRequestId: randomUUID(), acceptRules: true }) as any;
    assert.equal(booked.status, 'awaiting_payment');
    page = await sim.sellerPage(seller.accountId);
    assert.deepEqual(page.times[service], ['2027-01-22T13:30:00.000Z', '2027-01-25T08:00:00.000Z', '2027-01-25T11:00:00.000Z', '2027-01-26T08:00:00.000Z']);
    assert.ok(!JSON.stringify(page).includes(client.accountId) && !JSON.stringify(page).includes(booked.id));

    await sim.addDayOff(seller, { from: '2027-01-25', to: '2027-01-25', note: 'Private reason' });
    page = await sim.sellerPage(seller.accountId);
    assert.ok(page.times[service].every((at: string) => !at.startsWith('2027-01-25')));
    assert.ok(!JSON.stringify(page).includes('Private'));

    // A time that can be booked for one more minute only is not offered.
    clock = Date.parse('2027-01-26T07:29:00Z');
    assert.equal((await sim.sellerPage(seller.accountId) as any).times[service][0], '2027-01-26T10:00:00.000Z');
    clock = Date.parse('2027-01-22T07:10:00Z');

    // With a place left, somebody who holds 09:30 to 13:30 already is not offered it again; others are.
    await sql.query("UPDATE accounts SET plan='Pro' WHERE id=$1", [seller.accountId]);
    await sql.query('INSERT INTO booking_teams(account_id,people) VALUES($1,2)', [seller.accountId]);
    await sql.query('UPDATE offering_booking_fees SET clients_at_once=2 WHERE offering_id=$1', [service]);
    assert.equal((await sim.sellerPage(seller.accountId, stranger) as any).times[service][0], '2027-01-22T09:30:00.000Z');
    assert.equal((await sim.sellerPage(seller.accountId, client) as any).times[service][0], '2027-01-22T13:30:00.000Z');
    await sql.query("UPDATE accounts SET plan='Plus' WHERE id=$1", [seller.accountId]);

    // The seller's own answer says what stands in the way; nobody else's does.
    const mine = await sim.sellerPage(seller.accountId, seller) as any;
    assert.deepEqual([mine.paused, mine.closed, mine.hoursPlan], [false, false, null]);
    assert.ok(!('paused' in page) && !('hoursPlan' in page));

    // The link lists the service that was asked for first, however many there are.
    const link = await sim.sellerLink(seller.accountId, 'page-link-key-0123456789', service) as any;
    assert.equal(link.services[0].offeringId, service);

    // A blocked viewer, a paused seller, and payments that are off: no times.
    await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [seller.accountId, stranger.accountId]);
    assert.deepEqual(await sim.sellerPage(seller.accountId, stranger), { services: {}, timeZone: 'Africa/Accra', hoursSet: false, times: {} });
    assert.deepEqual((await live.sellerPage(seller.accountId) as any).times, {}, 'a practice payout account takes no real bookings');
    await sql.query("INSERT INTO booking_seller_ledger(id,seller_account_id,kind,amount_minor,note) VALUES($1,$2,'adjusted',900000,'test')", [randomUUID(), seller.accountId]);
    page = await sim.sellerPage(seller.accountId);
    assert.deepEqual(page.times, {}, 'paused for what they owe');
    assert.equal((await sim.sellerPage(seller.accountId, seller) as any).paused, true);
    assert.ok(page.services[service]);
    await setSettings({ enabled: false });
    assert.deepEqual((await sim.sellerPage(seller.accountId) as any).services, {});
    await setSettings({});
    await sql.query("UPDATE accounts SET deactivated_at=now(),deactivated_by='owner' WHERE id=$1", [seller.accountId]);
    assert.deepEqual(await sim.sellerPage(seller.accountId), { services: {}, timeZone: 'Africa/Accra', hoursSet: false, times: {} }, 'deactivated');
    assert.deepEqual((await sim.sellerPage(randomUUID()) as any).services, {});
    await assert.rejects(sim.sellerPage('not-an-id'), /not found/i);
  } finally { clock = before; }
});

test('free times: long services, clock changes and a hundred lengths (M-202)', () => {
  const day = { opens: 480, closes: 1080 };
  const schedule = { timeZone: 'Europe/London', days: Array.from({ length: 7 }, () => day), finishByClose: true, closedOnHolidays: false, daysOff: [] };
  const from = Date.parse('2027-03-27T00:00:00Z');
  const slots = workingSlots(from, from + 2 * 86_400_000, schedule, []);
  // Ten hours fit only from opening, and opening is an hour earlier in UTC once summer time starts.
  const picked = pickFreeTimes(slots, 10 * HOUR, schedule, [], () => true);
  assert.deepEqual(picked.map((at) => new Date(at).toISOString()), ['2027-03-27T08:00:00.000Z', '2027-03-28T07:00:00.000Z']);
  assert.deepEqual(workingSlots(from, from + 2 * 86_400_000, { ...schedule, days: null }, []), []);
  assert.deepEqual(pickFreeTimes(slots, HOUR, schedule, [], () => false), []);

  // The clock is asked once for the page, not again for each service: a salon with many services must not hold up everyone.
  const open = { ...schedule, days: Array.from({ length: 7 }, () => ({ opens: 0, closes: 1440 })) };
  const format = Intl.DateTimeFormat.prototype.formatToParts; let asked = 0;
  Intl.DateTimeFormat.prototype.formatToParts = function (...args) { asked++; return format.apply(this, args); };
  try {
    const fortnight = workingSlots(from, from + 14 * 86_400_000, open, []);
    const once = asked;
    for (let service = 1; service <= 100; service++) pickFreeTimes(fortnight, service * 5 * 60_000, open, [], () => false);
    assert.equal(asked, once, 'a full diary asks nothing more');
    for (let service = 1; service <= 100; service++) assert.equal(pickFreeTimes(fortnight, service * 5 * 60_000, open, [], () => true).length, 4);
    assert.ok(asked - once <= 100 * 4 * 2);
    // Two days long, and every second day off: one question a day at most, not one for each half hour.
    const everySecond = { ...open, finishByClose: false, daysOff: Array.from({ length: 8 }, (_, i) => new Date(from + (2 * i + 1) * 86_400_000).toISOString().slice(0, 10)).map((off) => ({ id: off, from: off, to: off, note: '' })) };
    const working = workingSlots(from, from + 14 * 86_400_000, everySecond, []);
    const before = asked;
    assert.deepEqual(pickFreeTimes(working, 48 * HOUR, everySecond, [], () => true), []);
    assert.ok(asked - before <= 15 * 2);
  } finally { Intl.DateTimeFormat.prototype.formatToParts = format; }
});

test('free times: the diary of a page answers as booking does, for full teams too (M-202)', () => {
  let seed = 7; const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
  let yes = 0; let no = 0;
  for (let round = 0; round < 60; round++) {
    const team = 1 + random(8);
    const held = Array.from({ length: random(60) }, () => { const startsAt = random(96) * 15 * 60_000; return { offeringId: `s${random(4)}`, startsAt, endsAt: startsAt + (1 + random(12)) * 15 * 60_000, people: 1 + random(2) }; });
    const fits = diary(held);
    for (let i = 0; i < 60; i++) {
      const startsAt = random(96) * 15 * 60_000;
      const want = { offeringId: `s${random(5)}`, startsAt, endsAt: startsAt + (1 + random(30)) * 15 * 60_000 };
      const capacity = { team, clients: 1 + random(team), people: 1 + random(Math.min(3, team)) };
      const expected = placesLeft(want, capacity, held) > 0;
      assert.equal(fits(want, capacity), expected, JSON.stringify({ want, capacity, held }));
      if (expected) yes++; else no++;
    }
  }
  assert.ok(yes > 300 && no > 300, 'both answers were met often');
});

/** What a seller's balance holds for one booking. */
const entriesOf = async (bookingId: string) => Object.fromEntries((await sql.query('SELECT kind,amount_minor FROM booking_seller_ledger WHERE booking_id=$1', [bookingId])).rows.map((r: any) => [r.kind, Number(r.amount_minor)]));

test('M-211: a refund that is the seller’s doing leaves their share owed to Matlao, once, and their next booking pays it', async () => {
  clock = Date.parse('2027-09-06T08:00:00Z');
  assert.equal(parseBookingSettings({ ...DEFAULT_BOOKING_SETTINGS, sellerOwesRefunds: undefined }).sellerOwesRefunds, true, 'on for settings saved before the rule existed');
  assert.throws(() => parseBookingSettings({ ...DEFAULT_BOOKING_SETTINGS, sellerOwesRefunds: 'yes' }), /sellerOwesRefunds/);
  // The ledger is stamped with real time and these tests run months ahead, so the 30 days are widened.
  // Matlao's fee is charged from the first new client: the split leaves the seller a part of the booking fee.
  await setSettings({ sellerOwesRefunds: true, debtPauseDays: 365, introFreeNewClients: 0, monthlyFreeNewClients: 0 });
  const { seller, service } = await timedSeller('Owing salon', 60);
  await sql.query('UPDATE offering_booking_fees SET salon_fee_bps=2000 WHERE offering_id=$1', [service]);
  const balance = async () => ((await sim.sellerView(seller)) as any).owed;
  const pay = async (n: number, hours: number) => {
    const b: any = await sim.create(clients[n], { offeringId: service, mode: 'salon', startsAt: later(hours), clientRequestId: randomUUID(), acceptRules: true });
    await sim.simulatePayment(clients[n], b.id);
    return b.id as string;
  };
  const listed = async (id: string) => ((await sim.mine(seller)) as any).asSeller.find((b: any) => b.id === id);

  const first = await pay(0, 48);
  const paid = await row(first);
  const share = Number(paid.fee_minor) - Number(paid.matlao_fee_minor);
  assert.ok(share > 0 && Number(paid.matlao_fee_minor) > 0);
  assert.equal((await listed(first)).owesIfRefundedMinor, share, 'told before they decline');
  const before = (await balance()).owedMinor;
  const shortfall = (await entriesOf(first)).shortfall ?? 0;
  await sim.act(seller, first, { action: 'decline', reason: 'Closed that day' });
  assert.equal((await entriesOf(first)).refunded_share, share);
  assert.equal((await balance()).owedMinor, before - shortfall + share);
  assert.equal((await listed(first)).owedBackMinor, share);
  const told = await notes(seller.accountId, 'Your share of a refund');
  assert.equal(told.length, 1);
  assert.match(told[0].body, new RegExp(`GHS ${(share / 100).toFixed(2)}, is added to what you owe Matlao`));

  // The next booking pays it off; when that one is refunded too, the debt it paid is owed again.
  const second = await pay(1, 50);
  const recovered = -((await entriesOf(second)).recovered ?? 0);
  assert.ok(recovered > 0, 'taken from the next booking');
  assert.equal((await balance()).owedMinor, before - shortfall + share - recovered + ((await entriesOf(second)).shortfall ?? 0));
  await sim.act(seller, second, { action: 'confirm' });
  await sim.act(seller, second, { action: 'cancel', reason: 'Ill' });
  const secondRow = await row(second);
  // Matlao sent back two whole booking fees and kept nothing: it is owed exactly what the seller was paid.
  assert.equal((await balance()).owedMinor, share + Number(secondRow.fee_minor) - Number(secondRow.matlao_fee_minor));

  // Enough of it pauses new bookings.
  await setSettings({ sellerOwesRefunds: true, debtPauseDays: 365, debtPauseMinor: share });
  assert.equal((await balance()).paused, true);
  await assert.rejects(pay(2, 60), /not taking new bookings right now/);
  await setSettings({});
});

test('M-211: who owes a refund: no answer and an upheld no-show count, a client’s cancel does not, a late payment for a taken time does, and staff can switch it off', async () => {
  clock = Date.parse('2027-10-04T08:00:00Z');
  await setSettings({ sellerOwesRefunds: true, debtPauseDays: 365 });
  const { seller, service } = await timedSeller('Who owes salon', 60);
  const at = (hours: number) => ({ offeringId: service, mode: 'salon', startsAt: later(hours), clientRequestId: randomUUID(), acceptRules: true });

  const silent: any = await sim.create(clients[0], at(72)); await sim.simulatePayment(clients[0], silent.id);
  const cancelled = await confirmed(seller, service, clients[1], later(74));
  await sim.act(clients[1], cancelled, { action: 'cancel' });
  const missed = await confirmed(seller, service, clients[2], later(26));
  clock += 28 * HOUR;
  await sim.tick();
  assert.equal((await row(silent.id)).status, 'declined');
  const fee = Number((await row(silent.id)).fee_minor);
  assert.equal((await entriesOf(silent.id)).refunded_share, fee);
  assert.deepEqual(await entriesOf(cancelled), {}, 'the client cancelled: the seller keeps the fee');
  await sim.act(clients[2], missed, { action: 'report_no_show', reason: 'Closed door' });
  assert.deepEqual(await entriesOf(missed), {}, 'only a report');
  await sim.staffAct(staff, missed, { action: 'seller_no_show' });
  assert.equal((await entriesOf(missed)).refunded_share, fee);

  // A payment that came after the time had gone to someone else: the seller was paid for no visit, so they give it back.
  const slow: any = await sim.create(clients[3], at(48));
  const place = (await row(slow.id)).starts_at;
  clock += 2 * HOUR;
  const quick: any = await sim.create(clients[4], { ...at(0), startsAt: new Date(place).toISOString() });
  await sim.simulatePayment(clients[4], quick.id);
  await (sim as any).markPaid(await row(slow.id), { simulated: true, paystackId: null, at: new Date(clock) });
  assert.deepEqual([(await row(slow.id)).payment_status, (await row(slow.id)).refund_status], ['time_taken', 'simulated']);
  assert.deepEqual(await entriesOf(slow.id), { refunded_share: Number((await row(slow.id)).fee_minor) - Number((await row(slow.id)).matlao_fee_minor) });
  assert.match((await sql.query('SELECT body FROM notifications WHERE event_key=$1', [`booking:refund_owed:${slow.id}`])).rows[0].body, /^A client’s payment for Timed braids reached Matlao after their time to pay was over, and someone else had the time by then\. They get back the whole booking fee\. Your share, GHS/);

  await setSettings({});
  assert.equal(((await sim.mine(seller)) as any).asSeller.find((b: any) => b.id === quick.id).owesIfRefundedMinor, 0);
  await sim.act(seller, quick.id, { action: 'decline', reason: 'Full' });
  assert.deepEqual([(await row(quick.id)).refund_status, (await entriesOf(quick.id)).refunded_share], ['simulated', undefined]);
});

test('M-211: a refund that is tried again, or made by hand, is owed once', async () => {
  clock = Date.parse('2027-11-01T08:00:00Z');
  await setSettings({ sellerOwesRefunds: true, debtPauseDays: 365 });
  const owner = actor('Retry salon');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [owner.accountId, owner.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [owner.identityId, 'https://book.example.test', owner.identityId, owner.accountId, owner.displayName, 'retry@example.test']);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [owner.identityId, owner.accountId]);
  const service = await offering(owner, 'service', 'Cornrows', 20000);
  await live.setPayout(owner, { settlementKind: 'mobile_money', bankCode: 'MTN', accountNumber: '0247654321', businessName: 'Retry salon' });
  await live.setFees(owner, service, { salonPercent: '20' });
  const paid = async (name: string) => {
    const b: any = await book(live, await payingClient(name), service);
    Object.assign(txns.get(`mtl-book-${b.id}`), { status: 'success', paid_at: new Date(clock).toISOString() });
    assert.equal((await live.paystackReturn(`mtl-book-${b.id}`)).outcome, 'paid');
    return b.id as string;
  };
  const owing = async () => (await sql.query("SELECT count(*)::int AS n,coalesce(sum(amount_minor),0)::int AS sum FROM booking_seller_ledger WHERE seller_account_id=$1 AND kind='refunded_share'", [owner.accountId])).rows[0];

  const tried = await paid('Tried again');
  paystackDown = true;
  await live.act(owner, tried, { action: 'decline', reason: 'Full' });
  assert.equal((await row(tried)).refund_status, 'due');
  assert.deepEqual(await owing(), { n: 1, sum: 4000 });
  paystackDown = false;
  await live.tick();
  assert.equal((await row(tried)).refund_status, 'requested');
  assert.deepEqual(await owing(), { n: 1, sum: 4000 });
  assert.equal((await notes(owner.accountId, 'Your share of a refund')).length, 1);

  // Staff refund by hand before Matlao has tried: the balance is settled then.
  const byHand = await paid('By hand');
  await sql.query("UPDATE bookings SET status='declined',refund_status='due' WHERE id=$1", [byHand]);
  await live.staffAct(staff, byHand, { action: 'mark_refunded', note: 'Sent from the Paystack dashboard' });
  assert.equal((await owing()).n, 2);
  await live.tick();
  assert.equal((await owing()).n, 2);
  await setSettings({});
});

test('M-211: a payment Matlao learned of late gives the seller their whole time to answer; a late payment that comes to nothing is given back', async () => {
  clock = Date.parse('2027-11-15T08:00:00Z');
  await setSettings({ sellerOwesRefunds: true, debtPauseDays: 365 });
  const { seller, service } = await timedSeller('Told late salon', 60);
  const paidUnseen = async (n: number, hours: number) => {
    const b: any = await book(live, clients[n], service, { startsAt: later(hours) });
    settle(b.id);
    return b.id as string;
  };
  const far = await paidUnseen(0, 240);
  const near = await paidUnseen(1, 50);
  const ignored = await paidUnseen(2, 60);
  const passed = await paidUnseen(3, 20);
  // Paystack cannot be asked for 26 hours.
  clock += 26 * HOUR;
  await live.tick();
  assert.deepEqual([(await row(far)).status, (await row(near)).status], ['requested', 'requested'], 'the seller can still answer');
  assert.equal((await row(passed)).status, 'declined');
  assert.ok((await entriesOf(passed)).refunded_share > 0, 'the seller was paid, and the visit never happened');
  await sim.act(seller, near, { action: 'confirm' });
  clock += 25 * HOUR;
  await live.tick();
  // They then had their whole day and did not answer.
  assert.equal((await row(far)).status, 'declined');
  assert.ok((await entriesOf(far)).refunded_share > 0);
  assert.ok((await entriesOf(ignored)).refunded_share > 0);
  assert.equal((await row(near)).status, 'confirmed');
  // Told late, and the visit came before the day was over.
  const short = await paidUnseen(4, 30);
  clock += 10 * HOUR;
  await live.tick();
  assert.equal((await row(short)).status, 'requested');
  clock += 21 * HOUR;
  await live.tick();
  assert.equal((await row(short)).status, 'declined');
  assert.ok((await entriesOf(short)).refunded_share > 0);
  // The client pays late, on a page that still opens: before the visit, or after it began.
  for (const wait of [2.9, 3.1]) {
    const late: any = await book(live, clients[5], service, { startsAt: later(3) });
    clock += HOUR; await live.tick();
    assert.equal((await row(late.id)).status, 'expired');
    clock += (wait - 1) * HOUR;
    settle(late.id);
    assert.equal((await live.paystackReturn('mtl-book-' + late.id)).outcome, 'paid');
    clock += HOUR; await live.tick();
    assert.equal((await row(late.id)).status, 'declined');
    assert.ok((await entriesOf(late.id)).refunded_share > 0);
  }
  // Declining it costs the same as silence, and the page says so first.
  const told = await paidUnseen(6, 20);
  clock += 5 * HOUR; await live.tick();
  const shown = ((await live.mine(seller)) as any).asSeller.find((b: any) => b.id === told).owesIfRefundedMinor;
  await live.act(seller, told, { action: 'decline', reason: 'Too late for me' });
  assert.equal((await entriesOf(told)).refunded_share, shown);
  assert.ok(shown > 0);
  // Agreeing on another time confirms it too (M-200).
  const moved = await paidUnseen(0, 20);
  clock += 5 * HOUR; await live.tick();
  await sql.query("INSERT INTO booking_moves(id,booking_id,asked_by,from_starts_at,starts_at,ends_at,expires_at) VALUES($1,$2,'client',$3,$4,$5,$6)", [randomUUID(), moved, (await row(moved)).starts_at, later(100), later(101), later(10)]);
  const move = (await sql.query('SELECT id FROM booking_moves WHERE booking_id=$1', [moved])).rows[0].id;
  await (live as any).moves.answer(seller, moved, move, 'seller', 'accept', DEFAULT_BOOKING_SETTINGS);
  assert.equal((await row(moved)).status, 'confirmed');
  // Keeping the booked time confirms it as well, and the page counts the time to answer from when Matlao learned of the payment.
  const kept = await paidUnseen(3, 20);
  clock += 5 * HOUR; await live.tick();
  const far2 = await paidUnseen(4, 240);
  clock += 5 * HOUR; await live.tick();
  const learned = clock;
  const asked: any = await live.suggestMove(clients[4], far2, { startsAt: later(260) });
  assert.equal(asked.move.confirmBy, new Date(learned + 24 * HOUR).toISOString());
  await sql.query("INSERT INTO booking_moves(id,booking_id,asked_by,from_starts_at,starts_at,ends_at,expires_at) VALUES($1,$2,'client',$3,$4,$5,$6)", [randomUUID(), kept, (await row(kept)).starts_at, later(120), later(121), later(5)]);
  const keep = (await sql.query('SELECT id FROM booking_moves WHERE booking_id=$1', [kept])).rows[0].id;
  await (live as any).moves.answer(seller, kept, keep, 'seller', 'decline', DEFAULT_BOOKING_SETTINGS);
  assert.equal((await row(kept)).status, 'confirmed');
  // Paid in time for a visit within the day: an ordinary booking, and declining it costs the share.
  const soon = await paidUnseen(1, 5);
  assert.equal((await live.paystackReturn('mtl-book-' + soon)).outcome, 'paid');
  await live.act(seller, soon, { action: 'decline', reason: 'Full' });
  assert.ok((await entriesOf(soon)).refunded_share > 0);
  // A payment that did not match never touches the seller's balance, with the rule on.
  const wrong = await paidUnseen(2, 50);
  Object.assign(txns.get('mtl-book-' + wrong), { amount: 100 });
  assert.equal((await live.paystackReturn('mtl-book-' + wrong)).outcome, 'needs_review');
  await live.staffAct(staff, wrong, { action: 'mark_refunded', note: 'Refunded in the Paystack dashboard' });
  assert.deepEqual(await entriesOf(wrong), {});
  await setSettings({});
});

test('M-228: 7% above GHS 1,000 also where the old 5% was saved; a booking already made keeps its fee, and a rate staff chose stays', async () => {
  const migrate = async () => pg.exec(await readFile(new URL('../migrations/0179_large_booking_fee.sql', import.meta.url), 'utf8'));
  const saved = async () => (await sql.query("SELECT value FROM commercial_settings WHERE key='bookings'")).rows[0].value;
  clock = Date.parse('2027-11-08T08:00:00Z');
  await setSettings({ newClientUpperRateBps: 500, debtPauseMinor: 10_000_000, introFreeNewClients: 0, monthlyFreeNewClients: 0 });
  const { seller, service } = await timedSeller('Bridal salon', 60);
  await sql.query('UPDATE content_offerings SET price_minor=300000 WHERE id=$1', [service]);
  const make = (n: number, hours: number): Promise<any> => sim.create(clients[n], { offeringId: service, mode: 'salon', startsAt: later(hours), clientRequestId: randomUUID(), acceptRules: true });
  const old = await make(0, 48);
  const before = await saved();
  await migrate();
  assert.deepEqual(await saved(), { ...before, newClientUpperRateBps: 700 }, 'nothing else changes');
  assert.equal((await sim.sellerView(seller) as any).matlaoFee.upperRateBps, 700, 'what the seller reads');
  // Paid and confirmed after the change: still 100 + 5% of 2,000.
  await sim.simulatePayment(clients[0], old.id);
  await sim.act(seller, old.id, { action: 'confirm' });
  const kept = await row(old.id);
  assert.equal(Number(kept.matlao_due_minor), 20000);
  assert.equal(Number(kept.matlao_fee_minor) + ((await entriesOf(old.id)).shortfall ?? 0), 20000);
  const next = await make(1, 72);
  assert.equal(Number((await row(next.id)).matlao_due_minor), 24000); // 100 + 7% of 2,000
  await setSettings({ newClientUpperRateBps: 600 });
  await migrate();
  assert.equal((await saved()).newClientUpperRateBps, 600);
  await setSettings({});
});
