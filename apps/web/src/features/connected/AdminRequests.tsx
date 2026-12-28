"use client";
import Link from "next/link";
import { useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";

// Staff approvals (M-109): a real member's plan (a second admin approves; a lone admin confirms
// twice) and an account manager's curated account, curated plan, rename or handle clear.
type Request = {
  id: string; kind: "member_plan" | "curated_create" | "curated_plan" | "rename" | "clear_handle"; status: string; reason: string;
  requestedAt: string; requestedBy: string; requestedById: string;
  account: { id: string; displayName: string; plan: string | null } | null;
  change: { plan?: string; from?: string; displayName?: string };
  decidedAt: string | null; decidedBy: string | null; note: string | null;
};
type View = { canDecide: boolean; onlyAdmin: boolean; me: string; staffCanCreate: boolean; pending: Request[]; decided: Request[] };

const STATUS: Record<string, string> = { approved: "Approved", rejected: "Declined", cancelled: "Withdrawn", pending: "Waiting" };

function describe(item: Request) {
  const who = item.account?.displayName ?? item.change.displayName ?? "an account";
  switch (item.kind) {
    case "member_plan": return `Change ${who} from ${item.change.from ?? item.account?.plan ?? "its plan"} to ${item.change.plan}`;
    case "curated_create": return `Create curated account “${item.change.displayName}” on ${item.change.plan}`;
    case "curated_plan": return `Change curated account ${who} from ${item.change.from ?? item.account?.plan ?? "its plan"} to ${item.change.plan}`;
    case "rename": return `Rename ${item.change.from ?? who} to “${item.change.displayName}”`;
    case "clear_handle": return `Clear the handle of ${who}`;
  }
}

export default function AdminRequests() {
  return <AccountRequired><Requests /></AccountRequired>;
}

function Requests() {
  const { session } = useSession();
  const caps = session?.capabilities;
  const allowed = Boolean(caps?.platformSettings || caps?.accountManagement);
  const view = useResource<View>(allowed ? "/api/admin/requests" : null, session?.user.id ?? "public");
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  const data = view.data;
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Requests</h1>
      <p>Staff changes that wait for an admin: a real member’s plan, and an account manager’s curated account, plan change, rename or handle clear. {data?.onlyAdmin ? "You are the only admin, so you approve your own plan requests by confirming them a second time." : "A plan request is approved by a different admin."}</p></div>
      <button className="ct-button ct-button-soft" type="button" onClick={view.reload} disabled={view.loading}>Refresh</button></header>
    {view.loading && !data ? <Loading text="Opening requests…" /> : view.error ? <Problem message={view.error} retry={view.reload} /> : data && <>
      <h2>Waiting ({data.pending.length})</h2>
      {!data.pending.length ? <p className="ct-muted">Nothing is waiting.</p> : <ul className="ct-moderation-list">{data.pending.map(item => <Pending key={item.id} item={item} view={data} onChanged={view.reload} />)}</ul>}
      <h2>Recent decisions</h2>
      {!data.decided.length ? <p className="ct-muted">No decisions yet.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Change</th><th scope="col">Asked by</th><th scope="col">Outcome</th></tr></thead>
        <tbody>{data.decided.map(item => <tr key={item.id}>
          <td><strong>{describe(item)}</strong><small>Reason: {item.reason}</small></td>
          <td>{item.requestedBy}<small>{new Date(item.requestedAt).toLocaleString()}</small></td>
          <td>{STATUS[item.status] ?? item.status}{item.decidedBy && item.status !== "cancelled" ? ` by ${item.decidedBy}` : ""}<small>{item.decidedAt ? new Date(item.decidedAt).toLocaleString() : ""}{item.note ? ` · ${item.note}` : ""}</small></td>
        </tr>)}</tbody>
      </table></div>}
    </>}
  </div>;
}

function Pending({ item, view, onChanged }: { item: Request; view: View; onChanged(): void }) {
  const { session } = useSession();
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const mine = item.requestedById === view.me;
  const ownPlan = mine && view.canDecide;
  async function act(action: "approve" | "reject" | "cancel") {
    if (!session || busy) return;
    if (action === "approve" && ownPlan && view.onlyAdmin && !confirming) { setConfirming(true); return; }
    setBusy(action); setIssue("");
    try {
      const body = action === "approve" ? { note: note.trim() || undefined, ...(confirming ? { confirmAgain: true } : {}) } : action === "reject" ? { note: note.trim() } : undefined;
      await api(`/api/admin/requests/${encodeURIComponent(item.id)}/${action}`, { method: "POST", csrfToken: session.csrfToken, body });
      onChanged();
    } catch (error) { setIssue(errorText(error)); setBusy(""); }
  }
  // The server refuses it too: a member may have paid for another plan in the meantime.
  const moved = Boolean(item.change.plan && item.change.from && item.account?.plan && item.account.plan !== item.change.from && item.account.plan !== item.change.plan);
  const canApprove = view.canDecide && (!mine || view.onlyAdmin);
  return <li className="ct-form-section ct-managed-item">
    <div>
      <strong>{describe(item)}</strong>
      <p className="ct-field-note">Asked by {item.requestedBy} on {new Date(item.requestedAt).toLocaleString()} · Reason: {item.reason}</p>
      {moved && <p className="ct-error-text" role="note">The plan changed after this was asked: it is now {item.account!.plan}. Decline this and ask again if the change is still wanted.</p>}
      {item.kind === "member_plan" && <p className="ct-field-note">Not a payment. The member’s features change straight away once approved, and Matlao tells them.</p>}
      {view.canDecide && <label className="ct-field">Note (needed to decline)<input value={note} onChange={event => setNote(event.target.value)} maxLength={500} disabled={Boolean(busy)} /></label>}
      {confirming && <p role="alert">You are the only admin and you asked for this change. Choose Approve again to confirm it.</p>}
      {issue && <p role="alert">{issue}</p>}
    </div>
    <div className="ct-admin-toolbar">
      {canApprove && <button key={confirming ? "confirm" : "ask"} className="ct-button" type="button" disabled={Boolean(busy) || moved} onClick={() => void act("approve")}>{busy === "approve" ? "Approving…" : confirming ? "Approve again" : "Approve"}</button>}
      {view.canDecide && <button className="ct-button ct-button-soft" type="button" disabled={Boolean(busy) || !note.trim()} onClick={() => void act("reject")}>{busy === "reject" ? "Declining…" : "Decline"}</button>}
      {mine && <button className="ct-button ct-button-soft" type="button" disabled={Boolean(busy)} onClick={() => void act("cancel")}>{busy === "cancel" ? "Withdrawing…" : "Withdraw"}</button>}
      {mine && !canApprove && <small>Another admin decides this.</small>}
    </div>
  </li>;
}
