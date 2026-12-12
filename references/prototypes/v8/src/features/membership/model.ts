import {
  campaignBalance,
  type DeliveryBatch,
  type Beneficiary,
} from "./campaign-ledger.ts";
import { plans, type Plan } from "../matlao/policy.ts";

export function selectablePlans(current: Plan) {
  return plans.filter((plan) => plan !== "Free" || current !== "Free");
}
export function membershipMenuLabel(actorId: string, plan: Plan) {
  if (actorId === "guest") return null;
  return plan === "Free" ? "Upgrade" : "Manage membership";
}

export const day = 86400000;
export const intervals = ["Monthly", "Quarterly", "Annual"] as const;
export type Interval = (typeof intervals)[number];
export const reminders = [-7, -3, -1, 0, 2, 3, 5, 7] as const;
const months = { Monthly: 1, Quarterly: 3, Annual: 12 } as const;
const proposedGhs = {
  Monthly: [0, 40, 80, 150, 300, 600],
  Quarterly: [0, 108, 216, 405, 810, 1620],
  Annual: [0, 384, 768, 1440, 2880, 5760],
};
export function price(plan: Plan, interval: Interval) {
  return proposedGhs[interval][plans.indexOf(plan)];
}

export const planFeatures: Record<Plan, string> = {
  Free: "Build collections and attach your own product. Follow 20 eligible accounts to receive new followers.",
  Basic: "Introduce services and attach one to your own post.",
  Plus: "Attach your service to relevant work in a different locality.",
  Pro: "Choose private narration, add listing video and control service attachments.",
  Max: "Offer relevant services in the same locality and activate Featured members.",
  Ultra:
    "Publish with 30 seconds of narration and feature a pair of new posts.",
};
export const allowances = [
  ["Storage (GB)", 1, 3, 8, 20, 50, 100],
  ["Article generations per month", 20, 40, 80, 160, 320, 600],
  ["Narration minutes per month", 40, 80, 160, 320, 640, 1200],
  ["Video publications per month", 10, 10, 10, 30, 80, 160],
  ["Active products", 20, 40, 80, 160, 500, 1000],
  ["Active services", 0, 10, 25, 50, 150, 300],
  ["Services attached to others’ posts", 0, 0, 30, 100, 300, 1000],
  ["Organization seats", 1, 2, 3, 5, 10, 20],
  ["Featured activations per month", 0, 0, 0, 0, 20, 60],
] as const;

export type Membership = {
  plan: Plan;
  interval: Interval;
  anchor: number;
  paidPeriods: number;
  scheduledFree: boolean;
  nextTerm?: {
    plan: Exclude<Plan, "Free">;
    interval: Interval;
    terms: "ghana-preview-v1";
  };
  anniversaryDay?: number;
};
export function dueAt(m: Membership, period = m.paidPeriods) {
  const date = new Date(m.anchor);
  const targetDay = m.anniversaryDay ?? date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months[m.interval] * period);
  const lastDay = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  date.setUTCDate(Math.min(targetDay, lastDay));
  return date.getTime();
}
export function effectivePlan(m: Membership | null, now: number): Plan {
  if (!m || now >= dueAt(m) + (m.scheduledFree ? 0 : 7 * day)) return "Free";
  if (
    now >= dueAt(m) &&
    m.nextTerm &&
    plans.indexOf(m.nextTerm.plan) < plans.indexOf(m.plan)
  )
    return m.nextTerm.plan;
  return m.plan;
}
export function renewalQuote(m: Membership, now: number) {
  let nextPeriod = m.paidPeriods + 1;
  while (dueAt(m, nextPeriod) <= now) nextPeriod++;
  const starts = dueAt(m, nextPeriod - 1);
  const ends = dueAt(m, nextPeriod);
  const fraction =
    nextPeriod === m.paidPeriods + 1 ? 1 : (ends - now) / (ends - starts);
  return {
    amount: Math.round(price(m.plan, m.interval) * fraction * 100) / 100,
    nextPeriod,
    ends,
  };
}
export function scheduleTerm(
  m: Membership,
  plan: Plan,
  interval: Interval,
  now: number,
): Membership {
  if (now >= dueAt(m))
    throw new Error("This period has ended. Review the renewal first.");
  if (plan === "Free")
    return { ...m, scheduledFree: true, nextTerm: undefined };
  if (plan === m.plan && interval === m.interval)
    return { ...m, scheduledFree: false, nextTerm: undefined };
  return {
    ...m,
    scheduledFree: false,
    nextTerm: { plan, interval, terms: "ghana-preview-v1" },
  };
}

export function termRenewal(m: Membership, now: number) {
  if (m.scheduledFree)
    throw new Error("A cancellation is scheduled for this period.");
  const pending = m.nextTerm;
  if (!pending) {
    const quote = renewalQuote(m, now);
    return { ...quote, membership: { ...m, paidPeriods: quote.nextPeriod } };
  }
  const boundary = dueAt(m);
  const next: Membership = {
    plan: pending.plan,
    interval: pending.interval,
    anchor: boundary,
    anniversaryDay: m.anniversaryDay ?? new Date(m.anchor).getUTCDate(),
    paidPeriods: 0,
    scheduledFree: false,
  };
  const quote = renewalQuote(next, Math.max(now, boundary));
  return { ...quote, membership: { ...next, paidPeriods: quote.nextPeriod } };
}

export function changeQuote(
  previous: Membership | undefined,
  plan: Plan,
  interval: Interval,
  now: number,
) {
  if (!previous)
    return {
      amount: price(plan, interval),
      membership: {
        plan,
        interval,
        anchor: now,
        paidPeriods: 1,
        scheduledFree: false,
      } satisfies Membership,
    };
  if (previous.interval !== interval)
    throw new Error("Choose the existing billing interval for this change.");
  const due = dueAt(previous);
  const revised = {
    ...previous,
    plan,
    scheduledFree: false,
    nextTerm: undefined,
  };
  if (now >= due) {
    const quote = renewalQuote(revised, now);
    return {
      amount: quote.amount,
      membership: { ...revised, paidPeriods: quote.nextPeriod },
    };
  }
  const remaining =
    (due - now) / (due - dueAt(previous, previous.paidPeriods - 1));
  return {
    amount: Math.max(
      0,
      Math.round(
        (price(plan, interval) - price(previous.plan, interval)) *
          remaining *
          100,
      ) / 100,
    ),
    membership: revised,
  };
}
export type PostRef = {
  id: string;
  owner?: string;
  title: string;
  creator: string;
  href: string;
  category: string;
  country: string;
  area: string;
  own: boolean;
  published?: number;
  image?: string;
};
export type Feature = { post: PostRef; at: number };
export function activationIssue(
  plan: Plan,
  post: PostRef,
  history: Feature[],
  now: number,
) {
  if (plan !== "Max" && plan !== "Ultra")
    return "Featured members starts on Max.";
  if (
    !post.own ||
    !post.published ||
    post.published > now ||
    now - post.published >= day
  )
    return "Publish a new post and activate within 24 hours.";
  if (history.some((f) => f.post.id === post.id))
    return "This publication has already funded a window.";
  const today = new Date(now).toISOString().slice(0, 10);
  const dates = history.map((f) => new Date(f.at).toISOString());
  if (
    dates.filter((d) => d.startsWith(today)).length >= (plan === "Max" ? 1 : 2)
  )
    return "Your daily activation allowance is used (GMT).";
  if (
    dates.filter((d) => d.startsWith(today.slice(0, 7))).length >=
    (plan === "Max" ? 20 : 60)
  )
    return "Your monthly activation allowance is used (GMT).";
  return null;
}
export type Campaign = {
  id: string;
  payer: string;
  payerName: string;
  post: PostRef;
  country: string;
  area: string;
  budget: number;
  beneficiary: boolean;
  beneficiaryAccount?: Beneficiary;
  delivery?: DeliveryBatch[];
  status: "In review" | "Approved" | "Declined" | "Settled";
  created: number;
  start?: number;
  extended?: boolean;
  refund?: number;
  reason?: string;
};
// Model units are thousandths of a US dollar. No currency conversion is implied.
export function campaignBudget(input: string): number | null {
  if (!/^\d+(?:\.\d{1,2})?$/.test(input)) return null;
  const [whole, cents = ""] = input.split(".");
  const units = Number(whole) * 1000 + Number(cents.padEnd(2, "0")) * 10;
  return Number.isSafeInteger(units) && units >= 1000 ? units : null;
}

// A qualifying impression holds up to 6b until attribution closes. An enquiry replaces a click.
export type ModelEvent = {
  at: number;
  outcome: "impression" | "click" | "enquiry";
};
export function ledgerBalance(
  budget: number,
  events: ModelEvent[],
  now: number,
  allowEnquiries: boolean,
) {
  const maximum = allowEnquiries ? 6 : 4;
  let spent = 0,
    reserved = 0;
  for (const event of events) {
    const charge =
      event.outcome === "enquiry" ? 6 : event.outcome === "click" ? 4 : 1;
    spent += charge;
    if (now < event.at + day) reserved += Math.max(0, maximum - charge);
  }
  return { spent, reserved, available: budget - spent - reserved };
}
export function admitImpression(
  budget: number,
  events: ModelEvent[],
  now: number,
  allowEnquiries: boolean,
): ModelEvent[] {
  if (
    ledgerBalance(budget, events, now, allowEnquiries).available <
    (allowEnquiries ? 6 : 4)
  )
    throw new Error(
      "The remaining unreserved budget cannot fund another impression.",
    );
  return [...events, { at: now, outcome: "impression" }];
}
export function attributeEvent(
  events: ModelEvent[],
  index: number,
  next: "click" | "enquiry",
  now: number,
  eligibleBeneficiary: boolean,
): ModelEvent[] {
  const event = events[index];
  if (
    !event ||
    now < event.at ||
    now >= event.at + day ||
    (next === "enquiry" && !eligibleBeneficiary)
  )
    return events;
  if (event.outcome === "enquiry" || event.outcome === next) return events;
  return events.map((item, i) =>
    i === index ? { ...item, outcome: next } : item,
  );
}
export function guaranteedImpressions(budget: number) {
  return Math.floor(budget / 6);
}
export function settlement(
  budget: number,
  impressions: number,
  clicks: number,
  enquiries: number,
) {
  if (
    ![budget, impressions, clicks, enquiries].every(
      (v) => Number.isSafeInteger(v) && v >= 0,
    ) ||
    clicks + enquiries > impressions
  )
    throw new Error("Each impression can have only one highest outcome.");
  const spent = impressions + 3 * clicks + 5 * enquiries;
  if (spent > budget)
    throw new Error("The proposed charges exceed the campaign cap.");
  return {
    spent,
    refund:
      impressions < guaranteedImpressions(budget) ? budget : budget - spent,
  };
}
export function deadline(c: Campaign) {
  return (c.start ?? c.created) + (c.extended ? 14 : 7) * day;
}
export type ReviewRole = "Campaign reviewer" | "Finance reviewer";
export type Audit = {
  operator?: string;
  at: number;
  role: ReviewRole;
  campaign: string;
  before: string;
  after: string;
  reason: string;
};
export type Appearance = { viewer: string; at: number };
export function recentAppearances(history: Appearance[], now: number) {
  return history.filter((item) => item.at > now - 7 * day && item.at <= now);
}
export function canCountAppearance(
  history: Appearance[],
  viewer: string,
  now: number,
) {
  return (
    history.filter(
      (item) => item.viewer === viewer && item.at > now - day && item.at <= now,
    ).length < 2
  );
}
export type Member = {
  appearances?: Appearance[];
  opens?: number;
  membership?: Membership;
  features?: Feature[];
  bundled?: PostRef[];
  allowPromotion?: boolean;
};
export type Commercial = {
  accounts: Record<string, Member>;
  campaigns: Campaign[];
  audit: Audit[];
};
export const empty: Commercial = { accounts: {}, campaigns: [], audit: [] };
export function reviewCampaign(
  state: Commercial,
  id: string,
  role: ReviewRole,
  action: "approve" | "decline" | "settle",
  reason: string,
  now: number,
): Commercial {
  const c = state.campaigns.find((v) => v.id === id);
  if (!c || reason.trim().length < 3) throw new Error("Enter a review reason.");
  let update: Partial<Campaign>;
  if (action === "settle") {
    if (
      role !== "Finance reviewer" ||
      c.status !== "Approved" ||
      now < deadline(c) + 2 * day
    )
      throw new Error("This flight is not ready for reconciliation.");
    const { impressions, clicks, enquiries } = campaignBalance(c, now);
    update = {
      status: "Settled",
      refund: settlement(c.budget, impressions, clicks, enquiries).refund,
    };
  } else {
    if (role !== "Campaign reviewer" || c.status !== "In review")
      throw new Error("This review is no longer available.");
    update =
      action === "approve"
        ? { status: "Approved", start: now }
        : { status: "Declined" };
  }
  const updated = { ...c, ...update, reason: reason.trim() };
  return {
    ...state,
    campaigns: state.campaigns.map((v) => (v.id === id ? updated : v)),
    audit: [
      ...state.audit,
      {
        at: now,
        role,
        campaign: c.post.title,
        before: c.status,
        after: updated.status,
        reason: reason.trim(),
      },
    ],
  };
}
