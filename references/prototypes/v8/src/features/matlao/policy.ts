import { hasFineLocality } from "../studio/places.ts";
export { fineAreas, hasFineLocality } from "../studio/places.ts";
export const plans = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"] as const;
export type Plan = (typeof plans)[number];

export function atLeast(plan: Plan, minimum: Plan) {
  return plans.indexOf(plan) >= plans.indexOf(minimum);
}

export function narrationMinimum(plan: Plan = "Free") {
  return plan === "Ultra" ? 30 : 60;
}

type OfferEligibility = {
  plan: Plan;
  ownsService: boolean;
  relevant: boolean;
  permitted: boolean;
  placeResolved: boolean;
  coversPostArea: boolean;
};

export function attachmentIssue(input: OfferEligibility) {
  if (!input.permitted) return "This provider cannot attach to this post.";
  if (!input.ownsService || !input.relevant)
    return "Choose a relevant service you own.";
  if (!atLeast(input.plan, "Plus"))
    return "Attaching a service to another post starts on Plus.";
  if (
    !atLeast(input.plan, "Max") &&
    (!input.placeResolved || input.coversPostArea)
  ) {
    return "Plus and Pro need an approved operating area that does not cover the post’s locality.";
  }
  return null;
}

// Only available fields belong in publishing and discovery selectors.
// Proposed fields are visible separately under /domains/.
export { availableDomainNames as domains } from "../domains/registry.ts";

export type OwnOffer = {
  listingId?: string;
  parent?: string;
  country?: string;
  kind: "product" | "service";
  name: string;
  locality: string;
};
export function ownOfferAllowed(
  plan: Plan,
  offer: OwnOffer,
  country: string,
  hasPhoto: boolean,
) {
  return Boolean(
    hasPhoto &&
    offer.name.trim() &&
    hasFineLocality(country, offer.locality, offer.parent) &&
    (offer.kind === "product" || atLeast(plan, "Basic")),
  );
}
