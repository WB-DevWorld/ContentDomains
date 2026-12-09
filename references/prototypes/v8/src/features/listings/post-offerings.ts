import { getActorId, getActorPlan } from "../account/actor.ts";
import { isBlocked } from "../account/follows.ts";
import { hiddenObjectIds, hiddenPostIds } from "../activity/activity-store.ts";
import { hiddenCommercialPost } from "../membership/post-policy.ts";
import { atLeast, ownOfferAllowed, type OwnOffer } from "../matlao/policy.ts";
import {
  activePlacements,
  readProfileListing,
  type PlacementTarget,
} from "./storage.ts";

export type DeviceOfferSource = {
  offer?: OwnOffer | null;
  visible: boolean;
  photo: boolean;
};

export function readPostOfferings(
  target: PlacementTarget,
  device?: DeviceOfferSource,
) {
  if (
    (device && !device.visible) ||
    isBlocked(getActorId(), target.ownerId) ||
    hiddenCommercialPost(target.id, target.ownerId, !!device, hiddenPostIds())
  )
    return { owned: null, legacy: null, attached: [] };

  const offer = device?.offer;
  const listing = offer?.listingId ? readProfileListing(offer.listingId) : null;
  const plan = getActorPlan(target.ownerId);
  const owned =
    listing?.active &&
    listing.ownerId === target.ownerId &&
    listing.kind === offer?.kind &&
    !hiddenObjectIds("offer").includes(listing.id) &&
    (listing.kind === "product" || atLeast(plan, "Basic"))
      ? listing
      : null;
  const legacy =
    device &&
    offer &&
    !offer.listingId &&
    ownOfferAllowed(plan, offer, offer.country ?? target.country, device.photo)
      ? offer
      : null;
  return { owned, legacy, attached: activePlacements(target) };
}

export function postOfferingLinks({
  owned,
  legacy,
  attached,
}: ReturnType<typeof readPostOfferings>) {
  const kind = (owned ?? legacy)?.kind;
  return [
    ...(kind === "product"
      ? [{ label: "Product attached", hash: "#original-service" }]
      : []),
    ...(kind === "service" || attached.length
      ? [{ label: "Service available", hash: "#services" }]
      : []),
  ];
}
