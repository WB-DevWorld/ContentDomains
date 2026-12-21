import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { enforceWriteLimit } from '../content/write-limits.js';
import type { BillingService } from '../billing/billing.service.js';
import { billingMode, type Fetcher } from '../billing/woocommerce.js';
import { PaystackClient, PaystackRefused, PaystackUnavailable, isPaystackReference, paystackConfig, type PaystackTransaction } from '../billing/paystack.js';
import { COUNTED_STATUSES, REFUNDED_STATUSES, formatMinor, lowestBookingFee, matlaoFee, monthStart, parseFees } from './booking-fees.js';
import { loadBookingSettings, parseBookingSettings, type BookingSettings } from './booking-settings.js';

// Bookings (M-133). Owner, 21 Dec 2026:
// - Any member who lists a service, creators included, can take bookings.
// - Each seller sets their own non-refundable booking fee, prepaid by the client through
//   Paystack. Home service must cost more than a salon visit when both are offered.
// - The fee goes back to the client only when the seller declines, cancels or does not show.
// - Matlao's new-client fee: each seller's first 50 new-client bookings free, then 5 free
//   a month, then 10% of the first booking with a new client up to GHS 1,000 and 5% on the
//   part above, at least GHS 5, no cap (owner's change the same day). Returning
//   clients and clients from the seller's own link are never charged.
// Money goes to the seller's Paystack subaccount; Matlao's fee is the split's flat
// transaction_charge, so Matlao never holds seller money. A booking counts as paid only
// after Matlao has verified the transaction with Paystack (amount, currency, subaccount),
// or, on staging only, a labelled simulated payment recorded on the server (M-056).

export type BookingOptions = { env?: NodeJS.ProcessEnv; fetcher?: Fetcher; now?: () => number };

export const BOOKING_CALLBACK_PATH = '/api/bookings/paystack/callback';

type Mode = 'salon' | 'home';
type BookingRow = {
  id: string; client_account_id: string; seller_account_id: string; offering_id: string; client_request_id: string;
  offering_snapshot: { name: string; price?: { minor: number; currency: string } | null; durationMinutes?: number | null };
  mode: Mode; starts_at: Date | string; note: string; status: string; currency: string;
  fee_minor: string | number; basis_minor: string | number; matlao_fee_minor: string | number; fee_reason: string; new_client: boolean; via_seller_link: boolean;
  simulated: boolean; paystack_mode: 'test' | 'live' | null; paystack_reference: string | null; subaccount_code: string | null; payment_url: string | null;
  payment_status: string; paystack_id: string | number | null; paid_at: Date | string | null; payment_expires_at: Date | string;
  refund_status: string; refund_reference: string | null; refund_note: string | null; refunded_at: Date | string | null;
  cancel_reason: string | null; dispute_note: string | null; staff_note: string | null; version: number; created_at: Date | string; updated_at: Date | string;
};
type PayoutRow = {
  account_id: string; business_name: string; settlement_kind: 'bank' | 'mobile_money'; bank_code: string; bank_name: string | null; account_last4: string;
  subaccount_code: string; mode: 'test' | 'live' | 'simulate'; link_key: string; created_at: Date | string; updated_at: Date | string;
};
type FeeRow = { offering_id: string; enabled: boolean; salon_fee_minor: string | number | null; home_fee_minor: string | number | null; currency: string };

const iso = (value: Date | string | null) => (value === null ? null : new Date(value).toISOString());
const num = (value: string | number | null) => (value === null ? null : Number(value));
const uuid = (value: unknown, label: string) => {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new NotFoundException(`${label} not found.`);
  return value.toLowerCase();
};
const COUNTED = COUNTED_STATUSES as readonly string[];
const REFUNDED = REFUNDED_STATUSES as readonly string[];

const STATUS_LABEL: Record<string, string> = {
  awaiting_payment: 'Waiting for payment', expired: 'Not paid in time', requested: 'Waiting for the seller to confirm', confirmed: 'Confirmed',
  completed: 'Completed', declined: 'Declined by the seller (fee refunded)', cancelled_by_seller: 'Cancelled by the seller (fee refunded)',
  cancelled_by_client: 'Cancelled by the client (fee kept)', seller_no_show: 'Seller did not show (fee refunded)', client_no_show: 'Client did not show (fee kept)',
  disputed: 'Reported, Matlao staff are checking', needs_review: 'Payment being checked by Matlao staff',
};

export const BOOKING_RULES = [
  'The booking fee is set by the seller and paid when you book. It holds your appointment.',
  'The booking fee is not refundable if you cancel or do not show.',
  'You get the whole fee back if the seller declines, cancels or does not show.',
  'Pay the rest of the price to the seller as you agree with them.',
];

@Injectable()
export class BookingService {
  private readonly env: NodeJS.ProcessEnv;
  private readonly fetcher?: Fetcher;
  private readonly now: () => number;
  private bankCache: { at: number; banks: { bank: { code: string; name: string }[]; mobile_money: { code: string; name: string }[] } } | null = null;

  constructor(private readonly db: DatabaseService, billing: BillingService | null, options?: BookingOptions) {
    this.env = options?.env ?? process.env;
    this.fetcher = options?.fetcher;
    this.now = options?.now ?? Date.now;
    billing?.onPaystackReference((reference) => this.webhookReference(reference));
  }

  private mode() { return billingMode(this.env); }
  private simulated() { return this.mode() === 'simulate'; }
  private paystack(): PaystackClient | null { const config = paystackConfig(this.env); return config ? new PaystackClient(config, this.fetcher) : null; }
  private origin() { try { return new URL(this.env.APP_ORIGIN ?? '').origin; } catch { return ''; } }
  private environment() { try { return new URL(this.env.APP_ORIGIN ?? '').host || 'unknown'; } catch { return 'unknown'; } }

  /** Why paying for a booking is closed on this server, or null. */
  private paymentsClosed(settings: BookingSettings): string | null {
    if (!settings.enabled) return 'Bookings are paused by Matlao.';
    if (this.simulated()) return null;
    if (this.mode() === 'off') return 'Booking payments are not switched on for this server yet.';
    if (!this.paystack()) return 'The payment service is not connected yet.';
    return null;
  }

  private async role(client: Pick<SqlClient, 'query'>, account: ActingAccount): Promise<string | null> {
    const found = await client.query<{ role: string }>('SELECT role FROM account_memberships WHERE identity_id=$1 AND account_id=$2', [account.identityId, account.accountId]);
    return found.rows[0]?.role ?? null;
  }

  private async requireStaff(client: Pick<SqlClient, 'query'>, account: ActingAccount, admin = false) {
    const role = await client.query(`SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role ${admin ? "='admin'" : "IN ('admin','moderator')"}`, [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException(admin ? 'An operator-assigned Matlao admin role is required.' : 'An operator-assigned Matlao review role is required.');
  }

  // ---------- Seller: payout account ----------

  private payoutView(row: PayoutRow | undefined) {
    if (!row) return null;
    return {
      businessName: row.business_name, settlementKind: row.settlement_kind, bankCode: row.bank_code, bankName: row.bank_name, accountLast4: row.account_last4,
      simulated: row.mode === 'simulate', mode: row.mode, linkPath: `/book/?seller=${row.account_id}&key=${row.link_key}`, updatedAt: iso(row.updated_at),
    };
  }

  /** The seller's booking set-up: payout account, own link, services and their fees, and the fee allowance left. */
  async sellerView(account: ActingAccount) {
    if (!await this.role(this.db, account)) throw new ForbiddenException('You are not a member of this account.');
    const { settings } = await loadBookingSettings(this.db);
    const payout = (await this.db.query<PayoutRow>('SELECT * FROM booking_payouts WHERE account_id=$1', [account.accountId])).rows[0];
    const services = await this.db.query<{ id: string; name: string; price_minor: string | number | null; price_currency: string | null } & Partial<FeeRow>>(
      `SELECT o.id,o.name,o.price_minor,o.price_currency,f.enabled,f.salon_fee_minor,f.home_fee_minor,f.currency
       FROM content_offerings o LEFT JOIN offering_booking_fees f ON f.offering_id=o.id
       WHERE o.account_id=$1 AND o.kind='service' AND o.status='active' ORDER BY o.created_at DESC LIMIT 100`, [account.accountId]);
    const allowance = await this.allowance(this.db, account.accountId, settings);
    return {
      enabled: settings.enabled, currency: settings.currency, payout: this.payoutView(payout),
      payoutSetup: { available: this.simulated() || this.paystack() !== null, simulated: this.simulated(), reason: this.simulated() || this.paystack() ? null : 'Payout set-up needs the payment service, which is not connected on this server yet.' },
      canManage: await this.role(this.db, account) === 'owner',
      fees: { minimumMinor: settings.minimumFeeMinor, maximumMinor: settings.maximumFeeMinor, homeMustExceedSalon: settings.homeMustExceedSalon },
      matlaoFee: {
        introFree: settings.introFreeNewClients, monthlyFree: settings.monthlyFreeNewClients, rateBps: settings.newClientRateBps, thresholdMinor: settings.newClientTierThresholdMinor, upperRateBps: settings.newClientUpperRateBps,
        minimumMinor: settings.newClientMinimumMinor, maximumMinor: settings.newClientMaximumMinor, ...allowance,
      },
      services: services.rows.map((row) => ({
        offeringId: row.id, name: row.name, price: row.price_minor === null ? null : { minor: Number(row.price_minor), currency: row.price_currency ?? 'GHS' },
        bookingEnabled: row.enabled ?? false, salonFeeMinor: num(row.salon_fee_minor ?? null), homeFeeMinor: num(row.home_fee_minor ?? null),
        lowestFeeMinor: row.price_minor !== null && Number(row.price_minor) > 0 ? lowestBookingFee(Number(row.price_minor), settings) : null,
      })),
    };
  }

  /** How much of the seller's free new-client allowance is used. */
  private async allowance(client: Pick<SqlClient, 'query'>, sellerId: string, settings: BookingSettings) {
    const now = this.now();
    const used = await client.query<{ intro: string; monthly: string }>(
      `SELECT count(*) FILTER (WHERE fee_reason='intro_free')::text AS intro,
              count(*) FILTER (WHERE fee_reason='monthly_free' AND created_at >= $3)::text AS monthly
       FROM bookings WHERE seller_account_id=$1
         AND (status = ANY($2::text[]) OR (status='awaiting_payment' AND payment_expires_at > $4))`,
      [sellerId, [...COUNTED], monthStart(now).toISOString(), new Date(now).toISOString()]);
    const introUsed = Number(used.rows[0]?.intro ?? 0); const monthlyUsed = Number(used.rows[0]?.monthly ?? 0);
    return { introUsed, monthlyUsed, introLeft: Math.max(0, settings.introFreeNewClients - introUsed), monthlyLeft: Math.max(0, settings.monthlyFreeNewClients - monthlyUsed) };
  }

  /** Ghana banks and Mobile Money networks for the payout form. Cached for a day. */
  async banks() {
    if (this.simulated() && !this.paystack()) {
      return { simulated: true, bank: [{ code: 'SIM-BANK', name: 'Test bank (staging)' }], mobile_money: [{ code: 'MTN', name: 'MTN' }, { code: 'VOD', name: 'Telecel' }, { code: 'ATL', name: 'AirtelTigo' }] };
    }
    const paystack = this.paystack();
    if (!paystack) throw new ServiceUnavailableException('The payment service is not connected yet.');
    if (!this.bankCache || this.now() - this.bankCache.at > 86_400_000) {
      try {
        const [bank, mobile] = await Promise.all([paystack.banks('ghipss'), paystack.banks('mobile_money')]);
        this.bankCache = { at: this.now(), banks: { bank, mobile_money: mobile } };
      } catch { throw new ServiceUnavailableException('The payment service did not answer. Please try again shortly.'); }
    }
    return { simulated: false, ...this.bankCache.banks };
  }

  /** Sets (or replaces) where booking money is paid: a Paystack subaccount on a bank or Mobile Money account. */
  async setPayout(account: ActingAccount, value: unknown) {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    if (await this.role(this.db, account) !== 'owner') throw new ForbiddenException('Only the account owner can set where booking money is paid.');
    const managed = await this.db.query<{ managed: boolean }>('SELECT managed FROM accounts WHERE id=$1', [account.accountId]);
    if (managed.rows[0]?.managed) throw new ForbiddenException('Curated accounts do not take bookings.');
    const kind = body.settlementKind === 'mobile_money' ? 'mobile_money' : body.settlementKind === 'bank' ? 'bank' : null;
    if (!kind) throw new BadRequestException('Choose a bank account or Mobile Money.');
    const bankCode = typeof body.bankCode === 'string' ? body.bankCode.trim() : '';
    if (!/^[A-Za-z0-9-]{1,20}$/.test(bankCode)) throw new BadRequestException(kind === 'bank' ? 'Choose your bank.' : 'Choose your Mobile Money network.');
    const accountNumber = typeof body.accountNumber === 'string' ? body.accountNumber.replace(/[\s-]/g, '') : '';
    if (!/^[0-9]{8,20}$/.test(accountNumber)) throw new BadRequestException(kind === 'bank' ? 'Enter your account number, digits only.' : 'Enter your Mobile Money number, for example 0241234567.');
    const businessName = typeof body.businessName === 'string' ? body.businessName.trim().replace(/\s+/g, ' ') : '';
    if (businessName.length < 2 || businessName.length > 100 || /[<>]/.test(businessName)) throw new BadRequestException('Enter the name the account is registered to (2–100 characters).');
    let code: string; let bankName: string | null = null; let mode: 'test' | 'live' | 'simulate';
    const paystack = this.paystack();
    if (paystack) {
      try {
        const created = await paystack.createSubaccount({ businessName, bankCode, accountNumber, description: `Matlao bookings ${account.accountId}` });
        code = created.code; bankName = created.bankName; mode = paystack.mode;
      } catch (error) {
        if (error instanceof PaystackRefused) throw new BadRequestException(error.message);
        throw new ServiceUnavailableException('The payment service did not answer. Nothing was saved. Please try again shortly.');
      }
    } else if (this.simulated()) {
      code = `ACCT_sim_${randomBytes(6).toString('hex')}`; mode = 'simulate';
      const banks = await this.banks();
      bankName = [...banks.bank, ...banks.mobile_money].find((b) => b.code === bankCode)?.name ?? null;
    } else {
      throw new ServiceUnavailableException('Payout set-up needs the payment service, which is not connected on this server yet.');
    }
    const last4 = accountNumber.slice(-4);
    const linkKey = randomBytes(18).toString('base64url');
    await this.db.query(
      `INSERT INTO booking_payouts(account_id,business_name,settlement_kind,bank_code,bank_name,account_last4,subaccount_code,mode,link_key)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT(account_id) DO UPDATE SET business_name=excluded.business_name,settlement_kind=excluded.settlement_kind,bank_code=excluded.bank_code,
         bank_name=excluded.bank_name,account_last4=excluded.account_last4,subaccount_code=excluded.subaccount_code,mode=excluded.mode,updated_at=now()`,
      [account.accountId, businessName, kind, bankCode, bankName, last4, code, mode, linkKey]);
    await audit(this.db, account.identityId, account.accountId, 'booking.payout_set', account.accountId, { kind, bankCode, last4, mode });
    return this.sellerView(account);
  }

  /** Sets a service's booking fees. Only the service's own account may do this. */
  async setFees(account: ActingAccount, offeringValue: unknown, value: unknown) {
    const offeringId = uuid(offeringValue, 'Service');
    const { settings } = await loadBookingSettings(this.db);
    const role = await this.role(this.db, account);
    if (role !== 'owner' && role !== 'editor') throw new ForbiddenException('You cannot change this account’s services.');
    const offering = await this.db.query<{ account_id: string; kind: string; status: string; price_minor: string | number | null }>('SELECT account_id,kind,status,price_minor FROM content_offerings WHERE id=$1', [offeringId]);
    const row = offering.rows[0];
    if (!row || row.account_id !== account.accountId) throw new NotFoundException('Service not found.');
    if (row.kind !== 'service') throw new BadRequestException('Only services take bookings.');
    if (row.status !== 'active') throw new ConflictException('Relist this service before turning on bookings.');
    const priceMinor = row.price_minor === null ? 0 : Number(row.price_minor);
    if (!(priceMinor > 0)) throw new ConflictException('Add a price to this service before taking bookings.');
    const fees = parseFees(value, settings, priceMinor);
    await this.db.query(
      `INSERT INTO offering_booking_fees(offering_id,enabled,salon_fee_minor,home_fee_minor,currency) VALUES($1,$2,$3,$4,$5)
       ON CONFLICT(offering_id) DO UPDATE SET enabled=excluded.enabled,salon_fee_minor=excluded.salon_fee_minor,home_fee_minor=excluded.home_fee_minor,currency=excluded.currency,updated_at=now()`,
      [offeringId, fees.enabled, fees.salonFeeMinor, fees.homeFeeMinor, settings.currency]);
    await audit(this.db, account.identityId, account.accountId, 'booking.fees_set', offeringId, fees);
    return { offeringId, ...fees, currency: settings.currency };
  }

  /** Turns bookings off for a service. Existing bookings carry on. */
  async removeFees(account: ActingAccount, offeringValue: unknown) {
    const offeringId = uuid(offeringValue, 'Service');
    const role = await this.role(this.db, account);
    if (role !== 'owner' && role !== 'editor') throw new ForbiddenException('You cannot change this account’s services.');
    await this.db.query('UPDATE offering_booking_fees f SET enabled=false,updated_at=now() FROM content_offerings o WHERE o.id=f.offering_id AND f.offering_id=$1 AND o.account_id=$2', [offeringId, account.accountId]);
    await audit(this.db, account.identityId, account.accountId, 'booking.fees_off', offeringId, {});
    return { offeringId, enabled: false };
  }

  // ---------- Clients ----------

  /**
   * Booking options for up to 50 services in one read (service cards on posts and profiles).
   * Only services whose seller has a payout account are bookable.
   */
  async options(idsValue: unknown) {
    const raw = typeof idsValue === 'string' ? idsValue.split(',') : Array.isArray(idsValue) ? idsValue : [];
    const ids = Array.from(new Set(raw.filter((v): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)).map((v) => v.toLowerCase()))).slice(0, 50);
    const { settings } = await loadBookingSettings(this.db);
    if (!ids.length || !settings.enabled) return { enabled: settings.enabled, currency: settings.currency, rules: BOOKING_RULES, services: {} };
    const rows = await this.db.query<FeeRow & { account_id: string }>(
      `SELECT f.*,o.account_id FROM offering_booking_fees f JOIN content_offerings o ON o.id=f.offering_id
       JOIN booking_payouts p ON p.account_id=o.account_id
       WHERE f.offering_id = ANY($1::uuid[]) AND f.enabled AND o.status='active' AND o.kind='service' AND o.price_minor > 0`, [ids]);
    const services: Record<string, { salonFeeMinor: number | null; homeFeeMinor: number | null; currency: string }> = {};
    for (const row of rows.rows) services[row.offering_id] = { salonFeeMinor: num(row.salon_fee_minor), homeFeeMinor: num(row.home_fee_minor), currency: row.currency };
    return { enabled: true, currency: settings.currency, rules: BOOKING_RULES, services };
  }

  /** A seller's own booking link: which services it covers. The key is checked again when booking. */
  async sellerLink(sellerValue: unknown, keyValue: unknown) {
    const sellerId = uuid(sellerValue, 'Seller');
    const payout = (await this.db.query<PayoutRow & { display_name: string }>('SELECT p.*,a.display_name FROM booking_payouts p JOIN accounts a ON a.id=p.account_id WHERE p.account_id=$1', [sellerId])).rows[0];
    if (!payout || typeof keyValue !== 'string' || keyValue !== payout.link_key) throw new NotFoundException('This booking link is not valid.');
    const services = await this.db.query<{ id: string; name: string; description: string; price_minor: string | number | null; price_currency: string | null; duration_minutes: number | null } & FeeRow>(
      `SELECT o.id,o.name,o.description,o.price_minor,o.price_currency,o.duration_minutes,f.* FROM content_offerings o JOIN offering_booking_fees f ON f.offering_id=o.id
       WHERE o.account_id=$1 AND o.status='active' AND o.kind='service' AND f.enabled AND o.price_minor > 0 ORDER BY o.created_at DESC LIMIT 50`, [sellerId]);
    return {
      seller: { accountId: sellerId, displayName: payout.display_name }, rules: BOOKING_RULES,
      services: services.rows.map((row) => ({ offeringId: row.id, name: row.name, description: row.description, durationMinutes: row.duration_minutes,
        price: row.price_minor === null ? null : { minor: Number(row.price_minor), currency: row.price_currency ?? 'GHS' },
        salonFeeMinor: num(row.salon_fee_minor), homeFeeMinor: num(row.home_fee_minor), currency: row.currency })),
    };
  }

  /** Books a service: works out the fees, holds the slot and starts the payment. */
  async create(account: ActingAccount, value: unknown) {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const offeringId = uuid(body.offeringId, 'Service');
    const mode: Mode | null = body.mode === 'home' ? 'home' : body.mode === 'salon' ? 'salon' : null;
    if (!mode) throw new BadRequestException('Choose a salon visit or home service.');
    const clientRequestId = typeof body.clientRequestId === 'string' && /^[A-Za-z0-9-]{8,80}$/.test(body.clientRequestId) ? body.clientRequestId : null;
    if (!clientRequestId) throw new BadRequestException('clientRequestId is required.');
    if (body.acceptRules !== true) throw new BadRequestException('Confirm that the booking fee is not refundable if you cancel or do not show.');
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 1000) : '';
    const { settings } = await loadBookingSettings(this.db);
    const closed = this.paymentsClosed(settings);
    if (closed) throw new ServiceUnavailableException(closed);
    const startsAt = typeof body.startsAt === 'string' ? Date.parse(body.startsAt) : NaN;
    const now = this.now();
    if (!Number.isFinite(startsAt)) throw new BadRequestException('Choose a date and time.');
    if (startsAt < now + settings.minimumNoticeHours * 3_600_000) throw new BadRequestException(`Book at least ${settings.minimumNoticeHours} hours ahead.`);
    if (startsAt > now + settings.maxDaysAhead * 86_400_000) throw new BadRequestException(`Book up to ${settings.maxDaysAhead} days ahead.`);

    const existing = await this.db.query<BookingRow>('SELECT * FROM bookings WHERE client_account_id=$1 AND client_request_id=$2', [account.accountId, clientRequestId]);
    if (existing.rows[0]) return this.clientView(existing.rows[0]);
    const email = (await this.db.query<{ email: string | null }>('SELECT email FROM identities WHERE id=$1', [account.identityId])).rows[0]?.email ?? null;
    const simulated = this.simulated();
    if (!simulated && !email) throw new BadRequestException('Paying by card or Mobile Money needs an email address on your sign-in account for the receipt. Add one, then try again.');

    const created = await this.db.transaction(async (client) => {
      const offering = (await client.query<{ id: string; account_id: string; name: string; kind: string; status: string; price_minor: string | number | null; price_currency: string | null; duration_minutes: number | null }>(
        'SELECT id,account_id,name,kind,status,price_minor,price_currency,duration_minutes FROM content_offerings WHERE id=$1', [offeringId])).rows[0];
      if (!offering || offering.kind !== 'service' || offering.status !== 'active') throw new NotFoundException('Service not found.');
      if (offering.account_id === account.accountId) throw new BadRequestException('You cannot book your own service.');
      // One seller at a time: the allowance count and the new booking commit together.
      const payout = (await client.query<PayoutRow>('SELECT * FROM booking_payouts WHERE account_id=$1 FOR UPDATE', [offering.account_id])).rows[0];
      if (!payout) throw new ConflictException('This seller is not taking bookings yet. Send an enquiry instead.');
      if (!simulated && payout.mode === 'simulate') throw new ConflictException('This seller is not taking bookings yet. Send an enquiry instead.');
      const fees = (await client.query<FeeRow>('SELECT * FROM offering_booking_fees WHERE offering_id=$1', [offeringId])).rows[0];
      if (!fees || !fees.enabled) throw new ConflictException('This service is not taking bookings. Send an enquiry instead.');
      const feeMinor = num(mode === 'home' ? fees.home_fee_minor : fees.salon_fee_minor);
      if (!feeMinor) throw new BadRequestException(mode === 'home' ? 'This service is not offered at home.' : 'This service is not offered at the salon.');
      const blocked = await client.query(`SELECT 1 FROM account_blocks WHERE (blocker_account_id=$1 AND blocked_account_id=$2) OR (blocker_account_id=$2 AND blocked_account_id=$1)`, [account.accountId, offering.account_id]);
      if (blocked.rows.length) throw new ForbiddenException('You cannot book with this account.');
      await enforceWriteLimit(client, account, 'checkout');

      const returning = (await client.query('SELECT 1 FROM bookings WHERE seller_account_id=$1 AND client_account_id=$2 AND status = ANY($3::text[]) LIMIT 1',
        [offering.account_id, account.accountId, [...COUNTED]])).rows.length > 0;
      const viaSellerLink = typeof body.linkKey === 'string' && body.linkKey === payout.link_key;
      const allowance = await this.allowance(client, offering.account_id, settings);
      const priceMinor = offering.price_minor === null ? null : Number(offering.price_minor);
      // Matlao's fee is always worked out from the service price (owner, 21 Dec 2026); a service
      // without a price cannot be booked.
      if (!priceMinor || priceMinor <= 0) throw new ConflictException('This service has no price yet, so it cannot be booked. Send an enquiry instead.');
      const basisMinor = priceMinor;
      const fee = matlaoFee({ returning, viaSellerLink, introUsed: allowance.introUsed, monthlyUsed: allowance.monthlyUsed, basisMinor, feeMinor }, settings);
      const id = randomUUID();
      const reference = simulated ? null : `mtl-book-${id}`;
      const snapshot = { name: offering.name, price: priceMinor === null ? null : { minor: priceMinor, currency: offering.price_currency ?? 'GHS' }, durationMinutes: offering.duration_minutes };
      await client.query(
        `INSERT INTO bookings(id,client_account_id,seller_account_id,offering_id,client_request_id,offering_snapshot,mode,starts_at,note,currency,fee_minor,basis_minor,
           matlao_fee_minor,fee_reason,new_client,via_seller_link,simulated,paystack_mode,paystack_reference,subaccount_code,payment_expires_at,created_at)
         VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
        [id, account.accountId, offering.account_id, offeringId, clientRequestId, JSON.stringify(snapshot), mode, new Date(startsAt).toISOString(), note, fees.currency,
          feeMinor, basisMinor, fee.feeMinor, fee.reason, fee.newClient, viaSellerLink, simulated, simulated ? null : this.paystack()!.mode, reference, payout.subaccount_code,
          new Date(now + settings.paymentWindowMinutes * 60_000).toISOString(), new Date(now).toISOString()]);
      await audit(client, account.identityId, account.accountId, 'booking.created', id, { offering: offeringId, seller: offering.account_id, mode, feeMinor, matlaoFeeMinor: fee.feeMinor, reason: fee.reason, simulated });
      return { id, reference, feeMinor, matlaoFeeMinor: fee.feeMinor, currency: fees.currency, subaccount: payout.subaccount_code };
    });

    if (created.reference) {
      const paystack = this.paystack()!;
      try {
        const started = await paystack.initialize({
          reference: created.reference, amountMinor: created.feeMinor, currency: created.currency, email: email!, callbackUrl: `${this.origin()}${BOOKING_CALLBACK_PATH}`,
          metadata: { matlao_booking: created.id, matlao_account: account.accountId, matlao_environment: this.environment(), purpose: 'booking' },
          split: { subaccount: created.subaccount, transactionChargeMinor: created.matlaoFeeMinor, bearer: settings.paystackFeeBearer },
        });
        await this.db.query("UPDATE bookings SET payment_url=$2,payment_status='initialized',updated_at=now() WHERE id=$1", [created.id, started.authorizationUrl]);
      } catch {
        await this.db.query("UPDATE bookings SET status='expired',payment_status='not_started',updated_at=now() WHERE id=$1 AND status='awaiting_payment'", [created.id]);
        throw new ServiceUnavailableException('The payment service did not answer. Nothing was charged. Please try again shortly.');
      }
    }
    return this.clientView(await this.row(created.id));
  }

  /** Staging only: the labelled simulated payment, recorded on the server (M-056). */
  async simulatePayment(account: ActingAccount, idValue: unknown) {
    if (!this.simulated()) throw new ForbiddenException('Simulated payments are only available on staging.');
    const id = uuid(idValue, 'Booking');
    const row = await this.row(id);
    if (row.client_account_id !== account.accountId) throw new NotFoundException('Booking not found.');
    if (!row.simulated) throw new ConflictException('This booking is paid through Paystack.');
    if (row.status !== 'awaiting_payment') return this.clientView(row);
    await this.markPaid(row, { simulated: true, paystackId: null, at: new Date(this.now()) });
    return this.clientView(await this.row(id));
  }

  private async markPaid(row: BookingRow, input: { simulated: boolean; paystackId: number | null; at: Date }) {
    const moved = await this.db.transaction(async (client) => {
      const done = await client.query<BookingRow>(
        `UPDATE bookings SET status=CASE WHEN status IN ('awaiting_payment','expired') THEN 'requested' ELSE status END,
           payment_status='success',paystack_id=$2,paid_at=coalesce(paid_at,$3),version=version+1,updated_at=now()
         WHERE id=$1 AND paid_at IS NULL RETURNING *`, [row.id, input.paystackId, input.at.toISOString()]);
      const paid = done.rows[0];
      if (!paid) return null;
      const when = new Date(paid.starts_at).toISOString().slice(0, 16).replace('T', ' ');
      const sim = input.simulated ? ' Simulated payment (staging, no money moved).' : '';
      await notify(client, paid.seller_account_id, `booking:new:${paid.id}`, 'New booking', `${paid.offering_snapshot.name}, ${paid.mode === 'home' ? 'home service' : 'salon visit'}, ${when} UTC. Booking fee ${paid.currency} ${formatMinor(Number(paid.fee_minor))} paid. Confirm or decline in Bookings.${sim}`);
      await notify(client, paid.client_account_id, `booking:paid:${paid.id}`, 'Booking sent', `Your booking fee is paid. The seller will confirm soon.${sim}`);
      await audit(client, null, paid.client_account_id, 'booking.paid', paid.id, { simulated: input.simulated, feeMinor: Number(paid.fee_minor), matlaoFeeMinor: Number(paid.matlao_fee_minor) });
      return paid;
    });
    return moved;
  }

  /** Paystack's return. Verifies the transaction with Paystack itself; never trusts the browser. */
  async paystackReturn(referenceValue: unknown): Promise<{ outcome: string; bookingId: string | null }> {
    if (!isPaystackReference(referenceValue)) return { outcome: 'unknown', bookingId: null };
    const row = (await this.db.query<BookingRow>('SELECT * FROM bookings WHERE paystack_reference=$1', [referenceValue])).rows[0];
    if (!row) return { outcome: 'unknown', bookingId: null };
    if (row.paid_at) return { outcome: 'paid', bookingId: row.id };
    try { return { outcome: await this.reconcile(row), bookingId: row.id }; } catch { return { outcome: 'unavailable', bookingId: row.id }; }
  }

  returnUrl(result: { outcome: string; bookingId: string | null }) {
    const state = result.outcome === 'paid' || result.outcome === 'already_handled' ? 'paid' : result.outcome === 'needs_review' ? 'review' : result.outcome === 'unknown' ? 'unknown' : 'pending';
    return `${this.origin()}/bookings/?payment=${state}${result.bookingId ? `&booking=${result.bookingId}` : ''}`;
  }

  /** The shared Paystack webhook hands over references it does not know. */
  private async webhookReference(reference: string): Promise<string | null> {
    const row = (await this.db.query<BookingRow>('SELECT * FROM bookings WHERE paystack_reference=$1', [reference])).rows[0];
    if (!row) return null;
    if (row.paid_at) return 'already_handled';
    const outcome = await this.reconcile(row);
    return outcome === 'unavailable' ? 'unavailable' : outcome === 'paid' || outcome === 'needs_review' ? outcome : 'ignored';
  }

  /** Verifies a booking's transaction with Paystack and records a matching payment once. */
  private async reconcile(row: BookingRow): Promise<string> {
    const paystack = this.paystack();
    if (!paystack || !row.paystack_reference) return 'not_connected';
    let data: PaystackTransaction | null;
    try { data = await paystack.verify(row.paystack_reference); } catch (error) {
      if (error instanceof PaystackUnavailable) return 'unavailable';
      throw error;
    }
    if (!data) return 'not_found';
    await this.db.query('UPDATE bookings SET payment_status=$2,updated_at=now() WHERE id=$1 AND paid_at IS NULL', [row.id, data.status.slice(0, 40)]);
    if (data.status !== 'success') return data.status;
    const sub = data.subaccount && typeof data.subaccount === 'object' ? (data.subaccount as { subaccount_code?: unknown }).subaccount_code : undefined;
    const domainOk = !data.domain || data.domain === row.paystack_mode;
    if (data.reference !== row.paystack_reference || !domainOk || data.currency !== row.currency || data.amount !== Number(row.fee_minor) || (typeof sub === 'string' && sub !== row.subaccount_code)) {
      // Money arrived, but not what was asked for: never treated as a booking; staff settle it in Paystack.
      await this.db.query("UPDATE bookings SET status='needs_review',paid_at=coalesce(paid_at,now()),payment_status='mismatch',staff_note=$2,updated_at=now() WHERE id=$1",
        [row.id, `Paystack payment ${data.currency} ${formatMinor(Number(data.amount))} does not match the booking. Refund or settle it in Paystack.`]);
      return 'needs_review';
    }
    const paidAt = new Date(typeof data.paid_at === 'string' ? data.paid_at : typeof data.paidAt === 'string' ? data.paidAt : this.now());
    await this.markPaid(row, { simulated: false, paystackId: Number.isSafeInteger(data.id) ? data.id : null, at: Number.isFinite(paidAt.getTime()) ? paidAt : new Date(this.now()) });
    return 'paid';
  }

  // ---------- Both sides ----------

  private async row(id: string): Promise<BookingRow> {
    const found = await this.db.query<BookingRow>('SELECT * FROM bookings WHERE id=$1', [id]);
    if (!found.rows[0]) throw new NotFoundException('Booking not found.');
    return found.rows[0];
  }

  private baseView(row: BookingRow) {
    return {
      id: row.id, offeringId: row.offering_id, service: row.offering_snapshot, mode: row.mode, startsAt: iso(row.starts_at), note: row.note,
      status: row.status, statusLabel: STATUS_LABEL[row.status] ?? row.status, currency: row.currency, feeMinor: Number(row.fee_minor),
      simulated: row.simulated, paidAt: iso(row.paid_at), refundStatus: row.refund_status, refundedAt: iso(row.refunded_at), cancelReason: row.cancel_reason,
      createdAt: iso(row.created_at), version: row.version,
    };
  }

  private clientView(row: BookingRow) {
    return { ...this.baseView(row), role: 'client' as const, sellerAccountId: row.seller_account_id,
      paymentUrl: row.status === 'awaiting_payment' && !row.simulated ? row.payment_url : null, paymentExpiresAt: iso(row.payment_expires_at), actions: this.actions(row, 'client') };
  }

  private sellerView_(row: BookingRow) {
    return { ...this.baseView(row), role: 'seller' as const, clientAccountId: row.client_account_id, matlaoFeeMinor: Number(row.matlao_fee_minor), feeReason: row.fee_reason,
      sellerGetsMinor: Number(row.fee_minor) - Number(row.matlao_fee_minor), actions: this.actions(row, 'seller') };
  }

  private actions(row: BookingRow, side: 'client' | 'seller'): string[] {
    const started = Date.parse(String(iso(row.starts_at))) <= this.now();
    if (side === 'seller') {
      if (row.status === 'requested') return ['confirm', 'decline'];
      if (row.status === 'confirmed') return started ? ['complete', 'client_no_show', 'cancel'] : ['cancel'];
      return [];
    }
    if (row.status === 'awaiting_payment') return row.simulated && this.simulated() ? ['simulate', 'cancel'] : ['cancel'];
    if (row.status === 'requested' || row.status === 'confirmed') return started ? ['report_no_show'] : ['cancel'];
    if (row.status === 'completed' && started) return [];
    return [];
  }

  /** The account's bookings, as client and as seller, newest first (50 each). */
  async mine(account: ActingAccount) {
    if (!await this.role(this.db, account)) throw new ForbiddenException('You are not a member of this account.');
    const [asClient, asSeller] = await Promise.all([
      this.db.query<BookingRow & { seller_name: string }>(`SELECT b.*,a.display_name AS seller_name FROM bookings b JOIN accounts a ON a.id=b.seller_account_id
        WHERE b.client_account_id=$1 AND NOT (b.status='expired' AND b.paid_at IS NULL AND b.created_at < now() - interval '2 days') ORDER BY b.starts_at DESC LIMIT 50`, [account.accountId]),
      this.db.query<BookingRow & { client_name: string }>(`SELECT b.*,a.display_name AS client_name FROM bookings b JOIN accounts a ON a.id=b.client_account_id
        WHERE b.seller_account_id=$1 AND b.paid_at IS NOT NULL ORDER BY b.starts_at DESC LIMIT 50`, [account.accountId]),
    ]);
    return {
      rules: BOOKING_RULES,
      asClient: asClient.rows.map((row) => ({ ...this.clientView(row), sellerName: row.seller_name })),
      asSeller: asSeller.rows.map((row) => ({ ...this.sellerView_(row), clientName: row.client_name })),
    };
  }

  /** Seller and client steps. */
  async act(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuid(idValue, 'Booking');
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
    const row = await this.row(id);
    const side = row.seller_account_id === account.accountId ? 'seller' : row.client_account_id === account.accountId ? 'client' : null;
    if (!side) throw new NotFoundException('Booking not found.');
    const role = await this.role(this.db, account);
    if (!role || (side === 'seller' && role !== 'owner' && role !== 'editor')) throw new ForbiddenException('You cannot manage this account’s bookings.');
    if (!this.actions(row, side).includes(action)) throw new ConflictException('That step is not available for this booking now.');
    if (action === 'simulate') return this.simulatePayment(account, id);

    const next: Record<string, string> = side === 'seller'
      ? { confirm: 'confirmed', decline: 'declined', cancel: 'cancelled_by_seller', complete: 'completed', client_no_show: 'client_no_show' }
      : { cancel: row.status === 'awaiting_payment' ? 'expired' : 'cancelled_by_client', report_no_show: 'disputed' };
    const status = next[action];
    if ((action === 'decline' || (action === 'cancel' && side === 'seller')) && !reason) throw new BadRequestException('Tell the client why, in a few words.');
    if (action === 'report_no_show' && !reason) throw new BadRequestException('Tell Matlao what happened.');
    const moved = await this.db.transaction(async (client) => {
      const done = await client.query<BookingRow>(
        `UPDATE bookings SET status=$3,cancel_reason=CASE WHEN $4::text <> '' AND $3 IN ('declined','cancelled_by_seller','cancelled_by_client') THEN $4 ELSE cancel_reason END,
           dispute_note=CASE WHEN $3='disputed' THEN $4 ELSE dispute_note END,
           refund_status=CASE WHEN $3 IN ('declined','cancelled_by_seller') AND paid_at IS NOT NULL THEN 'due' ELSE refund_status END,
           version=version+1,updated_at=now() WHERE id=$1 AND version=$2 RETURNING *`, [id, row.version, status, reason]);
      const updated = done.rows[0];
      if (!updated) throw new ConflictException('This booking changed meanwhile. Refresh and try again.');
      const other = side === 'seller' ? updated.client_account_id : updated.seller_account_id;
      const name = updated.offering_snapshot.name;
      const message: Record<string, [string, string]> = {
        confirmed: ['Booking confirmed', `${name} is confirmed.`],
        declined: ['Booking declined', `The seller declined ${name}${reason ? `: ${reason}` : '.'} Your booking fee will be refunded.`],
        cancelled_by_seller: ['Booking cancelled', `The seller cancelled ${name}${reason ? `: ${reason}` : '.'} Your booking fee will be refunded.`],
        cancelled_by_client: ['Booking cancelled', `The client cancelled ${name}. The booking fee is not refunded.`],
        completed: ['Booking completed', `${name} is marked as done.`],
        client_no_show: ['Marked as not shown', `The seller marked ${name} as missed. The booking fee is not refunded. If this is wrong, contact Matlao support.`],
        disputed: ['Booking reported', `The client says the seller did not show for ${name}. Matlao staff will check and may refund the fee.`],
      };
      if (message[status]) await notify(client, other, `booking:${status}:${id}`, message[status][0], message[status][1]);
      await audit(client, account.identityId, account.accountId, `booking.${action}`, id, { side, reason: reason || null });
      return updated;
    });
    if (moved.refund_status === 'due') await this.refund(moved.id);
    const fresh = await this.row(id);
    return side === 'seller' ? this.sellerView_(fresh) : this.clientView(fresh);
  }

  /** Returns the whole booking fee to the client (seller declined, cancelled or did not show). */
  private async refund(id: string): Promise<string> {
    const row = await this.row(id);
    if (row.refund_status !== 'due' || !row.paid_at) return row.refund_status;
    if (row.simulated) {
      await this.db.query("UPDATE bookings SET refund_status='simulated',refunded_at=now(),refund_note='Simulated refund (staging, no money moved).',updated_at=now() WHERE id=$1 AND refund_status='due'", [id]);
      return 'simulated';
    }
    const paystack = this.paystack();
    if (!paystack || !row.paystack_reference) return 'due';
    try {
      const done = await paystack.refund({ reference: row.paystack_reference, merchantNote: `Matlao booking ${id}: ${row.status}`, customerNote: 'Booking fee refunded because the seller could not keep the booking.' });
      await this.db.query("UPDATE bookings SET refund_status='requested',refund_note=$2,updated_at=now() WHERE id=$1 AND refund_status='due'", [id, `Paystack refund ${done.status}.`]);
      return 'requested';
    } catch (error) {
      if (error instanceof PaystackRefused) {
        await this.db.query("UPDATE bookings SET refund_status='failed',refund_note=$2,updated_at=now() WHERE id=$1 AND refund_status='due'", [id, error.message.slice(0, 300)]);
        return 'failed';
      }
      return 'due';
    }
  }

  /**
   * Worker, every few minutes: closes unpaid bookings (checking Paystack first, so a late
   * payment is never lost), cancels and refunds bookings the seller never answered, and
   * retries refunds Paystack did not take.
   */
  async tick() {
    const { settings } = await loadBookingSettings(this.db);
    const now = new Date(this.now()).toISOString();
    const unpaid = await this.db.query<BookingRow>("SELECT * FROM bookings WHERE status='awaiting_payment' AND payment_expires_at < $1 ORDER BY payment_expires_at LIMIT 100", [now]);
    for (const row of unpaid.rows) {
      let outcome = 'none';
      if (row.paystack_reference) { try { outcome = await this.reconcile(row); } catch { outcome = 'unavailable'; } }
      if (outcome === 'paid' || outcome === 'needs_review' || outcome === 'unavailable') continue;
      // Paystack pages stay payable for a while; a late payment still arrives by webhook and is recorded.
      await this.db.query("UPDATE bookings SET status='expired',updated_at=now() WHERE id=$1 AND status='awaiting_payment' AND paid_at IS NULL", [row.id]);
    }
    const unanswered = await this.db.query<{ id: string; client_account_id: string; offering_snapshot: BookingRow['offering_snapshot'] }>(
      `UPDATE bookings SET status='declined',refund_status='due',cancel_reason='The seller did not answer in time.',version=version+1,updated_at=now()
       WHERE status='requested' AND (paid_at < $1 OR starts_at < $2) RETURNING id,client_account_id,offering_snapshot`,
      [new Date(this.now() - settings.sellerAnswerHours * 3_600_000).toISOString(), now]);
    for (const row of unanswered.rows) {
      await notify(this.db, row.client_account_id, `booking:declined:${row.id}`, 'Booking not confirmed', `The seller did not confirm ${row.offering_snapshot.name} in time. Your booking fee will be refunded.`);
    }
    const due = await this.db.query<{ id: string }>("SELECT id FROM bookings WHERE refund_status='due' ORDER BY updated_at LIMIT 50");
    for (const row of due.rows) await this.refund(row.id).catch(() => undefined);
    return { expired: unpaid.rows.length, unanswered: unanswered.rows.length, refunds: due.rows.length };
  }

  // ---------- Staff ----------

  async adminView(account: ActingAccount) {
    await this.requireStaff(this.db, account);
    const { settings, updated } = await loadBookingSettings(this.db);
    const rows = await this.db.query<BookingRow & { client_name: string; seller_name: string }>(
      `SELECT b.*,c.display_name AS client_name,s.display_name AS seller_name FROM bookings b
       JOIN accounts c ON c.id=b.client_account_id JOIN accounts s ON s.id=b.seller_account_id
       WHERE b.paid_at IS NOT NULL OR b.status='needs_review'
       ORDER BY (b.status IN ('disputed','needs_review') OR b.refund_status IN ('due','failed')) DESC, b.updated_at DESC LIMIT 200`);
    const totals = await this.db.query<{ currency: string; simulated: boolean; bookings: string; fees: string; matlao: string; refunded: string; charged: string; free: string }>(
      `SELECT currency,simulated,count(*)::text AS bookings,coalesce(sum(fee_minor),0)::text AS fees,
         coalesce(sum(matlao_fee_minor) FILTER (WHERE status <> ALL($1::text[])),0)::text AS matlao,
         coalesce(sum(fee_minor) FILTER (WHERE refund_status IN ('requested','refunded','simulated')),0)::text AS refunded,
         count(*) FILTER (WHERE fee_reason='charged')::text AS charged,
         count(*) FILTER (WHERE fee_reason IN ('intro_free','monthly_free'))::text AS free
       FROM bookings WHERE paid_at IS NOT NULL GROUP BY currency,simulated`, [[...REFUNDED]]);
    const sellers = await this.db.query<{ n: string }>('SELECT count(*)::text AS n FROM booking_payouts');
    return {
      settings, updated, paymentsClosed: this.paymentsClosed(settings), simulated: this.simulated(), sellers: Number(sellers.rows[0]?.n ?? 0),
      totals: totals.rows.map((t) => ({ currency: t.currency, simulated: t.simulated, bookings: Number(t.bookings), feesMinor: Number(t.fees), matlaoFeesMinor: Number(t.matlao),
        refundedMinor: Number(t.refunded), charged: Number(t.charged), free: Number(t.free) })),
      bookings: rows.rows.map((row) => ({ ...this.baseView(row), clientName: row.client_name, sellerName: row.seller_name, clientAccountId: row.client_account_id,
        sellerAccountId: row.seller_account_id, matlaoFeeMinor: Number(row.matlao_fee_minor), feeReason: row.fee_reason, paystackReference: row.paystack_reference,
        refundNote: row.refund_note, disputeNote: row.dispute_note, staffNote: row.staff_note })),
    };
  }

  async updateSettings(account: ActingAccount, value: unknown) {
    await this.requireStaff(this.db, account, true);
    const next = parseBookingSettings(value);
    const { settings } = await loadBookingSettings(this.db);
    await this.db.query(`INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('bookings',$1::jsonb,$2,now())
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`, [JSON.stringify(next), account.identityId]);
    await audit(this.db, account.identityId, account.accountId, 'admin.booking_settings_changed', null, { before: settings, after: next });
    return { settings: next };
  }

  /**
   * Staff steps on a reported booking or a payment problem:
   * seller_no_show (refund the client), client_kept (fee stays with the seller, booking completed),
   * retry_refund, mark_refunded (refund done by hand in Paystack), check_payment.
   */
  async staffAct(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuid(idValue, 'Booking');
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : '';
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
    await this.requireStaff(this.db, account, action === 'mark_refunded');
    const row = await this.row(id);
    if (action === 'check_payment') {
      if (!row.paid_at && row.paystack_reference) await this.reconcile(row).catch(() => 'unavailable');
    } else if (action === 'seller_no_show' || action === 'client_kept') {
      if (row.status !== 'disputed') throw new ConflictException('Only reported bookings can be decided here.');
      const status = action === 'seller_no_show' ? 'seller_no_show' : 'completed';
      await this.db.transaction(async (client) => {
        const done = await client.query<BookingRow>(`UPDATE bookings SET status=$2,staff_note=$3,refund_status=CASE WHEN $2='seller_no_show' THEN 'due' ELSE refund_status END,version=version+1,updated_at=now()
          WHERE id=$1 AND status='disputed' RETURNING *`, [id, status, note || null]);
        if (!done.rows[0]) throw new ConflictException('This booking changed meanwhile.');
        const refunded = status === 'seller_no_show';
        await notify(client, row.client_account_id, `booking:decided:${id}`, refunded ? 'Booking fee refunded' : 'Report checked',
          refunded ? `Matlao checked your report on ${row.offering_snapshot.name}. Your booking fee will be refunded.` : `Matlao checked your report on ${row.offering_snapshot.name} and the booking fee stays with the seller.${note ? ` ${note}` : ''}`);
        await notify(client, row.seller_account_id, `booking:decided:${id}`, 'Report checked', refunded ? `Matlao refunded the booking fee for ${row.offering_snapshot.name} after a no-show report.` : `Matlao closed the no-show report on ${row.offering_snapshot.name}.`);
        await audit(client, account.identityId, account.accountId, `admin.booking_${action}`, id, { note: note || null });
      });
      if (status === 'seller_no_show') await this.refund(id);
    } else if (action === 'retry_refund') {
      await this.db.query("UPDATE bookings SET refund_status='due',updated_at=now() WHERE id=$1 AND refund_status='failed'", [id]);
      await audit(this.db, account.identityId, account.accountId, 'admin.booking_retry_refund', id, {});
      await this.refund(id);
    } else if (action === 'mark_refunded') {
      if (!note) throw new BadRequestException('Say how the refund was made.');
      const done = await this.db.query("UPDATE bookings SET refund_status='refunded',refunded_at=now(),refund_note=$2,updated_at=now() WHERE id=$1 AND refund_status IN ('due','requested','failed') RETURNING id", [id, note]);
      if (!done.rows[0]) throw new ConflictException('This booking has no refund waiting.');
      await audit(this.db, account.identityId, account.accountId, 'admin.booking_mark_refunded', id, { note });
    } else {
      throw new BadRequestException('Unknown step.');
    }
    return { booking: this.baseView(await this.row(id)) };
  }
}

async function audit(client: Pick<SqlClient, 'query'>, actor: string | null, accountId: string, action: string, resourceId: string | null, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), actor, accountId, action, resourceId, JSON.stringify(metadata)]);
}
async function notify(client: Pick<SqlClient, 'query'>, accountId: string, key: string, title: string, body: string) {
  await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'booking',$4,$5) ON CONFLICT (event_key) DO NOTHING",
    [randomUUID(), accountId, key, title, body]);
}
