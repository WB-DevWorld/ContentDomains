"use client";
import Link from "next/link";
import { useState } from "react";
import { errorText } from "./api";
import { reportReasons } from "./comment-model";
import { postPath, profilePath } from "./mode";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Empty, Loading, Problem } from "./Shell";
import { AppealForm, AppealOutcome, type ReceiptAppeal } from "./ReportAppeals";
import { setBlocked } from "./Safety";
import "./v10-account.css";

// The member's own lists: the people they blocked (Account) and what they reported (Activity).

type BlockedPerson = { id: string; displayName: string; blockedAt: string };

/** The account page list of blocked people, each with Unblock (v10 parity). */
export function BlockedAccounts() {
  const { session } = useSession();
  const list = useResource<{ items: BlockedPerson[] }>(session ? "/api/me/blocks" : null, session?.account.id ?? "guest");
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [note, setNote] = useState("");
  if (!session) return null;
  async function unblock(person: BlockedPerson) {
    if (!session || busy) return;
    setBusy(person.id); setIssue(""); setNote("");
    try { await setBlocked(person.id, false, session.csrfToken); setNote(person.displayName + " is unblocked. Follow them again if you like."); list.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  return <section className="ct-blocked" id="blocked" aria-labelledby="blocked-heading">
    <div className="ct-section-heading"><h2 id="blocked-heading">Blocked accounts</h2></div>
    {list.loading && !list.data ? <Loading text="Opening blocked accounts…" /> : list.error ? <Problem message={list.error} retry={list.reload} /> : !list.data?.items.length ? <p className="ct-muted">You have not blocked anyone. Use ••• on a post or Block on a profile when you need to.</p> : <ul className="ct-blocked-list">{list.data.items.map(person => <li key={person.id}><span className="ct-blocked-initial" aria-hidden="true">{person.displayName.slice(0, 1)}</span><div><strong>{person.displayName}</strong><small>Blocked {new Date(person.blockedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</small></div><button className="ct-text-button" type="button" disabled={Boolean(busy)} onClick={() => void unblock(person)}>{busy === person.id ? "Unblocking…" : "Unblock"}</button></li>)}</ul>}
    {issue && <Problem message={issue} />}
    {note && <p className="ct-success-text" role="status">{note}</p>}
  </section>;
}

export type ReportReceipt = { id: string; kind: "post" | "service" | "comment" | "profile" | "message"; targetId: string; postId: string | null; label: string; reason: string; details: string; state: "received" | "in_review" | "reviewed" | "closed"; createdAt: string; reviewedAt: string | null; appeal?: ReceiptAppeal; canAppeal?: boolean };

const KIND_LABEL: Record<ReportReceipt["kind"], string> = { post: "Post", service: "Service on a post", comment: "Comment", profile: "Profile", message: "Private message" };
const STATE_LABEL: Record<ReportReceipt["state"], string> = { received: "Received", in_review: "In review", reviewed: "Reviewed", closed: "Closed" };

export function receiptHref(receipt: ReportReceipt) {
  if (receipt.kind === "profile") return profilePath(receipt.targetId);
  if (receipt.kind === "message") return "/activity/?thread=" + encodeURIComponent(receipt.targetId);
  return receipt.postId ? postPath(receipt.postId) + (receipt.kind === "comment" ? "#comments" : "") : null;
}

export function receiptNote(receipt: ReportReceipt) {
  if (receipt.state === "closed") return "The author deleted it, so no review was needed.";
  if (receipt.state === "reviewed") return "A Matlao moderator reviewed your report. Thank you for helping keep Matlao safe.";
  if (receipt.state === "in_review") return "A Matlao moderator is looking at this now.";
  return "Matlao staff will review this. You will get an update here and in your notifications.";
}

/** Activity › Reports: the member's own report receipts and their review state (v10). */
export function ReportReceipts() {
  const { session } = useSession();
  const list = useResource<{ items: ReportReceipt[] }>(session ? "/api/me/reports" : null, session?.account.id ?? "guest");
  if (!session) return null;
  const reasons = new Map<string, string>(reportReasons.map(([code, text]) => [code, text]));
  return <section className="ct-receipts" aria-labelledby="receipts-heading">
    <div className="ct-section-heading"><h2 id="receipts-heading">Your report receipts</h2><button className="ct-text-button" type="button" disabled={list.loading} onClick={list.reload}>Refresh</button></div>
    {list.loading && !list.data ? <Loading text="Opening your reports…" /> : list.error ? <Problem message={list.error} retry={list.reload} /> : !list.data?.items.length ? <Empty title="Nothing reported."><p>Reports you submit appear here with their review status.</p></Empty> : list.data.items.map(receipt => {
      const href = receiptHref(receipt);
      return <article className="ct-receipt" key={receipt.id}>
        <small>{KIND_LABEL[receipt.kind]} · <span className={"ct-receipt-state ct-receipt-" + receipt.state}>{STATE_LABEL[receipt.state]}</span> · {receipt.id.slice(0, 8)}</small>
        <h3>{href ? <Link href={href}>{receipt.label}</Link> : receipt.label}</h3>
        <p>{reasons.get(receipt.reason) ?? receipt.reason} · {new Date(receipt.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</p>
        {receipt.details && <p className="ct-preserve-text">{receipt.details}</p>}
        <p className="ct-field-note">{receiptNote(receipt)}</p>
        {receipt.appeal ? <AppealOutcome appeal={receipt.appeal} /> : receipt.canAppeal && <AppealForm kind={receipt.kind} id={receipt.id} onDone={list.reload} />}
      </article>;
    })}
  </section>;
}
