import type { SqlClient } from '../database.js';
import { extraSeatsNow } from '../auth/team-seats.js';
import { loadBookingSettings } from '../bookings/booking-settings.js';
import { featuredNumbers, planFeatures, type PlanFeature } from './plan-features.js';
import { DEFAULT_BUSINESS_SETTINGS, isCreditPlan, loadBusinessSettings, type BusinessSettings } from './business-settings.js';
import { ALLOWANCES, INTERVAL_MONTHS, planRank, type Interval, type LoadedSettings, type Plan, type PlanSettings } from './plan-settings.js';
import { shownAmount, type Pricing } from './pricing.js';
import { DAY, paidThrough, type ChangeOutcome, type Term } from './terms.js';

// What a plan change means for this member, before it happens (M-190): what they get, what they
// give up, what it costs and when. Everything is read from the outcome that `choose` applies, the
// admin's plan settings and the rules that enforce each plan, so the preview has no list of its own.

type Client = Pick<SqlClient, 'query'>;
/** `amount` is what is charged; `shown` is the same in the currency this member sees (M-129). */
export type Money = { amount: number; shown: number };
/** A number, an amount of money or a feature that is on (true) or off (false). */
export type PlanChange = { key: string; label: string; kind: 'number' | 'money' | 'feature'; from: number | boolean; to: number | boolean };
export type ReviewType = 'start' | 'upgrade' | 'downgrade' | 'interval' | 'renew' | 'cancel' | 'keep';
export type PlanSide = { plan: string; per: string | null; price: Money | null; setByStaff?: boolean };

export type PlanReview = {
  type: ReviewType;
  from: PlanSide;
  to: PlanSide;
  currency: string;
  shownCurrency: string;
  /** Null when nothing is charged now. `whole` is the full price or difference when only part of a period is charged. */
  /** `kind` says why part of a period is charged: the difference (upgrade) or the rest of a period (reactivation). */
  payNow: (Money & { kind: string; whole: Money | null; daysLeft: number; daysInPeriod: number }) | null;
  /** payment: once the payment is confirmed. now: on confirming. date: on that day. date_and_payment: on that day, once paid. */
  starts: 'payment' | 'now' | 'date' | 'date_and_payment';
  startsAt: string | null;
  /** The period this payment covers. */
  covers: { from: string; to: string } | null;
  nextPayment: { at: string; price: Money } | null;
  /** The cost of a year either way, when only the billing period changes. */
  overYear: { from: Money; to: Money } | null;
  graceDays: number;
  /** From when things only a paid plan allowed can be removed, if no plan is paid again. */
  keepUntil: string | null;
  gains: PlanChange[];
  losses: PlanChange[];
  replaces: { scheduled: { plan: string; per: string } | null; payment: { plan: string; price: Money } | null };
};

export type PlanParts = { features: PlanFeature[]; featuredMonthly: Record<Plan, number>; business: BusinessSettings };

/** The rules that decide what each plan has, beyond its numbers. */
export async function loadPlanParts(client: Client): Promise<PlanParts> {
  const rows = (await client.query<{ key: string; value: unknown }>("SELECT key, value FROM commercial_settings WHERE key IN ('featured','insights')").catch(() => ({ rows: [] as { key: string; value: unknown }[] }))).rows;
  const setting = (key: string) => rows.find((row) => row.key === key)?.value;
  const bookings = await loadBookingSettings(client).then((loaded) => loaded.settings, () => undefined);
  const business = await loadBusinessSettings(client).then((loaded) => loaded.settings, () => DEFAULT_BUSINESS_SETTINGS);
  return { features: planFeatures(setting('featured'), setting('insights'), bookings), featuredMonthly: featuredNumbers(setting('featured')), business };
}

const PER: Record<Interval, string> = { monthly: 'a month', quarterly: 'a quarter', annual: 'a year' };
const iso = (value: number) => new Date(value).toISOString();
const round = (value: number) => Math.round(value * 100) / 100;

/** Every difference between two plans, in the order the plans page lists them. */
export function planChanges(from: Plan, to: Plan, settings: PlanSettings, parts: PlanParts, paying: boolean): PlanChange[] {
  const credit = (plan: Plan) => (isCreditPlan(plan) ? parts.business.promoteCreditMinor[plan] : 0);
  const all: PlanChange[] = [
    ...ALLOWANCES.map(({ key, label }) => ({ key, label, kind: 'number' as const, from: settings.plans[from].allowances[key], to: settings.plans[to].allowances[key] })),
    { key: 'featuredPosts', label: 'Featured posts per month', kind: 'number', from: parts.featuredMonthly[from], to: parts.featuredMonthly[to] },
    // The credit comes with a paid plan only (M-131), not with one staff gave.
    { key: 'promoteCredit', label: 'Promote credit each month', kind: 'money', from: paying ? credit(from) / 100 : 0, to: credit(to) / 100 },
    // Two features are already told by their number.
    ...parts.features.filter((row) => row.key !== 'featured' && row.key !== 'attachOthers').map((row) => {
      const has = (plan: Plan) => row.from !== null && planRank(plan) >= planRank(row.from);
      return { key: row.key, label: row.label, kind: 'feature' as const, from: has(from), to: has(to) };
    }),
  ];
  return all.filter((row) => row.from !== row.to);
}

export type ReviewInput = {
  outcome: Exclude<ChangeOutcome, { action: 'none' }>;
  plan: Plan; interval: Interval;
  /** The plan the account has now, which every rule reads. Staff may have set it. */
  accountPlan: Plan;
  /** The paid term that has not ended for good, and whether it still gives its benefits. */
  term: Term | null; live: boolean;
  settings: LoadedSettings; pricing: Pricing; parts: PlanParts;
  /** A payment that is still waiting; confirming replaces it. */
  waiting: { plan: string; amount: number } | null;
  now: number;
};

export function planReview(input: ReviewInput): PlanReview {
  const { outcome, plan, interval, accountPlan, term, live, settings, pricing, parts, now } = input;
  const plans = settings.plans.plans;
  const list = (p: Plan, i: Interval): Money => ({ amount: plans[p].prices[i], shown: pricing.shownPrices[p][i] });
  const money = (amount: number): Money => ({ amount, shown: shownAmount(pricing, amount) });
  const due = term ? paidThrough(term) : null;
  const open = due !== null && now < due;

  // The billing period of what the member has now. After a scheduled change has started, it is that one's.
  const current: Interval | null = !term || !live ? null : accountPlan === term.plan ? term.interval : accountPlan === term.scheduledPlan ? term.scheduledInterval : null;
  const keeps = outcome.action === 'schedule' && outcome.term.scheduledPlan === null;
  const type: ReviewType = plan === 'Free' ? 'cancel' : keeps ? 'keep' : accountPlan === 'Free' ? 'start'
    : plan !== accountPlan ? (planRank(plan) > planRank(accountPlan) ? 'upgrade' : 'downgrade')
      : current !== null && current !== interval ? 'interval' : 'renew';

  const changes = keeps ? [] : planChanges(accountPlan, plan, settings.plans, parts, live && current !== null);
  const smaller = (row: PlanChange) => Number(row.to) < Number(row.from);
  const losses = changes.filter(smaller);
  const quote = outcome.action === 'pay' ? outcome.quote : null;
  const share = quote?.share ?? null;
  const higher = plan !== 'Free' && planRank(plan) > planRank(accountPlan);
  const starts = quote ? (quote.amount > 0 ? 'payment' : 'now') : keeps || !open ? 'now' : higher ? 'date_and_payment' : 'date';
  const next = quote ? { at: quote.periodEnd, price: list(plan, interval) }
    : plan === 'Free' || due === null ? null : { at: due, price: list(plan, interval) };
  const year = (p: Plan, i: Interval): Money => ({ amount: round(list(p, i).amount * 12 / INTERVAL_MONTHS[i]), shown: round(list(p, i).shown * 12 / INTERVAL_MONTHS[i]) });
  const scheduled = term?.scheduledPlan && !keepsSchedule(term, plan, interval) ? term : null;

  return {
    type,
    from: { plan: accountPlan, per: current ? PER[current] : null, price: current ? list(accountPlan, current) : accountPlan === 'Free' ? money(0) : null, ...(accountPlan !== 'Free' && !current ? { setByStaff: true } : {}) },
    to: { plan, per: plan === 'Free' ? null : PER[interval], price: plan === 'Free' ? money(0) : list(plan, interval) },
    currency: settings.plans.currency, shownCurrency: pricing.shown,
    payNow: quote ? { ...money(quote.amount), kind: quote.kind, whole: share ? money(share.whole) : null, daysLeft: share ? Math.round(share.left / DAY) : 0, daysInPeriod: share ? Math.round(share.period / DAY) : 0 } : null,
    starts,
    startsAt: starts === 'date' || starts === 'date_and_payment' ? iso(due!) : null,
    covers: quote ? { from: iso(quote.periodStart), to: iso(quote.periodEnd) } : null,
    nextPayment: next ? { at: iso(next.at), price: next.price } : null,
    overYear: type === 'interval' && current ? { from: year(accountPlan, current), to: year(plan, interval) } : null,
    graceDays: settings.billing.graceDays,
    keepUntil: type === 'cancel' && due !== null && losses.length ? iso(due + settings.billing.cleanupDays * DAY) : null,
    gains: changes.filter((row) => !smaller(row)), losses,
    replaces: {
      scheduled: scheduled ? { plan: scheduled.scheduledPlan!, per: scheduled.scheduledPlan === 'Free' ? '' : PER[scheduled.scheduledInterval ?? scheduled.interval] } : null,
      payment: input.waiting ? { plan: input.waiting.plan, price: money(input.waiting.amount) } : null,
    },
  };
}

/** Paying for, or choosing again, the change that is already planned does not replace it. */
const keepsSchedule = (term: Term, plan: Plan, interval: Interval) => term.scheduledPlan === plan && (plan === 'Free' || term.scheduledInterval === interval);

const count = async (client: Client, statement: string, params: unknown[]): Promise<number | null> =>
  client.query<{ n: string | number }>(statement, params).then((found) => Number(found.rows[0]?.n ?? 0), () => null);
const many = (n: number, one: string, more = one + 's') => `${n.toLocaleString('en-GB')} ${n === 1 ? one : more}`;
const gigabytes = (bytes: number) => `${(bytes / 1024 ** 3).toLocaleString('en-GB', { maximumFractionDigits: 1 })} GB`;

/**
 * What happens to what the member already has, for each thing they would lose. Each sentence states
 * what the enforcing code does today: media.ts (storage, listing videos), content.reviews.ts and
 * matlao_service_shown (listings), content.engagement.ts (services on others' posts), team-seats.ts,
 * content.policy.ts (profile), privacy.ts and booking.service.ts. A count that cannot be read gives
 * the general sentence, never silence. Run it outside a transaction.
 */
export async function lossEffects(client: Client, accountId: string, review: Pick<PlanReview, 'losses' | 'to' | 'startsAt'>): Promise<string[]> {
  const to = review.to.plan;
  const tell: Record<string, (limit: number) => Promise<string | null>> = {
    storageGb: async (limit) => {
      const used = await count(client, "SELECT coalesce(sum(byte_length),0)::text AS n FROM media_assets WHERE account_id=$1 AND status<>'deleted'", [accountId]);
      if (used !== null && used <= limit * 1024 ** 3) return null;
      return `${used === null ? `If you use more than ${limit} GB, your` : `You use ${gigabytes(used)} and ${to} gives ${limit} GB. Your`} files stay, but you can’t upload anything new until you are below the limit.`;
    },
    activeProducts: (limit) => listings('product', limit),
    activeServices: async (limit) => {
      if (to !== 'Free') return listings('service', limit);
      const n = await count(client, "SELECT count(*) AS n FROM content_offerings WHERE account_id=$1 AND kind='service' AND status='active'", [accountId]);
      if (n !== null && n <= limit) return null;
      return `${n === null ? '' : `You list ${many(n, 'service')}. `}On Free only your first ${limit.toLocaleString('en-GB')} are shown. The rest are hidden, not deleted.`;
    },
    attachmentsOnOthers: async (limit) => {
      const n = await count(client, "SELECT count(*) AS n FROM post_attachments WHERE provider_account_id=$1 AND kind='third_party_service' AND status='active'", [accountId]);
      if (n !== null && n <= limit) return null;
      if (limit === 0) return `Your services stop showing on ${n === null ? 'other people’s posts' : many(n, 'post by someone else', 'posts by other people')}.`;
      return `${n === null ? 'Services already on other people’s posts stay' : `Your services are on ${many(n, 'post by someone else', 'posts by other people')}. They stay`}, but you can’t add more until you are below ${limit.toLocaleString('en-GB')}.`;
    },
    attachSameArea: async () => {
      const n = await count(client, "SELECT count(*) AS n FROM post_attachments WHERE provider_account_id=$1 AND kind='third_party_service' AND status='active'", [accountId]);
      return n === 0 || review.losses.some((row) => row.key === 'attachmentsOnOthers' && row.to === 0) ? null : 'Your services stop showing on other people’s posts from an area you serve. They still show on posts from elsewhere.';
    },
    organizationSeats: async (limit) => {
      const n = await count(client, "SELECT count(*) AS n FROM account_memberships m JOIN accounts a ON a.id=m.account_id WHERE a.id=$1 AND a.kind='organization'", [accountId]);
      // Seats the organisation bought on top of its plan stay until they end (M-156).
      const extra = await extraSeatsNow(client, accountId, review.startsAt ? Date.parse(review.startsAt) : undefined).catch(() => 0);
      if (n !== null && n <= limit + extra) return null;
      return `${n === null ? '' : `Your team has ${many(n, 'person', 'people')} and ${to} includes ${many(limit, 'seat')}${extra ? `, plus ${extra.toLocaleString('en-GB')} you bought` : ''}. `}Nobody is removed, but nobody new can join until there is a free seat.`;
    },
    bioCharacters: async (limit) => {
      const n = await count(client, 'SELECT char_length(bio) AS n FROM accounts WHERE id=$1', [accountId]);
      if (n !== null && n <= limit) return null;
      return limit === 0 ? 'Your profile text is hidden from other people. It is kept, not deleted.' : `Only the first ${limit.toLocaleString('en-GB')} characters of your profile text are shown. The rest is kept, not deleted.`;
    },
    profileLinks: async () => {
      const n = await count(client, "SELECT count(*) AS n FROM accounts WHERE id=$1 AND bio ~* 'https?://'", [accountId]);
      return n === 0 || review.losses.some((row) => row.key === 'bioCharacters' && row.to === 0) ? null : 'Website addresses in your profile text can no longer be tapped.';
    },
    offeringVideo: async () => {
      const n = await count(client, "SELECT count(DISTINCT o.id) AS n FROM content_offerings o JOIN offering_media m ON m.offering_id=o.id AND m.kind='video' WHERE o.account_id=$1 AND o.status='active'", [accountId]);
      return n === 0 ? null : `The video on ${n === null ? 'your products and services' : many(n, 'product or service', 'products and services')} is hidden. Photos stay.`;
    },
    controlAttachments: async () => {
      const n = await count(client, "SELECT count(*) AS n FROM posts WHERE account_id=$1 AND status='published' AND NOT allow_service_attachments", [accountId]);
      return n === 0 ? null : `Other people can add their services to ${n === null ? 'the posts' : many(n, 'post')} where you had turned that off.`;
    },
    bookingHours: async () => {
      const n = await count(client, 'SELECT count(*) AS n FROM booking_schedules WHERE account_id=$1', [accountId]);
      return n === 0 ? null : 'Your saved opening hours still apply. You can remove them, but not change them.';
    },
    bookingCapacity: async () => {
      const n = await count(client, `SELECT (SELECT count(*) FROM booking_teams WHERE account_id=$1 AND people>1)
        +(SELECT count(*) FROM offering_booking_fees f JOIN content_offerings o ON o.id=f.offering_id WHERE o.account_id=$1 AND f.clients_at_once>1) AS n`, [accountId]);
      return n === 0 ? null : 'Clients can book you one at a time only. Bookings already made stay.';
    },
    promoteCredit: async () => 'Promote credit follows the smaller plan from that day. Credit you have not used can’t be kept.',
  };
  const listings = async (kind: 'product' | 'service', limit: number) => {
    const n = await count(client, "SELECT count(*) AS n FROM content_offerings WHERE account_id=$1 AND kind=$2 AND status='active'", [accountId, kind]);
    if (n !== null && n <= limit) return null;
    return `${n === null ? `Your ${kind}s stay` : `You list ${many(n, kind)} and ${to} allows ${limit.toLocaleString('en-GB')}. They all stay`} listed, but you can’t add another until you are below the limit.`;
  };
  // One after another: a dozen counts at once would take a dozen database connections for one page.
  const told: (string | null)[] = [];
  for (const row of review.losses) told.push(await (tell[row.key]?.(Number(row.to)) ?? null));
  const lost = (...keys: string[]) => review.losses.some((row) => keys.includes(row.key));
  return [
    ...told.filter((line): line is string => line !== null),
    ...(lost('privatePosts', 'chosenPeople', 'privateLink', 'privateNarration') ? ['What is already private stays private. You can’t choose those settings for anything new.'] : []),
    ...(lost('articleGenerations', 'narrationMinutes', 'videoPublications') ? ['The smaller monthly limits count what you have already used that month.'] : []),
  ];
}

