// Pure words and sums for booking capacity (M-169) and opening hours (M-170), without React so that tests can load them.

/** M-201: how a client said the result held up, and after how many days. */
export type Lasted = { value: string; label: string; days: number };

/** 15 → "2 weeks", 6 → "6 days". */
export function afterText(days: number) {
  if (days < 7) return days === 1 ? "1 day" : `${days} days`;
  const weeks = Math.floor(days / 7);
  return weeks === 1 ? "1 week" : `${weeks} weeks`;
}

/** Whether a booking card offers "Review this visit". The server decides again when the page opens. */
export function visitIsOver(b: { role: string; status: string; startsAt: string; service: { durationMinutes?: number | null } }, now: number) {
  if (b.role !== "client") return false;
  return b.status === "completed" || (b.status === "confirmed" && Date.parse(b.startsAt) + (b.service.durationMinutes ?? 60) * 60_000 <= now);
}

export type CapacityInfo = { allowed: boolean; plans: string[]; maximum: number; teamSize: number; defaultMinutes: number };
export type CapacityDraft = { teamSize: string; clientsAtOnce: string; peoplePerClient: string };
export type DayView = { opens: string; closes: string; breakFrom: string | null; breakTo: string | null };
export type ScheduleInfo = {
  allowed: boolean; plans: string[]; set: boolean; timeZone: string; finishByClose: boolean; closedOnHolidays: boolean; days: (DayView | null)[] | null;
  daysOff: { id: string; from: string; to: string; note: string; bookings: number }[]; holidays: { date: string; name: string }[];
};

/** What the seller's set-up answer says, as far as the state at the top of Take bookings needs it. */
export type SetupView = {
  enabled: boolean; payout: { simulated: boolean } | null; payoutSetup: { simulated: boolean };
  schedule: { allowed: boolean; set: boolean }; owed: { paused: boolean }; services: { bookingEnabled: boolean; price: unknown }[];
};
/** What clients get to see: GET /api/bookings/sellers/:id, asked by the seller. */
export type SetupPage = { services: Record<string, unknown>; times: Record<string, unknown>; hoursSet: boolean; paused?: boolean; closed?: boolean };
export type SetupState = { kind: "on"; services: number; noTimes: boolean } | { kind: "steps"; left: number } | { kind: "paused" | "owed" | "checking" | "unknown" | "closed" | "hidden" };

export function setupSteps(view: SetupView) {
  return {
    // An account from a staging test cannot be paid real money.
    payout: Boolean(view.payout && (!view.payout.simulated || view.payoutSetup.simulated)),
    hours: view.schedule.set,
    fee: view.services.some(service => service.bookingEnabled && Boolean(service.price)),
  };
}

/** "On" only when the server, asked now, has a service that clients can book. */
export function setupState(view: SetupView, page: SetupPage | null, answer: "known" | "checking" | "unknown"): SetupState {
  const steps = setupSteps(view);
  if (!view.enabled) return { kind: "paused" };
  if (view.owed.paused) return { kind: "owed" };
  // Bookings work without opening hours, so they are a step only while others are left, on a plan that has them.
  if (!steps.payout || !steps.fee) return { kind: "steps", left: Number(!steps.payout) + Number(!steps.fee) + Number(view.schedule.allowed && !steps.hours) };
  if (answer === "unknown") return { kind: "unknown" };
  if (answer === "checking" || !page) return { kind: "checking" };
  // Only the seller themselves is told these two; without them the server took us for somebody else.
  if (page.closed === undefined || page.paused === undefined) return { kind: "unknown" };
  if (page.closed) return { kind: "closed" };
  if (page.paused) return { kind: "owed" };
  const services = Object.keys(page.services).length;
  if (!services) return { kind: "hidden" };
  return { kind: "on", services, noTimes: page.hoursSet && Object.keys(page.times).length === 0 };
}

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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Tue 29 Dec, 14:00" on the seller's clock. Our own names, so the server and every browser write the same words. */
export function slotText(iso: string, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(iso)).map(part => [part.type, part.value]));
  const weekday = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day))).getUTCDay();
  return `${WEEKDAYS[weekday].slice(0, 3)} ${Number(parts.day)} ${MONTHS[Number(parts.month) - 1]}, ${parts.hour}:${parts.minute}`;
}

/** "Mon 28 Dec 2026" for a calendar day, whatever the device's time zone. */
export function dayText(day: string) {
  return new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
export const daysText = (from: string, to: string) => from === to ? dayText(from) : `${dayText(from)} to ${dayText(to)}`;

const two = (n: number) => String(n).padStart(2, "0");
/** A moment as the device's own date and time fields write it: "2027-01-15" and "10:00". */
export const localDay = (at: Date) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
export const localClock = (at: Date) => `${two(at.getHours())}:${two(at.getMinutes())}`;
/** The instant of a date and a time field on the device's clock, or "" while either is missing. */
export function instantText(date: string, time: string) {
  const at = date && time ? new Date(`${date}T${time}`) : null;
  return at && !Number.isNaN(at.getTime()) ? at.toISOString() : "";
}

/** M-200: a suggested new time, as the booking's card has it. */
export type BookingMoveInfo = { id: string; mine: boolean; startsAt: string; expiresAt: string; /** Set while the seller has not confirmed the booked time. */ confirmBy: string | null };
/** What the card says about a waiting suggestion. */
export function moveText(move: BookingMoveInfo, other: string, booked: string, when: (iso: string) => string, role: "client" | "seller") {
  if (move.confirmBy) {
    const refund = role === "client" ? "you get the whole fee back" : "the client gets the whole fee back";
    const confirm = role === "client" ? `The seller still has to confirm the booked time, ${booked}` : `You still have to confirm the booked time, ${booked}`;
    return move.mine
      ? { title: `You suggested ${when(move.startsAt)}`, body: `${other} can accept until ${when(move.expiresAt)}. The new time isn’t held. ${confirm}, by ${when(move.confirmBy)} if the new one isn’t accepted, or ${refund}.` }
      : { title: `${other} suggests ${when(move.startsAt)}`, body: role === "client"
        ? `Accept by ${when(move.expiresAt)} and the booking is confirmed for that time. If you keep ${booked}, the seller still has to confirm it by ${when(move.confirmBy)}, or ${refund}.`
        : `Accept by ${when(move.expiresAt)}, or confirm the booked time, ${booked}, by ${when(move.confirmBy)}. Otherwise the booking is declined and ${refund}.` };
  }
  return move.mine
    ? { title: `You suggested ${when(move.startsAt)}`, body: `${other} can accept until ${when(move.expiresAt)}. Until then your booking stays on ${booked}. The new time isn’t held for you.` }
    : { title: `${other} suggests ${when(move.startsAt)}`, body: `Your booking stays on ${booked} unless you accept by ${when(move.expiresAt)}. The booking fee stays the same.` };
}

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
