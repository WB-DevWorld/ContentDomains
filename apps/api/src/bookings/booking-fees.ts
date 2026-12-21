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
  /** The service price, or the booking fee when the service has no price. */
  basisMinor: number;
  /** What the client pays now. Matlao's share can never be more than this. */
  feeMinor: number;
};

/**
 * Matlao's new-client fee for one booking (owner, 21 Dec 2026): returning clients and
 * clients from the seller's own link are never charged; a new client is free while the
 * seller's first-N allowance lasts, then while this month's allowance lasts; after that
 * 10% of the first booking up to GHS 1,000 and 5% above, at least the minimum, at most the
 * cap when one is set, and never more than the fee the client actually pays (Matlao's share comes out of that payment).
 */
export function matlaoFee(input: MatlaoFeeInput, settings: BookingSettings): { reason: FeeReason; newClient: boolean; feeMinor: number } {
  if (input.returning) return { reason: 'returning', newClient: false, feeMinor: 0 };
  if (input.viaSellerLink) return { reason: 'seller_link', newClient: true, feeMinor: 0 };
  if (input.introUsed < settings.introFreeNewClients) return { reason: 'intro_free', newClient: true, feeMinor: 0 };
  if (input.monthlyUsed < settings.monthlyFreeNewClients) return { reason: 'monthly_free', newClient: true, feeMinor: 0 };
  const fee = Math.min(newClientFeeFor(input.basisMinor, settings), input.feeMinor);
  return { reason: 'charged', newClient: true, feeMinor: Math.max(0, fee) };
}

/** Matlao's full new-client fee on a service price: the tiers, then the minimum and any cap. */
export function newClientFeeFor(priceMinor: number, settings: BookingSettings): number {
  const floored = Math.max(settings.newClientMinimumMinor, tieredFee(priceMinor, settings));
  return settings.newClientMaximumMinor > 0 ? Math.min(settings.newClientMaximumMinor, floored) : floored;
}

/** The lowest booking fee a seller may set for a service at this price. */
export function lowestBookingFee(priceMinor: number, settings: BookingSettings): number {
  return settings.feeMustCoverMatlaoFee ? Math.max(settings.minimumFeeMinor, newClientFeeFor(priceMinor, settings)) : settings.minimumFeeMinor;
}

/**
 * Matlao's new-client fee before the minimum and cap (owner, 21 Dec 2026): 10% of the booking
 * up to the threshold (GHS 1,000, where the fee reaches GHS 100), then 5% on the part above it.
 */
export function tieredFee(basisMinor: number, settings: Pick<BookingSettings, 'newClientRateBps' | 'newClientTierThresholdMinor' | 'newClientUpperRateBps'>): number {
  const lower = Math.min(basisMinor, settings.newClientTierThresholdMinor);
  const upper = Math.max(0, basisMinor - settings.newClientTierThresholdMinor);
  return Math.round((lower * settings.newClientRateBps + upper * settings.newClientUpperRateBps) / 10_000);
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

/**
 * A seller's booking fees for one service. A set fee means that kind of visit is offered.
 * Home service must cost more than the salon visit when both are offered (owner rule).
 */
export function parseFees(value: unknown, settings: BookingSettings, priceMinor?: number): { salonFeeMinor: number | null; homeFeeMinor: number | null; enabled: boolean } {
  const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const salon = parseMoney(body.salonFee, 'The salon booking fee');
  const home = parseMoney(body.homeFee, 'The home-service booking fee');
  const enabled = body.enabled === undefined ? true : body.enabled === true;
  if (salon === null && home === null) throw new BadRequestException('Set a booking fee for a salon visit, home service or both.');
  const range = `${settings.currency} ${formatMinor(settings.minimumFeeMinor)} to ${settings.currency} ${formatMinor(settings.maximumFeeMinor)}`;
  for (const fee of [salon, home]) {
    if (fee !== null && (fee < settings.minimumFeeMinor || fee > settings.maximumFeeMinor)) throw new BadRequestException(`A booking fee must be from ${range}.`);
  }
  if (priceMinor !== undefined) {
    const lowest = lowestBookingFee(priceMinor, settings);
    if ([salon, home].some((fee) => fee !== null && fee < lowest)) {
      throw new BadRequestException(`For this service, a booking fee must be at least ${settings.currency} ${formatMinor(lowest)}, so it covers Matlao’s fee when a new client books.`);
    }
  }
  if (settings.homeMustExceedSalon && salon !== null && home !== null && home <= salon) {
    throw new BadRequestException('The home-service booking fee must be higher than the salon booking fee.');
  }
  return { salonFeeMinor: salon, homeFeeMinor: home, enabled };
}

/** The first moment of the calendar month (UTC, which is Accra time) holding `at`. */
export function monthStart(at: number): Date {
  const d = new Date(at);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

/** Booking statuses where the client gets the fee back. */
export const REFUNDED_STATUSES = ['declined', 'cancelled_by_seller', 'seller_no_show'] as const;
/** Paid bookings that count towards allowances and "returning client". */
export const COUNTED_STATUSES = ['requested', 'confirmed', 'completed', 'cancelled_by_client', 'client_no_show', 'disputed', 'needs_review'] as const;
