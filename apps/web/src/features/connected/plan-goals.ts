import { planMoney } from "./plan-review.ts";

// The plans page leads with three plans, each named by what a person wants to do (M-203, roadmap
// P2-5). The other plans stay on sale, one press away. This file holds words only: every number,
// price and feature below a goal comes from the server's plan settings, so a card cannot promise
// more than the plan gives.

/** In the order of the ladder. */
export const LEAD_PLANS = ["Basic", "Pro", "Max"] as const;

export const PLAN_GOAL: Record<string, string> = {
  Free: "Post and be found, at no cost",
  Basic: "Show more of what I do",
  Plus: "Show my services on other people’s posts",
  Pro: "Work with clients full time",
  Max: "Run a busy business",
  Ultra: "Have the most of everything",
};

/** What each goal needs, most important first. Keys of the server's allowances and features. */
const POINTS: Record<string, readonly string[]> = {
  Free: ["activeServices", "activeProducts", "storageGb"],
  Basic: ["activeServices", "activeProducts", "privatePosts"],
  Plus: ["attachmentsOnOthers", "activeServices", "bookingHours"],
  Pro: ["activeServices", "bookingCapacity", "insightsAudience", "offeringVideo"],
  Max: ["organizationSeats", "activeServices", "promoteCredit", "bookingWhatsapp", "insightsAudience"],
  Ultra: ["organizationSeats", "activeServices", "promoteCredit", "storageGb"],
};
const COUNT: Record<string, (n: string, one: boolean) => string> = {
  activeServices: (n, one) => `${n} active ${one ? "service" : "services"}`,
  activeProducts: (n, one) => `${n} active ${one ? "product" : "products"}`,
  organizationSeats: (n, one) => `${n} team ${one ? "seat" : "seats"}`,
  attachmentsOnOthers: (n, one) => `${n} ${one ? "service" : "services"} on others’ posts`,
  storageGb: n => `${n} GB of storage`,
};

type Source<P extends string> = {
  plans: readonly { plan: P; allowances: Record<string, number> }[];
  features?: readonly { key: string; label: string; from: P | null }[];
  business?: { currency: string; promoteCreditMinor: Partial<Record<P, number>> };
};

/**
 * The lines under a goal. Anything the settings do not give this plan is left out, and so are team
 * seats for a personal account: only an organisation can give them out.
 */
export function planPoints<P extends string>(order: readonly P[], data: Source<P>, plan: P, organisation: boolean): string[] {
  const allowances = data.plans.find(entry => entry.plan === plan)?.allowances ?? {};
  return (POINTS[plan] ?? []).flatMap(key => {
    if (key === "organizationSeats" && !organisation) return [];
    if (key === "promoteCredit") {
      const credit = data.business?.promoteCreditMinor[plan] ?? 0;
      return credit > 0 ? [`${planMoney(data.business!.currency, credit / 100)} of Promote credit each month`] : [];
    }
    if (COUNT[key]) {
      const n = allowances[key] ?? 0;
      return n > 0 ? [COUNT[key](n.toLocaleString(), n === 1)] : [];
    }
    const feature = data.features?.find(row => row.key === key);
    return feature?.from && order.indexOf(plan) >= order.indexOf(feature.from) ? [feature.label] : [];
  });
}

/** The plans shown first, and the rest. A member's own paid plan always stands with the first ones. */
export function splitPlans<P extends string>(choices: readonly P[], current: P): { first: P[]; others: P[] } {
  const leads = (plan: P) => (LEAD_PLANS as readonly string[]).includes(plan) || (plan === current && plan !== "Free");
  const first = choices.filter(leads);
  // Should none of the three be offered one day, nothing is hidden.
  return first.length ? { first, others: choices.filter(plan => !leads(plan)) } : { first: [...choices], others: [] };
}
