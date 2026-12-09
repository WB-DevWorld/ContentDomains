import type { Plan } from "../matlao/policy.ts";
import { libraryBlobKey } from "./library-store.ts";
import { openStore, storeName } from "./local-db.ts";

// Device storage is partitioned by the acting preview account.
export interface Draft {
  plan: Plan;
  domain: "Hair";
  privateNarration: boolean;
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

export async function readDraft(): Promise<Snapshot> {
  const database = await openStore();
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
        if (!record) {
          resolve({ draft: freshDraft(), revision: 0 });
          return;
        }
        const { revision, ...details } = record;
        resolve({
          revision,
          draft: {
            ...freshDraft(),
            ...details,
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
      let conflict = false;
      request.onsuccess = () => {
        if ((request.result?.revision ?? 0) !== previous.revision) {
          conflict = true;
          transaction.abort();
          return;
        }
        const { media, narration, ...details } = draft;
        store.put({ ...details, revision: nextRevision }, "details");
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
        reject(conflict ? new DraftConflict() : transaction.error);
    });
  } finally {
    database.close();
  }
}
