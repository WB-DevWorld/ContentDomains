import { INTERVAL_MONTHS, planRank, price, type Interval, type Plan, type PlanSettings } from './plan-settings.js';

// Billing terms, ported from the v10 prototype's membership model (M-052).
// The anniversary is preserved: paying late restores the period that was due and
// never moves the renewal date. A member who returns after whole periods have passed
// pays a prorated price for the rest of the current anchored period, not arrears.

export const DAY = 86_400_000;

export type Term = {
  plan: Exclude<Plan, 'Free'>;
  interval: Interval;
  anchor: number;
  anniversaryDay: number;
  /** Periods paid since the anchor; the current period ends at dueAt(term). */
  paidPeriods: number;
  scheduledPlan: Plan | null;
  scheduledInterval: Interval | null;
};

export function dueAt(term: Pick<Term, 'anchor' | 'anniversaryDay' | 'interval'>, period: number): number {
  const date = new Date(term.anchor);
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + INTERVAL_MONTHS[term.interval] * period);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(term.anniversaryDay, lastDay));
  return date.getTime();
}
/** Adds calendar months in UTC, keeping the day where the month has it (31 January + 1 = 28 February). */
export const addMonths = (time: number, months: number) => {
  const date = new Date(time);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  date.setUTCDate(Math.min(day, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()));
  return date.getTime();
};
export const paidThrough = (term: Term) => dueAt(term, term.paidPeriods);
const round = (value: number) => Math.round(value * 100) / 100;

/** The plan a member has now: the paid plan until the grace period after the due date ends. */
export function effectivePlan(term: Term | null, now: number, graceDays: number): Plan {
  if (!term) return 'Free';
  const due = paidThrough(term);
  if (term.scheduledPlan === 'Free') return now >= due ? 'Free' : term.plan;
  if (now >= due + graceDays * DAY) return 'Free';
  if (now >= due && term.scheduledPlan && planRank(term.scheduledPlan) < planRank(term.plan)) return term.scheduledPlan;
  return term.plan;
}

export type Quote = {
  kind: 'new' | 'upgrade' | 'renewal' | 'reactivation';
  plan: Exclude<Plan, 'Free'>;
  interval: Interval;
  amount: number;
  periodStart: number;
  periodEnd: number;
  /** Set when only part of a period is charged: the full price or difference, the time left and the whole period (M-190). */
  share?: { whole: number; left: number; period: number };
  /** The term once this payment is applied. */
  next: Term;
};

/** Renewal of the current or a scheduled term, prorated if whole periods were missed. */
export function renewalQuote(term: Term, now: number, settings: PlanSettings): Quote {
  let base = term;
  let kind: Quote['kind'] = 'renewal';
  if (term.scheduledPlan && term.scheduledPlan !== 'Free' && term.scheduledInterval) {
    const boundary = paidThrough(term);
    base = { plan: term.scheduledPlan as Exclude<Plan, 'Free'>, interval: term.scheduledInterval, anchor: boundary, anniversaryDay: term.anniversaryDay, paidPeriods: 0, scheduledPlan: null, scheduledInterval: null };
  }
  let nextPeriod = base.paidPeriods + 1;
  while (dueAt(base, nextPeriod) <= now) nextPeriod++;
  const starts = dueAt(base, nextPeriod - 1);
  const ends = dueAt(base, nextPeriod);
  const whole = nextPeriod === base.paidPeriods + 1;
  if (!whole) kind = 'reactivation';
  const fraction = whole ? 1 : (ends - now) / (ends - starts);
  return {
    kind, plan: base.plan, interval: base.interval,
    amount: round(price(settings, base.plan, base.interval) * fraction),
    periodStart: whole ? starts : now, periodEnd: ends,
    ...(whole ? {} : { share: { whole: price(settings, base.plan, base.interval), left: ends - now, period: ends - starts } }),
    next: { ...base, paidPeriods: nextPeriod, scheduledPlan: null, scheduledInterval: null },
  };
}

export type ChangeOutcome =
  | { action: 'pay'; quote: Quote }
  | { action: 'schedule'; term: Term; message: string }
  | { action: 'none'; message: string };

/** In the last minutes of a period the part left rounds to nothing, which no payment service can take. */
const payable = (quote: Quote): ChangeOutcome => quote.amount > 0 ? { action: 'pay', quote }
  : { action: 'none', message: `This period is about to end. Wait a few minutes, then choose ${quote.plan} again.` };

/**
 * What choosing a plan and interval means for this member now. Upgrades in the same
 * interval are charged the prorated difference and start at once; downgrades and
 * interval changes wait for the end of the paid period; an ended period is renewed.
 */
/**
 * earlyRenewalDays: how many days before the due date a member may pay the next period
 * of the same plan (the first reminder day). Manual MoMo members renew this way.
 */
export function changeOutcome(term: Term | null, plan: Plan, interval: Interval, now: number, settings: PlanSettings, earlyRenewalDays = 7): ChangeOutcome {
  if (!term) {
    if (plan === 'Free') return { action: 'none', message: 'You are on Free.' };
    const anchor = now;
    const next: Term = { plan, interval, anchor, anniversaryDay: new Date(anchor).getUTCDate(), paidPeriods: 1, scheduledPlan: null, scheduledInterval: null };
    return { action: 'pay', quote: { kind: 'new', plan, interval, amount: price(settings, plan, interval), periodStart: anchor, periodEnd: dueAt(next, 1), next } };
  }
  const due = paidThrough(term);
  const open = now < due;
  if (!open) {
    // The period has ended (grace or lapsed). Free cancels; anything else renews on the anchor.
    if (plan === 'Free') return term.scheduledPlan === 'Free' ? { action: 'none', message: 'Free is already scheduled.' } : { action: 'schedule', term: { ...term, scheduledPlan: 'Free', scheduledInterval: null }, message: 'Your membership will not renew.' };
    const target: Term = plan === term.plan && interval === term.interval ? { ...term, scheduledPlan: null, scheduledInterval: null } : { ...term, scheduledPlan: plan, scheduledInterval: interval };
    return payable(renewalQuote(target, now, settings));
  }
  if (plan === 'Free') {
    if (term.scheduledPlan === 'Free') return { action: 'none', message: 'Free is already scheduled for the end of this period.' };
    return { action: 'schedule', term: { ...term, scheduledPlan: 'Free', scheduledInterval: null }, message: `Free begins when this period ends.` };
  }
  if (plan === term.plan && interval === term.interval) {
    if (term.scheduledPlan) return { action: 'schedule', term: { ...term, scheduledPlan: null, scheduledInterval: null }, message: 'Scheduled change cancelled. Your plan continues.' };
    if (now >= due - earlyRenewalDays * DAY) return { action: 'pay', quote: renewalQuote(term, now, settings) };
    return { action: 'none', message: 'This is your current plan.' };
  }
  if (planRank(plan) > planRank(term.plan) && interval === term.interval) {
    const previousDue = dueAt(term, term.paidPeriods - 1);
    const remaining = (due - now) / (due - previousDue);
    const difference = price(settings, plan, interval) - price(settings, term.plan, interval);
    const amount = Math.max(0, round(difference * remaining));
    return payable({ kind: 'upgrade', plan, interval, amount, periodStart: now, periodEnd: due, share: { whole: Math.max(0, round(difference)), left: due - now, period: due - previousDue }, next: { ...term, plan, scheduledPlan: null, scheduledInterval: null } });
  }
  if (term.scheduledPlan === plan && term.scheduledInterval === interval) return { action: 'none', message: 'This change is already scheduled.' };
  return { action: 'schedule', term: { ...term, scheduledPlan: plan, scheduledInterval: interval }, message: `${plan} (${interval}) begins when this period ends.` };
}
