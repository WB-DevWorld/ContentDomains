"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { CuratedBadge } from "./Curated";
import { AiPhotos } from "./AiPhotos";

// Account-manager portal (M-020): create curated accounts and switch into them.
// No passwords exist for these accounts; every switch and change is logged.
const PLANS = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"];
type Item = { id: string; displayName: string; plan: string; createdAt: string; managedBy: string; posts: number; published: number };

export default function ManagedAccounts() {
  return <AccountRequired><Portal /></AccountRequired>;
}

function Portal() {
  const { session } = useSession();
  const allowed = session?.capabilities.accountManagement === true && !session.account.managed;
  const list = useResource<{ items: Item[] }>(allowed ? "/api/admin/managed-accounts" : null, session?.user.id ?? "public");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  if (session?.account.managed) return <div className="ct-page"><div className="ct-empty"><h1>Return to your own account to manage curated accounts.</h1></div></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  async function create(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !name.trim()) return;
    setBusy("create"); setIssue("");
    try { await api("/api/admin/managed-accounts", { method: "POST", csrfToken: session.csrfToken, body: { displayName: name.trim() } }); setName(""); list.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  async function changePlan(id: string, plan: string) {
    if (!session || busy) return;
    setBusy("plan:" + id); setIssue("");
    try { await api(`/api/admin/managed-accounts/${encodeURIComponent(id)}/plan`, { method: "PUT", csrfToken: session.csrfToken, body: { plan } }); list.reload(); }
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
    <header className="ct-heading"><div><span className="ct-eyebrow">Staff</span><h1>Curated accounts</h1><p>Accounts Matlao staff run to seed the community. They are always labelled <CuratedBadge />, cannot sell, buy or send enquiries, and may post without narration. Switching in needs no password, and every action is logged under your name.</p></div><button className="ct-button ct-button-soft" onClick={list.reload} disabled={list.loading}>Refresh</button></header>
    <form className="ct-form-section ct-managed-create" onSubmit={event => void create(event)}>
      <label className="ct-field">New account’s display name<input value={name} onChange={event => setName(event.target.value)} maxLength={160} required disabled={busy === "create"} /></label>
      <p className="ct-field-note">New curated accounts start on Ultra. You can change the plan below.</p>
      <button className="ct-button" type="submit" disabled={busy === "create" || !name.trim()}>{busy === "create" ? "Creating…" : "Create curated account"}</button>
    </form>
    {issue && <Problem message={issue} />}
    {list.loading && !list.data ? <Loading text="Opening curated accounts…" /> : list.error ? <Problem message={list.error} retry={list.reload} /> : !list.data?.items.length ? <p className="ct-muted">No curated accounts yet.</p> :
      <ul className="ct-moderation-list">{list.data.items.map(item => <li key={item.id} className="ct-form-section ct-managed-item">
        <div><strong>{item.displayName}</strong><p className="ct-field-note">{item.published} published of {item.posts} posts · created by {item.managedBy} on {new Date(item.createdAt).toLocaleDateString()}</p>
          <label className="ct-field-note">Plan <select value={item.plan} onChange={event => void changePlan(item.id, event.target.value)} disabled={Boolean(busy)}>{PLANS.map(plan => <option key={plan} value={plan}>{plan}</option>)}</select></label>
          <AiPhotos accountId={item.id} /></div>
        <button className="ct-button" type="button" onClick={() => void switchInto(item.id)} disabled={Boolean(busy)}>{busy === item.id ? "Switching…" : "Switch in"}</button>
      </li>)}</ul>}
  </div>;
}
