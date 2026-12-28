import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { refuseOwnCase } from '../admin/admin.policy.js';
import { refuseWhileHeld } from '../content/deactivation.js';
import { enforceWriteLimit } from '../content/write-limits.js';
import type { BillingService } from '../billing/billing.service.js';
import { billingMode, type Fetcher } from '../billing/woocommerce.js';
import { PaystackClient, PaystackRefused, PaystackUnavailable, isPaystackReference, paystackConfig, type PaystackRefund, type PaystackTransaction } from '../billing/paystack.js';
import { COUNTED_STATUSES, REFUNDED_STATUSES, bookingFeeFor, formatMinor, formatPercent, matlaoFee, monthStart, owedSummary, parseFees, sellerShareMinor, splitCharge } from './booking-fees.js';
import { loadBookingSettings, parseBookingSettings, type BookingSettings } from './booking-settings.js';
import { ONE_AT_A_TIME, effectiveCapacity, parseCapacity, placesLeft, planHas, plansFrom, type Capacity, type Held } from './booking-capacity.js';
import { DEFAULT_TIME_ZONE, clock, closedReason, isDay, localTime, openings, parseDayOff, parseSchedule, type DayHours, type Schedule } from './booking-schedule.js';
import { BookingMoves, type MoveBooking, type Side, type Slot } from './booking-moves.js';
import { FREE_DAYS, TIME_TO_BOOK_MS, diary, pickFreeTimes, workingSlots } from './free-times.js';
import { REFUND_NEEDS_ATTENTION_NOTE, needsStaff } from './booking-work.js';
import { requireDuty } from '../auth/staff-duties.js';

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
  mode: Mode; starts_at: Date | string; ends_at: Date | string; note: string; status: string; currency: string;
  fee_minor: string | number; basis_minor: string | number; matlao_fee_minor: string | number; fee_bps: number | null; matlao_due_minor: string | number; debt_recovered_minor: string | number; people_needed: number; team_size: number; clients_at_once: number; fee_reason: string; new_client: boolean; via_seller_link: boolean;
  simulated: boolean; paystack_mode: 'test' | 'live' | null; paystack_reference: string | null; subaccount_code: string | null; payment_url: string | null;
  payment_status: string; paystack_id: string | number | null; paid_at: Date | string | null; payment_expires_at: Date | string;
  payment_recorded_at: Date | string | null; refund_share_waived: boolean;
  refund_status: string; refund_reference: string | null; refund_note: string | null; refunded_at: Date | string | null;
  refund_claimed_at?: Date | string | null; refund_requested_at?: Date | string | null; refund_checked_at?: Date | string | null;
  cancel_reason: string | null; dispute_note: string | null; staff_note: string | null; version: number; created_at: Date | string; updated_at: Date | string;
};
type PayoutRow = {
  account_id: string; business_name: string; settlement_kind: 'bank' | 'mobile_money'; bank_code: string; bank_name: string | null; account_last4: string;
  subaccount_code: string; mode: 'test' | 'live' | 'simulate'; link_key: string; created_at: Date | string; updated_at: Date | string;
};
type FeeRow = { offering_id: string; enabled: boolean; salon_fee_bps: number | null; home_fee_bps: number | null; currency: string; clients_at_once: number; people_per_client: number };
type DebtPaymentRow = {
  id: string; seller_account_id: string; amount_minor: string | number; currency: string; status: string; simulated: boolean; paystack_mode: 'test' | 'live' | null;
  paystack_reference: string; payment_url: string | null; created_at: Date | string; expires_at: Date | string; paid_at: Date | string | null;
};
const DEBT_PREFIX = 'mtl-bdebt-';
/** A refund claim older than this whose answer never came back is checked with Paystack, then released. */
const REFUND_CLAIM_STALE_MS = 15 * 60_000;
/** A refund Paystack accepted but has not finished after this long is checked by the worker (EA-051). */
export const REFUND_CHECK_AFTER_HOURS = 6;
/** ...and then at most once an hour. */
const REFUND_CHECK_EVERY_MS = 3_600_000;
/**
 * SQL condition: the booking's refund is in one of `states`, or is still the exact requesting claim
 * passed as parameter $n (claimOf). A caller that did not read the claim passes null and can never
 * move a requesting booking. Claims are written to the millisecond so they round-trip through a JS Date.
 */
const refundOpen = (states: string[], n: number) =>
  `(${states.length ? `refund_status IN (${states.map((s) => `'${s}'`).join(',')}) OR ` : ''}(refund_status='requesting' AND date_trunc('milliseconds',refund_claimed_at)=$${n}::timestamptz))`;
const claimOf = (row: Pick<BookingRow, 'refund_status' | 'refund_claimed_at'>) =>
  (row.refund_status !== 'requesting' || row.refund_claimed_at == null ? null : new Date(row.refund_claimed_at).toISOString());
/** A service whose seller gave no length holds this much of their time (migration 0127 uses the same number). */
export const DEFAULT_BOOKING_MINUTES = 60;
/** Minutes a time stays held after its payment window, so a payment made in time but reported late keeps it. */
const HOLD_GRACE_MINUTES = 5;
const OWN_BOOKING = 'You already have a booking with this seller at that time. Open Bookings to pay for it or cancel it.';
/** payment_status of a payment that arrived after its unpaid hold ended and the time went to someone else. */
const TIME_TAKEN = 'time_taken';
/** How far ahead the next open time is looked for. */
const NEXT_OPEN_DAYS = 31;
/** Days off a seller may have coming up at once. */
const MAX_DAYS_OFF = 60;
/** The database's own refusal of more paid bookings than fit at one time (trigger bookings_time_free). */
const isTimeTaken = (error: unknown) => (error as { code?: string } | null)?.code === '23P01';
const isUniqueViolation = (error: unknown) => (error as { code?: string } | null)?.code === '23505' || /duplicate key|unique constraint/i.test(String((error as Error | null)?.message ?? ''));

/** A service's booking fees as the client sees them: the seller's percentage and the amount it comes to. */
function feeView(row: Pick<FeeRow, 'salon_fee_bps' | 'home_fee_bps' | 'currency'>, priceMinor: number, settings: BookingSettings) {
  const amount = (bps: number | null) => (bps === null ? null : bookingFeeFor(priceMinor, bps, settings));
  return { salonFeeBps: row.salon_fee_bps, homeFeeBps: row.home_fee_bps, salonFeeMinor: amount(row.salon_fee_bps), homeFeeMinor: amount(row.home_fee_bps), currency: row.currency };
}

/** "Friday 15 January at 10:00" on the seller's clock. */
const whenText = (at: number, timeZone: string) => {
  const day = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', day: 'numeric', month: 'long' }).format(at).replace(',', '');
  return `${day} at ${clock(localTime(at, timeZone).minute)}`;
};
const asHeld = (row: BookingRow): Held => ({ offeringId: row.offering_id, startsAt: new Date(row.starts_at).getTime(), endsAt: new Date(row.ends_at).getTime(), people: row.people_needed });
/** Hours as the pages show them: "08:00", with midnight at the end of a day as "24:00". */
const scheduleView = (schedule: Schedule) => ({
  set: schedule.days !== null, timeZone: schedule.timeZone, finishByClose: schedule.finishByClose, closedOnHolidays: schedule.closedOnHolidays, daysOff: schedule.daysOff,
  days: schedule.days?.map((day) => day && {
    opens: clock(day.opens), closes: clock(day.closes), breakFrom: day.breakFrom === undefined ? null : clock(day.breakFrom), breakTo: day.breakTo === undefined ? null : clock(day.breakTo),
  }) ?? null,
});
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
  'The booking fee is a share of the service price set by the seller, paid when you book. It holds your appointment.',
  'The booking fee is not refundable if you cancel or do not show.',
  'You get the whole fee back if the seller declines, cancels or does not show.',
  'Unpaid, your time is held for a short while only. If someone else takes it before your payment arrives, you get the whole fee back.',
  'The booking fee comes off the price: pay the rest to the seller at the appointment.',
];
const MOVE_RULE = 'You or the seller can suggest another time before the appointment. It moves only when the other side accepts, and the fee stays the same.';
/** The rules a client reads before paying: moving is promised only while staff have it switched on. */
const bookingRules = (settings: BookingSettings) => (settings.movesPerSide ? [...BOOKING_RULES, MOVE_RULE] : BOOKING_RULES);

/**
 * Whether the client of booking b may write to seller a on WhatsApp (M-178): the fee is paid and the booking
 * stands, the seller's plan ($2) has it and they added a number, and neither has blocked the other.
 */
const CONFIRMS_ON_WHATSAPP = `(b.paid_at IS NOT NULL AND b.status IN ('requested','confirmed') AND a.plan = ANY($2::text[]) AND a.whatsapp_number IS NOT NULL AND a.deactivated_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM account_blocks k WHERE (k.blocker_account_id=a.id AND k.blocked_account_id=b.client_account_id) OR (k.blocker_account_id=b.client_account_id AND k.blocked_account_id=a.id)))`;

@Injectable()
export class BookingService {
  private readonly env: NodeJS.ProcessEnv;
  private readonly fetcher?: Fetcher;
  private readonly now: () => number;
  private readonly moves: BookingMoves;
  private bankCache: { at: number; banks: { bank: { code: string; name: string }[]; mobile_money: { code: string; name: string }[] } } | null = null;

  constructor(private readonly db: DatabaseService, billing: BillingService | null, options?: BookingOptions) {
    this.env = options?.env ?? process.env;
    this.fetcher = options?.fetcher;
    this.now = options?.now ?? Date.now;
    this.moves = new BookingMoves(db, this.now, {
      slot: (client, booking, side, startsAt, settings) => this.moveSlot(client, booking, side, startsAt, settings),
      capacity: (client, booking, settings) => this.capacity(client, booking.seller_account_id, booking.offering_id, settings),
      when: async (client, booking, at) => whenText(new Date(at).getTime(), (await this.schedule(client, booking.seller_account_id)).timeZone),
      notify, audit: (client, account, action, id, metadata) => audit(client, account.identityId, account.accountId, action, id, metadata),
    });
    billing?.onPaystackReference((reference) => this.webhookReference(reference));
    billing?.onPaystackRefund((reference) => this.webhookRefund(reference));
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

  private async requireAdmin(account: ActingAccount) {
    const role = await this.db.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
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
    const role = await this.role(this.db, account);
    if (!role) throw new ForbiddenException('You are not a member of this account.');
    const { settings } = await loadBookingSettings(this.db);
    const payout = (await this.db.query<PayoutRow>('SELECT * FROM booking_payouts WHERE account_id=$1', [account.accountId])).rows[0];
    const services = await this.db.query<{ id: string; name: string; price_minor: string | number | null; price_currency: string | null; duration_minutes: number | null } & Partial<FeeRow>>(
      `SELECT o.id,o.name,o.price_minor,o.price_currency,o.duration_minutes,f.enabled,f.salon_fee_bps,f.home_fee_bps,f.currency,f.clients_at_once,f.people_per_client
       FROM content_offerings o LEFT JOIN offering_booking_fees f ON f.offering_id=o.id
       WHERE o.account_id=$1 AND o.kind='service' AND o.status='active' ORDER BY o.created_at DESC LIMIT 100`, [account.accountId]);
    const allowance = await this.allowance(this.db, account.accountId, settings);
    const team = (await this.db.query<{ plan: string; people: number | null }>('SELECT a.plan,t.people FROM accounts a LEFT JOIN booking_teams t ON t.account_id=a.id WHERE a.id=$1', [account.accountId])).rows[0];
    return {
      enabled: settings.enabled, currency: settings.currency, payout: this.payoutView(payout),
      payoutSetup: { available: this.simulated() || this.paystack() !== null, simulated: this.simulated(), reason: this.simulated() || this.paystack() ? null : 'Payout set-up needs the payment service, which is not connected on this server yet.' },
      canManage: role === 'owner', canEdit: role === 'owner' || role === 'editor',
      fees: { minimumMinor: settings.minimumFeeMinor, maximumMinor: settings.maximumFeeMinor, minimumBps: settings.minimumFeeBps, maximumBps: settings.maximumFeeBps, homeMustExceedSalon: settings.homeMustExceedSalon },
      // Several clients at once (M-169): the numbers saved; on a plan without it they wait and one client at a time counts.
      capacity: { allowed: planHas(team?.plan ?? 'Free', settings.capacityFromPlan), plans: plansFrom(settings.capacityFromPlan), maximum: settings.maximumTeam, teamSize: team?.people ?? 1, defaultMinutes: DEFAULT_BOOKING_MINUTES },
      schedule: { allowed: planHas(team?.plan ?? 'Free', settings.hoursFromPlan), plans: plansFrom(settings.hoursFromPlan), ...scheduleView(await this.schedule(this.db, account.accountId)), ...await this.ownDaysOff(account.accountId, settings) },
      moving: settings.movesPerSide > 0,
      // M-178: clients can confirm on WhatsApp once the seller has added a number.
      whatsapp: { allowed: planHas(team?.plan ?? 'Free', settings.whatsappFromPlan), plans: plansFrom(settings.whatsappFromPlan) },
      owed: await this.owedView(this.db, account.accountId, settings),
      matlaoFee: {
        introFree: settings.introFreeNewClients, monthlyFree: settings.monthlyFreeNewClients, rateBps: settings.newClientRateBps, thresholdMinor: settings.newClientTierThresholdMinor, upperRateBps: settings.newClientUpperRateBps,
        minimumMinor: settings.newClientMinimumMinor, maximumMinor: settings.newClientMaximumMinor, ...allowance,
      },
      services: services.rows.map((row) => ({
        offeringId: row.id, name: row.name, price: row.price_minor === null ? null : { minor: Number(row.price_minor), currency: row.price_currency ?? 'GHS' },
        bookingEnabled: row.enabled ?? false, durationMinutes: row.duration_minutes, clientsAtOnce: row.clients_at_once ?? 1, peoplePerClient: row.people_per_client ?? 1,
        ...feeView({ salon_fee_bps: row.salon_fee_bps ?? null, home_fee_bps: row.home_fee_bps ?? null, currency: row.currency ?? settings.currency }, Number(row.price_minor ?? 0), settings),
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
    const fees = parseFees(value, settings);
    // Several clients at once (M-169). A form that does not send it leaves the saved numbers alone.
    const capacity = parseCapacity((value as Record<string, unknown> | null)?.capacity, settings);
    if (capacity) {
      if (!planHas(await this.plan(account), settings.capacityFromPlan)) throw new ForbiddenException(`Taking several clients at once is part of ${plansFrom(settings.capacityFromPlan).join(', ')}. On your plan, one client at a time can book.`);
    }
    await this.db.transaction(async (client) => {
      // The account, the service, then its fees: editing a service and closing an account lock in that order too.
      await client.query('SELECT 1 FROM accounts WHERE id=$1 FOR KEY SHARE', [account.accountId]);
      const own = await client.query("SELECT 1 FROM content_offerings WHERE id=$1 AND account_id=$2 AND status='active' FOR UPDATE", [offeringId, account.accountId]);
      if (!own.rows.length) throw new ConflictException('Relist this service before turning on bookings.');
      // A home booking fee says the seller goes to the client; search filters on it (M-173).
      if (fees.enabled && fees.homeFeeBps !== null) await client.query('UPDATE content_offerings SET home_visits=true WHERE id=$1 AND NOT home_visits', [offeringId]);
      await client.query(
        `INSERT INTO offering_booking_fees(offering_id,enabled,salon_fee_bps,home_fee_bps,salon_fee_minor,home_fee_minor,currency,clients_at_once,people_per_client)
         VALUES($1,$2,$3,$4,NULL,NULL,$5,coalesce($6::int,1),coalesce($7::int,1))
         ON CONFLICT(offering_id) DO UPDATE SET enabled=excluded.enabled,salon_fee_bps=excluded.salon_fee_bps,home_fee_bps=excluded.home_fee_bps,
           salon_fee_minor=NULL,home_fee_minor=NULL,currency=excluded.currency,
           clients_at_once=coalesce($6::int,offering_booking_fees.clients_at_once),people_per_client=coalesce($7::int,offering_booking_fees.people_per_client),updated_at=now()`,
        [offeringId, fees.enabled, fees.salonFeeBps, fees.homeFeeBps, settings.currency, capacity?.clients ?? null, capacity?.people ?? null]);
      if (capacity) {
        await client.query('INSERT INTO booking_teams(account_id,people) VALUES($1,$2) ON CONFLICT(account_id) DO UPDATE SET people=excluded.people,updated_at=now()', [account.accountId, capacity.team]);
      }
      await audit(client, account.identityId, account.accountId, 'booking.fees_set', offeringId, { ...fees, ...(capacity ? { capacity } : {}) });
    });
    return { offeringId, enabled: fees.enabled, ...feeView({ salon_fee_bps: fees.salonFeeBps, home_fee_bps: fees.homeFeeBps, currency: settings.currency }, priceMinor, settings) };
  }

  private async plan(account: ActingAccount) {
    return (await this.db.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1', [account.accountId])).rows[0]?.plan ?? 'Free';
  }

  private async requireSeller(account: ActingAccount) {
    const role = await this.role(this.db, account);
    if (role !== 'owner' && role !== 'editor') throw new ForbiddenException('You cannot change this account’s bookings.');
  }

  /** Opening hours and days off are part of the admin-chosen plans; removing them never is. */
  private async requireHours(account: ActingAccount) {
    await this.requireSeller(account);
    const { settings } = await loadBookingSettings(this.db);
    if (!planHas(await this.plan(account), settings.hoursFromPlan)) throw new ForbiddenException(`Opening hours and days off are part of ${plansFrom(settings.hoursFromPlan).join(', ')}.`);
  }

  /** Sets when the seller takes bookings (M-170). Bookings already made stay. */
  async setSchedule(account: ActingAccount, value: unknown) {
    await this.requireHours(account);
    const schedule = parseSchedule(value);
    const days = Object.fromEntries(schedule.days.flatMap((day, weekday) => (day ? [[String(weekday), day]] : [])));
    await this.db.query(
      `INSERT INTO booking_schedules(account_id,time_zone,days,finish_by_close,closed_on_holidays) VALUES($1,$2,$3::jsonb,$4,$5)
       ON CONFLICT(account_id) DO UPDATE SET time_zone=excluded.time_zone,days=excluded.days,finish_by_close=excluded.finish_by_close,closed_on_holidays=excluded.closed_on_holidays,updated_at=now()`,
      [account.accountId, schedule.timeZone, JSON.stringify(days), schedule.finishByClose, schedule.closedOnHolidays]);
    await audit(this.db, account.identityId, account.accountId, 'booking.hours_set', account.accountId, { ...schedule, days });
    return this.sellerView(account);
  }

  /** Back to bookings at any time. Days off stay. */
  async removeSchedule(account: ActingAccount) {
    await this.requireSeller(account);
    await this.db.query('DELETE FROM booking_schedules WHERE account_id=$1', [account.accountId]);
    await audit(this.db, account.identityId, account.accountId, 'booking.hours_removed', account.accountId, {});
    return this.sellerView(account);
  }

  async addDayOff(account: ActingAccount, value: unknown) {
    await this.requireHours(account);
    const { timeZone } = await this.schedule(this.db, account.accountId);
    const today = localTime(this.now(), timeZone).day;
    const off = parseDayOff(value, today);
    const added = await this.db.transaction(async (client) => {
      await client.query('SELECT 1 FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      const coming = (await client.query<{ n: string }>('SELECT count(*)::text AS n FROM booking_days_off WHERE account_id=$1 AND last_day >= $2::date', [account.accountId, today])).rows[0];
      if (Number(coming?.n ?? 0) >= MAX_DAYS_OFF) return false;
      // The same days sent twice (a double tap) are one entry.
      await client.query(
        `INSERT INTO booking_days_off(id,account_id,first_day,last_day,note) SELECT $1,$2,$3::date,$4::date,$5
         WHERE NOT EXISTS (SELECT 1 FROM booking_days_off WHERE account_id=$2 AND first_day=$3::date AND last_day=$4::date)`, [randomUUID(), account.accountId, off.from, off.to, off.note]);
      return true;
    });
    if (!added) throw new ConflictException(`You can have up to ${MAX_DAYS_OFF} days off coming up. Remove one first.`);
    await audit(this.db, account.identityId, account.accountId, 'booking.day_off_added', account.accountId, { from: off.from, to: off.to });
    return this.sellerView(account);
  }

  async removeDayOff(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue, 'Day off');
    await this.requireSeller(account);
    await this.db.query('DELETE FROM booking_days_off WHERE id=$1 AND account_id=$2', [id, account.accountId]);
    await audit(this.db, account.identityId, account.accountId, 'booking.day_off_removed', id, {});
    return this.sellerView(account);
  }

  /** The seller's hours and coming days off. Hours saved on a higher plan still hold after a step down, so nobody is booked at night. */
  private async schedule(client: Pick<SqlClient, 'query'>, sellerId: string): Promise<Schedule> {
    const row = (await client.query<{ time_zone: string; days: Record<string, DayHours> | string; finish_by_close: boolean; closed_on_holidays: boolean }>('SELECT * FROM booking_schedules WHERE account_id=$1', [sellerId])).rows[0];
    const off = await client.query<{ id: string; first: string; last: string; note: string }>(
      `SELECT id,to_char(first_day,'YYYY-MM-DD') AS first,to_char(last_day,'YYYY-MM-DD') AS last,note FROM booking_days_off
       WHERE account_id=$1 AND last_day >= $2::date ORDER BY first_day,id`, [sellerId, new Date(this.now() - 86_400_000).toISOString().slice(0, 10)]);
    const days = typeof row?.days === 'string' ? JSON.parse(row.days) as Record<string, DayHours> : row?.days;
    return {
      timeZone: row?.time_zone ?? DEFAULT_TIME_ZONE, days: days ? Array.from({ length: 7 }, (_, i) => days[String(i)] ?? null) : null,
      finishByClose: row?.finish_by_close ?? true, closedOnHolidays: row?.closed_on_holidays ?? false,
      daysOff: off.rows.map((o) => ({ id: o.id, from: o.first, to: o.last, note: o.note })),
    };
  }

  /** The seller's own list: coming days off with the bookings already on them, and the holidays they can close on. */
  private async ownDaysOff(sellerId: string, settings: BookingSettings) {
    const { timeZone, daysOff } = await this.schedule(this.db, sellerId);
    const today = localTime(this.now(), timeZone).day;
    const bookings = daysOff.length ? (await this.db.query<{ starts_at: Date | string; ends_at: Date | string }>("SELECT starts_at,ends_at FROM bookings WHERE seller_account_id=$1 AND status IN ('requested','confirmed') AND ends_at > $2 LIMIT 2000", [sellerId, new Date(this.now()).toISOString()])).rows
      .map((b) => {
        const from = new Date(b.starts_at).getTime();
        return { from: localTime(from, timeZone).day, to: localTime(Math.max(from, new Date(b.ends_at).getTime() - 1), timeZone).day };
      }) : [];
    return {
      daysOff: daysOff.filter((off) => off.to >= today).map((off) => ({ ...off, bookings: bookings.filter((b) => b.to >= off.from && b.from <= off.to).length })),
      holidays: settings.publicHolidays.filter((h) => isDay(h.date) && h.date >= today).slice(0, 20),
    };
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
    const percentRange = { minimumBps: settings.minimumFeeBps, maximumBps: settings.maximumFeeBps, minimumMinor: settings.minimumFeeMinor, homeMustExceedSalon: settings.homeMustExceedSalon };
    if (!ids.length || !settings.enabled) return { enabled: settings.enabled, currency: settings.currency, rules: bookingRules(settings), percentRange, services: {} };
    const rows = await this.db.query<FeeRow & { account_id: string; price_minor: string | number }>(
      `SELECT f.*,o.account_id,o.price_minor FROM offering_booking_fees f JOIN content_offerings o ON o.id=f.offering_id
       JOIN booking_payouts p ON p.account_id=o.account_id
       WHERE f.offering_id = ANY($1::uuid[]) AND f.enabled AND o.status='active' AND o.kind='service' AND o.price_minor > 0`, [ids]);
    const services: Record<string, ReturnType<typeof feeView>> = {};
    for (const row of rows.rows) services[row.offering_id] = feeView(row, Number(row.price_minor), settings);
    return { enabled: true, currency: settings.currency, rules: bookingRules(settings), percentRange, services };
  }

  /**
   * Everything about booking that a stylist's page shows, in one read (M-202): the fees of each
   * service and its next free times. Times are shown only for a seller with opening hours who can
   * be booked now. Like availability(), it never says who booked or why a time is not offered.
   * The seller also gets the key of their own link, so the page they share counts as that link.
   */
  async sellerPage(sellerValue: unknown, viewer?: ActingAccount) {
    const sellerId = uuid(sellerValue, 'Seller');
    const own = viewer?.accountId === sellerId;
    const [{ settings }, seller, offerings, schedule] = await Promise.all([
      loadBookingSettings(this.db),
      this.db.query<PayoutRow & { blocked: boolean; plan: string; people: number | null }>(
        `SELECT p.*,a.plan,t.people,EXISTS(SELECT 1 FROM account_blocks b WHERE (b.blocker_account_id=$2::uuid AND b.blocked_account_id=$1::uuid) OR (b.blocker_account_id=$1::uuid AND b.blocked_account_id=$2::uuid)) AS blocked
         FROM booking_payouts p JOIN accounts a ON a.id=p.account_id LEFT JOIN booking_teams t ON t.account_id=a.id
         WHERE p.account_id=$1::uuid AND (a.deactivated_at IS NULL OR $1::uuid=$2::uuid)`, [sellerId, viewer?.accountId ?? null]),
      this.db.query<FeeRow & { price_minor: string | number; duration_minutes: number | null }>(
        `SELECT f.*,o.price_minor,o.duration_minutes FROM offering_booking_fees f JOIN content_offerings o ON o.id=f.offering_id JOIN accounts a ON a.id=o.account_id
         WHERE o.account_id=$1 AND f.enabled AND o.status='active' AND o.kind='service' AND o.price_minor > 0 AND matlao_service_shown(a.plan,o.id,o.account_id)
         ORDER BY o.created_at DESC,o.id DESC LIMIT 100`, [sellerId]),
      this.schedule(this.db, sellerId),
    ]);
    const payout = seller.rows[0];
    // Nothing about somebody who takes no bookings, or not from this viewer: not even their time zone.
    const nothing = { services: {} as Record<string, ReturnType<typeof feeView>>, timeZone: DEFAULT_TIME_ZONE, hoursSet: false, times: {} as Record<string, string[]> };
    if (!payout || payout.blocked) return nothing;
    const paused = (await this.owedView(this.db, sellerId, settings)).paused;
    const closed = !settings.enabled || Boolean(this.paymentsClosed(settings)) || (!this.simulated() && payout.mode === 'simulate');
    const page = { ...nothing, timeZone: schedule.timeZone, hoursSet: schedule.days !== null,
      ...(own ? { linkKey: payout.link_key, paused, closed, hoursPlan: planHas(payout.plan, settings.hoursFromPlan) ? null : settings.hoursFromPlan } : {}) };
    if (!settings.enabled) return page;
    for (const row of offerings.rows) page.services[row.offering_id] = feeView(row, Number(row.price_minor), settings);
    if (paused || !schedule.days || !offerings.rows.length || closed) return page;

    const from = this.now() + settings.minimumNoticeHours * 3_600_000 + TIME_TO_BOOK_MS;
    const until = this.now() + Math.min(FREE_DAYS, settings.maxDaysAhead) * 86_400_000;
    const lengthOf = (row: { duration_minutes: number | null }) => (row.duration_minutes ?? DEFAULT_BOOKING_MINUTES) * 60_000;
    const longest = Math.max(...offerings.rows.map(lengthOf));
    const held = await this.heldTimes(this.db, { sellerId, startsAt: new Date(from), endsAt: new Date(until + longest) });
    const yours = held.filter((row) => row.client_account_id === viewer?.accountId).map(asHeld);
    const fits = diary(held.map(asHeld));
    const slots = workingSlots(from, until, schedule, settings.publicHolidays);
    for (const row of offerings.rows) {
      const length = lengthOf(row);
      const capacity = effectiveCapacity(payout.plan, { team: payout.people ?? 1, clients: row.clients_at_once, people: row.people_per_client }, settings);
      // The viewer's own booking leaves no place either, as when booking.
      const free = pickFreeTimes(slots, length, schedule, settings.publicHolidays, ({ at }) =>
        !yours.some((b) => b.startsAt < at + length && b.endsAt > at) && fits({ offeringId: row.offering_id, startsAt: at, endsAt: at + length }, capacity));
      if (free.length) page.times[row.offering_id] = free.map((at) => new Date(at).toISOString());
    }
    return page;
  }

  /** A seller's own booking link: which services it covers, the one asked for first. The key is checked again when booking. */
  async sellerLink(sellerValue: unknown, keyValue: unknown, offeringValue?: unknown) {
    const sellerId = uuid(sellerValue, 'Seller');
    const { settings } = await loadBookingSettings(this.db);
    const payout = (await this.db.query<PayoutRow & { display_name: string }>('SELECT p.*,a.display_name FROM booking_payouts p JOIN accounts a ON a.id=p.account_id WHERE p.account_id=$1 AND a.deactivated_at IS NULL', [sellerId])).rows[0];
    if (!payout || typeof keyValue !== 'string' || keyValue !== payout.link_key) throw new NotFoundException('This booking link is not valid.');
    const services = await this.db.query<{ id: string; name: string; description: string; price_minor: string | number | null; price_currency: string | null; duration_minutes: number | null } & FeeRow>(
      `SELECT o.id,o.name,o.description,o.price_minor,o.price_currency,o.duration_minutes,f.* FROM content_offerings o JOIN offering_booking_fees f ON f.offering_id=o.id
       WHERE o.account_id=$1 AND o.status='active' AND o.kind='service' AND f.enabled AND o.price_minor > 0 ORDER BY (o.id::text=$2) DESC,o.created_at DESC LIMIT 50`, [sellerId, typeof offeringValue === 'string' ? offeringValue.toLowerCase() : '']);
    return {
      seller: { accountId: sellerId, displayName: payout.display_name }, rules: bookingRules(settings),
      services: services.rows.map((row) => ({ offeringId: row.id, name: row.name, description: row.description, durationMinutes: row.duration_minutes,
        price: row.price_minor === null ? null : { minor: Number(row.price_minor), currency: row.price_currency ?? 'GHS' },
        ...feeView(row, Number(row.price_minor), settings) })),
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
    const now = this.now();
    const startsAt = this.startTime(body.startsAt, settings);

    const existing = await this.db.query<BookingRow>('SELECT * FROM bookings WHERE client_account_id=$1 AND client_request_id=$2', [account.accountId, clientRequestId]);
    if (existing.rows[0]) return this.clientView(existing.rows[0], settings);
    const email = (await this.db.query<{ email: string | null }>('SELECT email FROM identities WHERE id=$1', [account.identityId])).rows[0]?.email ?? null;
    const simulated = this.simulated();
    if (!simulated && !email) throw new BadRequestException('Paying by card or Mobile Money needs an email address on your sign-in account for the receipt. Add one, then try again.');

    // The same request sent twice (a double tap, a retry on a slow connection) is one booking:
    // checked again under the seller's lock, and a race the lock cannot see (two sellers) ends
    // on the unique (client, request) key, which also answers with the first booking.
    let created: { id: string; reference: string | null; feeMinor: number; matlaoFeeMinor: number; currency: string; subaccount: string } | { repeat: BookingRow };
    try { created = await this.db.transaction(async (client) => {
      const offering = (await client.query<{ id: string; account_id: string; name: string; kind: string; status: string; price_minor: string | number | null; price_currency: string | null; duration_minutes: number | null }>(
        'SELECT id,account_id,name,kind,status,price_minor,price_currency,duration_minutes FROM content_offerings WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM accounts a WHERE a.id=account_id AND a.deactivated_at IS NOT NULL)', [offeringId])).rows[0];
      if (!offering || offering.kind !== 'service' || offering.status !== 'active') throw new NotFoundException('Service not found.');
      if (offering.account_id === account.accountId) throw new BadRequestException('You cannot book your own service.');
      // One seller at a time: the allowance count and the new booking commit together.
      const payout = (await client.query<PayoutRow>('SELECT * FROM booking_payouts WHERE account_id=$1 FOR UPDATE', [offering.account_id])).rows[0];
      if (!payout) throw new ConflictException('This seller is not taking bookings yet. Send an enquiry instead.');
      const repeat = (await client.query<BookingRow>('SELECT * FROM bookings WHERE client_account_id=$1 AND client_request_id=$2', [account.accountId, clientRequestId])).rows[0];
      if (repeat) return { repeat };
      if (!simulated && payout.mode === 'simulate') throw new ConflictException('This seller is not taking bookings yet. Send an enquiry instead.');
      const fees = (await client.query<FeeRow>('SELECT * FROM offering_booking_fees WHERE offering_id=$1', [offeringId])).rows[0];
      if (!fees || !fees.enabled) throw new ConflictException('This service is not taking bookings. Send an enquiry instead.');
      const feeBps = mode === 'home' ? fees.home_fee_bps : fees.salon_fee_bps;
      if (!feeBps) throw new BadRequestException(mode === 'home' ? 'This service is not offered at home.' : 'This service is not offered at the salon.');
      await refuseWhileHeld(client, account.accountId);
      const blocked = await client.query(`SELECT 1 FROM account_blocks WHERE (blocker_account_id=$1 AND blocked_account_id=$2) OR (blocker_account_id=$2 AND blocked_account_id=$1)`, [account.accountId, offering.account_id]);
      if (blocked.rows.length) throw new ForbiddenException('You cannot book with this account.');
      const endsAt = startsAt + (offering.duration_minutes ?? DEFAULT_BOOKING_MINUTES) * 60_000;
      const closedThen = closedReason(startsAt, endsAt, await this.schedule(client, offering.account_id), settings.publicHolidays);
      if (closedThen) throw new ConflictException(`${closedThen} Choose another time. Nothing was charged.`);
      const capacity = await this.capacity(client, offering.account_id, offeringId, settings);
      const held = await this.heldTimes(client, { sellerId: offering.account_id, startsAt: new Date(startsAt), endsAt: new Date(endsAt) });
      const same = held.find((b) => b.client_account_id === account.accountId && b.client_request_id === clientRequestId);
      if (same) return { repeat: same };
      if (held.some((b) => b.client_account_id === account.accountId)) throw new ConflictException(OWN_BOOKING);
      if (!placesLeft({ offeringId, startsAt, endsAt }, capacity, held.map(asHeld))) {
        throw new ConflictException(capacity.team === 1
          ? 'Someone else has already booked that time. Choose another time. Nothing was charged.'
          : 'That time is fully booked. Choose another time. Nothing was charged.');
      }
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
      const feeMinor = bookingFeeFor(priceMinor, feeBps, settings);
      // A seller who owes Matlao too much, or for too long, takes no new bookings until it is paid.
      const owed = await this.owedView(client, offering.account_id, settings);
      if (owed.paused) throw new ConflictException('This seller is not taking new bookings right now. Send an enquiry instead.');
      const fee = matlaoFee({ returning, viaSellerLink, introUsed: allowance.introUsed, monthlyUsed: allowance.monthlyUsed, basisMinor }, settings);
      // Matlao's fee is owed by the seller; the split takes it from this payment as far as it goes,
      // then earlier debt not already held by another unpaid booking.
      const split = splitCharge({ feeMinor, dueMinor: fee.dueMinor, debtMinor: owed.owedMinor - owed.heldMinor, sellerBearsPaystack: settings.paystackFeeBearer === 'subaccount' }, settings);
      const id = randomUUID();
      const reference = simulated ? null : `mtl-book-${id}`;
      const snapshot = { name: offering.name, price: priceMinor === null ? null : { minor: priceMinor, currency: offering.price_currency ?? 'GHS' }, durationMinutes: offering.duration_minutes };
      await client.query(
        `INSERT INTO bookings(id,client_account_id,seller_account_id,offering_id,client_request_id,offering_snapshot,mode,starts_at,note,currency,fee_minor,basis_minor,
           matlao_fee_minor,fee_reason,new_client,via_seller_link,simulated,paystack_mode,paystack_reference,subaccount_code,payment_expires_at,created_at,
           fee_bps,matlao_due_minor,debt_recovered_minor,ends_at,people_needed,team_size,clients_at_once)
         VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)`,
        [id, account.accountId, offering.account_id, offeringId, clientRequestId, JSON.stringify(snapshot), mode, new Date(startsAt).toISOString(), note, fees.currency,
          feeMinor, basisMinor, split.chargeMinor, fee.reason, fee.newClient, viaSellerLink, simulated, simulated ? null : this.paystack()!.mode, reference, payout.subaccount_code,
          new Date(now + settings.paymentWindowMinutes * 60_000).toISOString(), new Date(now).toISOString(), feeBps, fee.dueMinor, split.recoveredMinor, new Date(endsAt).toISOString(), capacity.people, capacity.team, capacity.clients]);
      await audit(client, account.identityId, account.accountId, 'booking.created', id, { offering: offeringId, seller: offering.account_id, mode, feeMinor, feeBps, matlaoDueMinor: fee.dueMinor, chargeMinor: split.chargeMinor, recoveredMinor: split.recoveredMinor, reason: fee.reason, simulated });
      return { id, reference, feeMinor, matlaoFeeMinor: split.chargeMinor, currency: fees.currency, subaccount: payout.subaccount_code };
    }); } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const first = (await this.db.query<BookingRow>('SELECT * FROM bookings WHERE client_account_id=$1 AND client_request_id=$2', [account.accountId, clientRequestId])).rows[0];
      if (!first) throw error;
      return this.clientView(first, settings);
    }
    if ('repeat' in created) return this.clientView(created.repeat, settings);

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
    return this.clientView(await this.row(created.id), settings);
  }

  private startTime(value: unknown, settings: BookingSettings): number {
    const startsAt = typeof value === 'string' ? Date.parse(value) : NaN;
    if (!Number.isFinite(startsAt)) throw new BadRequestException('Choose a date and time.');
    if (startsAt < this.now() + settings.minimumNoticeHours * 3_600_000) throw new BadRequestException(`Book at least ${settings.minimumNoticeHours} hours ahead.`);
    if (startsAt > this.now() + settings.maxDaysAhead * 86_400_000) throw new BadRequestException(`Book up to ${settings.maxDaysAhead} days ahead.`);
    return startsAt;
  }

  /** How many clients the seller can take at once for this service now (M-169). */
  private async capacity(client: Pick<SqlClient, 'query'>, sellerId: string, offeringId: string, settings: BookingSettings): Promise<Capacity> {
    const row = (await client.query<{ plan: string; team: number | null; clients: number | null; people: number | null }>(
      `SELECT a.plan,t.people AS team,f.clients_at_once AS clients,f.people_per_client AS people FROM accounts a
       LEFT JOIN booking_teams t ON t.account_id=a.id LEFT JOIN offering_booking_fees f ON f.offering_id=$2 WHERE a.id=$1`, [sellerId, offeringId])).rows[0];
    return row ? effectiveCapacity(row.plan, { team: row.team ?? 1, clients: row.clients ?? 1, people: row.people ?? 1 }, settings) : ONE_AT_A_TIME;
  }

  /**
   * The bookings that hold part of this time with this seller (M-167). Paid bookings hold their
   * time until they end or are cancelled; an unpaid one only while its payment window is open,
   * and a few minutes more. Before booking, call it inside a transaction that holds the seller's payout lock.
   */
  private async heldTimes(client: Pick<SqlClient, 'query'>, time: { sellerId: string; startsAt: Date; endsAt: Date; exceptId?: string }) {
    return (await client.query<BookingRow>(
      `SELECT * FROM bookings
       WHERE seller_account_id=$1 AND starts_at < $3 AND ends_at > $2 AND ($4::uuid IS NULL OR id <> $4)
         AND (status IN ('requested','confirmed') OR (status='awaiting_payment' AND payment_expires_at > $5))
       ORDER BY created_at`,
      [time.sellerId, time.startsAt.toISOString(), time.endsAt.toISOString(), time.exceptId ?? null, this.holdCutoff().toISOString()])).rows;
  }

  private holdCutoff() { return new Date(this.now() - HOLD_GRACE_MINUTES * 60_000); }

  /**
   * The seller's opening hours and, when a time is asked, whether this service can be booked
   * then, how many places are left and otherwise why not and the next time that is open
   * (M-169, M-170). Says nothing about who booked or why the seller is off.
   */
  async availability(account: ActingAccount, offeringValue: unknown, startsValue: unknown) {
    const offeringId = uuid(offeringValue, 'Service');
    const { settings } = await loadBookingSettings(this.db);
    const offering = (await this.db.query<{ account_id: string; duration_minutes: number | null }>(
      `SELECT o.account_id,o.duration_minutes FROM content_offerings o JOIN offering_booking_fees f ON f.offering_id=o.id JOIN accounts a ON a.id=o.account_id
       WHERE o.id=$1 AND o.kind='service' AND o.status='active' AND f.enabled AND a.deactivated_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_account_id=$2 AND b.blocked_account_id=o.account_id) OR (b.blocker_account_id=o.account_id AND b.blocked_account_id=$2))`,
      [offeringId, account.accountId])).rows[0];
    if (!offering) throw new NotFoundException('Service not found.');
    const schedule = await this.schedule(this.db, offering.account_id);
    const { timeZone, days, daysOff } = scheduleView(schedule);
    const hours = { timeZone, days, closed: [...daysOff.map(({ from, to }) => ({ from, to })), ...(schedule.closedOnHolidays ? settings.publicHolidays.map((h) => ({ from: h.date, to: h.date })) : [])]
      .filter((day) => day.to >= localTime(this.now(), schedule.timeZone).day).sort((a, b) => a.from.localeCompare(b.from)).slice(0, 10) };
    if (startsValue === undefined || startsValue === '') return { hours, time: null };
    const startsAt = this.startTime(startsValue, settings);
    const { yours, places, closed, endsAt, nextOpenAt } = await this.slotAt(this.db, {
      sellerId: offering.account_id, clientId: account.accountId, offeringId, startsAt, length: (offering.duration_minutes ?? DEFAULT_BOOKING_MINUTES) * 60_000,
    }, schedule, settings);
    // The client's own booking is said first and offers no other time, so nobody pays twice by mistake.
    const open = !yours && !closed && places > 0;
    return { hours, time: {
      open, placesLeft: open ? places : 0, yours, reason: open ? null : yours ? OWN_BOOKING : closed ?? 'That time is fully booked.',
      endsAt, nextOpenAt: open || yours ? null : nextOpenAt,
    } };
  }

  /** One time with a seller: the places left, whether the seller is closed, and the next time that is open and free. */
  private async slotAt(client: Pick<SqlClient, 'query'>, want: { sellerId: string; clientId: string; offeringId: string; startsAt: number; length: number; except?: { id: string; startsAt: number } }, schedule: Schedule, settings: BookingSettings) {
    const { startsAt, length, offeringId } = want;
    const last = Math.min(startsAt + NEXT_OPEN_DAYS * 86_400_000, this.now() + settings.maxDaysAhead * 86_400_000);
    const capacity = await this.capacity(client, want.sellerId, offeringId, settings);
    const rows = await this.heldTimes(client, { sellerId: want.sellerId, startsAt: new Date(startsAt), endsAt: new Date(last + length), exceptId: want.except?.id });
    const held = rows.map(asHeld);
    const own = (at: number) => rows.some((b) => b.client_account_id === want.clientId && new Date(b.starts_at).getTime() < at + length && new Date(b.ends_at).getTime() > at);
    const left = (at: number) => (own(at) ? 0 : placesLeft({ offeringId, startsAt: at, endsAt: at + length }, capacity, held));
    const closed = (at: number) => closedReason(at, at + length, schedule, settings.publicHolidays);
    // A time opens again when a booking ends or the seller opens. A booking being moved is never offered its own time.
    const next = [...held.map((b) => b.endsAt), ...(want.except ? [want.except.startsAt + length] : []), ...openings(startsAt, NEXT_OPEN_DAYS, schedule)]
      .filter((at) => at > startsAt && at <= last && at !== want.except?.startsAt).sort((a, b) => a - b).find((at) => !closed(at) && left(at) > 0);
    return { yours: own(startsAt), places: left(startsAt), closed: closed(startsAt), endsAt: new Date(startsAt + length).toISOString(), nextOpenAt: next === undefined ? null : new Date(next).toISOString() };
  }

  // ---------- Moving a booking to another time (M-200) ----------

  /** The booking for the side that asks, or a refusal. */
  private async party(account: ActingAccount, idValue: unknown): Promise<{ row: BookingRow; side: Side }> {
    const row = await this.row(uuid(idValue, 'Booking'));
    const side = row.seller_account_id === account.accountId ? 'seller' : row.client_account_id === account.accountId ? 'client' : null;
    if (!side) throw new NotFoundException('Booking not found.');
    const role = await this.role(this.db, account);
    if (!role || (side === 'seller' && role !== 'owner' && role !== 'editor')) throw new ForbiddenException('You cannot manage this account’s bookings.');
    return { row, side };
  }

  /** Whether a paid booking fits at another time. The seller may suggest a time outside their own hours; the client may not. */
  private async moveSlot(client: Pick<SqlClient, 'query'>, booking: MoveBooking, side: Side, startsAt: number, settings: BookingSettings): Promise<Slot> {
    const schedule = await this.schedule(client, booking.seller_account_id);
    const { yours, places, closed, endsAt, nextOpenAt } = await this.slotAt(client, {
      sellerId: booking.seller_account_id, clientId: booking.client_account_id, offeringId: booking.offering_id, startsAt,
      length: new Date(booking.ends_at).getTime() - new Date(booking.starts_at).getTime(), except: { id: booking.id, startsAt: new Date(booking.starts_at).getTime() },
    }, schedule, settings);
    const reason = yours ? (side === 'client' ? 'You have another booking with this seller at that time.' : 'This client has another booking with you at that time.')
      : closed && side === 'client' ? closed
      : places > 0 ? null : side === 'client' ? 'That time is fully booked.' : 'You are fully booked at that time.';
    return { open: reason === null, reason, outsideHours: side === 'seller' && closed !== null, timeZone: schedule.timeZone, endsAt, nextOpenAt: reason === null ? null : nextOpenAt };
  }

  /** Whether another time is free for a booking, before it is suggested. */
  async moveCheck(account: ActingAccount, idValue: unknown, startsValue: unknown) {
    const { row, side } = await this.party(account, idValue);
    await this.moves.refuseBlocked(this.db, row);
    const { settings } = await loadBookingSettings(this.db);
    return this.moveSlot(this.db, row, side, this.moves.newTime(row, startsValue, settings), settings);
  }

  async suggestMove(account: ActingAccount, idValue: unknown, value: unknown) {
    const { row, side } = await this.party(account, idValue);
    const { settings } = await loadBookingSettings(this.db);
    await this.moves.suggest(account, row.id, side, (value as { startsAt?: unknown } | null)?.startsAt, settings);
    return this.moveView(account, row.id, side, settings);
  }

  async answerMove(account: ActingAccount, idValue: unknown, moveValue: unknown, value: unknown) {
    const moveId = uuid(moveValue, 'Suggestion');
    const { row, side } = await this.party(account, idValue);
    const { settings } = await loadBookingSettings(this.db);
    await this.moves.answer(account, row.id, moveId, side, (value as { answer?: unknown } | null)?.answer, settings);
    return this.moveView(account, row.id, side, settings);
  }

  private async moveView(account: ActingAccount, id: string, side: Side, settings: BookingSettings) {
    const row = await this.row(id);
    return { ...(side === 'seller' ? this.sellerView_(row, settings) : this.clientView(row, settings)), ...(await this.moves.views([row], account.accountId, settings)).get(id) };
  }

  /** Staging only: the labelled simulated payment, recorded on the server (M-056). */
  async simulatePayment(account: ActingAccount, idValue: unknown) {
    if (!this.simulated()) throw new ForbiddenException('Simulated payments are only available on staging.');
    const id = uuid(idValue, 'Booking');
    const { settings } = await loadBookingSettings(this.db);
    const row = await this.row(id);
    if (row.client_account_id !== account.accountId) throw new NotFoundException('Booking not found.');
    if (!row.simulated) throw new ConflictException('This booking is paid through Paystack.');
    if (row.status !== 'awaiting_payment') return this.clientView(row, settings);
    await this.markPaid(row, { simulated: true, paystackId: null, at: new Date(this.now()) });
    return this.clientView(await this.row(id), settings);
  }

  /**
   * Records a verified payment once. A payment that arrives after its hold ended, when the time
   * has gone to someone else, is recorded and refunded in full; it never makes a second booking.
   */
  private async markPaid(row: BookingRow, input: { simulated: boolean; paystackId: number | null; at: Date }): Promise<'paid' | 'time_taken'> {
    const moved = await this.db.transaction(async (client) => {
      await client.query('SELECT 1 FROM booking_payouts WHERE account_id=$1 FOR UPDATE', [row.seller_account_id]);
      const held = await this.heldTimes(client, { sellerId: row.seller_account_id, startsAt: new Date(row.starts_at), endsAt: new Date(row.ends_at), exceptId: row.id });
      const own = (await client.query<BookingRow>('SELECT * FROM bookings WHERE id=$1', [row.id])).rows[0] ?? row;
      const { settings } = await loadBookingSettings(client);
      const capacity = await this.capacity(client, row.seller_account_id, row.offering_id, settings);
      // Paid while its time was still held: every booking taken since has counted this one, so it
      // fits even if the seller has lowered their numbers or changed plan meanwhile.
      const stillHeld = own.status === 'awaiting_payment' && new Date(own.payment_expires_at) > this.holdCutoff();
      const accepted: Capacity = stillHeld ? {
        team: Math.max(capacity.team, own.team_size, ...held.map((b) => b.team_size)),
        clients: Math.max(capacity.clients, own.clients_at_once, ...held.filter((b) => b.offering_id === own.offering_id).map((b) => b.clients_at_once)),
        people: own.people_needed,
      } : { ...capacity, people: Math.min(own.people_needed, capacity.team) };
      if (!placesLeft({ offeringId: own.offering_id, startsAt: new Date(own.starts_at).getTime(), endsAt: new Date(own.ends_at).getTime() }, accepted, held.map(asHeld))) {
        const late = (await client.query<BookingRow>(
          `UPDATE bookings SET status='declined',refund_status='due',cancel_reason='This time was booked again before your payment arrived.',
             payment_status=$4,paystack_id=$2,paid_at=$3,version=version+1,updated_at=now()
           WHERE id=$1 AND paid_at IS NULL AND status IN ('awaiting_payment','expired') RETURNING *`, [row.id, input.paystackId, input.at.toISOString(), TIME_TAKEN])).rows[0];
        if (late) {
          await notify(client, late.client_account_id, `booking:time_taken:${late.id}`, 'That time is taken',
            `Your payment for ${late.offering_snapshot.name} arrived after your time had run out and it was booked again. Your whole booking fee will be refunded. You can book another time.`);
          await audit(client, null, late.client_account_id, 'booking.paid_time_taken', late.id, { simulated: input.simulated, feeMinor: Number(late.fee_minor), heldBy: held.map((b) => b.id) });
          return late;
        }
      }
      // Paid, or told to Matlao, after the time to pay, and the visit is closer than the seller's time to
      // answer: they may turn it down, or miss it, without owing a share. Confirming it ends that.
      const visit = new Date(own.starts_at).getTime();
      const waived = (!stillHeld || visit <= this.now()) && visit < this.now() + settings.sellerAnswerHours * 3_600_000;
      const done = await client.query<BookingRow>(
        `UPDATE bookings SET status=CASE WHEN status IN ('awaiting_payment','expired') THEN 'requested' ELSE status END,
           payment_status='success',paystack_id=$2,paid_at=coalesce(paid_at,$3),payment_recorded_at=$7,refund_share_waived=$8,people_needed=$4,team_size=$5,clients_at_once=$6,version=version+1,updated_at=now()
         WHERE id=$1 AND paid_at IS NULL RETURNING *`, [row.id, input.paystackId, input.at.toISOString(), accepted.people, accepted.team, accepted.clients, new Date(this.now()).toISOString(), waived]);
      const paid = done.rows[0];
      if (!paid) return null;
      await this.recordOwed(client, paid);
      const when = new Date(paid.starts_at).toISOString().slice(0, 16).replace('T', ' ');
      const sim = input.simulated ? ' Simulated payment (staging, no money moved).' : '';
      await notify(client, paid.seller_account_id, `booking:new:${paid.id}`, 'New booking', `${paid.offering_snapshot.name}, ${paid.mode === 'home' ? 'home service' : 'salon visit'}, ${when} UTC. Booking fee ${paid.currency} ${formatMinor(Number(paid.fee_minor))} paid. Confirm or decline in Bookings.${sim}`);
      await notify(client, paid.client_account_id, `booking:paid:${paid.id}`, 'Booking sent', `Your booking fee is paid. The seller will confirm soon.${sim}`);
      await audit(client, null, paid.client_account_id, 'booking.paid', paid.id, { simulated: input.simulated, feeMinor: Number(paid.fee_minor), matlaoFeeMinor: Number(paid.matlao_fee_minor) });
      return paid;
    });
    // Paystack's return and its webhook often arrive together: the second one gives the first one's answer.
    if (!moved) return (await this.row(row.id)).payment_status === TIME_TAKEN ? 'time_taken' : 'paid';
    if (moved.payment_status !== TIME_TAKEN) return 'paid';
    await this.refund(moved.id);
    return 'time_taken';
  }

  /** Paystack's return. Verifies the transaction with Paystack itself; never trusts the browser. */
  async paystackReturn(referenceValue: unknown): Promise<{ outcome: string; bookingId: string | null }> {
    if (!isPaystackReference(referenceValue)) return { outcome: 'unknown', bookingId: null };
    if (referenceValue.startsWith(DEBT_PREFIX)) {
      const debt = (await this.db.query<DebtPaymentRow>('SELECT * FROM booking_debt_payments WHERE paystack_reference=$1', [referenceValue])).rows[0];
      if (!debt) return { outcome: 'unknown', bookingId: null };
      try { return { outcome: 'owed_' + await this.reconcileOwed(debt), bookingId: null }; } catch { return { outcome: 'owed_unavailable', bookingId: null }; }
    }
    const row = (await this.db.query<BookingRow>('SELECT * FROM bookings WHERE paystack_reference=$1', [referenceValue])).rows[0];
    if (!row) return { outcome: 'unknown', bookingId: null };
    if (row.paid_at) return { outcome: row.payment_status === TIME_TAKEN ? 'time_taken' : 'paid', bookingId: row.id };
    try { return { outcome: await this.reconcile(row), bookingId: row.id }; } catch { return { outcome: 'unavailable', bookingId: row.id }; }
  }

  returnUrl(result: { outcome: string; bookingId: string | null }) {
    if (result.outcome.startsWith('owed_')) return `${this.origin()}/bookings/?tab=setup&owed=${result.outcome === 'owed_paid' ? 'paid' : result.outcome === 'owed_needs_review' ? 'review' : 'pending'}`;
    const state = result.outcome === 'paid' || result.outcome === 'already_handled' ? 'paid' : result.outcome === 'time_taken' ? 'taken' : result.outcome === 'needs_review' ? 'review' : result.outcome === 'unknown' ? 'unknown' : 'pending';
    return `${this.origin()}/bookings/?payment=${state}${result.bookingId ? `&booking=${result.bookingId}` : ''}`;
  }

  /** The shared Paystack webhook hands over references it does not know. */
  private async webhookReference(reference: string): Promise<string | null> {
    if (reference.startsWith(DEBT_PREFIX)) {
      const debt = (await this.db.query<DebtPaymentRow>('SELECT * FROM booking_debt_payments WHERE paystack_reference=$1', [reference])).rows[0];
      if (!debt) return null;
      if (debt.status === 'paid') return 'already_handled';
      const outcome = await this.reconcileOwed(debt);
      return outcome === 'unavailable' ? 'unavailable' : outcome === 'paid' || outcome === 'needs_review' ? outcome : 'ignored';
    }
    const row = (await this.db.query<BookingRow>('SELECT * FROM bookings WHERE paystack_reference=$1', [reference])).rows[0];
    if (!row) return null;
    if (row.paid_at) return 'already_handled';
    const outcome = await this.reconcile(row);
    // A refunded late payment was still received and recorded.
    if (outcome === 'time_taken') return 'paid';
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
      await this.db.query("UPDATE bookings SET status='needs_review',paid_at=coalesce(paid_at,now()),payment_status='mismatch',staff_note=$2,version=version+1,updated_at=now() WHERE id=$1",
        [row.id, `Paystack payment ${data.currency} ${formatMinor(Number(data.amount))} does not match the booking. Refund or settle it in Paystack.`]);
      return 'needs_review';
    }
    const paidAt = new Date(typeof data.paid_at === 'string' ? data.paid_at : typeof data.paidAt === 'string' ? data.paidAt : this.now());
    return this.markPaid(row, { simulated: false, paystackId: Number.isSafeInteger(data.id) ? data.id : null, at: Number.isFinite(paidAt.getTime()) ? paidAt : new Date(this.now()) });
  }

  // ---------- What sellers owe Matlao (owner, 21 Dec 2026) ----------

  /**
   * The seller's balance with Matlao: what they owe, since when, the part held by their own
   * unpaid bookings (so two bookings never recover the same debt), any pay-off in progress,
   * and whether new bookings are paused.
   */
  private async owedView(client: Pick<SqlClient, 'query'>, sellerId: string, settings: BookingSettings) {
    const entries = await client.query<{ amount_minor: string | number; created_at: Date | string }>(
      'SELECT amount_minor,created_at FROM booking_seller_ledger WHERE seller_account_id=$1 ORDER BY created_at,id LIMIT 5000', [sellerId]);
    const { owedMinor, owedSince } = owedSummary(entries.rows.map((row) => ({ amountMinor: Number(row.amount_minor), at: new Date(row.created_at).getTime() })));
    const held = await client.query<{ n: string }>(
      "SELECT coalesce(sum(debt_recovered_minor),0)::text AS n FROM bookings WHERE seller_account_id=$1 AND status='awaiting_payment' AND paid_at IS NULL AND payment_expires_at > $2",
      [sellerId, new Date(this.now()).toISOString()]);
    const pending = (await client.query<DebtPaymentRow>("SELECT * FROM booking_debt_payments WHERE seller_account_id=$1 AND status='pending' AND expires_at > $2 ORDER BY created_at DESC LIMIT 1",
      [sellerId, new Date(this.now()).toISOString()])).rows[0];
    const tooMuch = owedMinor > settings.debtPauseMinor;
    const tooLong = owedSince !== null && this.now() - owedSince > settings.debtPauseDays * 86_400_000;
    return {
      currency: settings.currency, owedMinor: Math.max(0, owedMinor), creditMinor: Math.max(0, -owedMinor), owedSince: owedSince === null ? null : new Date(owedSince).toISOString(),
      heldMinor: Number(held.rows[0]?.n ?? 0), paused: owedMinor > 0 && (tooMuch || tooLong),
      pauseReason: owedMinor > 0 && tooMuch ? `You owe Matlao more than ${settings.currency} ${formatMinor(settings.debtPauseMinor)}.` : owedMinor > 0 && tooLong ? `You have owed Matlao for more than ${settings.debtPauseDays} days.` : null,
      limitMinor: settings.debtPauseMinor, limitDays: settings.debtPauseDays, sellerOwesRefunds: settings.sellerOwesRefunds,
      pendingPayment: pending ? { id: pending.id, amountMinor: Number(pending.amount_minor), paymentUrl: pending.simulated ? null : pending.payment_url, simulated: pending.simulated } : null,
    };
  }

  /** On a paid booking: records the part of Matlao's fee the payment did not cover, and the earlier debt it paid off. Once per booking. */
  private async recordOwed(client: Pick<SqlClient, 'query'>, row: BookingRow) {
    const due = Number(row.matlao_due_minor ?? 0);
    const recovered = Number(row.debt_recovered_minor ?? 0);
    const covered = Math.max(0, Number(row.matlao_fee_minor) - recovered);
    const entries: [string, number, string][] = [];
    if (due > covered) entries.push(['shortfall', due - covered, `Matlao's new-client fee ${row.currency} ${formatMinor(due)}; the booking fee covered ${row.currency} ${formatMinor(covered)}.`]);
    if (recovered > 0) entries.push(['recovered', -recovered, 'Taken from this booking payment.']);
    for (const [kind, amount, note] of entries) {
      await client.query(`INSERT INTO booking_seller_ledger(id,seller_account_id,booking_id,kind,amount_minor,currency,note) VALUES($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (booking_id,kind) WHERE booking_id IS NOT NULL DO NOTHING`, [randomUUID(), row.seller_account_id, row.id, kind, amount, row.currency, note]);
    }
  }

  /**
   * A refunded booking undoes what it added to or took from the seller's debt. When the refund is the
   * seller's doing, the seller also owes back the share they were paid, because the client gets the
   * whole fee from Matlao. No share is owed for a payment that came after the time was taken, or for a
   * booking Matlao told the seller of too late to answer. Once per booking.
   */
  private async reverseOwed(client: Pick<SqlClient, 'query'>, row: BookingRow) {
    const { settings } = await loadBookingSettings(client);
    const entries = await client.query<{ kind: string; amount_minor: string | number }>(
      "SELECT kind,amount_minor FROM booking_seller_ledger WHERE booking_id=$1 AND kind IN ('shortfall','recovered')", [row.id]);
    for (const entry of entries.rows) {
      const kind = entry.kind === 'shortfall' ? 'reversed_shortfall' : 'reversed_recovered';
      await client.query(`INSERT INTO booking_seller_ledger(id,seller_account_id,booking_id,kind,amount_minor,currency,note) VALUES($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (booking_id,kind) WHERE booking_id IS NOT NULL DO NOTHING`,
        [randomUUID(), row.seller_account_id, row.id, kind, -Number(entry.amount_minor), row.currency, 'Booking refunded to the client.']);
    }
    const share = settings.sellerOwesRefunds && row.payment_status !== TIME_TAKEN && !row.refund_share_waived ? sellerShareMinor(row) : 0;
    if (share <= 0) return;
    const owed = await client.query(`INSERT INTO booking_seller_ledger(id,seller_account_id,booking_id,kind,amount_minor,currency,note) VALUES($1,$2,$3,'refunded_share',$4,$5,$6)
      ON CONFLICT (booking_id,kind) WHERE booking_id IS NOT NULL DO NOTHING RETURNING id`,
      [randomUUID(), row.seller_account_id, row.id, share, row.currency, 'Your share of a booking fee that was refunded to the client.']);
    if (!owed.rows.length) return;
    await notify(client, row.seller_account_id, `booking:refund_owed:${row.id}`, 'Your share of a refund',
      `The client gets back the whole booking fee for ${row.offering_snapshot.name}. Your share, ${row.currency} ${formatMinor(share)}, is added to what you owe Matlao and taken from your next bookings. You can also pay it in Bookings.${row.simulated ? ' Simulated (staging, no money moved).' : ''}`);
    await audit(client, null, row.seller_account_id, 'booking.refund_share_owed', row.id, { amountMinor: share, simulated: row.simulated });
  }

  /** The seller pays off what they owe, through Paystack to Matlao (no split). On staging the payment is simulated. */
  async payOwed(account: ActingAccount) {
    const role = await this.role(this.db, account);
    if (role !== 'owner') throw new ForbiddenException('Only the account owner can pay Matlao for this account.');
    const { settings } = await loadBookingSettings(this.db);
    const owed = await this.owedView(this.db, account.accountId, settings);
    if (owed.pendingPayment && !owed.pendingPayment.simulated && owed.pendingPayment.paymentUrl) return { ...owed, paymentUrl: owed.pendingPayment.paymentUrl };
    if (owed.owedMinor <= 0) throw new ConflictException('You do not owe Matlao anything.');
    const simulated = this.simulated();
    const paystack = simulated ? null : this.paystack();
    if (!simulated && !paystack) throw new ServiceUnavailableException('Payments are not connected on this server yet.');
    const email = (await this.db.query<{ email: string | null }>('SELECT email FROM identities WHERE id=$1', [account.identityId])).rows[0]?.email ?? null;
    if (!simulated && !email) throw new BadRequestException('Paying by card or Mobile Money needs an email address on your sign-in account for the receipt. Add one, then try again.');
    const id = randomUUID();
    const reference = `${DEBT_PREFIX}${id}`;
    await this.db.query(`INSERT INTO booking_debt_payments(id,seller_account_id,amount_minor,currency,simulated,paystack_mode,paystack_reference,created_by_identity_id,expires_at,created_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [id, account.accountId, owed.owedMinor, settings.currency, simulated, paystack?.mode ?? null, reference, account.identityId,
      new Date(this.now() + settings.paymentWindowMinutes * 60_000).toISOString(), new Date(this.now()).toISOString()]);
    await audit(this.db, account.identityId, account.accountId, 'booking.owed_payment_started', id, { amountMinor: owed.owedMinor, simulated });
    if (simulated) {
      await this.markOwedPaid(id, null);
      return { ...(await this.owedView(this.db, account.accountId, settings)), paymentUrl: null };
    }
    try {
      const started = await paystack!.initialize({ reference, amountMinor: owed.owedMinor, currency: settings.currency, email: email!, callbackUrl: `${this.origin()}${BOOKING_CALLBACK_PATH}`,
        metadata: { matlao_debt_payment: id, matlao_account: account.accountId, matlao_environment: this.environment(), purpose: 'booking_owed' } });
      await this.db.query('UPDATE booking_debt_payments SET payment_url=$2 WHERE id=$1', [id, started.authorizationUrl]);
      return { ...owed, paymentUrl: started.authorizationUrl };
    } catch {
      await this.db.query("UPDATE booking_debt_payments SET status='expired' WHERE id=$1 AND status='pending'", [id]);
      throw new ServiceUnavailableException('The payment service did not answer. Nothing was charged. Please try again shortly.');
    }
  }

  private async markOwedPaid(id: string, paystackId: number | null) {
    await this.db.transaction(async (client) => {
      const done = await client.query<DebtPaymentRow>(`UPDATE booking_debt_payments SET status='paid',paid_at=$2,paystack_id=$3 WHERE id=$1 AND status IN ('pending','expired') RETURNING *`,
        [id, new Date(this.now()).toISOString(), paystackId]);
      const paid = done.rows[0];
      if (!paid) return;
      await client.query(`INSERT INTO booking_seller_ledger(id,seller_account_id,payment_id,kind,amount_minor,currency,note) VALUES($1,$2,$3,'paid',$4,$5,$6)
        ON CONFLICT (payment_id) WHERE payment_id IS NOT NULL DO NOTHING`,
        [randomUUID(), paid.seller_account_id, paid.id, -Number(paid.amount_minor), paid.currency, paid.simulated ? 'Paid (simulated on staging, no money moved).' : 'Paid through Paystack.']);
      await notify(client, paid.seller_account_id, `booking:owed_paid:${paid.id}`, 'Payment received', `Thank you. ${paid.currency} ${formatMinor(Number(paid.amount_minor))} owed to Matlao is paid.${paid.simulated ? ' Simulated payment (staging, no money moved).' : ''}`);
      await audit(client, null, paid.seller_account_id, 'booking.owed_paid', paid.id, { amountMinor: Number(paid.amount_minor), simulated: paid.simulated });
    });
  }

  /** Verifies a pay-off with Paystack and records it once. */
  private async reconcileOwed(row: DebtPaymentRow): Promise<string> {
    if (row.status === 'paid') return 'paid';
    const paystack = this.paystack();
    if (!paystack) return 'not_connected';
    let data: PaystackTransaction | null;
    try { data = await paystack.verify(row.paystack_reference); } catch (error) {
      if (error instanceof PaystackUnavailable) return 'unavailable';
      throw error;
    }
    if (!data) return 'not_found';
    if (data.status !== 'success') return data.status;
    const domainOk = !data.domain || data.domain === row.paystack_mode;
    if (data.reference !== row.paystack_reference || !domainOk || data.currency !== row.currency || data.amount !== Number(row.amount_minor)) {
      await this.db.query("UPDATE booking_debt_payments SET status='needs_review' WHERE id=$1 AND status <> 'paid'", [row.id]);
      return 'needs_review';
    }
    await this.markOwedPaid(row.id, Number.isSafeInteger(data.id) ? data.id : null);
    return 'paid';
  }

  /** Staff change a seller's balance (write-off, correction), always with a reason. */
  async staffAdjustOwed(account: ActingAccount, sellerValue: unknown, value: unknown) {
    await this.requireAdmin(account);
    const sellerId = uuid(sellerValue, 'Seller');
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const amount = typeof body.amountMinor === 'number' && Number.isSafeInteger(body.amountMinor) && body.amountMinor !== 0 && Math.abs(body.amountMinor) <= 100_000_000 ? body.amountMinor : null;
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
    if (amount === null) throw new BadRequestException('Give the change in pesewas: positive adds to what the seller owes, negative reduces it.');
    if (!note) throw new BadRequestException('Say why the balance changes.');
    await refuseOwnCase(this.db, account.identityId, sellerId);
    const { settings } = await loadBookingSettings(this.db);
    await this.db.query(`INSERT INTO booking_seller_ledger(id,seller_account_id,kind,amount_minor,currency,note,actor_identity_id) VALUES($1,$2,'adjusted',$3,$4,$5,$6)`,
      [randomUUID(), sellerId, amount, settings.currency, note, account.identityId]);
    await audit(this.db, account.identityId, account.accountId, 'admin.booking_owed_adjusted', sellerId, { amountMinor: amount, note });
    return { owed: await this.owedView(this.db, sellerId, settings) };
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
      status: row.status, statusLabel: row.payment_status === TIME_TAKEN ? 'Time already taken (fee refunded)' : row.payment_status === 'mismatch' && row.status === 'declined' ? 'Payment did not match (refunded)' : STATUS_LABEL[row.status] ?? row.status, currency: row.currency, feeMinor: Number(row.fee_minor), feeBps: row.fee_bps,
      simulated: row.simulated, paidAt: iso(row.paid_at), refundStatus: row.refund_status, refundedAt: iso(row.refunded_at), cancelReason: row.cancel_reason,
      createdAt: iso(row.created_at), version: row.version,
    };
  }

  private clientView(row: BookingRow, settings: BookingSettings) {
    return { ...this.baseView(row), role: 'client' as const, sellerAccountId: row.seller_account_id,
      paymentUrl: row.status === 'awaiting_payment' && !row.simulated && new Date(row.payment_expires_at).getTime() > this.now() ? row.payment_url : null, paymentExpiresAt: iso(row.payment_expires_at), actions: this.actions(row, 'client', settings) };
  }

  private sellerView_(row: BookingRow, settings: BookingSettings) {
    return { ...this.baseView(row), role: 'seller' as const, clientAccountId: row.client_account_id, matlaoFeeMinor: Number(row.matlao_fee_minor), matlaoDueMinor: Number(row.matlao_due_minor),
      debtRecoveredMinor: Number(row.debt_recovered_minor), feeBps: row.fee_bps, feeReason: row.fee_reason,
      sellerGetsMinor: sellerShareMinor(row),
      // What the seller will owe back if this booking is refunded through their doing; 0 when staff switched that off or it came too late to answer.
      owesIfRefundedMinor: settings.sellerOwesRefunds && !row.refund_share_waived ? sellerShareMinor(row) : 0, actions: this.actions(row, 'seller') };
  }

  private actions(row: BookingRow, side: 'client' | 'seller', settings?: BookingSettings): string[] {
    const started = Date.parse(String(iso(row.starts_at))) <= this.now();
    if (side === 'seller') {
      if (row.status === 'requested') return ['confirm', 'decline'];
      if (row.status === 'confirmed') return started ? ['complete', 'client_no_show', 'cancel'] : ['cancel'];
      return [];
    }
    if (row.status === 'awaiting_payment') return row.simulated && this.simulated() ? ['simulate', 'cancel'] : ['cancel'];
    if (row.status === 'requested' || row.status === 'confirmed') return started ? ['report_no_show'] : ['cancel'];
    // The seller closing a booking first does not take the client's report away (M-211). Once: a
    // report that staff have decided keeps its note.
    if (settings && (row.status === 'completed' || row.status === 'client_no_show') && started && !row.dispute_note) {
      const closed = Math.max(new Date(row.starts_at).getTime(), new Date(row.updated_at).getTime());
      if (this.now() <= closed + settings.noShowReportHours * 3_600_000) return ['report_no_show'];
    }
    return [];
  }

  /** The account's bookings, as client and as seller, newest first (50 each). */
  async mine(account: ActingAccount) {
    if (!await this.role(this.db, account)) throw new ForbiddenException('You are not a member of this account.');
    const { settings } = await loadBookingSettings(this.db);
    const [asClient, asSeller] = await Promise.all([
      this.db.query<BookingRow & { seller_name: string; whatsapp: boolean }>(`SELECT b.*,a.display_name AS seller_name,${CONFIRMS_ON_WHATSAPP} AS whatsapp FROM bookings b JOIN accounts a ON a.id=b.seller_account_id
        WHERE b.client_account_id=$1 AND NOT (b.status='expired' AND b.paid_at IS NULL AND b.created_at < now() - interval '2 days') ORDER BY b.starts_at DESC LIMIT 50`, [account.accountId, plansFrom(settings.whatsappFromPlan)]),
      this.db.query<BookingRow & { client_name: string; owed_back: string | number | null }>(`SELECT b.*,a.display_name AS client_name,
          (SELECT l.amount_minor FROM booking_seller_ledger l WHERE l.booking_id=b.id AND l.kind='refunded_share') AS owed_back
        FROM bookings b JOIN accounts a ON a.id=b.client_account_id
        WHERE b.seller_account_id=$1 AND b.paid_at IS NOT NULL AND b.payment_status<>$2 ORDER BY b.starts_at DESC LIMIT 50`, [account.accountId, TIME_TAKEN]),
    ]);
    const moves = await this.moves.views([...asClient.rows, ...asSeller.rows], account.accountId, settings);
    return {
      rules: bookingRules(settings),
      asClient: asClient.rows.map((row) => ({ ...this.clientView(row, settings), ...moves.get(row.id), sellerName: row.seller_name, ...(row.whatsapp ? { whatsapp: true } : {}) })),
      asSeller: asSeller.rows.map((row) => ({ ...this.sellerView_(row, settings), ...moves.get(row.id), clientName: row.client_name, owedBackMinor: Number(row.owed_back ?? 0) })),
    };
  }

  /**
   * POST /api/bookings/:id/whatsapp (M-178): the seller's WhatsApp chat, for the client of a paid booking.
   * This is the only place that gives a seller's number to someone else; the booking on Matlao stays the record.
   */
  async whatsapp(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue, 'Booking');
    if (!await this.role(this.db, account)) throw new ForbiddenException('You are not a member of this account.');
    const { settings } = await loadBookingSettings(this.db);
    const row = (await this.db.query<{ number: string; allowed: boolean; name: string; time_zone: string | null }>(
      `SELECT a.whatsapp_number AS number,a.display_name AS name,s.time_zone,${CONFIRMS_ON_WHATSAPP} AS allowed FROM bookings b JOIN accounts a ON a.id=b.seller_account_id
       LEFT JOIN booking_schedules s ON s.account_id=a.id
       WHERE b.id=$3 AND b.client_account_id=$1`, [account.accountId, plansFrom(settings.whatsappFromPlan), id])).rows[0];
    if (!row) throw new NotFoundException('Booking not found.');
    if (!row.allowed) throw new ConflictException(`${row.name} does not take confirmations on WhatsApp for this booking. Your booking on Matlao is enough.`);
    return { url: `https://wa.me/${row.number}`, timeZone: row.time_zone ?? DEFAULT_TIME_ZONE };
  }

  /** Seller and client steps. */
  async act(account: ActingAccount, idValue: unknown, value: unknown) {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
    const { row, side } = await this.party(account, idValue);
    const id = row.id;
    const { settings } = await loadBookingSettings(this.db);
    if (!this.actions(row, side, settings).includes(action)) throw new ConflictException('That step is not available for this booking now.');
    if (action === 'simulate') return this.simulatePayment(account, id);
    // Closed only after Paystack has said that no payment arrived, as the worker does (M-211).
    if (row.status === 'awaiting_payment' && row.paystack_reference) {
      const mode = this.paystack()?.mode;
      const outcome = mode === row.paystack_mode || (mode === 'live' && row.paystack_mode === 'test') ? await this.reconcile(row).catch(() => 'unavailable') : 'not_connected';
      if (outcome === 'unavailable' || outcome === 'not_connected') throw new ConflictException('Matlao cannot check right now whether you have paid, so this booking stays open. If you have not paid, you do not need to do anything.');
      if (outcome === 'paid' || outcome === 'time_taken' || outcome === 'needs_review') return this.clientView(await this.row(id), settings);
    }

    const next: Record<string, string> = side === 'seller'
      ? { confirm: 'confirmed', decline: 'declined', cancel: 'cancelled_by_seller', complete: 'completed', client_no_show: 'client_no_show' }
      : { cancel: row.status === 'awaiting_payment' ? 'expired' : 'cancelled_by_client', report_no_show: 'disputed' };
    const status = next[action];
    if ((action === 'decline' || (action === 'cancel' && side === 'seller')) && !reason) throw new BadRequestException('Tell the client why, in a few words.');
    if (action === 'report_no_show' && !reason) throw new BadRequestException('Tell Matlao what happened.');
    const moved = await this.db.transaction(async (client) => {
      // Confirming makes the database lock the payout row (migration 0127). Lock it before the
      // booking, as a payment and an account deletion do, so none of them has to be stopped.
      if (status === 'confirmed') await client.query('SELECT 1 FROM booking_payouts WHERE account_id=$1 FOR UPDATE', [row.seller_account_id]);
      const done = await client.query<BookingRow>(
        `UPDATE bookings SET status=$3,cancel_reason=CASE WHEN $4::text <> '' AND $3 IN ('declined','cancelled_by_seller','cancelled_by_client') THEN $4 ELSE cancel_reason END,
           dispute_note=CASE WHEN $3='disputed' THEN $4 ELSE dispute_note END,
           refund_status=CASE WHEN $3 IN ('declined','cancelled_by_seller') AND paid_at IS NOT NULL THEN 'due' ELSE refund_status END,
           refund_share_waived=refund_share_waived AND $3 <> 'confirmed',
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
        completed: ['Booking completed', `${name} is marked as done. If the seller did not show, report it in Bookings within ${settings.noShowReportHours} hours.`],
        client_no_show: ['Marked as not shown', `The seller marked ${name} as missed. The booking fee is not refunded. If the seller did not show, report it in Bookings within ${settings.noShowReportHours} hours.`],
        disputed: ['Booking reported', `The client says the seller did not show for ${name}. Matlao staff will check and may refund the fee.`],
      };
      if (message[status]) await notify(client, other, `booking:${status}:${id}`, message[status][0], message[status][1]);
      // Without the member's own words: they are on the booking, and audit records cannot be erased (M-177).
      await audit(client, account.identityId, account.accountId, `booking.${action}`, id, { side });
      return updated;
    }).catch((error: unknown) => {
      if (isTimeTaken(error)) throw new ConflictException('You already confirmed another booking at that time. Decline this one and the client gets the whole fee back.');
      throw error;
    });
    if (moved.refund_status === 'due') await this.refund(moved.id);
    const fresh = await this.row(id);
    return side === 'seller' ? this.sellerView_(fresh, settings) : this.clientView(fresh, settings);
  }

  /**
   * Returns the whole booking fee to the client (seller declined, cancelled or did not show).
   * Exactly one caller asks Paystack (EA-052): the booking is claimed (due → requesting) before
   * Paystack is called, so a person's step and the worker can never both send a refund. A
   * claim whose answer is lost is released to due only after Paystack's own list shows no
   * refund for the transaction, so a retry never refunds twice. Only the claim holder, or the
   * worker once the claim is stale, moves a booking out of requesting, and every such step
   * names the exact claim (refundOpen), so a released or re-taken claim is never moved by
   * someone else.
   */
  private async refund(id: string): Promise<string> {
    const claimed = await this.db.transaction(async (client) => {
      const done = await client.query<BookingRow>(
        "UPDATE bookings SET refund_status='requesting',refund_claimed_at=date_trunc('milliseconds',now()),updated_at=now() WHERE id=$1 AND refund_status='due' AND paid_at IS NOT NULL RETURNING *", [id]);
      // The booking did not happen: Matlao's fee on it is not owed, earlier debt this payment paid off is
      // owed again, and so is the seller's share when it was their doing (the client gets the whole payment
      // back). In the claim's own transaction, so a refund is never under way without it.
      if (done.rows[0]) await this.reverseOwed(client, done.rows[0]);
      return done.rows[0] ?? null;
    });
    if (!claimed) return (await this.row(id)).refund_status;
    const claim = claimOf(claimed);
    if (claimed.simulated) {
      await this.db.query(`UPDATE bookings SET refund_status='simulated',refunded_at=now(),refund_claimed_at=NULL,refund_note='Simulated refund (staging, no money moved).',updated_at=now()
        WHERE id=$1 AND ${refundOpen([], 2)}`, [id, claim]);
      return 'simulated';
    }
    const paystack = this.paystack();
    if (!paystack || !claimed.paystack_reference) return this.releaseRefund(claimed);
    try {
      // An earlier request may have reached Paystack even though its answer did not reach Matlao.
      // A failed earlier refund (staff chose to retry) does not count: a new one is asked for.
      const earlier = await this.paystackRefund(paystack, claimed);
      if (earlier && earlier.status.toLowerCase() !== 'failed') return this.applyRefund(claimed, earlier);
    } catch (error) {
      if (error instanceof PaystackUnavailable) return this.releaseRefund(claimed);
      throw error;
    }
    try {
      const done = await paystack.refund({ reference: claimed.paystack_reference, merchantNote: `Matlao booking ${id}: ${claimed.status}`, customerNote: claimed.payment_status === TIME_TAKEN ? 'Booking fee refunded because the time was taken before the payment arrived.' : 'Booking fee refunded because the seller could not keep the booking.' });
      await this.db.transaction(async (client) => {
        const moved = await client.query(`UPDATE bookings SET refund_status='requested',refund_requested_at=now(),refund_claimed_at=NULL,refund_reference=coalesce($3,refund_reference),refund_note=$2,updated_at=now()
          WHERE id=$1 AND ${refundOpen([], 4)} RETURNING id`, [id, `Paystack refund ${done.status}.`, done.id === null ? null : String(done.id), claim]);
        if (moved.rows.length) await audit(client, null, claimed.client_account_id, 'booking.refund_requested', id, { paystackRefund: done.id, status: done.status });
      });
      return 'requested';
    } catch (error) {
      if (error instanceof PaystackRefused) {
        await this.refundFailed(claimed, error.message.slice(0, 300));
        return 'failed';
      }
      // No answer: Paystack may or may not have the request. The next attempt asks Paystack first.
      return this.releaseRefund(claimed);
    }
  }

  /** Gives this exact refund claim back (due) so the worker tries again. A newer claim is left alone. */
  private async releaseRefund(row: BookingRow): Promise<string> {
    await this.db.query(`UPDATE bookings SET refund_status='due',refund_claimed_at=NULL,updated_at=now() WHERE id=$1 AND ${refundOpen([], 2)}`, [row.id, claimOf(row)]);
    return 'due';
  }

  /** The newest refund Paystack holds for the booking's transaction, or null. Throws PaystackUnavailable. */
  private async paystackRefund(paystack: PaystackClient, row: BookingRow): Promise<PaystackRefund | null> {
    let transactionId = row.paystack_id === null ? null : Number(row.paystack_id);
    if (!transactionId && row.paystack_reference) transactionId = (await paystack.verify(row.paystack_reference))?.id ?? null;
    if (!transactionId || !Number.isSafeInteger(transactionId)) return null;
    return (await paystack.refunds(transactionId))[0] ?? null;
  }

  /**
   * Records what Paystack says about a booking's refund: processed, failed or still on its way.
   * `row` is the booking as the caller read it: a requesting booking moves only while it still
   * holds that same claim.
   */
  private async applyRefund(row: BookingRow, refund: PaystackRefund): Promise<string> {
    const status = refund.status.toLowerCase();
    const ref = String(refund.id);
    const claim = claimOf(row);
    if (status === 'processed') {
      const at = refund.refundedAt && Number.isFinite(Date.parse(refund.refundedAt)) ? new Date(refund.refundedAt).toISOString() : new Date(this.now()).toISOString();
      const done = await this.db.transaction(async (client) => {
        const moved = await client.query<BookingRow>(`UPDATE bookings SET refund_status='refunded',refunded_at=coalesce(refunded_at,$3),refund_reference=$2,refund_claimed_at=NULL,refund_checked_at=now(),
            refund_note='Paystack refunded the booking fee.',updated_at=now() WHERE id=$1 AND ${refundOpen(['requested', 'failed', 'due'], 4)} RETURNING *`, [row.id, ref, at, claim]);
        const updated = moved.rows[0];
        if (!updated) return false;
        await notify(client, updated.client_account_id, `booking:refunded:${updated.id}`, 'Booking fee refunded',
          `Your ${updated.currency} ${formatMinor(Number(updated.fee_minor))} booking fee for ${updated.offering_snapshot.name} is refunded. It can take a few working days to reach your card or Mobile Money.`);
        await audit(client, null, updated.client_account_id, 'booking.refund_processed', updated.id, { paystackRefund: refund.id });
        return true;
      });
      return done ? 'refunded' : row.refund_status;
    }
    if (status === 'failed') {
      // A failed refund on top of an earlier processed one never undoes it: only open states move.
      await this.refundFailed(row, 'Paystack could not complete the refund.', ref);
      return 'refund_failed';
    }
    // pending, processing or needs-attention: on its way. needs-attention means Paystack needs the
    // client's account details; staff finish it with Paystack's Retry Refund (listed first in Admin › Bookings).
    const note = status === 'needs-attention' ? REFUND_NEEDS_ATTENTION_NOTE : `Paystack refund ${status}.`;
    await this.db.query(`UPDATE bookings SET refund_status='requested',refund_requested_at=coalesce(refund_requested_at,now()),refund_reference=$2,refund_claimed_at=NULL,refund_checked_at=now(),refund_note=$3,updated_at=now()
      WHERE id=$1 AND ${refundOpen(['requested', 'due'], 4)}`, [row.id, ref, note, claim]);
    return 'refund_pending';
  }

  private async refundFailed(row: BookingRow, note: string, reference: string | null = null) {
    await this.db.transaction(async (client) => {
      const moved = await client.query<BookingRow>(`UPDATE bookings SET refund_status='failed',refund_note=$2,refund_reference=coalesce($3,refund_reference),refund_claimed_at=NULL,refund_checked_at=now(),updated_at=now()
        WHERE id=$1 AND ${refundOpen(['requested'], 4)} RETURNING *`, [row.id, note, reference, claimOf(row)]);
      const updated = moved.rows[0];
      if (!updated) return;
      await notify(client, updated.client_account_id, `booking:refund_failed:${updated.id}:${reference ?? 'request'}`, 'Refund delayed',
        `Your booking fee refund for ${updated.offering_snapshot.name} did not go through yet. Matlao staff are on it and will try again; you do not need to do anything.`);
      await audit(client, null, updated.client_account_id, 'booking.refund_failed', updated.id, { note, paystackRefund: reference });
    });
  }

  /** True while `row`'s refund claim is still the booking's claim and younger than REFUND_CLAIM_STALE_MS (database time). */
  private async freshClaim(row: BookingRow): Promise<boolean> {
    const found = await this.db.query(`SELECT 1 FROM bookings WHERE id=$1 AND ${refundOpen([], 2)} AND refund_claimed_at >= now() - make_interval(secs => $3)`,
      [row.id, claimOf(row), REFUND_CLAIM_STALE_MS / 1000]);
    return found.rows.length > 0;
  }

  /**
   * Asks Paystack how a booking's refund is going and records it. 'unavailable' when Paystack does not answer.
   * Used by the webhook, staff's "Check refund with Paystack" and the worker. A fresh claim
   * (someone is asking Paystack right now) is left to its holder: only a refund Paystack made
   * after the claim, and not failed, is recorded. A stale claim is recovered here.
   */
  private async reconcileRefund(row: BookingRow): Promise<string> {
    if (!['requesting', 'requested'].includes(row.refund_status) || row.simulated) return row.refund_status;
    const paystack = this.paystack();
    if (!paystack || !row.paystack_reference) return 'not_connected';
    let found: PaystackRefund | null;
    try { found = await this.paystackRefund(paystack, row); } catch (error) {
      if (error instanceof PaystackUnavailable) return 'unavailable';
      throw error;
    }
    const claimedAt = row.refund_status === 'requesting' ? Date.parse(claimOf(row) ?? '') : NaN;
    const createdAt = found?.createdAt ? Date.parse(found.createdAt) : NaN;
    const afterClaim = Number.isFinite(claimedAt) && Number.isFinite(createdAt) && createdAt > claimedAt;
    if (row.refund_status === 'requesting' && await this.freshClaim(row)) {
      if (found && found.status.toLowerCase() !== 'failed' && afterClaim) return this.applyRefund(row, found);
      return 'refund_pending';
    }
    await this.db.query('UPDATE bookings SET refund_checked_at=now() WHERE id=$1', [row.id]);
    if (row.refund_status === 'requesting') {
      // Stale claim. A failed refund from before the claim (staff then retried) is not this claim's
      // answer: the claim's request never reached Paystack, so it goes back to due.
      const before = found && found.status.toLowerCase() === 'failed' && Number.isFinite(createdAt) && createdAt <= claimedAt;
      if (found && !before) return this.applyRefund(row, found);
      return this.releaseRefund(row);
    }
    if (found) return this.applyRefund(row, found);
    // Nothing at Paystack: a refund Paystack accepted but no longer lists stays for staff to check.
    return 'refund_pending';
  }

  /** The shared Paystack webhook hands over refund events (refund.processed, refund.failed and the rest) by transaction reference. */
  private async webhookRefund(reference: string): Promise<string | null> {
    if (!reference.startsWith('mtl-book-')) return null;
    const row = (await this.db.query<BookingRow>('SELECT * FROM bookings WHERE paystack_reference=$1', [reference])).rows[0];
    if (!row) return null;
    if (row.refund_status === 'refunded') return 'already_handled';
    if (!['requesting', 'requested', 'failed'].includes(row.refund_status)) return 'ignored';
    // The signed body says what happened; Paystack's own refund list decides it.
    const outcome = await this.reconcileRefund(row.refund_status === 'failed' ? { ...row, refund_status: 'requested' } : row);
    return outcome === 'unavailable' ? 'unavailable' : outcome === 'refunded' || outcome === 'refund_failed' || outcome === 'refund_pending' ? outcome : 'ignored';
  }

  /**
   * Worker, every few minutes: closes unpaid bookings (checking Paystack first, so a late
   * payment is never lost), cancels and refunds bookings the seller never answered, and
   * retries refunds Paystack did not take.
   */
  async tick() {
    const { settings } = await loadBookingSettings(this.db);
    const now = new Date(this.now()).toISOString();
    // Only what can be checked is closed (M-211). While payments are switched off, or a live booking
    // meets test keys, Paystack cannot say whether a payment was made: those rows wait, and are left
    // out here so that they never hold up the others. A waiting row holds no time (heldTimes).
    // A test booking on live keys is closed: no real money can be in it.
    const checkable = this.paystack()?.mode ?? null;
    const unpaid = await this.db.query<BookingRow>(
      "SELECT * FROM bookings WHERE status='awaiting_payment' AND payment_expires_at < $1 AND (paystack_reference IS NULL OR paystack_mode=$2 OR (paystack_mode='test' AND $2='live')) ORDER BY payment_expires_at LIMIT 100", [now, checkable]);
    for (const row of unpaid.rows) {
      let outcome = 'none';
      if (row.paystack_reference) { try { outcome = await this.reconcile(row); } catch { outcome = 'unavailable'; } }
      if (outcome === 'paid' || outcome === 'time_taken' || outcome === 'needs_review' || outcome === 'unavailable') continue;
      // Asked early, closed only when the few minutes for a late report are over (heldTimes).
      if (new Date(row.payment_expires_at).getTime() > this.now() - HOLD_GRACE_MINUTES * 60_000) continue;
      // Paystack pages stay payable for a while; a late payment still arrives by webhook and is recorded.
      await this.db.query("UPDATE bookings SET status='expired',updated_at=now() WHERE id=$1 AND status='awaiting_payment' AND paid_at IS NULL", [row.id]);
    }
    // Bookings the seller never answered. A seller who suggested another time gets one more answer time
    // (M-200, confirmBy). Their time counts from when Matlao learned of the payment (M-211). The rows are locked first, so a suggestion being saved at that moment counts.
    const unanswered = await this.db.transaction(async (client) => {
      const answerBy = new Date(this.now() - settings.sellerAnswerHours * 3_600_000).toISOString();
      const late = await client.query<{ id: string }>("SELECT id FROM bookings WHERE status='requested' AND (coalesce(payment_recorded_at,paid_at) < $1 OR starts_at < $2) ORDER BY id FOR UPDATE SKIP LOCKED", [answerBy, now]);
      if (!late.rows.length) return late.rows;
      const declined = await client.query<{ id: string; client_account_id: string; offering_snapshot: BookingRow['offering_snapshot'] }>(
        `UPDATE bookings SET status='declined',refund_status='due',cancel_reason='The seller did not answer in time.',version=version+1,updated_at=now()
         WHERE id = ANY($1::uuid[]) AND (starts_at < $2 OR coalesce(payment_recorded_at,paid_at) < $3
           OR NOT EXISTS (SELECT 1 FROM booking_moves m WHERE m.booking_id=bookings.id AND m.asked_by='seller')) RETURNING id,client_account_id,offering_snapshot`,
        [late.rows.map((row) => row.id), now, new Date(this.now() - (settings.sellerAnswerHours + settings.moveAnswerHours) * 3_600_000).toISOString()]);
      for (const row of declined.rows) {
        await notify(client, row.client_account_id, `booking:declined:${row.id}`, 'Booking not confirmed', `The seller did not confirm ${row.offering_snapshot.name} in time. Your booking fee will be refunded.`);
      }
      return declined.rows;
    });
    const movesLapsed = await this.moves.lapse(settings);
    const reminders = await this.remind(settings);
    const owedPayments = await this.db.query<DebtPaymentRow>("SELECT * FROM booking_debt_payments WHERE status='pending' AND expires_at < $1 AND (simulated OR paystack_mode=$2 OR (paystack_mode='test' AND $2='live')) ORDER BY expires_at LIMIT 50", [now, checkable]);
    for (const row of owedPayments.rows) {
      let outcome = 'none';
      if (!row.simulated) { try { outcome = await this.reconcileOwed(row); } catch { outcome = 'unavailable'; } }
      if (outcome === 'paid' || outcome === 'needs_review' || outcome === 'unavailable') continue;
      await this.db.query("UPDATE booking_debt_payments SET status='expired' WHERE id=$1 AND status='pending'", [row.id]);
    }
    const due = await this.db.query<{ id: string }>("SELECT id FROM bookings WHERE refund_status='due' ORDER BY updated_at LIMIT 50");
    for (const row of due.rows) await this.refund(row.id).catch(() => undefined);
    // Safety net (EA-051): a claim whose answer never came back, and a refund Paystack accepted
    // but has not finished after some hours (a missed webhook), are checked with Paystack.
    // Database time on both sides: the claim and request times are written with now().
    const stuck = await this.db.query<BookingRow>(
      `SELECT * FROM bookings WHERE NOT simulated AND (
         (refund_status='requesting' AND refund_claimed_at < now() - make_interval(secs => $1))
         OR (refund_status='requested' AND coalesce(refund_requested_at,updated_at) < now() - make_interval(secs => $2)
             AND (refund_checked_at IS NULL OR refund_checked_at < now() - make_interval(secs => $3))))
       ORDER BY updated_at LIMIT 20`,
      [REFUND_CLAIM_STALE_MS / 1000, REFUND_CHECK_AFTER_HOURS * 3600, REFUND_CHECK_EVERY_MS / 1000]);
    for (const row of stuck.rows) await this.reconcileRefund(row).catch(() => undefined);
    return { expired: unpaid.rows.length, unanswered: unanswered.length, movesLapsed, reminders, refunds: due.rows.length, refundsChecked: stuck.rows.length };
  }

  /**
   * Reminds both sides of a confirmed booking, first some days and then some hours before it
   * (M-179). The notice names the day and time on the seller's clock, so one sent late is still
   * true. A booking made or confirmed inside a reminder's window skips that reminder: the
   * confirmation has just said the same. A booking that moved is reminded of its new time: the
   * event key counts the moves. Each notice is written once, however many workers look.
   */
  private async remind(settings: BookingSettings): Promise<number> {
    const now = this.now();
    const at = (hours: number) => new Date(now + hours * 3_600_000).toISOString();
    const steps = [
      { name: 'last', from: 0, to: settings.lastReminderHours },
      { name: 'first', from: settings.lastReminderHours, to: settings.firstReminderHours },
    ];
    let sent = 0;
    for (const step of steps) {
      if (step.to === 0) continue;
      const due = await this.db.query<BookingRow & { seller_name: string; client_name: string; time_zone: string | null; notice_id: string }>(
        `SELECT b.*,s.display_name AS seller_name,c.display_name AS client_name,h.time_zone,m.notice_id
         FROM bookings b JOIN accounts s ON s.id=b.seller_account_id JOIN accounts c ON c.id=b.client_account_id
         LEFT JOIN booking_schedules h ON h.account_id=b.seller_account_id
         CROSS JOIN LATERAL (SELECT b.id::text || CASE WHEN count(*) > 0 THEN ':' || count(*)::text ELSE '' END AS notice_id FROM booking_moves v WHERE v.booking_id=b.id AND v.status='accepted') m
         WHERE b.status='confirmed' AND b.starts_at > $1 AND b.starts_at <= $2
           AND b.updated_at <= b.starts_at - make_interval(hours => $3)
           AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.event_key='booking:reminder-' || $4 || ':' || m.notice_id)
         ORDER BY b.starts_at LIMIT 200`, [at(step.from), at(step.to), step.to, step.name]);
      for (const row of due.rows) {
        const when = whenText(new Date(row.starts_at).getTime(), row.time_zone ?? DEFAULT_TIME_ZONE);
        const service = row.offering_snapshot.name;
        const place = row.mode === 'home' ? 'home service' : 'salon visit';
        await this.db.transaction(async (client) => {
          await notify(client, row.seller_account_id, `booking:reminder-seller-${step.name}:${row.notice_id}`, 'Coming up', `${service} for ${row.client_name}, ${when} (${place}).`);
          await notify(client, row.client_account_id, `booking:reminder-${step.name}:${row.notice_id}`, 'Coming up', `${service} with ${row.seller_name}, ${when} (${place}).`);
        });
        sent += 1;
      }
    }
    return sent;
  }

  // ---------- Staff ----------

  async adminView(account: ActingAccount) {
    await requireDuty(this.db, account.identityId, 'bookings.view');
    const { settings, updated } = await loadBookingSettings(this.db);
    const rows = await this.db.query<BookingRow & { client_name: string; seller_name: string; needs_staff: boolean }>(
      `SELECT b.*,${needsStaff(1)} AS needs_staff,c.display_name AS client_name,s.display_name AS seller_name FROM bookings b
       JOIN accounts c ON c.id=b.client_account_id JOIN accounts s ON s.id=b.seller_account_id
       WHERE b.paid_at IS NOT NULL OR b.status='needs_review'
       ORDER BY (b.refund_status='requested' AND b.refund_note=$1) DESC,
         needs_staff DESC, (b.refund_status='requesting') DESC, b.updated_at DESC LIMIT 200`, [REFUND_NEEDS_ATTENTION_NOTE]);
    const totals = await this.db.query<{ currency: string; simulated: boolean; bookings: string; fees: string; matlao: string; refunded: string; charged: string; free: string }>(
      `SELECT currency,simulated,count(*)::text AS bookings,coalesce(sum(fee_minor),0)::text AS fees,
         coalesce(sum(matlao_fee_minor) FILTER (WHERE status <> ALL($1::text[])),0)::text AS matlao,
         coalesce(sum(fee_minor) FILTER (WHERE refund_status IN ('requesting','requested','refunded','simulated')),0)::text AS refunded,
         count(*) FILTER (WHERE fee_reason='charged')::text AS charged,
         count(*) FILTER (WHERE fee_reason IN ('intro_free','monthly_free'))::text AS free
       FROM bookings WHERE paid_at IS NOT NULL GROUP BY currency,simulated`, [[...REFUNDED]]);
    const moves = await this.moves.views(rows.rows, '', settings);
    const sellers = await this.db.query<{ n: string }>('SELECT count(*)::text AS n FROM booking_payouts');
    const owing = await this.db.query<{ seller_account_id: string; display_name: string; owed: string; since: Date | string }>(
      `SELECT l.seller_account_id,a.display_name,sum(l.amount_minor)::text AS owed,min(l.created_at) AS since FROM booking_seller_ledger l JOIN accounts a ON a.id=l.seller_account_id
       GROUP BY l.seller_account_id,a.display_name HAVING sum(l.amount_minor) <> 0 ORDER BY sum(l.amount_minor) DESC LIMIT 200`);
    return {
      settings, updated, paymentsClosed: this.paymentsClosed(settings), simulated: this.simulated(), sellers: Number(sellers.rows[0]?.n ?? 0),
      owing: owing.rows.map((row) => ({ sellerAccountId: row.seller_account_id, sellerName: row.display_name, owedMinor: Number(row.owed), firstEntryAt: iso(row.since) })),
      totals: totals.rows.map((t) => ({ currency: t.currency, simulated: t.simulated, bookings: Number(t.bookings), feesMinor: Number(t.fees), matlaoFeesMinor: Number(t.matlao),
        refundedMinor: Number(t.refunded), charged: Number(t.charged), free: Number(t.free) })),
      bookings: rows.rows.map((row) => ({ ...this.baseView(row), moved: moves.get(row.id)?.moved ?? null, clientName: row.client_name, sellerName: row.seller_name, clientAccountId: row.client_account_id,
        sellerAccountId: row.seller_account_id, matlaoFeeMinor: Number(row.matlao_fee_minor), matlaoDueMinor: Number(row.matlao_due_minor), debtRecoveredMinor: Number(row.debt_recovered_minor), feeBps: row.fee_bps, feeReason: row.fee_reason, paystackReference: row.paystack_reference,
        refundNote: row.refund_note, disputeNote: row.dispute_note, staffNote: row.staff_note, needsStaff: row.needs_staff })),
    };
  }

  async updateSettings(account: ActingAccount, value: unknown) {
    await this.requireAdmin(account);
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
    await requireDuty(this.db, account.identityId, action === 'mark_refunded' ? 'bookings.mark-refunded'
      : action === 'check_payment' || action === 'retry_refund' ? 'bookings.refunds' : 'bookings.decide');
    const row = await this.row(id);
    // Asking Paystack again decides nothing; every other step does.
    if (action !== 'check_payment' && action !== 'retry_refund') {
      for (const side of [row.client_account_id, row.seller_account_id]) if (side) await refuseOwnCase(this.db, account.identityId, side);
    }
    if (action === 'check_payment') {
      if (!row.paid_at && row.paystack_reference) await this.reconcile(row).catch(() => 'unavailable');
      else if (row.refund_status === 'requested' || row.refund_status === 'requesting') await this.reconcileRefund(row).catch(() => 'unavailable');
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
        // Its own key: event keys are unique, so sharing the client's key dropped this notice (M-146).
        await notify(client, row.seller_account_id, `booking:decided-seller:${id}`, 'Report checked', refunded ? `Matlao refunded the booking fee for ${row.offering_snapshot.name} after a no-show report.` : `Matlao closed the no-show report on ${row.offering_snapshot.name}.`);
        await audit(client, account.identityId, account.accountId, `admin.booking_${action}`, id, { note: note || null });
      });
      if (status === 'seller_no_show') await this.refund(id);
    } else if (action === 'retry_refund') {
      await this.db.query("UPDATE bookings SET refund_status='due',updated_at=now() WHERE id=$1 AND refund_status='failed'", [id]);
      await audit(this.db, account.identityId, account.accountId, 'admin.booking_retry_refund', id, {});
      await this.refund(id);
    } else if (action === 'mark_refunded') {
      if (!note) throw new BadRequestException('Say how the refund was made.');
      await this.db.transaction(async (client) => {
        // A payment that did not match is settled by staff in Paystack; this closes its booking (EA-253). It
        // never became a booking of the seller's, so nothing is recorded on their balance.
        const mismatch = row.status === 'needs_review' && row.refund_status === 'none';
        const done = await client.query<BookingRow>(`UPDATE bookings SET refund_status='refunded',refunded_at=now(),refund_claimed_at=NULL,refund_note=$2,version=version+1,updated_at=now(),
            status=CASE WHEN $3 THEN 'declined' ELSE status END,cancel_reason=CASE WHEN $3 THEN 'The payment did not match the booking.' ELSE cancel_reason END
          WHERE id=$1 AND ((NOT $3 AND refund_status IN ('due','requested','failed')) OR ($3 AND status='needs_review' AND refund_status='none')) RETURNING *`, [id, note, mismatch]);
        const updated = done.rows[0];
        if (!updated) throw new ConflictException('This booking has no refund waiting.');
        await notify(client, updated.client_account_id, `booking:refunded:${id}`, 'Booking fee refunded',
          mismatch ? `Your payment for ${updated.offering_snapshot.name} did not match the booking fee, so it is refunded and the booking is closed. It can take a few working days to reach your card or Mobile Money.`
            : `Your ${updated.currency} ${formatMinor(Number(updated.fee_minor))} booking fee for ${updated.offering_snapshot.name} is refunded. It can take a few working days to reach your card or Mobile Money.`);
        await audit(client, account.identityId, account.accountId, 'admin.booking_mark_refunded', id, { note });
        // Settles the seller's balance if Matlao had not tried the refund itself yet; otherwise it changes nothing.
        if (!mismatch) await this.reverseOwed(client, updated);
      });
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
