// Pure words and sums for booking capacity (M-169) and opening hours (M-170), without React so that tests can load them.

export type CapacityInfo = { allowed: boolean; plans: string[]; maximum: number; teamSize: number; defaultMinutes: number };
export type CapacityDraft = { teamSize: string; clientsAtOnce: string; peoplePerClient: string };
export type DayView = { opens: string; closes: string; breakFrom: string | null; breakTo: string | null };
export type ScheduleInfo = {
  allowed: boolean; plans: string[]; set: boolean; timeZone: string; finishByClose: boolean; closedOnHolidays: boolean; days: (DayView | null)[] | null;
  daysOff: { id: string; from: string; to: string; note: string; bookings: number }[]; holidays: { date: string; name: string }[];
};

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];

/** "Pro, Max and Ultra". */
export function planList(plans: string[]) {
  return plans.length < 2 ? plans.join("") : plans.slice(0, -1).join(", ") + " and " + plans[plans.length - 1];
}

/** 210 → "3 hours 30 minutes". */
export function lengthText(minutes: number) {
  const hours = Math.floor(minutes / 60); const rest = minutes % 60;
  return [hours > 0 && `${hours} ${hours === 1 ? "hour" : "hours"}`, rest > 0 && `${rest} minutes`].filter(Boolean).join(" ");
}

export function capacityBody(draft: CapacityDraft) {
  return { teamSize: Number(draft.teamSize), clientsAtOnce: Number(draft.clientsAtOnce), peoplePerClient: Number(draft.peoplePerClient) };
}

/** How many clients the three numbers come to for this service, or null while one is missing. */
export function clientsTogether(draft: CapacityDraft): number | null {
  const { teamSize, clientsAtOnce, peoplePerClient } = capacityBody(draft);
  if (![teamSize, clientsAtOnce, peoplePerClient].every(n => Number.isSafeInteger(n) && n >= 1)) return null;
  return Math.min(clientsAtOnce, Math.floor(teamSize / peoplePerClient));
}

/** "Mon to Fri 08:00–18:00", "Sat 09:00–14:00, break 12:00–13:00": days with the same hours share a line. */
export function hoursLines(days: (DayView | null)[]): string[] {
  const text = (day: DayView | null) => day ? `${day.opens}–${day.closes}${day.breakFrom && day.breakTo ? `, break ${day.breakFrom}–${day.breakTo}` : ""}` : "closed";
  const runs: { from: number; to: number; text: string }[] = [];
  for (const weekday of MONDAY_FIRST) {
    const last = runs[runs.length - 1]; const now = text(days[weekday] ?? null);
    if (last && last.text === now) last.to = weekday; else runs.push({ from: weekday, to: weekday, text: now });
  }
  return runs.map(run => `${WEEKDAYS[run.from].slice(0, 3)}${run.to === run.from ? "" : ` to ${WEEKDAYS[run.to].slice(0, 3)}`} ${run.text}`);
}

/** "Mon 28 Dec 2026" for a calendar day, whatever the device's time zone. */
export function dayText(day: string) {
  return new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
export const daysText = (from: string, to: string) => from === to ? dayText(from) : `${dayText(from)} to ${dayText(to)}`;

type RefundableBooking = { currency: string; owesIfRefundedMinor?: number; matlaoFeeMinor?: number; matlaoDueMinor?: number; debtRecoveredMinor?: number };
type SellerBalance = { owedMinor: number; creditMinor: number; limitMinor: number; paused: boolean };

/**
 * Before a seller declines or cancels: the client gets everything back, and what that adds to what the
 * seller owes Matlao (M-211 addendum). The sum is the one the server makes: their share, plus earlier
 * debt this payment had paid off, minus the part of Matlao's fee it had not covered.
 */
export function sellerRefundWords(b: RefundableBooking, balance: SellerBalance | undefined, money: (currency: string, minor: number) => string): string {
  const share = b.owesIfRefundedMinor ?? 0;
  const base = "The client gets the whole booking fee back.";
  const recovered = b.debtRecoveredMinor ?? 0;
  const words = share > 0 ? `${base} Your share, ${money(b.currency, share)}, is added to what you owe Matlao and taken from your next bookings.`
    : recovered > 0 ? `${base} The ${money(b.currency, recovered)} of your debt to Matlao that this payment paid off is owed again.` : base;
  if (!balance || words === base) return words;
  const shortfall = Math.max(0, (b.matlaoDueMinor ?? 0) - Math.max(0, (b.matlaoFeeMinor ?? 0) - recovered));
  const after = balance.owedMinor - balance.creditMinor + share + recovered - shortfall;
  const pauses = !balance.paused && after > balance.limitMinor;
  if (after <= 0 || (after === (share || recovered) && !pauses)) return words;
  return `${words} You will then owe ${money(b.currency, after)} in all${pauses ? ", and new bookings pause until you pay it" : ""}.`;
}
