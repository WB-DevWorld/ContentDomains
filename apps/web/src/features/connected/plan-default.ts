type Term<P, I> = { plan: P; interval: I; status: string; paidThrough: string; scheduledPlan: P | null; scheduledInterval: I | null };
const DAY = 86_400_000;

/** The next plan up that is offered, or the member's own when nothing is above it. */
export function nextPlanUp<P extends string>(order: readonly P[], choices: readonly P[], current: P): P | undefined {
  const above = choices.filter(plan => order.indexOf(plan) > order.indexOf(current)).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return above[0] ?? choices.find(plan => plan === current) ?? choices[0];
}

/**
 * What the membership page opens on (M-154), so that its main button is the thing this member most
 * likely came to do and never a downgrade they did not ask for.
 * - A change is already scheduled: that change, which the server answers with "already scheduled".
 *   Once the period has ended, a scheduled paid plan is the one to renew.
 * - Renewal is due, or a reminder has gone out and it can be paid early: the member's own plan.
 * - Otherwise null: the page offers the next plan up.
 */
export function openingTerm<P extends string, I extends string>(term: Term<P, I> | null | undefined, reminderDays: readonly number[], now: number): { plan: P; interval: I } | null {
  if (!term || term.status === "ended") return null;
  const open = term.status === "active";
  if (term.scheduledPlan && (open || term.scheduledPlan !== "Free")) return { plan: term.scheduledPlan, interval: term.scheduledInterval ?? term.interval };
  const early = Math.max(0, ...reminderDays.map(day => -day)) * DAY;
  if (!open || now >= new Date(term.paidThrough).getTime() - early) return { plan: term.plan, interval: term.interval };
  return null;
}

/**
 * A payment comes before all of that. While one is open, and once this visit has seen one (open here, or
 * on the way back from the payment page), the page stays on what that payment is for: beside "Payment received" there must
 * never be a button that buys a different plan.
 */
export function paymentChoice<P extends string, I extends string>(invoices: readonly { plan: P; interval: I; status: string }[], paymentSeen: boolean): { plan: P; interval: I } | null {
  // The server lists the newest first.
  const invoice = invoices.find(entry => entry.status === "awaiting_payment") ?? (paymentSeen ? invoices[0] : undefined);
  return invoice ? { plan: invoice.plan, interval: invoice.interval } : null;
}

const MONTHS = { monthly: 1, quarterly: 3, annual: 12 };
/** Saving, to the nearest whole percent, of a longer interval against paying monthly, from the admin prices (M-098, M-222). */
export function intervalSaving(prices: Record<keyof typeof MONTHS, number>, interval: keyof typeof MONTHS): number {
  const monthly = prices.monthly * MONTHS[interval];
  if (interval === "monthly" || !monthly || !prices[interval]) return 0;
  return Math.max(0, Math.round((1 - prices[interval] / monthly) * 100));
}
