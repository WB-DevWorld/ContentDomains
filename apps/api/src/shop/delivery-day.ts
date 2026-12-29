import { closedDaysOrUnknown, openDays } from './delivery-closed.js';
import type { DeliveryKind } from './delivery-options.js';

// The day a delivery arrives when it is paid for now (M-151 addendum). The hours, the weekdays and
// the closed days are the shop team's and come with each choice from Medusa; Matlao keeps none of its
// own. The counting is the one ERPNext uses for the promised day (Commerce Bridge, medusa/promise.py).
// A clock never stops an order: it only changes the day shown and which choice still makes sense.

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_MS = 86_400_000;
/** More days than this without delivery in a row is a mistake in the list, so no day is named. */
const MOST_DAYS_AWAY = 30;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export type DeliveryTerms = { orderBy: string; /** The earlier hour for an order whose delivery is free. */ freeBefore: string | null; /** Whether the minute named in orderBy is still in time. Left out when the shop did not say. */ included?: boolean; countedFrom: 'payment' | 'order'; /** 0 is Sunday. */ closedWeekdays: number[]; /** Null when the shop did not say, or not readably. */ closed: string[] | null; /** Days with delivery even on a closed weekday. */ open: string[]; timezone: string };
/** `by` is the hour until which paying still gives this day; null when the hour changes nothing today. */
export type DeliveryDay = { date: string; today: string; by: string | null; /** Whether the minute `by` names is still in time. */ included: boolean; countedFrom: 'payment' | 'order' };

/** The terms in metadata.cetech_delivery, or null when the hours or weekdays are missing or unreadable. */
export function deliveryTerms(metadata: unknown): DeliveryTerms | null {
  const found = (metadata as { cetech_delivery?: Record<string, unknown> | null } | null | undefined)?.cetech_delivery;
  if (!found || typeof found !== 'object') return null;
  const { order_by: orderBy, free_before: freeBefore = null, counted_from: countedFrom, closed_weekdays: weekdays, included = null, timezone = 'Africa/Accra' } = found;
  if (typeof orderBy !== 'string' || !TIME.test(orderBy)) return null;
  if (freeBefore !== null && (typeof freeBefore !== 'string' || !TIME.test(freeBefore))) return null;
  if (included !== null && typeof included !== 'boolean') return null;
  if (countedFrom !== 'payment' && countedFrom !== 'order') return null;
  if (!Array.isArray(weekdays) || !weekdays.every((day) => WEEKDAYS.includes(day as string))) return null;
  if (typeof timezone !== 'string' || !clock(timezone, new Date())) return null;
  return { orderBy, freeBefore, ...(included === null ? {} : { included }), countedFrom, closedWeekdays: weekdays.map((day) => WEEKDAYS.indexOf(day as string)), closed: closedDaysOrUnknown(metadata), open: openDays(metadata), timezone };
}

/** Terms an order kept (as deliveryTerms gave them), read as strictly as Medusa's own, or null. */
export function storedTerms(value: unknown): DeliveryTerms | null {
  if (!value || typeof value !== 'object') return null;
  const { orderBy, freeBefore, included, countedFrom, closedWeekdays, closed, open, timezone } = value as Record<string, unknown>;
  const days = (list: unknown) => Array.isArray(list) ? list.map((date) => ({ date })) : list;
  return deliveryTerms({ cetech_delivery: { order_by: orderBy, free_before: freeBefore, included, counted_from: countedFrom, timezone: timezone ?? null,
    closed_weekdays: Array.isArray(closedWeekdays) ? closedWeekdays.map((day) => WEEKDAYS[day]) : null, closed: days(closed), open: days(open) } });
}
/** The date it is now where the shop is, YYYY-MM-DD. */
export const today = (terms: DeliveryTerms, now = new Date()): string | null => clock(terms.timezone, now)?.date ?? null;

/** The date and the time of day in the shop's own time zone; null for a zone that does not exist. */
function clock(timeZone: string, now: Date): { date: string; time: string } | null {
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(now).map((p) => [p.type, p.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}:${parts.second}` };
  } catch { return null; }
}
const plusDays = (date: string, days: number) => new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * The day this choice arrives if it is paid for now, or null when the choice promises none. Without
 * the closed days it is the earliest it could be: enough to see that today is over, never to be shown.
 */
export function deliveryDay(kind: DeliveryKind, terms: DeliveryTerms | null | undefined, free: boolean, now = new Date()): DeliveryDay | null {
  const at = terms && (kind === 'same-day' || kind === 'next-day') ? clock(terms.timezone, now) : null;
  if (!terms || !at) return null;
  /** This day, or the next one that has delivery. */
  const open = (date: string): string | null => {
    for (let days = 0; days <= MOST_DAYS_AWAY; days += 1) {
      const day = plusDays(date, days);
      if (terms.open.includes(day) || (!terms.closedWeekdays.includes(new Date(day).getUTCDay()) && !terms.closed?.includes(day))) return day;
    }
    return null;
  };
  // The shop says whether its hour is still in time; without a word same-day is "before" it and next-day "by" it.
  // Whole minutes count, as Medusa counts them: "by 5:00 pm" ends at 17:00:59.
  const hour = kind === 'same-day' && free && terms.freeBefore ? terms.freeBefore : terms.orderBy;
  const included = terms.included ?? kind === 'next-day';
  const minute = at.time.slice(0, 5);
  const inTime = included ? minute <= hour : minute < hour;
  const first = kind === 'same-day' ? 0 : 1;
  const late = open(plusDays(at.date, first + 1));
  const date = inTime ? open(plusDays(at.date, first)) : late;
  if (!date) return null;
  return { date, today: at.date, by: inTime && date !== late ? hour : null, included, countedFrom: terms.countedFrom };
}

/** "3:00 pm" */
const hourName = (time: string) => { const [h, m] = time.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
/** "today, Saturday 26 December", "tomorrow, Sunday 27 December" or "on Monday 28 December" */
export function dayWords(day: Pick<DeliveryDay, 'date' | 'today'>): string {
  const at = new Date(day.date); const weekday = WEEKDAYS[at.getUTCDay()];
  const name = `${weekday[0].toUpperCase()}${weekday.slice(1)} ${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]}`;
  return day.date === day.today ? `today, ${name}` : day.date === plusDays(day.today, 1) ? `tomorrow, ${name}` : `on ${name}`;
}
/** "Arrives tomorrow, Tuesday 29 December, if you pay by 5:00 pm." */
export function arrivalWords(day: DeliveryDay | null): string {
  if (!day) return '';
  const until = day.by ? `, if you ${day.countedFrom === 'order' ? 'order' : 'pay'} ${day.included ? 'by' : 'before'} ${hourName(day.by)}` : '';
  return `Arrives ${dayWords(day)}${until}.`;
}
