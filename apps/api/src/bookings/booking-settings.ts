import { BadRequestException } from '@nestjs/common';
import type { SqlClient } from '../database.js';
import { PLAN_ORDER, type PlanName } from './booking-capacity.js';
import { parseHolidays, type Holiday } from './booking-schedule.js';

// Bookings (M-133). Every number is admin-set under commercial_settings key 'bookings'
// (owner, M-050: every number admin-configurable). Defaults are the owner's 21 Dec 2026 rules.

export type BookingSettings = {
  enabled: boolean;
  currency: string;
  /** The lowest booking fee a client pays, in pesewas, whatever the percentage gives (Paystack's
   *  charges make tiny payments pointless). maximumFeeMinor caps it; 0 = no cap. */
  minimumFeeMinor: number;
  maximumFeeMinor: number;
  /** The booking fee is a percentage of the service price (owner, 21 Dec 2026): the lowest and
   *  highest percentage a seller may choose, in basis points (500 = 5%, 10000 = the full price). */
  minimumFeeBps: number;
  maximumFeeBps: number;
  /** Each seller's first N new-client bookings carry no Matlao fee. */
  introFreeNewClients: number;
  /** After those, this many more each calendar month (Accra time = UTC). */
  monthlyFreeNewClients: number;
  /** Matlao's new-client fee, in basis points of the first booking (1000 = 10%), up to the threshold. */
  newClientRateBps: number;
  /** Booking amount where the lower rate starts (owner, 21 Dec: 10% until the fee reaches GHS 100, i.e. a GHS 1,000 booking). */
  newClientTierThresholdMinor: number;
  /** Rate on the part of the booking above the threshold (owner: 5%). */
  newClientUpperRateBps: number;
  newClientMinimumMinor: number;
  /** Most Matlao takes from one booking. 0 = no cap (owner, 21 Dec: the GHS 30 cap is gone). */
  newClientMaximumMinor: number;
  /** Home service must cost more than the salon visit when both are offered. */
  homeMustExceedSalon: boolean;
  /** Owed to Matlao (owner, 21 Dec 2026): Matlao's fee the booking fee does not cover is kept on
   *  the seller's record. New bookings pause while a seller owes more than this (pesewas)… */
  debtPauseMinor: number;
  /** …or has owed anything for longer than this many days. */
  debtPauseDays: number;
  /** A refund that is the seller's doing (declined, cancelled, no answer, no-show): the seller owes Matlao
   *  their share of the booking fee (owner, 28 Dec 2026). Off if Paystack takes it from the seller itself. */
  sellerOwesRefunds: boolean;
  /** When the seller pays Paystack's charge, Matlao leaves this share of the booking fee
   *  (basis points) to the seller so Paystack can take its charge from it. */
  paystackChargeRoomBps: number;
  /** Who pays Paystack's own charge on a booking: the seller's subaccount or Matlao. */
  paystackFeeBearer: 'subaccount' | 'account';
  /** An unpaid booking holds its slot for this long. */
  paymentWindowMinutes: number;
  /** How far ahead a client may book, and the shortest notice. */
  maxDaysAhead: number;
  minimumNoticeHours: number;
  /** A client may report a no-show up to this many hours after the booked time. */
  noShowReportHours: number;
  /** A requested booking the seller never answers is cancelled (and refunded) after this. */
  sellerAnswerHours: number;
  /** Either side may suggest another time this many times for one booking, and the other has this long to answer (M-200). 0 suggestions = off. */
  movesPerSide: number;
  moveAnswerHours: number;
  /** Both sides of a confirmed booking are reminded this many hours before it, and again closer to it (M-179). 0 = no reminder. */
  firstReminderHours: number;
  lastReminderHours: number;
  /** The client is asked for a review this many hours after the visit, and this many days after it how it lasted (M-201). 0 = not asked. */
  reviewAskHours: number;
  reviewLastedDays: number;
  /** Sellers on this plan and above may take several clients at once (owner, 25 Dec 2026: above Plus). */
  capacityFromPlan: PlanName;
  /** The most people serving clients, and clients at once, a seller may enter. */
  maximumTeam: number;
  /** Sellers on this plan and above may set opening hours and days off (owner, 25 Dec 2026: Plus and above). */
  hoursFromPlan: PlanName;
  /** Clients of sellers on this plan and above can send their booking confirmation on WhatsApp (owner, 25 Dec 2026: Max and above). */
  whatsappFromPlan: PlanName;
  /** Public holidays sellers can close on. The government moves some and announces the Eid days, so staff keep the list. */
  publicHolidays: Holiday[];
};

export const DEFAULT_BOOKING_SETTINGS: BookingSettings = {
  enabled: true,
  currency: 'GHS',
  minimumFeeMinor: 500,
  maximumFeeMinor: 0,
  minimumFeeBps: 500,
  maximumFeeBps: 10000,
  introFreeNewClients: 50,
  monthlyFreeNewClients: 5,
  newClientRateBps: 1000,
  newClientTierThresholdMinor: 100000,
  newClientUpperRateBps: 500,
  newClientMinimumMinor: 500,
  newClientMaximumMinor: 0,
  homeMustExceedSalon: true,
  debtPauseMinor: 20000,
  debtPauseDays: 30,
  sellerOwesRefunds: true,
  paystackChargeRoomBps: 300,
  paystackFeeBearer: 'subaccount',
  paymentWindowMinutes: 30,
  maxDaysAhead: 90,
  minimumNoticeHours: 2,
  noShowReportHours: 48,
  sellerAnswerHours: 24,
  movesPerSide: 3,
  moveAnswerHours: 24,
  firstReminderHours: 48,
  lastReminderHours: 2,
  reviewAskHours: 3,
  reviewLastedDays: 14,
  capacityFromPlan: 'Pro',
  maximumTeam: 50,
  hoursFromPlan: 'Plus',
  whatsappFromPlan: 'Max',
  // Ghana: 28 December 2026 as declared; 2027 from the statutory days (Interior Ministry list),
  // without the Eid days and any day the government moves, which staff add when announced.
  publicHolidays: [
    { date: '2026-12-25', name: 'Christmas Day' }, { date: '2026-12-26', name: 'Boxing Day' }, { date: '2026-12-28', name: 'Boxing Day holiday' },
    { date: '2027-01-01', name: 'New Year’s Day' }, { date: '2027-01-07', name: 'Constitution Day' }, { date: '2027-03-06', name: 'Independence Day' },
    { date: '2027-03-26', name: 'Good Friday' }, { date: '2027-03-29', name: 'Easter Monday' }, { date: '2027-05-01', name: 'Workers’ Day' },
    { date: '2027-07-01', name: 'Republic Day' }, { date: '2027-09-21', name: 'Founder’s Day' }, { date: '2027-12-03', name: 'Farmers’ Day' },
    { date: '2027-12-25', name: 'Christmas Day' }, { date: '2027-12-26', name: 'Boxing Day' },
  ],
};

function int(body: Record<string, unknown>, key: string, min: number, max: number): number {
  const value = body[key];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) throw new BadRequestException(`${key} must be a whole number from ${min} to ${max}.`);
  return value;
}
function bool(body: Record<string, unknown>, key: string): boolean {
  if (typeof body[key] !== 'boolean') throw new BadRequestException(`Say whether ${key} is on.`);
  return body[key] as boolean;
}

export function parseBookingSettings(value: unknown): BookingSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Booking settings must be an object.');
  const body = value as Record<string, unknown>;
  const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : '';
  if (!/^[A-Z]{3}$/.test(currency)) throw new BadRequestException('Currency must be a three-letter code, for example GHS.');
  const minimumFeeMinor = int(body, 'minimumFeeMinor', 100, 10_000_000);
  const maximumFeeMinor = int(body, 'maximumFeeMinor', 0, 10_000_000);
  if (maximumFeeMinor !== 0 && maximumFeeMinor < minimumFeeMinor) throw new BadRequestException('maximumFeeMinor must be 0 (no cap) or at least minimumFeeMinor.');
  const minimumFeeBps = body.minimumFeeBps === undefined ? DEFAULT_BOOKING_SETTINGS.minimumFeeBps : int(body, 'minimumFeeBps', 1, 10_000);
  const maximumFeeBps = body.maximumFeeBps === undefined ? DEFAULT_BOOKING_SETTINGS.maximumFeeBps : int(body, 'maximumFeeBps', minimumFeeBps, 10_000);
  const newClientMinimumMinor = int(body, 'newClientMinimumMinor', 0, 10_000_000);
  const newClientMaximumMinor = int(body, 'newClientMaximumMinor', 0, 10_000_000);
  if (newClientMaximumMinor !== 0 && newClientMaximumMinor < newClientMinimumMinor) throw new BadRequestException('newClientMaximumMinor must be 0 (no cap) or at least newClientMinimumMinor.');
  const bearer = body.paystackFeeBearer;
  if (bearer !== 'subaccount' && bearer !== 'account') throw new BadRequestException('paystackFeeBearer must be subaccount (the seller) or account (Matlao).');
  // Settings saved before the reminders existed keep the defaults for them.
  const firstReminderHours = body.firstReminderHours === undefined ? DEFAULT_BOOKING_SETTINGS.firstReminderHours : int(body, 'firstReminderHours', 0, 168);
  const lastReminderHours = body.lastReminderHours === undefined ? DEFAULT_BOOKING_SETTINGS.lastReminderHours : int(body, 'lastReminderHours', 0, 24);
  if (firstReminderHours !== 0 && firstReminderHours <= lastReminderHours) throw new BadRequestException('The first reminder must come earlier than the last one, or be 0 (off).');
  const plan = (key: 'capacityFromPlan' | 'hoursFromPlan' | 'whatsappFromPlan') => {
    const value = body[key] === undefined ? DEFAULT_BOOKING_SETTINGS[key] : body[key] as PlanName;
    if (!PLAN_ORDER.includes(value)) throw new BadRequestException(`${key} must be one of ${PLAN_ORDER.join(', ')}.`);
    return value;
  };
  return {
    enabled: bool(body, 'enabled'), currency, minimumFeeMinor, maximumFeeMinor, minimumFeeBps, maximumFeeBps,
    introFreeNewClients: int(body, 'introFreeNewClients', 0, 100_000),
    monthlyFreeNewClients: int(body, 'monthlyFreeNewClients', 0, 100_000),
    newClientRateBps: int(body, 'newClientRateBps', 0, 5000),
    // Settings saved before the tiers existed keep the defaults for them.
    newClientTierThresholdMinor: body.newClientTierThresholdMinor === undefined ? DEFAULT_BOOKING_SETTINGS.newClientTierThresholdMinor : int(body, 'newClientTierThresholdMinor', 0, 100_000_000),
    newClientUpperRateBps: body.newClientUpperRateBps === undefined ? DEFAULT_BOOKING_SETTINGS.newClientUpperRateBps : int(body, 'newClientUpperRateBps', 0, 5000),
    newClientMinimumMinor, newClientMaximumMinor,
    homeMustExceedSalon: bool(body, 'homeMustExceedSalon'),
    debtPauseMinor: body.debtPauseMinor === undefined ? DEFAULT_BOOKING_SETTINGS.debtPauseMinor : int(body, 'debtPauseMinor', 0, 100_000_000),
    debtPauseDays: body.debtPauseDays === undefined ? DEFAULT_BOOKING_SETTINGS.debtPauseDays : int(body, 'debtPauseDays', 1, 365),
    sellerOwesRefunds: body.sellerOwesRefunds === undefined ? DEFAULT_BOOKING_SETTINGS.sellerOwesRefunds : bool(body, 'sellerOwesRefunds'),
    paystackChargeRoomBps: body.paystackChargeRoomBps === undefined ? DEFAULT_BOOKING_SETTINGS.paystackChargeRoomBps : int(body, 'paystackChargeRoomBps', 0, 2000),
    paystackFeeBearer: bearer,
    paymentWindowMinutes: int(body, 'paymentWindowMinutes', 5, 24 * 60),
    maxDaysAhead: int(body, 'maxDaysAhead', 1, 365),
    minimumNoticeHours: int(body, 'minimumNoticeHours', 0, 168),
    noShowReportHours: int(body, 'noShowReportHours', 1, 24 * 14),
    sellerAnswerHours: int(body, 'sellerAnswerHours', 1, 24 * 14),
    // Settings saved before bookings could move keep the defaults for it.
    movesPerSide: body.movesPerSide === undefined ? DEFAULT_BOOKING_SETTINGS.movesPerSide : int(body, 'movesPerSide', 0, 20),
    moveAnswerHours: body.moveAnswerHours === undefined ? DEFAULT_BOOKING_SETTINGS.moveAnswerHours : int(body, 'moveAnswerHours', 1, 168),
    firstReminderHours, lastReminderHours,
    // Settings saved before the review questions existed keep the defaults for them.
    reviewAskHours: body.reviewAskHours === undefined ? DEFAULT_BOOKING_SETTINGS.reviewAskHours : int(body, 'reviewAskHours', 0, 168),
    reviewLastedDays: body.reviewLastedDays === undefined ? DEFAULT_BOOKING_SETTINGS.reviewLastedDays : int(body, 'reviewLastedDays', 0, 90),
    capacityFromPlan: plan('capacityFromPlan'),
    hoursFromPlan: plan('hoursFromPlan'),
    whatsappFromPlan: plan('whatsappFromPlan'),
    publicHolidays: body.publicHolidays === undefined ? DEFAULT_BOOKING_SETTINGS.publicHolidays : parseHolidays(body.publicHolidays),
    maximumTeam: body.maximumTeam === undefined ? DEFAULT_BOOKING_SETTINGS.maximumTeam : int(body, 'maximumTeam', 1, 500),
  };
}

export async function loadBookingSettings(client: Pick<SqlClient, 'query'>): Promise<{ settings: BookingSettings; updated: { by: string | null; at: string } | null }> {
  const found = await client.query<{ value: unknown; updated_by: string | null; updated_at: Date | string }>("SELECT value,updated_by,updated_at FROM commercial_settings WHERE key='bookings'");
  const row = found.rows[0];
  if (!row) return { settings: DEFAULT_BOOKING_SETTINGS, updated: null };
  let settings: BookingSettings;
  try { settings = parseBookingSettings({ ...DEFAULT_BOOKING_SETTINGS, ...(typeof row.value === 'string' ? JSON.parse(row.value) : row.value as object) }); }
  catch { settings = DEFAULT_BOOKING_SETTINGS; }
  return { settings, updated: { by: row.updated_by, at: new Date(row.updated_at).toISOString() } };
}
