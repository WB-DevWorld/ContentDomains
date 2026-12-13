"use client";
import Link from "next/link";

// Messages the API sends when a plan allowance or plan level blocks an action
// (privacy.ts, content.engagement.ts, content.reviews.ts, media.ts, featured.service.ts).
const PLAN_LIMIT = /\b(?:Basic|Plus|Pro|Max|Ultra) or above is required|larger plan in Membership|part of the Max and Ultra plans|allowance is full|Your plan (?:allows|does not include)/;

export function isPlanLimit(message: string | null | undefined): boolean {
  return Boolean(message && PLAN_LIMIT.test(message));
}

/** A quiet "See plans" link after an error that a larger plan would lift (M-095). */
export function PlanHint({ message }: { message: string | null | undefined }) {
  if (!isPlanLimit(message)) return null;
  return <> <Link className="ct-text-link ct-plan-hint" href="/plans/">See plans</Link></>;
}
