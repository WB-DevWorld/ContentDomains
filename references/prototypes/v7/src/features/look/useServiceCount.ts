"use client";
import type { Look } from "@/data/catalog";
import { hiddenObjectIds } from "../activity/activity-store";
import { getAttachedServices } from "@/data/services";
import { useFollow } from "@/features/social/SocialActions";
import { activePlacements } from "@/features/listings/storage";
import { useListingChanges } from "@/features/listings/useListings";

export function useServiceCount(look: Look) {
  const { blockedPeers } = useFollow();
  const revision = useListingChanges();
  const fixture = getAttachedServices(look.slug);
  const hiddenOffers = new Set(revision ? hiddenObjectIds("offer") : []);
  const hiddenAttachments = new Set(
    revision ? hiddenObjectIds("attachment") : [],
  );
  const alternatives = fixture.alternatives.filter(
    (service) =>
      !blockedPeers.includes(service.makerSlug) &&
      !hiddenOffers.has(service.id) &&
      !hiddenAttachments.has(look.slug + "/" + service.id),
  );
  const original =
    fixture.original &&
    !hiddenOffers.has(fixture.original.id) &&
    !blockedPeers.includes(fixture.original.makerSlug);
  const attached = revision
    ? activePlacements({
        id: look.slug,
        ownerId: look.makerSlug,
        category: look.category,
        locality: look.area,
        country: "GH",
      })
    : [];
  return alternatives.length + Number(Boolean(original)) + attached.length;
}
