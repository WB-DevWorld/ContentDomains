"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";

// Admin user management (M-040): every account, its sign-ins, plan and staff roles.
// Admins change plans here; staff roles are granted only by the protected operator command.
type Person = { id: string; displayName: string; email: string | null; role: string; staffRoles: string[] };
type Item = { id: string; kind: string; displayName: string; handle: string | null; plan: string; curated: boolean; createdAt: string; posts: number; people: Person[] };
type Page = { items: Item[]; total: number; nextOffset: number | null; plans: string[] };
const ROLE_LABEL: Record<string, string> = { admin: "Admin", moderator: "Moderator", account_manager: "Account manager" };

export default function AdminUsers() {
  return <AccountRequired><Users /></AccountRequired>;
}

function Users() {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const path = allowed ? `/api/admin/users?q=${encodeURIComponent(query)}&offset=${offset}` : null;
  const list = useResource<Page>(path, session?.user.id ?? "public");
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  function submit(event: FormEvent) { event.preventDefault(); setOffset(0); setQuery(search.trim()); }
  return <div className="ct-page ct-managed-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Users</h1><p>Every Matlao account, who signs in to it, its plan and any staff role. Plan changes need a reason and are recorded under your name. A plan given here is not a payment.</p></div><button className="ct-button ct-button-soft" type="button" onClick={list.reload} disabled={list.loading}>Refresh</button></header>
    <form className="ct-inline-form" role="search" onSubmit={submit}>
      <label className="ct-field">Find a user<input value={search} onChange={event => setSearch(event.target.value)} maxLength={80} placeholder="Name, username or email" /></label>
      <button className="ct-button" type="submit">Search</button>
    </form>
    <p className="ct-field-note">Staff roles (admin, moderator, account manager) are shown here but granted or removed only by the operator on the server, so a stolen session can never make itself staff.</p>
    {list.loading && !list.data ? <Loading text="Opening users…" /> : list.error ? <Problem message={list.error} retry={list.reload} /> : !list.data?.items.length ? <p className="ct-muted">{query ? "No users match that search." : "No users yet."}</p> : <>
      <p className="ct-field-note">{list.data.total} accounts in total{query ? ` · showing matches for “${query}”` : ""}.</p>
      <ul className="ct-moderation-list">{list.data.items.map(item => <UserRow key={item.id} item={item} plans={list.data!.plans} onChanged={list.reload} />)}</ul>
      <div className="ct-actions">
        {offset > 0 && <button className="ct-button ct-button-soft" type="button" onClick={() => setOffset(Math.max(0, offset - 50))}>Previous</button>}
        {list.data.nextOffset !== null && <button className="ct-button ct-button-soft" type="button" onClick={() => setOffset(list.data!.nextOffset!)}>Next</button>}
      </div>
    </>}
  </div>;
}

function UserRow({ item, plans, onChanged }: { item: Item; plans: string[]; onChanged(): void }) {
  const { session } = useSession();
  const [plan, setPlan] = useState(item.plan);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  const dirty = plan !== item.plan;
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !dirty || !reason.trim()) return;
    setBusy(true); setIssue(""); setDone("");
    try {
      await api(`/api/admin/users/${encodeURIComponent(item.id)}/plan`, { method: "PUT", csrfToken: session.csrfToken, body: { plan, reason: reason.trim() } });
      setReason(""); setDone(`Plan changed to ${plan}.`); onChanged();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const roles = Array.from(new Set(item.people.flatMap(person => person.staffRoles)));
  return <li className="ct-form-section ct-managed-item">
    <div>
      <strong>{item.displayName}</strong>{item.handle && <span className="ct-muted"> @{item.handle}</span>}
      <p className="ct-field-note">{item.kind === "organization" ? "Organisation" : "Personal"}{item.curated ? " · curated" : ""} · {item.plan} · {item.posts} {item.posts === 1 ? "post" : "posts"} · joined {new Date(item.createdAt).toLocaleDateString()}{roles.length ? " · " + roles.map(role => ROLE_LABEL[role] ?? role).join(", ") : ""}</p>
      {item.people.length > 0 && <ul className="ct-field-note">{item.people.map(person => <li key={person.id}>{person.displayName}{person.email ? " · " + person.email : ""} · {person.role}{person.staffRoles.length ? " · " + person.staffRoles.map(role => ROLE_LABEL[role] ?? role).join(", ") : ""}</li>)}</ul>}
    </div>
    <form className="ct-inline-form" onSubmit={event => void save(event)}>
      <label className="ct-field">Plan<select value={plan} onChange={event => { setPlan(event.target.value); setDone(""); }} disabled={busy}>{plans.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
      {dirty && <label className="ct-field">Reason<input value={reason} onChange={event => setReason(event.target.value)} maxLength={500} required placeholder="Why this plan" /></label>}
      {dirty && <button className="ct-button" type="submit" disabled={busy || !reason.trim()}>{busy ? "Saving…" : "Change plan"}</button>}
    </form>
    {dirty && <p className="ct-field-note">{planNote(item.plan, plan)}</p>}
    {done && <p className="ct-field-note" role="status">{done}</p>}
    {issue && <Problem message={issue} />}
  </li>;
}

function planNote(from: string, to: string) {
  const order = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"];
  return order.indexOf(to) > order.indexOf(from)
    ? `${to} unlocks more for this account straight away, without payment.`
    : `Moving down to ${to} keeps the stricter privacy settings already chosen, but the account loses features above ${to}.`;
}
