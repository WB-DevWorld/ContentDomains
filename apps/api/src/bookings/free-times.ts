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
      const at = instantOf(day, minute, schedule.timeZone);
      if (at >= from && at <= until) slots.push({ at, day, minute, closes: hours.closes });
    }
  }
  return slots;
}

/**
 * A few of those half hours at which a booking of this length can start: at most two a day, some hours apart.
 * The rule itself is `closedReason`, as when booking; it is asked last because it is the slow one.
 */
export function pickFreeTimes(slots: Slot[], lengthMs: number, schedule: Schedule, holidays: Holiday[], hasPlace: (slot: Slot) => boolean): number[] {
  const picked: number[] = [];
  let day = ''; let onDay = 0;
  for (const slot of slots) {
    if (picked.length >= FREE_TIMES) break;
    if (slot.day !== day) { day = slot.day; onDay = 0; }
    if (onDay >= PER_DAY || (onDay && slot.at - picked[picked.length - 1] < APART_MS)) continue;
    if (schedule.finishByClose && slot.minute + lengthMs / 60_000 > slot.closes) continue;
    if (!hasPlace(slot) || closedReason(slot.at, slot.at + lengthMs, schedule, holidays)) continue;
    picked.push(slot.at); onDay++;
  }
  return picked;
}
