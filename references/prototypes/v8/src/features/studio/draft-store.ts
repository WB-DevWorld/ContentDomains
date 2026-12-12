import { looks } from "../../data/catalog.ts";
import { getActorId } from "../account/actor.ts";
import type { StylingCredit } from "./styling-credit.ts";
import type { Plan } from "../matlao/policy.ts";
import { libraryBlobKey } from "./library-store.ts";
import { narrationItemKey } from "./narration-reuse.ts";
import { openStore, storeName } from "./local-db.ts";

// Device storage is partitioned by the acting preview account.
export interface Draft {
  plan: Plan;
  stylingCredit?: StylingCredit;
  sampleMedia?: boolean;
  domain: "Hair";
  privateNarration: boolean;
  narrationMarkedPrivate?: boolean;
  publicNarrationConsentFor?: string;
  mediaId: string;
  narrationId: string;
  context: string;
  localityParent?: string;
  category?: string;
  transcript?: string;
  useTranscript?: boolean;
  autoPublishTranscript?: boolean;
  title: string;
  alt: string;
  caption: string;
  media: Blob | null;
  mediaName: string;
  mediaKind: "image" | "video";
  narration: Blob | null;
  narrationName: string;
  seconds: number;
  collections: string[];
  collection: string;
  country: string;
  locality: string;
  rights: boolean;
  step: number;
  ready: boolean;
}
export const freshDraft = (): Draft => ({
  plan: "Free",
  domain: "Hair",
  privateNarration: false,
  mediaId: "",
  narrationId: "",
  context: "",
  title: "",
  alt: "",
  caption: "",
  media: null,
  mediaName: "",
  mediaKind: "image",
  narration: null,
  narrationName: "",
  seconds: 0,
  collections: ["My portfolio"],
  collection: "",
  country: "",
  locality: "",
  rights: false,
  step: 0,
  ready: false,
});
type Metadata = Omit<Draft, "media" | "narration"> & { revision: number };
type Snapshot = { draft: Draft; revision: number };

export class DraftConflict extends Error {}
export class DraftAssetUnavailable extends Error {}

export async function readDraft(
  owner = typeof window === "undefined" ? "personal" : getActorId(),
): Promise<Snapshot> {
  const database = await openStore(owner);
  const seededCollections = looks
    .filter((look) => look.makerSlug === owner)
    .map((look) => look.collection);
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, "readonly");
      const store = transaction.objectStore(storeName);
      const metadata = store.get("details");
      let media: IDBRequest | undefined;
      let narration: IDBRequest | undefined;
      metadata.onsuccess = () => {
        const details = metadata.result as Metadata | undefined;
        media = store.get(
          details?.mediaId ? libraryBlobKey(details.mediaId) : "media",
        );
        narration = store.get(
          details?.narrationId
            ? libraryBlobKey(details.narrationId)
            : "narration",
        );
      };
      transaction.oncomplete = () => {
        const record: Metadata | undefined = metadata.result;
        const initial = freshDraft();
        const { revision = 0, ...details }: Partial<Metadata> = record ?? {};
        const collections = [
          ...new Set([
            ...(details.collections ?? initial.collections),
            ...seededCollections,
          ]),
        ];
        resolve({
          revision,
          draft: {
            ...initial,
            ...details,
            collections,
            narrationMarkedPrivate:
              details.privateNarration || details.narrationMarkedPrivate,
            media: media?.result || null,
            narration: narration?.result || null,
          },
        });
      };
      transaction.onerror = transaction.onabort = () =>
        reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

// Check the prior revision in the same read/write transaction as the update.
// Unchanged media never gets copied when a creator types in a text field.
export async function writeDraft(
  draft: Draft,
  previous: Snapshot,
): Promise<number> {
  const database = await openStore();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, "readwrite");
      const store = transaction.objectStore(storeName);
      const request = store.get("details");
      const nextRevision = previous.revision + 1;
      let problem: Error | undefined;
      request.onsuccess = () => {
        if ((request.result?.revision ?? 0) !== previous.revision) {
          problem = new DraftConflict();
          transaction.abort();
          return;
        }
        const { media, narration, ...details } = draft;
        const last = request.result as Metadata | undefined;
        for (const field of ["mediaId", "narrationId"] as const) {
          const id = draft[field];
          if (!id || id === last?.[field]) continue;
          const asset = store.getKey(libraryBlobKey(id));
          asset.onsuccess = () => {
            if (asset.result !== undefined) return;
            problem = new DraftAssetUnavailable(
              "That file was removed from your library. Choose another file to save this draft.",
            );
            transaction.abort();
          };
        }
        const sameRecording =
          last?.narrationId === draft.narrationId &&
          (Boolean(draft.narrationId) ||
            narration === previous.draft.narration);
        const narrationMarkedPrivate =
          draft.privateNarration ||
          draft.narrationMarkedPrivate ||
          (sameRecording &&
            (last?.privateNarration || last?.narrationMarkedPrivate));
        if (draft.privateNarration && draft.narrationId) {
          const key = narrationItemKey(draft.narrationId);
          const item = store.get(key);
          item.onsuccess = () => {
            if (item.result && item.result.narrationHistory !== "private")
              store.put({ ...item.result, narrationHistory: "private" }, key);
          };
        }
        store.put(
          {
            ...details,
            narrationMarkedPrivate,
            publicNarrationConsentFor: draft.privateNarration
              ? undefined
              : draft.publicNarrationConsentFor,
            revision: nextRevision,
          },
          "details",
        );
        if (
          media !== previous.draft.media ||
          draft.mediaId !== previous.draft.mediaId
        ) {
          if (media && !draft.mediaId) store.put(media, "media");
          else store.delete("media");
        }
        if (
          narration !== previous.draft.narration ||
          draft.narrationId !== previous.draft.narrationId
        ) {
          if (narration && !draft.narrationId)
            store.put(narration, "narration");
          else store.delete("narration");
        }
      };
      transaction.oncomplete = () => resolve(nextRevision);
      transaction.onerror = transaction.onabort = () =>
        reject(problem ?? transaction.error);
    });
  } finally {
    database.close();
  }
}
