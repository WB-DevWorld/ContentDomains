"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { postPath, profilePath } from "./mode";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Loading, Problem } from "./Shell";

/** Report appeals (M-083): one request per reviewed report, within 7 days, up to 800 characters. */
export const APPEAL_MAX_LENGTH = 800;
export type ReceiptAppeal = { status: "pending" | "kept" | "changed"; reason: string; note: string | null; createdAt: string; decidedAt: string | null };

const OUTCOME: Record<ReceiptAppeal["status"], string> = {
  pending: "You asked for another review. A Matlao moderator will look again.",
  kept: "We looked again and kept our decision.",
  changed: "We looked again and changed our decision.",
};

/** What the reporter sees under a receipt: the request they sent and its outcome. */
export function AppealOutcome({ appeal }: { appeal: ReceiptAppeal }) {
  return <div className="ct-receipt-appeal"><p><strong>{OUTCOME[appeal.status]}</strong></p><p className="ct-field-note ct-preserve-text">Your request: {appeal.reason}</p>{appeal.note && <p className="ct-preserve-text">{appeal.note}</p>}</div>;
}

/** v10 "Request another review" on a reviewed report. */
export function AppealForm({ kind, id, onDone }: { kind: string; id: string; onDone(): void }) {
  return <ReviewRequestForm path={`/api/me/reports/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/appeal`} onDone={onDone} />;
}

/** Asks once for another review, of a report the member made or of a decision on their own content (M-146). */
export function ReviewRequestForm({ path, onDone }: { path: string; onDone(): void }) {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !reason.trim()) return;
    setBusy(true); setIssue("");
    try { await api(path, { method: "POST", csrfToken: session.csrfToken, body: { reason: reason.trim() } }); onDone(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  if (!open) return <p className="ct-field-note">Think we got it wrong? You can ask once, within 7 days. <button type="button" className="ct-text-button" onClick={() => setOpen(true)}>Request another review</button></p>;
  return <form className="ct-receipt-appeal" onSubmit={event => void send(event)}>
    <label className="ct-field">Why should this be reviewed again?<textarea rows={3} maxLength={APPEAL_MAX_LENGTH} required value={reason} disabled={busy} onChange={event => setReason(event.target.value)} /></label>
    {issue && <Problem message={issue} />}
    <div className="ct-actions"><button className="ct-button" type="submit" disabled={busy || !reason.trim()}>{busy ? "Sending…" : "Request another review"}</button><button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => setOpen(false)}>Cancel</button></div>
  </form>;
}

type StaffAppeal = { id: string; kind: string | null; reportId: string; targetId: string | null; postId: string | null; member: string; reason: string; createdAt: string;
  report: { reason: string | null; reasonLabel: string | null; details: string; reviewedAt: string | null; note: string | null } };

function itemLink(appeal: StaffAppeal) {
  if (appeal.kind === "profile" && appeal.targetId) return <Link href={profilePath(appeal.targetId)}>Open the profile</Link>;
  if (appeal.postId) return <Link href={postPath(appeal.postId) + (appeal.kind === "comment" ? "#comments" : "")}>Open the {appeal.kind === "comment" ? "comment" : "post"}</Link>;
  return null;
}

/** Staff: requests for another review. Act on the item first if needed, then record the outcome. */
export function StaffAppeals() {
  const { session } = useSession();
  const list = useResource<{ items: StaffAppeal[] }>(session ? "/api/admin/report-appeals" : null, session?.user.id ?? "public");
  if (list.loading && !list.data) return <Loading text="Opening review requests…" />;
  if (list.error) return <Problem message={list.error} retry={list.reload} />;
  const items = list.data?.items ?? [];
  return <section className="ct-staff-appeals" aria-labelledby="appeals-heading">
    <div className="ct-section-heading"><h2 id="appeals-heading">Members asking about a report they made</h2><button className="ct-text-button" type="button" onClick={list.reload} disabled={list.loading}>Refresh</button></div>
    {!items.length ? <p className="ct-muted">No one has asked for another review.</p> : <ul className="ct-moderation-list">{items.map(appeal => <li key={appeal.id} className="ct-form-section">
      <strong>{appeal.member} asks about a {appeal.kind === "message" ? "private message" : appeal.kind ?? "report"} report</strong>
      <p className="ct-field-note">Reported for {appeal.report.reasonLabel ?? appeal.report.reason?.replaceAll("_", " ") ?? "a reason"}{appeal.report.reviewedAt ? " · reviewed " + new Date(appeal.report.reviewedAt).toLocaleString() : ""} · asked {new Date(appeal.createdAt).toLocaleString()} {itemLink(appeal)}</p>
      {appeal.report.details && <p className="ct-preserve-text">Report: {appeal.report.details}</p>}
      {appeal.report.note && <p className="ct-preserve-text">First review note: {appeal.report.note}</p>}
      <p className="ct-preserve-text">Request: {appeal.reason}</p>
      <DecideAppeal path={`/api/admin/report-appeals/${encodeURIComponent(appeal.id)}/decide`} onDone={list.reload} />
    </li>)}</ul>}
  </section>;
}

export function DecideAppeal({ path, onDone, changed = "Decision changed", kept = "Decision kept" }: { path: string; onDone(): void; changed?: string | null; kept?: string }) {
  const { session } = useSession();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function decide(outcome: "kept" | "changed") {
    if (!session || busy || !note.trim()) return;
    setBusy(true); setIssue("");
    try { await api(path, { method: "POST", csrfToken: session.csrfToken, body: { outcome, note: note.trim() } }); onDone(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div>
    <label className="ct-field">Note to the member<textarea rows={2} maxLength={800} value={note} disabled={busy} onChange={event => setNote(event.target.value)} /></label>
    {issue && <Problem message={issue} />}
    <div className="ct-actions">{changed && <button className="ct-button" type="button" disabled={busy || !note.trim()} onClick={() => void decide("changed")}>{changed}</button>}<button className="ct-button ct-button-soft" type="button" disabled={busy || !note.trim()} onClick={() => void decide("kept")}>{kept}</button></div>
  </div>;
}
