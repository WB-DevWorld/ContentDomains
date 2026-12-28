import { ApiError, errorText } from "./api.ts";

// The words of a plan change (M-190). The server works out what changes; this file only says it,
// so every place that changes a plan (Membership, the pilot month, Data & Intelligence) says the same.

export type Money = { amount: number; shown: number };
export type PlanChange = { key: string; label: string; kind: "number" | "money" | "feature"; from: number | boolean; to: number | boolean };
export type PlanSide = { plan: string; per: string | null; price: Money | null; setByStaff?: boolean };
export type PlanReview = {
  type: "start" | "upgrade" | "downgrade" | "interval" | "renew" | "cancel" | "keep";
  from: PlanSide; to: PlanSide; currency: string; shownCurrency: string;
  payNow: (Money & { kind: string; whole: Money | null; daysLeft: number; daysInPeriod: number }) | null;
  starts: "payment" | "now" | "date" | "date_and_payment"; startsAt: string | null;
  covers: { from: string; to: string } | null;
  nextPayment: { at: string; price: Money } | null;
  overYear: { from: Money; to: Money } | null;
  graceDays: number; keepUntil: string | null;
  gains: PlanChange[]; losses: PlanChange[];
  replaces: { scheduled: { plan: string; per: string } | null; payment: { plan: string; price: Money } | null };
};
export type Agreed = { id: string; at: string; digest: string };
export type Reviewed = { review: PlanReview; effects: string[]; agreed: Agreed };

export const planDate = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
export const planMoney = (currency: string, amount: number) => `${currency} ${amount.toLocaleString(undefined, { minimumFractionDigits: amount % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
/** The same words as "This month" on Membership, so a member can match what they used to what a plan gives. */
export const ALLOWANCE_LABEL: Record<string, string> = { articleGenerations: "AI-written articles per month", videoPublications: "Videos in posts per month" };

const PAID_BY: Record<string, string> = { "a month": "monthly", "a quarter": "quarterly", "a year": "yearly" };
const paidBy = (per: string | null) => (per && PAID_BY[per]) || per || "";

/** What the member sees, and what is charged when that is another currency (M-129). */
export function priceText(review: Pick<PlanReview, "currency" | "shownCurrency">, price: Money, withCharge = true) {
  const shown = planMoney(review.shownCurrency, price.shown);
  return review.shownCurrency === review.currency || !withCharge ? shown : `${shown} (charged as ${planMoney(review.currency, price.amount)})`;
}

export function reviewTitle({ type, from, to }: PlanReview) {
  if (type === "cancel") return `Cancel your ${from.plan} plan?`;
  if (type === "keep") return `Keep ${from.plan}?`;
  if (type === "renew") return from.setByStaff ? `Pay for ${to.plan}?` : `Renew ${to.plan}?`;
  if (type === "interval") return `Pay for ${to.plan} ${paidBy(to.per)}?`;
  if (type === "upgrade") return `Upgrade to ${to.plan}?`;
  if (type === "downgrade") return `Move down to ${to.plan}?`;
  return `Start ${to.plan}?`;
}

/** When it happens, in one or two sentences. It is the first thing under the title. */
export function whenText(review: PlanReview) {
  const { type, from, to, starts, startsAt, covers } = review;
  if (type === "keep") return `Your ${from.plan} plan carries on, and the change you had planned is dropped. There is nothing to pay now.`;
  if (starts === "payment") {
    if (type === "renew" && covers) return `${to.plan} continues through ${planDate(covers.to)} once your payment is confirmed.`;
    return `${to.plan} starts as soon as your payment is confirmed. Until then nothing changes.`;
  }
  if (starts === "now" || !startsAt) return type === "cancel" ? "Your paid period is over, so your account moves to Free within a few minutes of confirming." : `${to.plan} starts as soon as you confirm.`;
  const day = planDate(startsAt);
  if (type === "cancel") return `You keep everything in ${from.plan} until ${day}. Then your account moves to Free. There is nothing to pay.`;
  if (starts === "date_and_payment") return `You keep ${from.plan} until ${day}. ${to.plan} can start then, once you have paid for it. There is nothing to pay today.`;
  if (type === "interval") return `You keep ${from.plan} as it is until ${day}. From then you pay ${paidBy(to.per)}. There is nothing to pay today.`;
  return `You keep everything in ${from.plan} until ${day}. ${to.plan} starts that day. There is nothing to pay today.`;
}

export function confirmLabel(review: PlanReview, fromWallet: boolean) {
  if (review.type === "cancel") return "Cancel my plan";
  if (review.type === "keep") return `Keep ${review.from.plan}`;
  if (review.payNow && review.payNow.amount > 0) return fromWallet ? `Confirm and pay ${planMoney(review.currency, review.payNow.amount)}` : "Confirm and go to payment";
  return "Confirm change";
}

export function declineLabel({ type, from }: PlanReview) {
  if (type === "renew" || type === "keep") return "Not now";
  return from.plan === "Free" ? "Stay on Free" : from.plan === "No plan" ? "Not now" : "Keep current plan";
}

/** The label of the button that opens the review. It never sounds as if the press itself pays. */
export function openLabel({ type, from, to }: PlanReview) {
  if (type === "cancel") return "Cancel my plan";
  if (type === "keep") return `Keep ${from.plan}`;
  if (type === "renew") return from.setByStaff ? `Pay for ${to.plan}` : `Renew ${to.plan}`;
  if (type === "interval") return `Pay ${paidBy(to.per)} instead`;
  if (type === "upgrade") return `Upgrade to ${to.plan}`;
  if (type === "downgrade") return `Move down to ${to.plan}`;
  return `Choose ${to.plan}`;
}

/** How a part-period price is made up, or null when a whole period is charged. */
export function partText(review: PlanReview) {
  const pay = review.payNow;
  if (!pay?.whole) return null;
  const whole = priceText(review, pay.whole, false);
  const days = `${pay.daysLeft} of ${pay.daysInPeriod} days`;
  return pay.kind === "upgrade" ? `The price difference is ${whole}. You pay only for the ${days} left in this period.` : `The full price is ${whole}. You pay only for the ${days} left in this period, and nothing for the time you were away.`;
}

export function changeValue(change: PlanChange, value: number | boolean) {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return value === 0 ? "None" : change.kind === "money" ? planMoney("GHS", value) : value.toLocaleString();
}

/** The review itself could not be fetched. Nothing was sent, so there is nothing to be unsure about. */
export function lookFailure(error: unknown) {
  return error instanceof ApiError && error.status === 0 ? "We could not reach Matlao, so we cannot show this change. Check your connection and try again." : failure(error).text;
}

/** After a failure: what to say, and whether pressing again safely repeats the same confirmation. */
export function failure(error: unknown): { text: string; again: boolean } {
  if (error instanceof ApiError) {
    // The answer was lost, not refused. The same confirmation never pays twice, so it is safe to repeat.
    if (error.status === 0) return { text: "We could not reach Matlao, so we do not know yet if this went through. Check your connection and confirm again. You will not be charged twice.", again: true };
    if (error.code === "plan_payment_preparing") return { text: error.message, again: true };
    if (error.status === 401) return { text: "Your session has expired and your plan was not changed. Sign in again, then come back to this page.", again: false };
    // The billing service's own words say whether anything was charged; the general sentence would hide them.
    const said = error.status === 503 && error.details && typeof error.details === "object" ? (error.details as { message?: unknown }).message : null;
    if (typeof said === "string" && said.length <= 300 && !/[<>]/.test(said)) return { text: said, again: false };
  }
  return { text: errorText(error), again: false };
}
