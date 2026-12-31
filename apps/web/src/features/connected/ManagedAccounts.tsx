"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { CuratedBadge } from "./Curated";
import { AiPhotos } from "./AiPhotos";
import { NameControls } from "./AdminUsers";

// Account-manager portal (M-020): create curated accounts and switch into them.
// No passwords exist for these accounts; every switch and change is logged.
const PLANS = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"];
type Item = { id: string; displayName: string; handle: string | null; plan: string; createdAt: string; managedBy: string; posts: number; published: number; canSwitchIn: boolean };
type Portal = { items: Item[]; isAdmin: boolean; staffCanCreate: boolean; defaultPlan: string };

export default function ManagedAccounts() {
  return <AccountRequired><Portal /></AccountRequired>;
}

function Portal() {
  const { session } = useSession();
  const manager = session?.capabilities.accountManagement === true;
  const allowed = (manager || session?.capabilities.platformSettings === true) && !session?.account.managed;
  const list = useResource<Portal>(allowed ? "/api/admin/managed-accounts" : null, session?.user.id ?? "public");
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  if (session?.account.managed) return <div className="ct-page"><div className="ct-empty"><h1>Return to your own account to manage curated accounts.</h1></div></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  async function create(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !name.trim()) return;
    setBusy("create"); setIssue("");
    try {
      const result = await api<{ pending?: boolean }>("/api/admin/managed-accounts", { method: "POST", csrfToken: session.csrfToken, body: { displayName: name.trim(), ...(reason.trim() ? { reason: reason.trim() } : {}) } });
      setNotice(result.pending ? `Asked to create “${name.trim()}”. It appears here once an admin approves it in Requests.` : `Created “${name.trim()}”.`);
      setName(""); setReason(""); list.reload();
    }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  async function changePlan(id: string, plan: string) {
    if (!session || busy) return;
    setBusy("plan:" + id); setIssue("");
    try {
      const result = await api<{ pending?: boolean }>(`/api/admin/managed-accounts/${encodeURIComponent(id)}/plan`, { method: "PUT", csrfToken: session.csrfToken, body: { plan } });
      setNotice(result.pending ? `Asked to change the plan to ${plan}. An admin approves it in Requests.` : `Plan changed to ${plan}.`);
      list.reload();
    }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  async function switchInto(id: string) {
    if (!session || busy) return;
    setBusy(id); setIssue("");
    try { await api("/api/auth/switch-account", { method: "POST", csrfToken: session.csrfToken, body: { accountId: id } }); location.replace("/studio/"); }
    catch (error) { setIssue(errorText(error)); setBusy(""); }
  }
  return <div className="ct-page ct-managed-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Staff</span><h1>Curated accounts</h1><p>Accounts Matlao staff run to seed the community. They are always labelled <CuratedBadge />, cannot sell, buy or send enquiries, and may post without narration. Switching in needs no password, and every action is logged under your name.</p></div><button type="button" className="ct-button ct-button-soft" onClick={list.reload} disabled={list.loading}>Refresh</button></header>
    {list.data?.isAdmin && <CreationSwitch on={list.data.staffCanCreate} onChanged={list.reload} />}
    {list.data && (list.data.isAdmin || list.data.staffCanCreate) ? <form className="ct-form-section ct-managed-create" onSubmit={event => void create(event)}>
      <label className="ct-field">New account’s display name<input value={name} onChange={event => setName(event.target.value)} maxLength={60} required disabled={busy === "create"} /></label>
      {!list.data.isAdmin && <label className="ct-field">Why it’s needed<input value={reason} onChange={event => setReason(event.target.value)} maxLength={500} disabled={busy === "create"} placeholder="For example: braids content for Kumasi" /></label>}
      <p className="ct-field-note">New curated accounts start on {list.data.defaultPlan}. {list.data.isAdmin ? "Yours are created at once." : "An admin approves new accounts and plan changes in Requests."}</p>
      <button className="ct-button" type="submit" disabled={busy === "create" || name.trim().length < 2}>{busy === "create" ? "Sending…" : list.data.isAdmin ? "Create curated account" : "Ask to create curated account"}</button>
    </form> : list.data && <p className="ct-muted">An admin has turned off creating curated accounts. You can still work on the accounts below.</p>}
    {notice && <p className="mb-notice" role="status">{notice}</p>}
    {issue && <Problem message={issue} />}
    {list.loading && !list.data ? <Loading text="Opening curated accounts…" /> : list.error ? <Problem message={list.error} retry={list.reload} /> : !list.data?.items.length ? <p className="ct-muted">No curated accounts yet.</p> :
      <ul className="ct-moderation-list">{list.data.items.map(item => <li key={item.id} className="ct-form-section ct-managed-item">
        <div><strong>{item.displayName}</strong><p className="ct-field-note">{item.published} published of {item.posts} posts · created by {item.managedBy} on {new Date(item.createdAt).toLocaleDateString()}</p>
          <label className="ct-field-note">Plan <select value={item.plan} onChange={event => void changePlan(item.id, event.target.value)} disabled={Boolean(busy)}>{PLANS.map(plan => <option key={plan} value={plan}>{plan}</option>)}</select></label>
          {item.handle && <p className="ct-field-note">@{item.handle}</p>}
          <NameControls item={item} onChanged={list.reload} />
          {manager && <AiPhotos accountId={item.id} />}</div>
        {manager && item.canSwitchIn === false && <p className="ct-field-note">This is a sample organisation. Nobody can switch into it.</p>}
        {manager && item.canSwitchIn !== false && <button className="ct-button" type="button" onClick={() => void switchInto(item.id)} disabled={Boolean(busy)}>{busy === item.id ? "Switching…" : "Switch in"}</button>}
      </li>)}</ul>}
  </div>;
}

/** M-109: admins choose whether account managers may ask for new curated accounts. */
function CreationSwitch({ on, onChanged }: { on: boolean; onChanged(): void }) {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function flip() {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try { await api("/api/admin/curated-settings", { method: "PUT", csrfToken: session.csrfToken, body: { staffCanCreate: !on } }); onChanged(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div className="ct-form-section">
    <ul className="ct-settings-list"><li><div><strong id="curated-creation">Staff can create curated accounts</strong><small>{on ? "On: account managers can ask for new curated accounts, and an admin approves each one." : "Off: account managers can’t ask for new curated accounts. They can still work on existing ones."}</small></div>
      <button type="button" role="switch" className="ct-switch" aria-checked={on} aria-labelledby="curated-creation" disabled={busy} onClick={() => void flip()}><span aria-hidden="true" /></button></li></ul>
    {issue && <Problem message={issue} />}
  </div>;
}
