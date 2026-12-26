import { closedNotice, soonClosed, withoutClosed } from './delivery-closed.js';
import { arrivalWords, deliveryDay } from './delivery-day.js';
import type { ShippingOption } from './medusa.js';

// M-151: the delivery choices a connected store offers for one bag. Medusa names, describes and
// prices them; Matlao only picks the seller's own, puts them in order and words the title.

export type DeliveryKind = 'same-day' | 'next-day' | 'station' | 'delivery' | 'pickup';
export type DeliveryOption = { code: string; kind: DeliveryKind; method: 'delivery' | 'pickup'; title: string; description: string; price: number; /** Coming days without this delivery, or empty. */ notice: string;
  /** The day it arrives if paid for now, and that in words; null and empty when the shop does not say its hours and closed days. */
  day: string | null; arrives: string };

/** A choice as the browser names it: the Medusa code without the seller's own code. */
export const DELIVERY_OPTION = /^(delivery(-[a-z]{1,20}){0,4}|pickup)$/;
const ORDER: DeliveryKind[] = ['same-day', 'next-day', 'delivery', 'station', 'pickup'];

export function deliveryKind(code: string): DeliveryKind {
  if (code === 'pickup') return 'pickup';
  return code === 'delivery-same-day' ? 'same-day' : code === 'delivery-next-day' ? 'next-day' : code === 'delivery-station' ? 'station' : 'delivery';
}

/** The seller's own choices that can be sold: a code Matlao knows how to name, and a price. */
function ownChoices(options: ShippingOption[], company: string) {
  return options.filter((o) => o.code.startsWith(`${company}-`) && Number.isFinite(o.amount) && o.amount >= 0)
    .map((o) => ({ option: o, code: o.code.slice(company.length + 1) })).filter((o) => DELIVERY_OPTION.test(o.code));
}
/** Whether named choices replace the plain "delivery" one. The bag and checkout must both ask here. */
export function hasNamedDelivery(options: ShippingOption[], company: string): boolean {
  return ownChoices(options, company).some((o) => o.code.startsWith('delivery-'));
}

/**
 * The seller's choices, in the order members read them. The plain "delivery" choice is left out
 * as soon as the seller has a named one, so the old flat price is never offered beside them.
 * Same-day is left out once it can no longer arrive today, as long as next-day is offered: it would
 * cost more under a name that is not true. Without next-day it stays, with its real day, so the
 * clock never leaves a member without a way to buy.
 */
export function deliveryOptions(options: ShippingOption[], company: string, allow: { delivery: boolean; station: boolean; pickup: boolean }, pickupDesk: string, now = new Date()): DeliveryOption[] {
  const named = hasNamedDelivery(options, company);
  let tooLate = false;
  const offered = ownChoices(options, company).filter((o) => !(named && o.code === 'delivery')).map(({ option, code }): DeliveryOption => {
    const kind = deliveryKind(code);
    const closed = kind === 'same-day' || kind === 'next-day' ? soonClosed(option.closed ?? [], now) : [];
    const day = deliveryDay(kind, option.terms, option.amount === 0, now);
    // A day is named only when the shop's closed days are known too.
    const promised = option.terms?.closed ? day : null;
    if (kind === 'same-day') tooLate = day !== null && day.date !== day.today;
    return {
      code, kind, method: kind === 'pickup' ? 'pickup' : 'delivery',
      // Medusa ends a name with the seller ("… from Consolidated Businesses"), which the bag already says.
      title: kind === 'pickup' ? `Pick up at ${pickupDesk}` : option.name.replace(/,? from [^,]+$/i, '').trim() || 'Delivery',
      description: withoutClosed(option.description, closed), price: Math.round(option.amount * 100) / 100, notice: closedNotice(closed),
      day: promised?.date ?? null, arrives: arrivalWords(promised, kind),
    };
  }).filter((o) => o.kind === 'pickup' ? allow.pickup : o.kind === 'station' ? allow.station : allow.delivery)
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  return tooLate && offered.some((o) => o.kind === 'next-day') ? offered.filter((o) => o.kind !== 'same-day') : offered;
}
