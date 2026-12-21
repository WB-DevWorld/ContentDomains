import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createHmac, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { BillingService } from '../dist/billing/billing.service.js';
import { BookingService } from '../dist/bookings/booking.service.js';
import { DEFAULT_BOOKING_SETTINGS, parseBookingSettings } from '../dist/bookings/booking-settings.js';
import { lowestBookingFee, matlaoFee, parseFees, monthStart } from '../dist/bookings/booking-fees.js';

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
let paystackDown = false;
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
    return Response.json({ status: true, data: { status: 'pending' } });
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
async function setSettings(patch: Record<string, unknown>) {
  await sql.query(`INSERT INTO commercial_settings(key,value) VALUES('bookings',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, [JSON.stringify({ ...DEFAULT_BOOKING_SETTINGS, ...patch })]);
}
const later = (hours = 48) => new Date(clock + hours * HOUR).toISOString();
const book = (svc: BookingService, who: typeof salon, offeringId: string, extra: Record<string, unknown> = {}) =>
  svc.create(who, { offeringId, mode: 'salon', startsAt: later(), clientRequestId: randomUUID(), acceptRules: true, ...extra }) as Promise<any>;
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
});
after(async () => { await pg.close(); });

test('Matlao fee: returning and own-link clients free; first N, then monthly free; then 10% to GHS 1,000 and 5% above, at least GHS 5, no cap unless set, never above the fee paid', () => {
  const s = DEFAULT_BOOKING_SETTINGS;
  const base = { returning: false, viaSellerLink: false, introUsed: 50, monthlyUsed: 5, basisMinor: 40000, feeMinor: 5000 };
  assert.deepEqual(matlaoFee({ ...base, returning: true }, s), { reason: 'returning', newClient: false, feeMinor: 0 });
  assert.deepEqual(matlaoFee({ ...base, viaSellerLink: true }, s), { reason: 'seller_link', newClient: true, feeMinor: 0 });
  assert.equal(matlaoFee({ ...base, introUsed: 49 }, s).reason, 'intro_free');
  assert.equal(matlaoFee({ ...base, monthlyUsed: 4 }, s).reason, 'monthly_free');
  assert.deepEqual(matlaoFee(base, s), { reason: 'charged', newClient: true, feeMinor: 4000 }); // 10% of 400
  assert.equal(matlaoFee({ ...base, basisMinor: 100000, feeMinor: 1_000_000 }, s).feeMinor, 10000); // 10% of 1,000 = 100
  assert.equal(matlaoFee({ ...base, basisMinor: 300000, feeMinor: 1_000_000 }, s).feeMinor, 20000); // 100 + 5% of 2,000, no cap
  assert.equal(matlaoFee({ ...base, basisMinor: 300000, feeMinor: 1_000_000 }, { ...s, newClientMaximumMinor: 3000 }).feeMinor, 3000); // an admin cap still applies
  assert.equal(matlaoFee({ ...base, basisMinor: 20000 }, s).feeMinor, 2000); // 10% of 200
  assert.equal(matlaoFee({ ...base, basisMinor: 2000 }, s).feeMinor, 500); // 10% of 20 = 2 → min 5
  assert.equal(matlaoFee({ ...base, feeMinor: 1000 }, s).feeMinor, 1000); // never above what the client pays
  assert.deepEqual([0, 3000].map((m) => parseBookingSettings({ ...s, newClientMaximumMinor: m }).newClientMaximumMinor), [0, 3000]);
  assert.equal(monthStart(Date.parse('2027-01-15T10:00:00Z')).toISOString(), '2027-01-01T00:00:00.000Z');
});

test('fees: seller sets salon and/or home; home must cost more when both are offered; admin range applies', () => {
  const s = DEFAULT_BOOKING_SETTINGS;
  assert.deepEqual(parseFees({ salonFee: '20', homeFee: '50' }, s), { salonFeeMinor: 2000, homeFeeMinor: 5000, enabled: true });
  assert.deepEqual(parseFees({ homeFee: 30 }, s), { salonFeeMinor: null, homeFeeMinor: 3000, enabled: true });
  assert.throws(() => parseFees({ salonFee: '50', homeFee: '50' }, s), /home-service booking fee must be higher/);
  assert.throws(() => parseFees({}, s), /Set a booking fee/);
  assert.throws(() => parseFees({ salonFee: '2' }, s), /from GHS 5.00/);
  assert.doesNotThrow(() => parseFees({ salonFee: '50', homeFee: '40' }, { ...s, homeMustExceedSalon: false }));
  assert.throws(() => parseFees({ salonFee: '30' }, s, 40000), /at least GHS 40.00/); // covers 10% of a GHS 400 price
  assert.doesNotThrow(() => parseFees({ salonFee: '40' }, s, 40000));
  assert.doesNotThrow(() => parseFees({ salonFee: '30' }, { ...s, feeMustCoverMatlaoFee: false }, 40000));
  assert.equal(lowestBookingFee(2000, s), 500); // a cheap service still needs the GHS 5 minimum
  assert.throws(() => parseBookingSettings({ ...s, newClientMaximumMinor: 100 }), /newClientMaximumMinor/);
});

test('set-up (staging): payout account, fees on services, creators too; products refused; options read', async () => {
  await assert.rejects(sim.setFees(salon, product, { salonFee: '20' }), /Only services/);
  await assert.rejects(sim.setFees(clients[0], braids, { salonFee: '20' }), /not found/);
  await sim.setFees(salon, braids, { salonFee: '50', homeFee: '80' });
  await sim.setFees(salon, twists, { salonFee: '20' });
  // No price, no bookings; and a fee must cover Matlao's new-client fee on the price.
  await assert.rejects(sim.setFees(salon, unpriced, { salonFee: '20' }), /Add a price/);
  await assert.rejects(sim.setFees(creator, creatorService, { homeFee: '100' }), /at least GHS 125.00/); // 10% of 1,000 + 5% of 500
  await sim.setFees(creator, creatorService, { homeFee: '150' });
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
  assert.deepEqual(options.services[braids], { salonFeeMinor: 5000, homeFeeMinor: 8000, currency: 'GHS' });
  assert.deepEqual(options.services[creatorService], { salonFeeMinor: null, homeFeeMinor: 15000, currency: 'GHS' });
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
  assert.equal(Number((await row(twistBooking.id)).matlao_fee_minor), 1500); // 10% of the GHS 150 price, not of the GHS 20 fee
  const returning: any = await book(sim, clients[3], twists); await sim.simulatePayment(clients[3], returning.id);
  assert.equal((await row(returning.id)).fee_reason, 'returning');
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
  await assert.rejects(sim.staffAct(clients[3], noShow, { action: 'seller_no_show' }), /review role/);
  const decided: any = await sim.staffAct(staff, noShow, { action: 'seller_no_show', note: 'Seller confirmed absence' });
  assert.equal(decided.booking.status, 'seller_no_show');
  assert.equal(decided.booking.refundStatus, 'simulated');
  const admin: any = await sim.adminView(staff);
  assert.ok(admin.totals.find((t: any) => t.simulated).refundedMinor >= 6000);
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
  // Paystack down while starting: nothing charged, booking closed.
  paystackDown = true;
  await assert.rejects(book(live, fresh, twists), /did not answer/);
  paystackDown = false;
  await setSettings({});
});
