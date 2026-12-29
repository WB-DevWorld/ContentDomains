import type { Capacity, Held } from './booking-capacity.js';
import { closedReason, instantOf, localTime, type Holiday, type Schedule } from './booking-schedule.js';

// The next free times a stylist's page shows beside each price (M-202). A page offers a few
// good ones, not a calendar: the booking page takes any other time and checks it again.

/** How far ahead the page looks. */
export const FREE_DAYS = 14;
export const FREE_TIMES = 4;
const PER_DAY = 2;
/** Two times on one day are at least this far apart, so they are a real choice. */
const APART_MS = 3 * 3_600_000;
const STEP_MINUTES = 30;
const DAY_MS = 86_400_000;
/** The client still has to read, sign in and pay: a time that closes within these minutes is not offered. */
export const TIME_TO_BOOK_MS = 20 * 60_000;

/** One half hour the seller may start at: the moment, and where it lies in their day. */
export type Slot = { at: number; day: string; minute: number; closes: number };

/**
 * Every half hour from opening between two moments, on days the seller works. Worked out once for a page:
 * the clock of a time zone is slow to ask, and a salon may offer a hundred services.
 * Empty for a seller without opening hours: "free at 03:00" would be true of the rules and wrong of the person.
 */
export function workingSlots(from: number, until: number, schedule: Schedule, holidays: Holiday[]): Slot[] {
  if (!schedule.days) return [];
  const slots: Slot[] = [];
  const first = Date.parse(`${localTime(from, schedule.timeZone).day}T00:00:00Z`);
  for (let midnight = first; midnight <= until + DAY_MS; midnight += DAY_MS) {
    const hours = schedule.days[new Date(midnight).getUTCDay()];
    const day = new Date(midnight).toISOString().slice(0, 10);
    if (!hours || schedule.daysOff.some((off) => off.from <= day && off.to >= day) || (schedule.closedOnHolidays && holidays.some((holiday) => holiday.date === day))) continue;
    for (let minute = hours.opens; minute < hours.closes; minute += STEP_MINUTES) {
      if (hours.breakFrom !== undefined && hours.breakTo !== undefined && minute >= hours.breakFrom && minute < hours.breakTo) continue;
      const at = instantOf(day, minute, schedule.timeZone);
      // When clocks go forward an hour of that day does not exist.
      if (at >= from && at <= until && localTime(at, schedule.timeZone).minute === minute) slots.push({ at, day, minute, closes: hours.closes });
    }
  }
  return slots;
}

/**
 * A few of those half hours at which a booking of this length can start: at most two a day, some hours apart.
 * The rule itself is `closedReason`, as when booking; it is asked last because it is the slow one.
 * What it can still refuse is an end too late or on a day off, so a later start that day would be refused too.
 */
export function pickFreeTimes(slots: Slot[], lengthMs: number, schedule: Schedule, holidays: Holiday[], hasPlace: (slot: Slot) => boolean): number[] {
  const picked: number[] = [];
  let day = ''; let onDay = 0; let shut = '';
  for (const slot of slots) {
    if (picked.length >= FREE_TIMES) break;
    if (slot.day !== day) { day = slot.day; onDay = 0; }
    if (slot.day === shut || onDay >= PER_DAY || (onDay && slot.at - picked[picked.length - 1] < APART_MS)) continue;
    if (schedule.finishByClose && slot.minute + lengthMs / 60_000 > slot.closes) continue;
    if (!hasPlace(slot)) continue;
    if (closedReason(slot.at, slot.at + lengthMs, schedule, holidays)) { shut = slot.day; continue; }
    picked.push(slot.at); onDay++;
  }
  return picked;
}

/**
 * Whether a booking fits beside the ones already held: the same answer as `placesLeft(…) > 0`, for many questions
 * about one diary. How many people are busy at each moment is added up once, however many services ask.
 */
export function diary(held: Held[]): (want: { offeringId: string; startsAt: number; endsAt: number }, capacity: Capacity) => boolean {
  // The number of busy people changes only where a booking starts or ends.
  const changes = new Map<number, number>();
  const sameService = new Map<string, Held[]>();
  for (const booking of held) {
    changes.set(booking.startsAt, (changes.get(booking.startsAt) ?? 0) + booking.people);
    changes.set(booking.endsAt, (changes.get(booking.endsAt) ?? 0) - booking.people);
    const same = sameService.get(booking.offeringId);
    if (same) same.push(booking); else sameService.set(booking.offeringId, [booking]);
  }
  const moments = [...changes.keys()].sort((a, b) => a - b);
  let people = 0;
  const busy = moments.map((at) => (people += changes.get(at)!));
  return (want, capacity) => {
    // The last change at or before the start says who is busy then.
    let low = 0; let high = moments.length;
    while (low < high) { const middle = (low + high) >> 1; if (moments[middle] <= want.startsAt) low = middle + 1; else high = middle; }
    const room = capacity.team - capacity.people;
    if ((low ? busy[low - 1] : 0) > room) return false;
    for (let i = low; i < moments.length && moments[i] < want.endsAt; i++) if (busy[i] > room) return false;
    const during = (sameService.get(want.offeringId) ?? []).filter((b) => b.startsAt < want.endsAt && b.endsAt > want.startsAt);
    return during.length < capacity.clients || [want.startsAt, ...during.map((b) => b.startsAt).filter((at) => at > want.startsAt)]
      .every((at) => during.reduce((clients, b) => clients + (b.startsAt <= at && b.endsAt > at ? 1 : 0), 0) < capacity.clients);
  };
}
