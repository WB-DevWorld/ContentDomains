import { getAccount, getActorId } from "../account/actor.ts";
import { getStaffRole } from "../membership/staff-role.ts";
import { isBlocked } from "../account/follows.ts";

export type OfferSnapshot = {
  id: string;
  title: string;
  providerId: string;
  providerName: string;
  kind: "product" | "service";
  locality: string;
  postSlug?: string;
  priceLabel?: string;
};
export type Enquiry = {
  id: string;
  sender: string;
  offer: OfferSnapshot;
  created: number;
  first: string;
  closed?: true;
  reported?: true;
};
export type Reply = {
  id: string;
  thread: string;
  by: string;
  text: string;
  at: number;
};
export type Notice = {
  id: string;
  to: string;
  text: string;
  href?: string;
  at: number;
};
export type ReportKind =
  | "post"
  | "comment"
  | "offer"
  | "attachment"
  | "enquiry";
export type Report = {
  id: string;
  by: string;
  kind: ReportKind;
  targetId: string;
  label: string;
  reason: string;
  detail: string;
  created: number;
  state: "Received" | "Reviewed" | "Review requested";
  decision?: string;
  reviewer?: string;
  reviewed?: number;
  appeal?: string;
  hidden?: boolean;
  hidePost?: boolean; // Earlier prototype receipts.
};
export const reportReasons = [
  "Spam or scam",
  "Misleading offering",
  "Harassment or bullying",
  "Hate or discrimination",
  "Sexual content",
  "Child safety",
  "Violence or threats",
  "Impersonation",
  "Privacy or personal information",
  "Copyright or permission",
  "Misleading AI or authorship",
  "Other",
];
const prefix = "matlao:activity:v1:";
export const activityChange = "matlao:activity";
function records<T>(table: string): T[] {
  const list: T[] = [];
  if (typeof window === "undefined") return list;
  try {
    const storage = window.localStorage;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key?.startsWith(prefix + table + "/")) {
        try {
          const value = JSON.parse(storage.getItem(key) || "null");
          if (value && typeof value.id === "string") list.push(value);
        } catch {
          /* Incomplete or stale entry. */
        }
      }
    }
  } catch {
    /* Browser storage unavailable. */
  }
  return list;
}
function put<T extends { id: string }>(table: string, value: T) {
  window.localStorage.setItem(
    prefix + table + "/" + value.id,
    JSON.stringify(value),
  );
  window.dispatchEvent(new Event(activityChange));
}
function actor() {
  const id = getActorId();
  if (id === "guest") throw new Error("Choose an account to continue.");
  return id;
}
function messageBody(value: string, max = 1600) {
  const text = value.trim();
  if (!text || text.length > max)
    throw new Error("Enter a message of up to " + max + " characters.");
  return text;
}
function unique() {
  return (
    globalThis.crypto?.randomUUID?.() ??
    Date.now().toString(36) + Math.random().toString(36).slice(2)
  );
}
export function notifyActor(
  to: string,
  id: string,
  text: string,
  href?: string,
) {
  if (to === "guest" || !to) return;
  put("notice", { id: to + "/" + id, to, text, href, at: Date.now() });
}
export function notices() {
  return records<Notice>("notice")
    .filter((n) => n.to === getActorId())
    .sort((a, b) => b.at - a.at);
}
export function threads() {
  const user = getActorId();
  return user === "guest"
    ? []
    : records<Enquiry>("thread")
        .filter((t) => t.sender === user || t.offer.providerId === user)
        .sort((a, b) => b.created - a.created);
}
function visibleThread(id: string) {
  const t = threads().find((t) => t.id === id);
  if (!t) throw new Error("This enquiry is unavailable in this account.");
  return t;
}
export function messages(id: string) {
  if (!threads().some((t) => t.id === id)) return [];
  return records<Reply>("reply")
    .filter((r) => r.thread === id)
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}
export function threadStatus(t: Enquiry) {
  return t.reported
    ? "Reported"
    : t.closed
      ? "Closed"
      : messages(t.id).some((m) => m.by === t.offer.providerId)
        ? "Responded"
        : "New";
}
export function createEnquiry(offer: OfferSnapshot, input: string) {
  const by = actor(),
    first = messageBody(input, 800);
  if (
    by === offer.providerId ||
    isBlocked(by, offer.providerId) ||
    !offer.id ||
    !offer.title.trim() ||
    getAccount(offer.providerId).id === "guest"
  )
    throw new Error(
      "This offering cannot receive an enquiry from this account.",
    );
  const firstId = [
    by,
    offer.providerId,
    offer.kind,
    offer.id,
    offer.postSlug || "",
  ]
    .map(encodeURIComponent)
    .join("|");
  // The unsuffixed key is the original v4 conversation. Closed episodes keep their snapshots.
  const prior = threads().filter(
    (t) => t.id === firstId || t.id.startsWith(firstId + "|"),
  );
  if (prior.some((t) => t.reported))
    throw new Error(
      "New enquiries for this offering are unavailable while a conversation is reported.",
    );
  const active = prior.find((t) => !t.closed);
  if (active) return { id: active.id, existing: true };
  const id = prior.length ? firstId + "|" + (prior.length + 1) : firstId;
  put("thread", {
    id,
    sender: by,
    offer: { ...offer },
    created: Date.now(),
    first,
  });
  return { id, existing: false };
}
export async function sendEnquiry(offer: OfferSnapshot, input: string) {
  const sender = actor();
  function send() {
    if (actor() !== sender)
      throw new Error(
        "Your account changed. Review the enquiry before sending.",
      );
    return createEnquiry(offer, input);
  }
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request(
      "matlao:enquiry:" +
        JSON.stringify([
          sender,
          offer.providerId,
          offer.kind,
          offer.id,
          offer.postSlug ?? "",
        ]),
      send,
    );
  }
  return send();
}
export function reply(id: string, input: string) {
  const by = actor(),
    t = visibleThread(id),
    text = messageBody(input);
  if (t.closed || t.reported || isBlocked(t.sender, t.offer.providerId))
    throw new Error("This enquiry is closed to replies.");
  put("reply", { id: unique(), thread: id, by, text, at: Date.now() });
}
export function closeThread(id: string) {
  const t = visibleThread(id);
  put("thread", { ...t, closed: true });
}
export function submitReport(
  kind: ReportKind,
  targetId: string,
  label: string,
  reason: string,
  detail: string,
) {
  const by = actor();
  if (!targetId || !reportReasons.includes(reason) || detail.length > 1200)
    throw new Error(
      "Choose a report reason and keep the details under 1,200 characters.",
    );
  const t = kind === "enquiry" ? visibleThread(targetId) : null;
  const existing = myReports().find(
    (r) => r.kind === kind && r.targetId === targetId && r.state !== "Reviewed",
  );
  if (existing) return existing.id;
  const id = unique();
  put<Report>("report", {
    id,
    by,
    kind,
    targetId,
    label,
    reason,
    detail: detail.trim(),
    created: Date.now(),
    state: "Received",
  });
  if (t) put("thread", { ...t, reported: true });
  return id;
}
function reports() {
  return records<Report>("report").sort((a, b) => b.created - a.created);
}
export function allReports() {
  return getStaffRole() === "Moderator" ? reports() : [];
}
export function myReports() {
  return reports().filter((r) => r.by === getActorId());
}
export function reviewReport(id: string, decision: string, hidden?: boolean) {
  if (getStaffRole() !== "Moderator")
    throw new Error("Choose the moderator role to review a report.");
  const r = allReports().find((row) => row.id === id);
  if (!r || r.state === "Reviewed") return;
  const reviewer = actor(),
    note = messageBody(decision, 800);
  put<Report>("report", {
    ...r,
    state: "Reviewed",
    decision: note,
    reviewer,
    reviewed: Date.now(),
    hidden: r.kind === "enquiry" ? undefined : hidden,
  });
}
export function appealReport(id: string, input: string) {
  const r = myReports().find((row) => row.id === id);
  if (!r || r.state !== "Reviewed")
    throw new Error("This report is unavailable for review.");
  put<Report>("report", {
    ...r,
    state: "Review requested",
    appeal: messageBody(input, 800),
  });
}
export function hiddenPostIds() {
  return hiddenObjectIds("post");
}
export function hiddenObjectIds(kind: Exclude<ReportKind, "enquiry">) {
  const latest = new Map<string, { at: number; hidden: boolean }>();
  for (const r of reports()) {
    const hidden = r.hidden ?? r.hidePost;
    if (r.kind !== kind || r.reviewed === undefined || hidden === undefined)
      continue;
    if (!latest.has(r.targetId) || latest.get(r.targetId)!.at < r.reviewed)
      latest.set(r.targetId, { at: r.reviewed, hidden });
  }
  return [...latest].filter(([, v]) => v.hidden).map(([id]) => id);
}
