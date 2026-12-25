import { BadRequestException } from '@nestjs/common';

// When a seller takes bookings (M-170): opening hours for each weekday with an optional break,
// days off and public holidays, in the seller's own time zone. A seller without hours can be
// booked at any time outside their days off.

/** Minutes from midnight. */
export type DayHours = { opens: number; closes: number; breakFrom?: number; breakTo?: number };
export type Holiday = { date: string; name: string };
export type DayOff = { id: string; from: string; to: string; note: string };
export type Schedule = {
  timeZone: string;
  /** Seven entries, Sunday first; null = closed. null instead of the list = no hours set, any time. */
  days: (DayHours | null)[] | null;
  finishByClose: boolean;
  closedOnHolidays: boolean;
  daysOff: DayOff[];
};

export const DEFAULT_TIME_ZONE = 'Africa/Accra';
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_MS = 86_400_000;

export const isTimeZone = (value: unknown): value is string => {
  if (typeof value !== 'string' || !value || value.length > 60) return false;
  try { new Intl.DateTimeFormat('en-GB', { timeZone: value }); return true; } catch { return false; }
};
export const isDay = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`); // "2027-13-40" is no day at all, "2027-02-30" is another one
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value;
};

const formats = new Map<string, Intl.DateTimeFormat>();
/** The day, weekday and minute of an instant on the seller's clock. */
export function localTime(at: number, timeZone: string): { day: string; weekday: number; minute: number } {
  let format = formats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    formats.set(timeZone, format);
  }
  const part = Object.fromEntries(format.formatToParts(at).map((p) => [p.type, p.value]));
  const day = `${part.year}-${part.month}-${part.day}`;
  return { day, weekday: new Date(`${day}T00:00:00Z`).getUTCDay(), minute: Number(part.hour) * 60 + Number(part.minute) };
}

/** The instant of a minute of a day on the seller's clock. */
export function instantOf(day: string, minute: number, timeZone: string): number {
  const wanted = Date.parse(`${day}T00:00:00Z`) + minute * 60_000;
  let at = wanted;
  // The clock's distance from UTC is found from the clock itself; twice, for a change of clocks in between.
  for (let i = 0; i < 2; i++) {
    const local = localTime(at, timeZone);
    at += wanted - (Date.parse(`${local.day}T00:00:00Z`) + local.minute * 60_000);
  }
  return at;
}

export const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

/** Why a booking cannot be at this time, in the client's words, or null when the seller is open. */
export function closedReason(startsAt: number, endsAt: number, schedule: Schedule, holidays: Holiday[]): string | null {
  const start = localTime(startsAt, schedule.timeZone);
  // A long booking may run into the next day; that day must not be a day off either.
  const lastDay = localTime(Math.max(startsAt, endsAt - 1), schedule.timeZone).day;
  const off = schedule.daysOff.find((o) => o.from <= lastDay && o.to >= start.day);
  if (off) return off.from <= start.day ? 'The seller is off that day.' : 'The booking would run into a day the seller is off.';
  if (schedule.closedOnHolidays) {
    const holiday = holidays.find((h) => h.date >= start.day && h.date <= lastDay);
    if (holiday) return holiday.date === start.day ? `The seller is closed that day (${holiday.name}).` : `The booking would run into a day the seller is closed (${holiday.name}).`;
  }
  if (!schedule.days) return null;
  const hours = schedule.days[start.weekday];
  if (!hours) return `The seller is closed on ${WEEKDAYS[start.weekday]}s.`;
  if (start.minute < hours.opens || start.minute >= hours.closes) return `On ${WEEKDAYS[start.weekday]}s the seller is open from ${clock(hours.opens)} to ${clock(hours.closes)}.`;
  if (hours.breakFrom !== undefined && hours.breakTo !== undefined && start.minute >= hours.breakFrom && start.minute < hours.breakTo) {
    return `The seller has a break from ${clock(hours.breakFrom)} to ${clock(hours.breakTo)}.`;
  }
  const length = Math.round((endsAt - startsAt) / 60_000);
  if (schedule.finishByClose && start.minute + length > hours.closes) {
    const latest = hours.closes - length;
    return latest >= hours.opens
      ? `The seller closes at ${clock(hours.closes)}. The latest start for this service is ${clock(latest)}.`
      : `This service takes longer than the seller is open on ${WEEKDAYS[start.weekday]}s.`;
  }
  return null;
}

/** The moments after `from` when a closed seller may be open again: each day's opening, the end of its break, and the same time on later days. */
export function openings(from: number, days: number, schedule: Schedule): number[] {
  const found: number[] = [];
  const first = localTime(from, schedule.timeZone);
  for (let i = 0; i <= days; i++) {
    const day = new Date(Date.parse(`${first.day}T00:00:00Z`) + i * DAY_MS).toISOString().slice(0, 10);
    const hours = schedule.days?.[new Date(`${day}T00:00:00Z`).getUTCDay()];
    if (hours) for (const minute of [hours.opens, hours.breakTo]) if (minute !== undefined) found.push(instantOf(day, minute, schedule.timeZone));
    if (!schedule.days && i) found.push(instantOf(day, first.minute, schedule.timeZone));
  }
  return found.filter((at) => at > from);
}

function minute(value: unknown, label: string): number {
  const match = typeof value === 'string' ? /^(\d{2}):(\d{2})$/.exec(value) : null;
  const total = match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
  if (!match || Number(match[2]) > 59 || total > 1440) throw new BadRequestException(`${label} must be a time such as 08:00.`);
  return total;
}

/** The hours form: seven days, Sunday first, each null (closed) or { opens, closes, breakFrom?, breakTo? } as "08:00". */
export function parseSchedule(value: unknown): Omit<Schedule, 'daysOff' | 'days'> & { days: (DayHours | null)[] } {
  const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  if (!isTimeZone(body.timeZone)) throw new BadRequestException('Choose your time zone.');
  if (!Array.isArray(body.days) || body.days.length !== 7) throw new BadRequestException('Set your hours for each day of the week.');
  const days = body.days.map((raw, weekday): DayHours | null => {
    if (raw === null) return null;
    const name = WEEKDAYS[weekday];
    const day = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const opens = minute(day.opens, `${name}’s opening time`);
    // "00:00" as a closing time is midnight at the end of the day.
    const closes = minute(day.closes, `${name}’s closing time`) || 1440;
    if (closes <= opens) throw new BadRequestException(`${name}: closing time must be after opening time.`);
    if (!day.breakFrom && !day.breakTo) return { opens, closes };
    const breakFrom = minute(day.breakFrom, `${name}’s break`); const breakTo = minute(day.breakTo, `${name}’s break`);
    if (!(breakFrom > opens && breakTo > breakFrom && breakTo < closes)) throw new BadRequestException(`${name}: the break must be inside your opening hours.`);
    return { opens, closes, breakFrom, breakTo };
  });
  if (days.every((day) => day === null)) throw new BadRequestException('Open on at least one day. To stop taking bookings, turn them off for each service or add days off.');
  if (typeof body.finishByClose !== 'boolean' || typeof body.closedOnHolidays !== 'boolean') throw new BadRequestException('Say whether bookings must end by closing time and whether you close on public holidays.');
  return { timeZone: body.timeZone, days, finishByClose: body.finishByClose, closedOnHolidays: body.closedOnHolidays };
}

export function parseDayOff(value: unknown, today: string): { from: string; to: string; note: string } {
  const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const from = body.from; const to = body.to || body.from;
  if (!isDay(from) || !isDay(to)) throw new BadRequestException('Choose the first and last day off.');
  if (to < from) throw new BadRequestException('The last day off must be on or after the first.');
  if (to < today) throw new BadRequestException('Those days have passed. Choose today or later.');
  if (Date.parse(to) - Date.parse(from) > 366 * DAY_MS) throw new BadRequestException('Add up to a year at a time.');
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (note.length > 120) throw new BadRequestException('Keep the note under 120 characters.');
  return { from, to, note };
}

/** Admin > Bookings: the public holidays sellers can close on. */
export function parseHolidays(value: unknown): Holiday[] {
  if (!Array.isArray(value) || value.length > 200) throw new BadRequestException('publicHolidays must be a list of up to 200 days.');
  const holidays = value.map((raw) => {
    const day = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const name = typeof day.name === 'string' ? day.name.trim() : '';
    if (!isDay(day.date) || !name || name.length > 80) throw new BadRequestException('Each public holiday needs a date such as 2027-03-06 and a name.');
    return { date: day.date, name };
  });
  return holidays.sort((a, b) => a.date.localeCompare(b.date));
}
