import { getAccount, getActorId } from "../account/actor.ts";
import { getStaffRole } from "../membership/staff-role.ts";
import { hasRequiredDuration } from "../studio/narration.ts";
import type { Brief } from "./seed.ts";

export type SeedWork = {
  briefId: string;
  title: string;
  image: Blob;
  digest: string;
  audio: Blob;
  seconds: number;
  alt: string;
  rights: string;
  transcript: string;
  article: string;
  reviewer: string;
  reviewedAt: number;
};
export function reviewIssue(
  brief: Brief,
  work: Omit<SeedWork, "reviewedAt">,
  checked: boolean,
): string | undefined {
  if (work.briefId !== brief.id) return "Choose a valid brief.";
  if (
    !work.image.size ||
    !["image/jpeg", "image/png", "image/webp", "image/avif"].includes(
      work.image.type,
    ) ||
    !/^[a-f0-9]{64}$/.test(work.digest)
  )
    return "Add an original JPEG, PNG, WebP or AVIF image.";
  if (
    !work.audio.size ||
    !work.audio.type.startsWith("audio/") ||
    !hasRequiredDuration(work.seconds, brief.plan)
  )
    return "Add a measured voice recording that meets this account’s minimum.";
  if (
    [
      work.title,
      work.alt,
      work.rights,
      work.transcript,
      work.article,
      work.reviewer,
    ].some((value) => !value.trim())
  )
    return "Complete the title, image description, source, transcript, article and reviewer.";
  if (!checked)
    return "Review the rights, hairstyle, narration and article before adding this work.";
}
export async function imageDigest(image: Blob) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    await image.arrayBuffer(),
  );
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
const storeName = "works";
function openEditorial(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error("This device cannot store the editorial preview."));
      return;
    }
    const request = indexedDB.open("matlao-editorial-preview", 1);
    request.onupgradeneeded = () =>
      request.result
        .createObjectStore(storeName, { keyPath: "briefId" })
        .createIndex("digest", "digest", { unique: true });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export const worksChange = "matlao:editorial-works";
export async function listWorks(): Promise<SeedWork[]> {
  const db = await openEditorial();
  try {
    return await new Promise<SeedWork[]>((resolve, reject) => {
      const query = db.transaction(storeName).objectStore(storeName).getAll();
      query.onsuccess = () => resolve(query.result);
      query.onerror = () => reject(query.error);
    });
  } finally {
    db.close();
  }
}
export async function readReviewedWork(
  briefId: string,
): Promise<SeedWork | undefined> {
  const db = await openEditorial();
  try {
    return await new Promise((resolve, reject) => {
      const query = db
        .transaction(storeName)
        .objectStore(storeName)
        .get(briefId);
      query.onsuccess = () => resolve(query.result);
      query.onerror = () => reject(query.error);
    });
  } finally {
    db.close();
  }
}
export async function approveWork(
  brief: Brief,
  work: SeedWork,
  reviewed: boolean,
) {
  if (
    getStaffRole() !== "Editorial reviewer" ||
    work.reviewer !== getAccount(getActorId()).name
  )
    throw new Error(
      "Enter the editorial reviewer role with your current preview account first.",
    );
  const issue = reviewIssue(brief, work, reviewed);
  if (issue) throw new Error(issue);
  const db = await openEditorial();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).add(work);
      tx.oncomplete = () => resolve();
      tx.onabort = () =>
        reject(
          new Error(
            tx.error?.name === "ConstraintError"
              ? "This brief or image has already been used. Choose a new image and an open brief."
              : "The browser could not store this review.",
          ),
        );
    });
  } finally {
    db.close();
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(worksChange));
    try {
      window.localStorage.setItem(worksChange, crypto.randomUUID());
    } catch {
      /* Device-only approval still works when cross-tab updates are unavailable. */
    }
  }
}
