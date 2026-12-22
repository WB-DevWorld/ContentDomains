"use client";
import { useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { useSession } from "./session";

// Staff moderation for posts, products, services, comments, profiles and reported
// private messages (M-020, M-023). Every action needs a reason from the list; the
// history shows who did what and why.
export type ModerationKind = "post" | "offering" | "comment" | "profile" | "message" | "review" | "product_review";
type Kind = ModerationKind;
const LIVE: Record<Kind, string> = { post: "published", offering: "active", comment: "visible", profile: "visible", message: "visible", review: "visible", product_review: "visible" };
const HAS_DRAFT = new Set<Kind>(["post", "offering"]);
type Reason = { code: string; label: string };
type History = {
  current: { status: string; version: number; flagged: boolean };
  items: { id: string; action: string; reasonLabel: string; note: string; from: string; to: string; staff: string; createdAt: string }[];
};
const ACTIONS: { action: string; label: string; when: (status: string, flagged: boolean, live: string, kind: Kind) => boolean }[] = [
  { action: "flag", label: "Flag for staff", when: (status, flagged) => !flagged && status !== "removed" },
  { action: "unflag", label: "Clear flag", when: (status, flagged) => flagged && status !== "removed" },
  { action: "hide", label: "Hide from public", when: (status, _flagged, live) => status === live || status === "returned" },
  { action: "return_to_draft", label: "Move back to draft", when: (status, _flagged, live, kind) => HAS_DRAFT.has(kind) && (status === live || status === "hidden") },
  { action: "restore", label: "Restore to public", when: status => status === "hidden" || status === "returned" },
  { action: "delete", label: "Delete", when: (status, _flagged, _live, kind) => kind !== "profile" && status !== "removed" },
  { action: "delete", label: "Delete the photo and bio", when: (_status, _flagged, _live, kind) => kind === "profile" },
];
const ACTION_NAMES: Record<string, string> = { flag: "Flagged", unflag: "Flag cleared", hide: "Hidden", return_to_draft: "Moved to draft", restore: "Restored", delete: "Deleted" };

export function ModerationPanel({ kind, id, onChanged, compact = false, startOpen = false }: { kind: Kind; id: string; onChanged?: () => void; compact?: boolean; startOpen?: boolean }) {
  const { session } = useSession();
  const staff = session?.capabilities.editorialReview === true;
  const [open, setOpen] = useState(startOpen);
  // Loaded only when a staff member opens the panel, so lists stay light.
  const reasons = useResource<{ reasons: Reason[] }>(staff && open ? "/api/admin/moderation/reasons" : null, session?.user.id ?? "public");
  const history = useResource<History>(staff && open ? `/api/admin/moderation/${kind}/${encodeURIComponent(id)}` : null, session?.user.id ?? "public");
  const [action, setAction] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  if (!staff) return null;
  const current = history.data?.current;
  const live = LIVE[kind];
  const available = current ? ACTIONS.filter(item => item.when(current.status, current.flagged, live, kind)) : [];
  async function submit() {
    if (!session || !current) return;
    setBusy(true); setIssue(""); setReceipt("");
    try {
      await api(`/api/admin/moderation/${kind}/${encodeURIComponent(id)}`, { method: "POST", csrfToken: session.csrfToken, body: { action, reason, note: note.trim(), version: current.version } });
      setReceipt((ACTION_NAMES[action] ?? "Done") + ". The change is recorded in the history below.");
      setAction(""); setReason(""); setNote(""); history.reload(); onChanged?.();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className={"ct-moderation" + (compact ? " ct-moderation-compact" : "")} aria-label="Staff moderation">
    {compact
      ? <button className="ct-more-button" type="button" title="Moderate" aria-label={open ? "Close moderation" : "Moderate this " + kind} onClick={() => setOpen(value => !value)} aria-expanded={open}>•••</button>
      : <button className="ct-text-button" type="button" onClick={() => setOpen(value => !value)} aria-expanded={open}>{open ? "Close moderation" : "Moderate"}</button>}
    {open && <div className="ct-moderation-body">
      {history.error && <p className="ct-error-text" role="alert">{history.error}</p>}
      {current && <form onSubmit={event => { event.preventDefault(); void submit(); }}>
        <p className="ct-field-note">Status: {current.status.replaceAll("_", " ")}{current.flagged ? ", flagged" : ""}. Staff can change visibility but not the creator's own words.</p>
        <label>Action <select value={action} onChange={event => setAction(event.target.value)} required><option value="">Choose an action</option>{available.map(item => <option key={item.action} value={item.action}>{item.label}</option>)}</select></label>
        <label>Reason <select value={reason} onChange={event => setReason(event.target.value)} required><option value="">Choose a reason</option>{reasons.data?.reasons.map(item => <option key={item.code} value={item.code}>{item.label}</option>)}</select></label>
        <label>Note {reason === "other" ? "(required)" : "(optional)"}<textarea value={note} onChange={event => setNote(event.target.value)} maxLength={2000} required={reason === "other"} /></label>
        {issue && <p className="ct-error-text" role="alert">{issue}</p>}
        {receipt && <p className="ct-success-text" role="status">{receipt}</p>}
        <button className="ct-button" type="submit" disabled={busy || !action || !reason}>{busy ? "Saving…" : "Apply"}</button>
      </form>}
      {!!history.data?.items.length && <ol className="ct-moderation-history">{history.data.items.map(item => <li key={item.id}><strong>{ACTION_NAMES[item.action] ?? item.action}</strong> by {item.staff}, {new Date(item.createdAt).toLocaleString()}: {item.reasonLabel}{item.note ? ` · ${item.note}` : ""}</li>)}</ol>}
    </div>}
  </section>;
}
