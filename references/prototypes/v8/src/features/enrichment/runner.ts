import { getActorId } from "../account/actor.ts";
import { notifyActor } from "../activity/activity-store.ts";
import { openStore, storeName } from "../studio/local-db.ts";
import {
  devicePostPath,
  notifyPostsChanged,
  type DevicePost,
} from "../local-posts/post-store.ts";
import type { Writing } from "../local-posts/writing-model.ts";
import {
  enrichmentKey,
  enrichmentPrefix,
  evaluateEnrichment,
  newEnrichmentJob,
  type EnrichmentJob,
} from "./model.ts";

function canOperate(owner: string) {
  return (
    owner !== "guest" &&
    (typeof window === "undefined"
      ? owner === "personal"
      : owner === getActorId())
  );
}
async function transaction<T>(
  owner: string,
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore, done: (value: T) => void) => void,
): Promise<T> {
  const db = await openStore(owner);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      let result: T;
      work(tx.objectStore(storeName), (value) => {
        result = value;
      });
      tx.oncomplete = () => resolve(result);
      tx.onabort = tx.onerror = () =>
        reject(
          tx.error ?? new Error("Device enrichment storage is unavailable."),
        );
    });
  } finally {
    db.close();
  }
}
export function readJob(owner: string, id: string) {
  if (!canOperate(owner)) return Promise.resolve(undefined);
  return transaction<EnrichmentJob | undefined>(
    owner,
    "readonly",
    (store, done) => {
      const req = store.get(enrichmentKey(id));
      req.onsuccess = () => done(req.result);
    },
  );
}
async function deliver(owner: string, job: EnrichmentJob) {
  if (
    !canOperate(owner) ||
    !job.noticeRevision ||
    job.deliveredRevision >= job.noticeRevision ||
    typeof window === "undefined"
  )
    return;
  const id = "enrichment/" + job.postId + "/" + job.noticeRevision;
  notifyActor(
    owner,
    id,
    job.message,
    devicePostPath({ id: job.postId, ownerId: owner }),
  );
  await transaction(owner, "readwrite", (store, done) => {
    const req = store.get(enrichmentKey(job.postId));
    req.onsuccess = () => {
      const current: EnrichmentJob | undefined = req.result;
      if (
        current &&
        current.noticeRevision === job.noticeRevision &&
        current.deliveredRevision < job.noticeRevision
      )
        store.put(
          { ...current, deliveredRevision: job.noticeRevision },
          enrichmentKey(job.postId),
        );
      done(undefined);
    };
  });
}
export async function runJob(owner: string, id: string, retry = false) {
  if (!canOperate(owner)) return;
  const outcome = await transaction<
    { job: EnrichmentJob; changed: boolean } | undefined
  >(owner, "readwrite", (store, done) => {
    const key = enrichmentKey(id);
    const jobReq = store.get(key),
      metaReq = store.get("post-details:" + id),
      writingReq = store.get("post-writing:" + id);
    writingReq.onsuccess = () => {
      const post: DevicePost | undefined = metaReq.result,
        writing: Writing | undefined = writingReq.result;
      let job: EnrichmentJob | undefined = jobReq.result;
      if (
        !post ||
        (post.ownerId ?? "personal") !== owner ||
        !canOperate(owner)
      ) {
        done(undefined);
        return;
      }
      if (!job && retry) job = newEnrichmentJob(post, false);
      if (!job || job.owner !== owner) {
        done(undefined);
        return;
      }
      if (job.status === "Published" || (!retry && job.status !== "Queued")) {
        done({ job, changed: false });
        return;
      }
      const { edition, job: updated } = evaluateEnrichment(
        post,
        writing,
        job,
        Date.now(),
      );
      if (edition) {
        store.put(edition, "post-writing:" + id);
        store.put(
          {
            ...post,
            articleOrigin: "transcript",
            publishedArticle: edition.draft,
            revision: post.revision + 1,
            updatedAt: Date.now(),
          },
          "post-details:" + id,
        );
      }
      store.put(updated, key);
      done({
        job: updated,
        changed: JSON.stringify(updated) !== JSON.stringify(job),
      });
    };
  });
  if (!outcome) return;
  if (outcome.changed && typeof window !== "undefined") notifyPostsChanged();
  await deliver(owner, outcome.job);
  return outcome.job;
}
export async function drainEnrichment(owner: string) {
  if (!canOperate(owner)) return;
  const ids = await transaction<string[]>(owner, "readonly", (store, done) => {
    const req = store.getAll(
      IDBKeyRange.bound(enrichmentPrefix, enrichmentPrefix + "\uffff"),
    );
    req.onsuccess = () =>
      done(
        (req.result as EnrichmentJob[])
          .filter(
            (j) =>
              j.owner === owner &&
              (j.status === "Queued" || j.noticeRevision > j.deliveredRevision),
          )
          .map((j) => j.postId),
      );
  });
  for (const id of ids) {
    if (!canOperate(owner)) return;
    // A failed notification on one item must not prevent processing another publication.
    try {
      await runJob(owner, id);
    } catch {
      /* The durable pending item is retried on the next wake. */
    }
  }
}
