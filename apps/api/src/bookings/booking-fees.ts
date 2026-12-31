import { BadRequestException } from '@nestjs/common';
import type { BookingSettings } from './booking-settings.js';

// Pure rules for bookings (M-133). Kept apart from the service so the money rules are
// tested on their own.

export type FeeReason = 'returning' | 'seller_link' | 'intro_free' | 'monthly_free' | 'charged';

export type MatlaoFeeInput = {
  /** The client has an earlier paid booking with this seller that was not refunded. */
  returning: boolean;
  /** The client came through the seller's own booking link. */
  viaSellerLink: boolean;
  /** The seller's new-client bookings so far that used the first-N free allowance. */
  introUsed: number;
  /** The seller's new-client bookings this month that used the monthly free allowance. */
  monthlyUsed: number;
  /** The service price. Matlao's fee is always worked out from it, never from the booking fee. */
  basisMinor: number;
};

/**
 * Matlao's new-client fee for one booking (owner, 21 Dec 2026): returning clients and
 * clients from the seller's own link are never charged; a new client is free while the
 * seller's first-N allowance lasts, then while this month's allowance lasts; after that
 * 10% of the service price up to GHS 1,000 and 7% above (M-228), at least the minimum, at most the
 * cap when one is set. The seller owes the whole amount; splitCharge decides how much of it
 * the booking payment covers.
 */
export function matlaoFee(input: MatlaoFeeInput, settings: BookingSettings): { reason: FeeReason; newClient: boolean; dueMinor: number } {
  if (input.returning) return { reason: 'returning', newClient: false, dueMinor: 0 };
  if (input.viaSellerLink) return { reason: 'seller_link', newClient: true, dueMinor: 0 };
  if (input.introUsed < settings.introFreeNewClients) return { reason: 'intro_free', newClient: true, dueMinor: 0 };
  if (input.monthlyUsed < settings.monthlyFreeNewClients) return { reason: 'monthly_free', newClient: true, dueMinor: 0 };
  return { reason: 'charged', newClient: true, dueMinor: newClientFeeFor(input.basisMinor, settings) };
}

/** Matlao's full new-client fee on a service price: the tiers, then the minimum and any cap. */
export function newClientFeeFor(priceMinor: number, settings: BookingSettings): number {
  const floored = Math.max(settings.newClientMinimumMinor, tieredFee(priceMinor, settings));
  return settings.newClientMaximumMinor > 0 ? Math.min(settings.newClientMaximumMinor, floored) : floored;
}

/**
 * Matlao's new-client fee before the minimum and cap (owner, 21 and 31 Dec 2026): 10% of the price
 * up to the threshold (GHS 1,000, where the fee reaches GHS 100), then 7% on the part above it.
 */
export function tieredFee(basisMinor: number, settings: Pick<BookingSettings, 'newClientRateBps' | 'newClientTierThresholdMinor' | 'newClientUpperRateBps'>): number {
  const lower = Math.min(basisMinor, settings.newClientTierThresholdMinor);
  const upper = Math.max(0, basisMinor - settings.newClientTierThresholdMinor);
  return Math.round((lower * settings.newClientRateBps + upper * settings.newClientUpperRateBps) / 10_000);
}

/** The booking fee for a service: the seller's percentage of the price, at least the minimum, at most any cap, never more than the price. */
export function bookingFeeFor(priceMinor: number, bps: number, settings: Pick<BookingSettings, 'minimumFeeMinor' | 'maximumFeeMinor'>): number {
  let fee = Math.max(settings.minimumFeeMinor, Math.round(priceMinor * bps / 10_000));
  if (settings.maximumFeeMinor > 0) fee = Math.min(settings.maximumFeeMinor, fee);
  return Math.max(1, Math.min(priceMinor, fee));
}

/**
 * What Matlao takes from one booking payment through the Paystack split: this booking's own
 * fee first, then earlier debt, never more than the payment leaves (when the seller bears
 * Paystack's charge, room for it stays with the seller). The rest of this booking's fee is a
 * shortfall the seller owes.
 */
export function splitCharge(input: { feeMinor: number; dueMinor: number; debtMinor: number; sellerBearsPaystack: boolean }, settings: Pick<BookingSettings, 'paystackChargeRoomBps'>) {
  const room = input.sellerBearsPaystack ? Math.ceil(input.feeMinor * settings.paystackChargeRoomBps / 10_000) : 0;
  const available = Math.max(0, input.feeMinor - room);
  const coveredMinor = Math.min(input.dueMinor, available);
  const recoveredMinor = Math.min(Math.max(0, input.debtMinor), available - coveredMinor);
  return { chargeMinor: coveredMinor + recoveredMinor, coveredMinor, recoveredMinor, shortfallMinor: input.dueMinor - coveredMinor };
}

/** What the seller is paid from a booking fee: all of it except what Matlao takes in the split. */
export function sellerShareMinor(row: { fee_minor: string | number; matlao_fee_minor: string | number }): number {
  return Math.max(0, Number(row.fee_minor) - Number(row.matlao_fee_minor));
}

/**
 * The seller's balance with Matlao from their ledger, oldest first: what they owe now and
 * since when (the moment the balance last went above zero). Credit shows as a negative balance.
 */
export function owedSummary(entries: { amountMinor: number; at: number }[]): { owedMinor: number; owedSince: number | null } {
  let balance = 0; let since: number | null = null;
  for (const entry of entries) {
    const before = balance;
    balance += entry.amountMinor;
    if (before <= 0 && balance > 0) since = entry.at;
    if (balance <= 0) since = null;
  }
  return { owedMinor: balance, owedSince: since };
}

/** Parses "20", "12.5" or 20 (percent) into basis points; null for empty. */
export function parsePercent(value: unknown, label: string): number | null {
  if (value === null || value === undefined || value === '') return null;
  const text = typeof value === 'number' ? (Number.isFinite(value) ? String(value) : '') : typeof value === 'string' ? value.trim().replace(/%$/, '').trim() : '';
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) throw new BadRequestException(`${label} must be a percentage such as 20 or 12.5.`);
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

/** 1250 → "12.5%". */
export const formatPercent = (bps: number) => `${(bps / 100).toFixed(2).replace(/\.?0+$/, '')}%`;

/**
 * A service's booking fees as percentages of its price (owner, 21 Dec 2026). A set
 * percentage means that kind of visit is offered; home service must cost more than the
 * salon visit when both are offered.
 */
export function parseFees(value: unknown, settings: BookingSettings): { salonFeeBps: number | null; homeFeeBps: number | null; enabled: boolean } {
  const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const salon = parsePercent(body.salonPercent, 'The salon booking fee');
  const home = parsePercent(body.homePercent, 'The home-service booking fee');
  const enabled = body.enabled === undefined ? true : body.enabled === true;
  if (salon === null && home === null) throw new BadRequestException('Set a booking fee for a salon visit, home service or both.');
  for (const fee of [salon, home]) {
    if (fee !== null && (fee < settings.minimumFeeBps || fee > settings.maximumFeeBps)) throw new BadRequestException(`A booking fee must be from ${formatPercent(settings.minimumFeeBps)} to ${formatPercent(settings.maximumFeeBps)} of the price.`);
  }
  if (settings.homeMustExceedSalon && salon !== null && home !== null && home <= salon) {
    throw new BadRequestException('The home-service booking fee must be higher than the salon booking fee.');
  }
  return { salonFeeBps: salon, homeFeeBps: home, enabled };
}

/** Parses "20", "20.5" or 20 (major units) into minor units; null for empty. */
export function parseMoney(value: unknown, label: string): number | null {
  if (value === null || value === undefined || value === '') return null;
  const text = typeof value === 'number' ? (Number.isFinite(value) ? String(value) : '') : typeof value === 'string' ? value.trim() : '';
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) throw new BadRequestException(`${label} must be an amount such as 20 or 20.50.`);
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

export const formatMinor = (minor: number) => (minor / 100).toFixed(2);

/** The first moment of the calendar month (UTC, which is Accra time) holding `at`. */
export function monthStart(at: number): Date {
  const d = new Date(at);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

/** Booking statuses where the client gets the fee back. */
export const REFUNDED_STATUSES = ['declined', 'cancelled_by_seller', 'seller_no_show'] as const;
/** Paid bookings that count towards allowances and "returning client". */
export const COUNTED_STATUSES = ['requested', 'confirmed', 'completed', 'cancelled_by_client', 'client_no_show', 'disputed', 'needs_review'] as const;
