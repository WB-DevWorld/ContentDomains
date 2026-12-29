// Days without delivery, such as public holidays (M-151 addendum). The shop team keeps the one list;
// Medusa sends it with each choice as metadata.cetech_delivery.closed, [{date, name}]. Beside it stands
// `open` in the same form: days with delivery whatever the weekday or a list of holidays says.

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAY_MS = 86_400_000;
/** The line shows from this many days before. */
const NOTICE_DAYS = 7;

type Lists = { cetech_delivery?: { closed?: unknown; open?: unknown } | null } | null | undefined;
const isDate = (date: unknown): date is string => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date);
/** The real dates in one list, oldest first. */
function dates(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.slice(0, 100).map((day) => (day as { date?: unknown } | null)?.date).filter(isDate))].sort();
}
const allRead = (list: unknown): list is unknown[] => Array.isArray(list) && list.every((day) => dates([day]).length);

/** The days with delivery whatever else is said, such as one Sunday before a feast. */
export const openDays = (metadata: unknown): string[] => dates((metadata as Lists)?.cetech_delivery?.open);

/** The dates without delivery, oldest first. Anything that is not a real date is left out, and so is a day the shop opened. */
export function closedDays(metadata: unknown): string[] {
  const open = openDays(metadata);
  return dates((metadata as Lists)?.cetech_delivery?.closed).filter((date) => !open.includes(date));
}

/**
 * The same dates, or null when a day cannot be promised: the list is missing, or an entry of it or of
 * the opened days cannot be read. An empty list means no closed days; no `open` means no opened ones.
 */
export function closedDaysOrUnknown(metadata: unknown): string[] | null {
  const lists = (metadata as Lists)?.cetech_delivery;
  return allRead(lists?.closed) && allRead(lists?.open ?? []) ? closedDays(metadata) : null;
}

/** "Friday 1 January" */
const dayName = (date: string) => { const day = new Date(date); return `${WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`; };

/** The closed days from today to a week ahead. Ghana's time is UTC all year. */
export function soonClosed(closed: string[], now = new Date()): string[] {
  const today = Date.parse(now.toISOString().slice(0, 10));
  return closed.filter((date) => { const ahead = (Date.parse(date) - today) / DAY_MS; return ahead >= 0 && ahead <= NOTICE_DAYS; });
}

/** "No deliveries on Friday 1 January." for these days, or nothing. */
export function closedNotice(days: string[]): string {
  const names = days.map(dayName);
  if (!names.length) return '';
  return `No deliveries on ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]}.`;
}

/** The shop's own words without a sentence that names only the days the notice names, so nothing is said twice. */
export function withoutClosed(description: string, noticed: string[]): string {
  return description.replace(/\s*No deliveries on ([^.]*)\./g, (sentence, days: string) => {
    const rest = noticed.map(dayName).reduce((left, name) => left.replace(new RegExp(`\\b${name.replace(' ', ',? ')}\\b( \\d{4})?`, 'g'), ''), days);
    return rest.replace(/\band\b|[,\s]/g, '') ? sentence : '';
  }).trim();
}
