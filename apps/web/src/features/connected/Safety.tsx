"use client";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { reportReasons } from "./comment-model";
import { postPath, profilePath, signInPath } from "./mode";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Empty, Loading, Problem } from "./Shell";

/** Fired after a block or unblock so open feeds and lists can drop or restore that person. */
export const BLOCK_EVENT = "matlao:block";
export type BlockEventDetail = { accountId: string; blocked: boolean };

export async function setBlocked(accountId: string, blocked: boolean, csrfToken: string) {
  await api("/api/accounts/" + encodeURIComponent(accountId) + "/block", { method: blocked ? "POST" : "DELETE", csrfToken });
  window.dispatchEvent(new CustomEvent<BlockEventDetail>(BLOCK_EVENT, { detail: { accountId, blocked } }));
}

/**
 * v10 "Report or block" for a post: the ••• control on feed cards (compact) or a text
 * button on the post page. One dialog holds the report reasons and the block switch.
 */
export function PostSafety({ postId, author, title, compact, onBlocked }: { postId: string; author: { id: string; displayName: string }; title: string; compact?: boolean; onBlocked?: () => void }) {
  const { session, status } = useSession();
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState(false);
  const [blocked, setBlockedState] = useState(false);
  const [note, setNote] = useState("");
  const [confirmBlock, setConfirmBlock] = useState(false);
  const request = useRef<{ payload: string; id: string } | null>(null);
  if (session?.account.id === author.id) return null;
  const label = compact ? "•••" : "Report or block";
  if (!session) {
    if (status === "loading") return null;
    return <a className={compact ? "ct-more-button" : "ct-text-link"} href={signInPath(postPath(postId))} aria-label={"Sign in to report or block " + title}>{label}</a>;
  }
  async function report(event: FormEvent) {
    event.preventDefault();
    if (!session || !reason || busy) return;
    const value = { reason, details: details.trim() };
    const payload = JSON.stringify(value);
    if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
    setBusy(true); setIssue("");
    try {
      await api("/api/posts/" + encodeURIComponent(postId) + "/reports", { method: "POST", csrfToken: session.csrfToken, body: { ...value, clientRequestId: request.current.id } });
      setReceipt(true); setReason(""); setDetails(""); request.current = null; dialog.current?.close();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  async function toggleBlock() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try {
      await setBlocked(author.id, !blocked, session.csrfToken);
      setNote(blocked ? author.displayName + " is unblocked." : "You blocked " + author.displayName + ". You will not see each other’s posts or comments, and any follows between you have ended.");
      setBlockedState(!blocked);
      if (!blocked) { dialog.current?.close(); onBlocked?.(); }
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div className={compact ? "ct-safety ct-safety-compact" : "ct-safety"}>
    <button type="button" className={compact ? "ct-more-button" : "ct-text-button"} aria-haspopup="dialog" aria-label={"Report or block " + title} onClick={() => { setIssue(""); setConfirmBlock(false); dialog.current?.showModal(); }}>{label}</button>
    {receipt && <p className="ct-safety-receipt" role="status">Report received · <Link href="/activity/?tab=reports">View receipt</Link></p>}
    {note && !receipt && <p className="ct-safety-receipt" role="status">{note}</p>}
    <dialog ref={dialog} className="ct-dialog" aria-label={"Report or block " + title} onCancel={event => { if (busy) event.preventDefault(); }}>
      <form onSubmit={event => void report(event)}>
        <h2>Report or block</h2>
        <p className="ct-safety-subject">{title}</p>
        <p>Tell us what needs a closer look. Matlao staff review every report and you can follow it under Activity.</p>
        <label className="ct-field">Reason<select value={reason} onChange={event => setReason(event.target.value)} required disabled={busy}><option value="">Choose a reason</option>{reportReasons.map(([code, text]) => <option key={code} value={code}>{text}</option>)}</select></label>
        <label className="ct-field">Additional details <span className="ct-optional">Optional</span><textarea rows={3} maxLength={1200} value={details} onChange={event => setDetails(event.target.value)} disabled={busy} /></label>
        {issue && <Problem message={issue} />}
        {confirmBlock && !blocked && <p className="ct-confirm" role="status">Block {author.displayName}? You will not see each other’s posts or comments, they cannot follow you or send you enquiries, and any follows between you end.</p>}
        <div className="ct-actions">
          <button className="ct-button" type="submit" disabled={busy || !reason}>{busy ? "Sending…" : "Submit report"}</button>
          <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => { if (blocked || confirmBlock) void toggleBlock(); else setConfirmBlock(true); }}>{blocked ? "Unblock account" : confirmBlock ? "Yes, block " + author.displayName : "Block " + author.displayName}</button>
          <button className="ct-text-button" type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
        </div>
      </form>
    </dialog>
  </div>;
}

/** Block or unblock someone from their profile. */
export function BlockAccount({ accountId, name, onChanged }: { accountId: string; name: string; onChanged?: (blocked: boolean) => void }) {
  const { session } = useSession();
  const [stage, setStage] = useState<"idle" | "confirm" | "done">("idle");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (!session || session.account.id === accountId) return null;
  async function block() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try { await setBlocked(accountId, true, session.csrfToken); setStage("done"); onChanged?.(true); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  if (stage === "done") return <p className="ct-success-text" role="status">You blocked {name}. Manage blocked accounts from <Link className="ct-text-link" href="/account/#blocked">your account</Link>.</p>;
  if (stage === "idle") return <button className="ct-text-button" type="button" onClick={() => setStage("confirm")}>Block {name}</button>;
  return <div className="ct-confirm" role="group" aria-label={"Block " + name}>
    <p>Block {name}? You will not see each other’s posts or comments, they cannot follow you or send you enquiries, and any follows between you end.</p>
    {issue && <Problem message={issue} />}
    <div className="ct-actions"><button className="ct-button" type="button" disabled={busy} onClick={() => void block()}>{busy ? "Blocking…" : "Block"}</button><button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => setStage("idle")}>Cancel</button></div>
  </div>;
}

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

export type ReportReceipt = { id: string; kind: "post" | "service" | "comment" | "profile" | "message"; targetId: string; postId: string | null; label: string; reason: string; details: string; state: "received" | "in_review" | "reviewed" | "closed"; createdAt: string; reviewedAt: string | null };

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
      </article>;
    })}
  </section>;
}
