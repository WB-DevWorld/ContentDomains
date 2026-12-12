import { getActorId, getActorPlan, requireActor } from "../account/actor.ts";
import { isBlocked } from "../account/follows.ts";
import { hiddenObjectIds } from "../activity/activity-store.ts";
import {
  atLeast,
  attachmentIssue,
  hasFineLocality,
  plans,
  type Plan,
} from "../matlao/policy.ts";

import { libraryBlobKey } from "../studio/library-store.ts";
import { openStore, storeName } from "../studio/local-db.ts";
import { listFineAreas, resolvePlace } from "../studio/places.ts";

export const profileCategories = [
  "Braids",
  "Natural",
  "Cuts",
  "Locs",
  "Silk press",
  "Colour",
  "Wigs",
  "Hair care",
] as const;
export type ListingKind = "service" | "product";
export type ProfileListing = {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  kind: ListingKind;
  country: string;
  areas: string[];
  description: string;
  image: string;
  imageId?: string;
  revision?: number;
  example: "own" | "concept";
  videoId?: string;
  parent?: string;
  active: boolean;
  createdAt: number;
};
export type PlacementTarget = {
  id: string;
  ownerId: string;
  category: string;
  country: string;
  locality: string;
  refuseAlternatives?: boolean;
};
type Placement = {
  target: PlacementTarget;
  ownerId: string;
  listingId: string;
  retired?: { at: number; reason: string };
  createdAt: number;
};
const listPrefix = "matlao:member-offer:v1:";
const placementPrefix = "matlao:service-placement:v1:";
export const listingChange = "matlao:listing-change";
export const allowance = (kind: ListingKind | "attachment", plan: Plan) =>
  ({
    product: [20, 40, 80, 160, 500, 1000],
    service: [0, 10, 25, 50, 150, 300],
    attachment: [0, 0, 30, 100, 300, 1000],
  })[kind][plans.indexOf(plan)];
const keyForPlacement = (target: PlacementTarget, owner: string) =>
  placementPrefix +
  [target.ownerId, target.id, owner].map(encodeURIComponent).join("/");
function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function records<T>(prefix: string): T[] {
  if (typeof window === "undefined") return [];
  try {
    return Array.from({ length: localStorage.length }, (_, index) =>
      localStorage.key(index),
    )
      .filter((k): k is string => k !== null && k.startsWith(prefix))
      .map((k) => read<T>(k))
      .filter((r): r is T => r !== null);
  } catch {
    return [];
  }
}
function changed() {
  window.dispatchEvent(new Event(listingChange));
}
export const readProfileListing = (id: string) =>
  read<ProfileListing>(listPrefix + id);
export function listProfileListings(ownerId: string) {
  return records<ProfileListing>(listPrefix)
    .filter((row) => row.ownerId === ownerId)
    .sort((a, b) => b.createdAt - a.createdAt);
}
export function knownAreas(country: string): readonly string[] {
  return listFineAreas(country);
}
export function canonicalArea(country: string, area: string) {
  const place = resolvePlace(country, area);
  return place?.status === "catalogue" ? place.name : undefined;
}
async function exclusive<T>(job: () => T | Promise<T>): Promise<T> {
  return typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request("matlao:member-commercial", job)
    : job();
}
export async function saveListing(input: ProfileListing) {
  return exclusive(async () => {
    if (!requireActor() || input.ownerId !== getActorId())
      throw new Error("Choose the account that owns this listing.");
    const previous = readProfileListing(input.id);
    if (previous && previous.ownerId !== input.ownerId)
      throw new Error("Only the owner can edit this listing.");
    const plan = getActorPlan();
    if (input.active) {
      if (
        !input.name.trim() ||
        !input.image ||
        !input.areas.length ||
        !input.description.trim() ||
        !input.areas.every((a) =>
          hasFineLocality(input.country, a, input.parent),
        )
      )
        throw new Error("Add a name, description, photo and fine locality.");
      if (!profileCategories.some((c) => c === input.category))
        throw new Error("Choose the hair category.");
      if (input.videoId && !atLeast(plan, "Pro"))
        throw new Error(
          "Remove the listing video or choose Pro to publish it.",
        );
      const count = listProfileListings(input.ownerId).filter(
        (r) => r.id !== input.id && r.active && r.kind === input.kind,
      ).length;
      if (count >= allowance(input.kind, plan))
        throw new Error(
          plan === "Free" && input.kind === "service"
            ? "Service listings start on Basic."
            : "This plan’s active listing allowance is full.",
        );
    }
    const areas = [
      ...new Set(
        input.areas.map(
          (area) => canonicalArea(input.country, area) ?? area.trim(),
        ),
      ),
    ];
    const commit = () => {
      if (
        getActorId() !== input.ownerId ||
        (input.active && input.videoId && !atLeast(getActorPlan(), "Pro"))
      ) {
        throw new Error("The active account or plan changed.");
      }
      const current = readProfileListing(input.id);
      if (
        current &&
        (current.ownerId !== input.ownerId ||
          (input.revision !== undefined &&
            (current.revision ?? 0) !== input.revision))
      ) {
        throw new Error("This offering changed. Reopen it before saving.");
      }
      localStorage.setItem(
        listPrefix + input.id,
        JSON.stringify({
          ...input,
          areas,
          revision: (current?.revision ?? 0) + 1,
        }),
      );
    };
    const media = [
      ...(input.imageId ? [{ id: input.imageId, type: "image" }] : []),
      ...(input.videoId ? [{ id: input.videoId, type: "video" }] : []),
    ];
    if (media.length) {
      // File withdrawal uses the same owner store. Keep the final existence check
      // and the synchronous listing write inside this transaction's exclusive window.
      const db = await openStore(input.ownerId);
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(storeName, "readwrite");
          const store = tx.objectStore(storeName);
          let pending = media.length;
          let cause: unknown;
          for (const reference of media) {
            const read = store.get(libraryBlobKey(reference.id));
            read.onsuccess = () => {
              try {
                if (
                  !(read.result instanceof Blob) ||
                  !read.result.type.startsWith(reference.type + "/")
                )
                  throw new Error(
                    "The listing " +
                      reference.type +
                      " was removed. Choose another file.",
                  );
                if (--pending === 0) commit();
              } catch (error) {
                cause = error;
                tx.abort();
              }
            };
          }
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(cause ?? tx.error);
        });
      } finally {
        db.close();
      }
    } else commit();
    // Retire invalid placements now; later plan/coverage changes cannot revive an edited link.
    placements()
      .filter(
        (p) =>
          p.listingId === input.id && eligibility(p.target, input, p.ownerId),
      )
      .forEach((p) => retire(p, "Listing or operating area changed"));
    changed();
  });
}
export function eligibility(
  target: PlacementTarget,
  listing: ProfileListing,
  ownerId: string,
) {
  const ownerPlan = getActorPlan(ownerId);
  const targetArea = canonicalArea(target.country, target.locality);
  const serviceAreas = listing.areas.map((a) =>
    canonicalArea(listing.country, a),
  );
  if (!listing.active || target.ownerId === ownerId)
    return "Choose an active service for another creator’s post.";
  if (!listing.image || !listing.example)
    return "Add an example of your work or a labelled concept.";
  return attachmentIssue({
    plan: ownerPlan,
    ownsService: listing.ownerId === ownerId && listing.kind === "service",
    relevant:
      listing.category === target.category &&
      profileCategories.some((c) => c === listing.category),
    permitted:
      !(
        target.refuseAlternatives &&
        atLeast(getActorPlan(target.ownerId), "Pro")
      ) && !isBlocked(target.ownerId, ownerId),
    placeResolved: Boolean(
      targetArea && serviceAreas.length && serviceAreas.every(Boolean),
    ),
    coversPostArea:
      listing.country === target.country && serviceAreas.includes(targetArea),
  });
}
const placements = () => records<Placement>(placementPrefix);
function retire(p: Placement, reason: string) {
  if (!p.retired)
    localStorage.setItem(
      keyForPlacement(p.target, p.ownerId),
      JSON.stringify({ ...p, retired: { at: Date.now(), reason } }),
    );
}
export function revalidatePlacements(target?: PlacementTarget) {
  const rows = placements()
    .filter((p) => !p.retired)
    .sort((a, b) => a.createdAt - b.createdAt);
  const used = new Map<string, number>();
  for (const row of rows) {
    const currentTarget =
      target?.id === row.target.id && target.ownerId === row.target.ownerId
        ? target
        : row.target;
    const listing = readProfileListing(row.listingId);
    const issue = listing
      ? eligibility(currentTarget, listing, row.ownerId)
      : "Listing unavailable";
    const count = used.get(row.ownerId) ?? 0;
    if (issue || count >= allowance("attachment", getActorPlan(row.ownerId)))
      retire(row, issue || "Plan placement allowance changed");
    else {
      used.set(row.ownerId, count + 1);
      if (
        target === currentTarget &&
        JSON.stringify(currentTarget) !== JSON.stringify(row.target)
      )
        localStorage.setItem(
          keyForPlacement(row.target, row.ownerId),
          JSON.stringify({ ...row, target: currentTarget }),
        );
    }
  }
}
export function ownPlacements() {
  return placements()
    .filter((p) => p.ownerId === getActorId())
    .sort((a, b) => b.createdAt - a.createdAt);
}
export function placementUrl(target: PlacementTarget) {
  return /^[a-f0-9]{8}-[a-f0-9]{4}-/i.test(target.id)
    ? "/post/?owner=" +
        encodeURIComponent(target.ownerId) +
        "&id=" +
        encodeURIComponent(target.id)
    : "/look/" + encodeURIComponent(target.id) + "/#services";
}
function validPlacement(p: Placement, target = p.target) {
  if (p.retired) return null;
  const listing = readProfileListing(p.listingId);
  return listing && !eligibility(target, listing, p.ownerId) ? listing : null;
}
export function activePlacements(target: PlacementTarget) {
  const hiddenOffers = new Set(hiddenObjectIds("offer"));
  const hiddenAttachments = new Set(hiddenObjectIds("attachment"));
  return placements()
    .filter(
      (p) =>
        p.target.id === target.id &&
        p.target.ownerId === target.ownerId &&
        !hiddenOffers.has(p.listingId) &&
        !hiddenAttachments.has(target.id + "/" + p.listingId),
    )
    .map((p) => validPlacement(p, target))
    .filter((row): row is ProfileListing => Boolean(row))
    .filter((row) => !isBlocked(getActorId(), row.ownerId));
}
export function activeCount(owner: string) {
  return placements().filter((p) => p.ownerId === owner && validPlacement(p))
    .length;
}
export async function attachService(
  target: PlacementTarget,
  listingId: string,
) {
  return exclusive(() => {
    const ownerId = getActorId();
    if (!requireActor()) return;
    const listing = readProfileListing(listingId);
    if (!listing) throw new Error("This service is unavailable.");
    if (
      hiddenObjectIds("offer").includes(listingId) ||
      hiddenObjectIds("attachment").includes(target.id + "/" + listingId)
    )
      throw new Error("This service placement is unavailable after review.");
    const issue = eligibility(target, listing, ownerId);
    if (issue) throw new Error(issue);
    const key = keyForPlacement(target, ownerId);
    revalidatePlacements(target);
    const old = read<Placement>(key);
    if (
      !(old && validPlacement(old, target)) &&
      activeCount(ownerId) >= allowance("attachment", getActorPlan())
    )
      throw new Error(
        "Your active placement allowance is full. Remove another placement first.",
      );
    localStorage.setItem(
      key,
      JSON.stringify({
        target,
        listingId,
        ownerId,
        createdAt: Date.now(),
      } satisfies Placement),
    );
    changed();
  });
}
export function removePlacement(target: PlacementTarget) {
  if (!requireActor()) return;
  const row = read<Placement>(keyForPlacement(target, getActorId()));
  if (row) retire(row, "Removed by provider");
  changed();
}
