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

/**
 * Every half hour from opening at which a booking of this length may start, between two moments.
 * Empty for a seller without opening hours: "free at 03:00" would be true of the rules and wrong of the person.
 */
export function openStarts(from: number, until: number, lengthMs: number, schedule: Schedule, holidays: Holiday[]): number[] {
  if (!schedule.days) return [];
  const found: number[] = [];
  const first = Date.parse(`${localTime(from, schedule.timeZone).day}T00:00:00Z`);
  for (let at = first; at <= until + DAY_MS; at += DAY_MS) {
    const hours = schedule.days[new Date(at).getUTCDay()];
    if (!hours) continue;
    const day = new Date(at).toISOString().slice(0, 10);
    for (let minute = hours.opens; minute < hours.closes; minute += STEP_MINUTES) {
      const start = instantOf(day, minute, schedule.timeZone);
      if (start >= from && start <= until && !closedReason(start, start + lengthMs, schedule, holidays)) found.push(start);
    }
  }
  return found;
}

/** A few of those starts that still have a place: at most two a day, some hours apart. */
export function pickFreeTimes(starts: number[], timeZone: string, hasPlace: (startsAt: number) => boolean): number[] {
  const picked: number[] = [];
  let day = ''; let onDay = 0;
  for (const start of starts) {
    if (picked.length >= FREE_TIMES) break;
    const today = localTime(start, timeZone).day;
    if (today !== day) { day = today; onDay = 0; }
    if (onDay >= PER_DAY || (onDay && start - picked[picked.length - 1] < APART_MS) || !hasPlace(start)) continue;
    picked.push(start); onDay++;
  }
  return picked;
}
