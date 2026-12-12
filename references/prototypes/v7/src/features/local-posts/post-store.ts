import {
  atLeast,
  hasFineLocality,
  ownOfferAllowed,
  type OwnOffer,
  type Plan,
} from "../matlao/policy.ts";
import {
  validStylingCredit,
  type StylingCredit,
} from "../studio/styling-credit.ts";
import { hiddenPostIds, activityChange } from "../activity/activity-store.ts";
import { enrichmentKey, newEnrichmentJob } from "../enrichment/model.ts";
import { assessTranscript } from "./writing-model.ts";
import { readProfileListing } from "../listings/storage.ts";
import { isBlocked } from "../account/follows.ts";
import { getAccount, getActorId, getActorPlan } from "../account/actor.ts";
import { resolvePlace, type Place } from "../studio/places.ts";
import {
  currentVideoLedger,
  monthlyVideoUses,
  type VideoLedger,
} from "../studio/quota.ts";
import {
  narrationConsentKey,
  narrationHistory,
  narrationItemKey,
} from "../studio/narration-reuse.ts";
import { libraryBlobKey } from "../studio/library-store.ts";
import { freshDraft, type Draft } from "../studio/draft-store.ts";
import { openStore, storeName } from "../studio/local-db.ts";
import { hasRequiredDuration } from "../studio/narration.ts";

export interface DevicePost {
  id: string;
  ownerId?: string;
  category?: string;
  stylingCredit?: StylingCredit;
  sampleMedia?: boolean;
  place?: Place;
  publicTranscript?: string;
  deviceVisible?: boolean;
  publishedArticle?: string;
  articleOrigin?: "creator" | "transcript";
  mediaId?: string;
  previewPlan?: Plan;
  attachedOffer?: OwnOffer | null;
  refuseAlternatives?: boolean;
  narrationId?: string;
  privateNarration?: boolean;
  domain?: "Hair";
  title: string;
  caption: string;
  alt: string;
  mediaKind: Draft["mediaKind"];
  collection: string;
  country: string;
  locality: string;
  seconds: number;
  createdAt: number;
  updatedAt: number;
  revision: number;
  sourceRevision: number;
}

const metaPrefix = "post-details:";
const metaKey = (id: string) => metaPrefix + id;
const assetKey = (id: string, kind: "media" | "narration") =>
  "post-" + kind + ":" + id;
const receiptKey = (revision: number) => "post-receipt:" + revision;
const syncEvent = "mane-device-posts-changed";

export function notifyPostsChanged() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(syncEvent));
  try {
    const channel = new BroadcastChannel(syncEvent);
    channel.postMessage("changed");
    channel.close();
  } catch {
    // On browsers without BroadcastChannel, returning to the tab refreshes it.
  }
}

export function observePosts(onChange: () => void) {
  const visible = () => {
    if (!document.hidden) onChange();
  };
  window.addEventListener(syncEvent, onChange);
  window.addEventListener(activityChange, onChange);
  window.addEventListener("storage", onChange);
  window.addEventListener("pageshow", onChange);
  document.addEventListener("visibilitychange", visible);
  let channel: BroadcastChannel | undefined;
  try {
    channel = new BroadcastChannel(syncEvent);
    channel.onmessage = onChange;
  } catch {
    /* same-tab updates still work */
  }
  return () => {
    window.removeEventListener(syncEvent, onChange);
    window.removeEventListener(activityChange, onChange);
    window.removeEventListener("storage", onChange);
    window.removeEventListener("pageshow", onChange);
    document.removeEventListener("visibilitychange", visible);
    channel?.close();
  };
}

// All mutations retain the draft, post metadata, blobs and receipt in one database
// transaction. Retry of the same ready revision returns the same post across tabs.
export async function addReadyDraftToFeed(
  expectedRevision: number,
): Promise<string> {
  const ownerId = typeof window === "undefined" ? "personal" : getActorId();
  if (ownerId === "guest") throw new Error("Choose an account before posting.");
  const db = await openStore();
  try {
    const id = await new Promise<string>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      const receipt = store.get(receiptKey(expectedRevision));
      let id = "";
      let problem: Error | undefined;
      receipt.onsuccess = () => {
        if (typeof receipt.result === "string") {
          id = receipt.result;
          return;
        }
        const metadata = store.get("details");
        metadata.onsuccess = () => {
          const draft = metadata.result as
            | (Omit<Draft, "media" | "narration"> & { revision: number })
            | undefined;
          if (!draft || draft.revision !== expectedRevision) {
            problem = new Error(
              "This draft changed in another tab. Reopen the saved draft.",
            );
            tx.abort();
            return;
          }
          const media = store.get(
            draft.mediaId ? libraryBlobKey(draft.mediaId) : "media",
          );
          const narration = store.get(
            draft.narrationId ? libraryBlobKey(draft.narrationId) : "narration",
          );
          const narrationItem = draft.narrationId
            ? store.get(narrationItemKey(draft.narrationId))
            : undefined;
          const ledger = store.get("video-uses");
          const history = store.getAll(
            IDBKeyRange.bound(metaPrefix, metaPrefix + "\uffff"),
          );
          history.onsuccess = () => {
            const plan =
              typeof window === "undefined"
                ? (draft.plan ?? "Free")
                : getActorPlan(ownerId);
            const place = resolvePlace(
              draft.country,
              draft.locality,
              draft.localityParent,
            );
            if (!validStylingCredit(draft.stylingCredit)) {
              problem = new Error(
                "Enter the stylist or salon name, or leave the credit unspecified.",
              );
              tx.abort();
              return;
            }
            if (
              !draft.ready ||
              !draft.rights ||
              !place ||
              (draft.privateNarration && !atLeast(plan ?? "Free", "Pro")) ||
              !draft.collection ||
              !draft.collections.includes(draft.collection) ||
              !hasRequiredDuration(draft.seconds, plan) ||
              !(media.result instanceof Blob) ||
              !media.result.size ||
              !(narration.result instanceof Blob) ||
              !narration.result.size
            ) {
              problem = new Error(
                "Finish the media, narration, location and collection before adding your post.",
              );
              tx.abort();
              return;
            }
            const restricted =
              draft.narrationMarkedPrivate ||
              narrationHistory(
                draft.narrationId,
                narrationItem?.result,
                history.result,
              ) !== "clear";
            if (
              !draft.privateNarration &&
              restricted &&
              draft.publicNarrationConsentFor !==
                narrationConsentKey(draft.narrationId)
            ) {
              problem = new Error(
                "Confirm public reuse of this recording for this post in the Narration step.",
              );
              tx.abort();
              return;
            }
            if (draft.privateNarration && narrationItem?.result)
              store.put(
                { ...narrationItem.result, narrationHistory: "private" },
                narrationItemKey(draft.narrationId),
              );
            id = crypto.randomUUID();
            const now = Date.now();
            const usage = currentVideoLedger(
              ledger.result as VideoLedger | undefined,
              now,
              history.result,
            );
            if (
              draft.mediaKind === "video" &&
              usage.used >= monthlyVideoUses[plan]
            ) {
              problem = new Error(
                "Your monthly video publication allowance is used. Save this draft or publish a photo.",
              );
              tx.abort();
              return;
            }
            if (draft.mediaKind === "video") usage.used++;
            store.put(usage, "video-uses");
            const post: DevicePost = {
              id,
              ownerId,
              place,
              deviceVisible: true,
              category: draft.category ?? "",
              stylingCredit: draft.stylingCredit,
              sampleMedia: draft.sampleMedia,
              publicTranscript: draft.privateNarration
                ? undefined
                : draft.transcript?.trim(),
              mediaId: draft.mediaId,
              previewPlan: plan,
              narrationId: draft.narrationId,
              privateNarration: draft.privateNarration,
              domain: draft.domain ?? "Hair",
              title: draft.title.trim(),
              alt: draft.alt.trim(),
              caption: (draft.caption ?? "").trim(),
              collection: draft.collection,
              country: draft.country,
              locality: place.name,
              mediaKind: draft.mediaKind,
              seconds: draft.seconds,
              createdAt: now,
              updatedAt: now,
              revision: 1,
              sourceRevision: expectedRevision,
            };
            store.add(post, metaKey(id));
            store.add(
              newEnrichmentJob(
                post,
                !post.privateNarration && draft.autoPublishTranscript === true,
              ),
              enrichmentKey(id),
            );
            store.add(
              assessTranscript(
                draft.transcript ?? "",
                draft.privateNarration,
                draft.useTranscript === true,
              ),
              "post-writing:" + id,
            );
            if (draft.transcript?.trim())
              store.add(
                draft.transcript.trim(),
                "post-source-transcript:" + id,
              );
            if (draft.context?.trim())
              store.add(draft.context.trim(), "post-private-context:" + id);
            if (!draft.mediaId) store.add(media.result, assetKey(id, "media"));
            if (!draft.narrationId)
              store.add(narration.result, assetKey(id, "narration"));
            store.add(id, receiptKey(expectedRevision));
            const {
              media: unusedMedia,
              narration: unusedVoice,
              ...newDetails
            } = freshDraft();
            store.put(
              {
                ...newDetails,
                collections: draft.collections,
                plan,
                revision: expectedRevision + 1,
              },
              "details",
            );
            store.delete("media");
            store.delete("narration");
          };
        };
      };
      tx.oncomplete = () => resolve(id);
      tx.onerror = tx.onabort = () =>
        reject(problem ?? tx.error ?? new Error("Could not add this post."));
    });
    notifyPostsChanged();
    return id;
  } finally {
    db.close();
  }
}

export async function listDevicePosts(owner?: string): Promise<DevicePost[]> {
  const viewer = typeof window === "undefined" ? "personal" : getActorId();
  if (owner && (getAccount(owner).id === "guest" || isBlocked(viewer, owner)))
    return [];
  const hidden = new Set(hiddenPostIds());
  const db = await openStore(owner);
  try {
    return await new Promise((resolve, reject) => {
      const request = db
        .transaction(storeName)
        .objectStore(storeName)
        .getAll(IDBKeyRange.bound(metaPrefix, metaPrefix + "\uffff"));
      request.onsuccess = () =>
        resolve(
          (request.result as DevicePost[])
            .filter(
              (p) =>
                owner === undefined ||
                viewer === owner ||
                (p.deviceVisible &&
                  !hidden.has("device:" + owner + ":" + p.id)),
            )
            .map((p) => (owner && owner !== viewer ? visibleProjection(p) : p))
            .sort(
              (a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id),
            ),
        );
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function loadDeviceAsset(
  id: string,
  kind: "media" | "narration",
  owner?: string,
): Promise<Blob | undefined> {
  const viewer = typeof window === "undefined" ? "personal" : getActorId();
  if (owner && (getAccount(owner).id === "guest" || isBlocked(viewer, owner)))
    return undefined;
  const db = await openStore(owner);
  try {
    return await new Promise((resolve, reject) => {
      const store = db.transaction(storeName).objectStore(storeName);
      const metadata = store.get(metaKey(id));
      metadata.onsuccess = () => {
        const post = metadata.result as DevicePost | undefined;
        const visitor = owner && owner !== viewer;
        if (
          !post ||
          (visitor &&
            (hiddenPostIds().includes("device:" + owner + ":" + id) ||
              !post.deviceVisible ||
              (kind === "narration" &&
                (post.privateNarration || !post.publicTranscript))))
        ) {
          resolve(undefined);
          return;
        }
        const libraryId = kind === "media" ? post.mediaId : post.narrationId;
        const request = store.get(
          libraryId ? libraryBlobKey(libraryId) : assetKey(id, kind),
        );
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      };
      metadata.onerror = () => reject(metadata.error);
    });
  } finally {
    db.close();
  }
}

export async function changeDevicePost(
  post: DevicePost,
  changes:
    | {
        title: string;
        caption: string;
        alt: string;
        stylingCredit?: StylingCredit;
      }
    | { offer: OwnOffer | null; refuseAlternatives: boolean }
    | "remove",
) {
  const db = await openStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      const query = store.get(metaKey(post.id));
      let problem: Error | undefined;
      query.onsuccess = () => {
        const current: DevicePost | undefined = query.result;
        if (!current && changes === "remove") return;
        if (!current || current.revision !== post.revision) {
          problem = new Error(
            "This post changed in another tab. Reopen it before editing.",
          );
          tx.abort();
          return;
        }
        if (changes === "remove") {
          removePostRecords(store, current);
        } else if ("offer" in changes) {
          const plan =
            typeof window === "undefined"
              ? (current.previewPlan ?? "Free")
              : getActorPlan();
          const offer = changes.offer;
          const listing = offer?.listingId
            ? readProfileListing(offer.listingId)
            : null;
          const owner = current.ownerId ?? "personal";
          const eligible =
            !offer ||
            (offer.listingId
              ? listing?.active &&
                listing.ownerId === owner &&
                listing.kind === offer.kind &&
                listing.name === offer.name &&
                listing.country === offer.country &&
                listing.areas.includes(offer.locality) &&
                ownOfferAllowed(
                  plan,
                  offer,
                  listing.country,
                  Boolean(listing.image),
                )
              : ownOfferAllowed(
                  plan,
                  offer,
                  offer.country ?? current.country,
                  current.mediaKind === "image",
                ));
          if (!eligible) {
            problem = new Error(
              "Choose an eligible active offering you own, with a photo and fine locality.",
            );
            tx.abort();
            return;
          }
          store.put(
            {
              ...current,
              attachedOffer: changes.offer,
              refuseAlternatives:
                atLeast(plan, "Pro") && changes.refuseAlternatives,
              revision: current.revision + 1,
              updatedAt: Date.now(),
            },
            metaKey(post.id),
          );
        } else {
          if (!validStylingCredit(changes.stylingCredit)) {
            problem = new Error(
              "Enter a stylist or salon name, or leave the credit unspecified.",
            );
            tx.abort();
            return;
          }
          store.put(
            {
              ...current,
              title: changes.title.trim(),
              ...("stylingCredit" in changes
                ? { stylingCredit: changes.stylingCredit }
                : {}),
              caption: changes.caption.trim(),
              alt: changes.alt.trim(),
              revision: current.revision + 1,
              updatedAt: Date.now(),
            },
            metaKey(post.id),
          );
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () =>
        reject(
          problem ?? tx.error ?? new Error("Device storage is unavailable."),
        );
    });
    notifyPostsChanged();
  } finally {
    db.close();
  }
}

// Delete this usage, its private inputs and derived writing in the same transaction.
// Video usage is a publication event. Removing the post keeps that debit.
export function removePostRecords(store: IDBObjectStore, post: DevicePost) {
  for (const key of [
    metaKey(post.id),
    enrichmentKey(post.id),
    "post-private-context:" + post.id,
    "post-source-transcript:" + post.id,
    "post-writing:" + post.id,
    assetKey(post.id, "media"),
    assetKey(post.id, "narration"),
    receiptKey(post.sourceRevision),
  ])
    store.delete(key);
}

export function devicePostPath(post: Pick<DevicePost, "id" | "ownerId">) {
  return (
    "/post/?owner=" +
    encodeURIComponent(post.ownerId ?? "personal") +
    "&id=" +
    encodeURIComponent(post.id)
  );
}
export async function readDevicePost(
  owner: string,
  id: string,
): Promise<DevicePost | undefined> {
  const viewer = typeof window === "undefined" ? "personal" : getActorId();
  if (getAccount(owner).id === "guest" || isBlocked(owner, viewer)) return;
  const db = await openStore(owner);
  try {
    return await new Promise((resolve, reject) => {
      const req = db
        .transaction(storeName)
        .objectStore(storeName)
        .get(metaKey(id));
      req.onsuccess = () => {
        const post: DevicePost | undefined = req.result;
        if (
          !post ||
          (owner !== viewer &&
            (!post.deviceVisible ||
              hiddenPostIds().includes("device:" + owner + ":" + id)))
        ) {
          resolve(undefined);
          return;
        }
        if (owner === viewer) {
          resolve(post);
          return;
        }
        resolve(visibleProjection(post));
      };
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

function visibleProjection(post: DevicePost) {
  const { mediaId, narrationId, publicTranscript, ...publicPost } = post;
  return {
    ...publicPost,
    publicTranscript: post.privateNarration ? undefined : publicTranscript,
  };
}
