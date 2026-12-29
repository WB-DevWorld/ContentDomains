"use client";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";

// Admin user management (M-040): every account, its sign-ins, plan and staff roles.
// Admins change plans here; staff roles are granted only by the protected operator command.
type Person = { id: string; displayName: string; email: string | null; role: string; staffRoles: string[] };
type Item = { id: string; kind: string; displayName: string; handle: string | null; plan: string; curated: boolean; createdAt: string; posts: number; people: Person[]; deactivated?: { by: string | null; reason: string | null; suspendedInAccessLobby?: boolean } | null };
type Page = { items: Item[]; total: number; nextOffset: number | null; plans: string[] };
const ROLE_LABEL: Record<string, string> = { admin: "Admin", moderator: "Moderator", account_manager: "Account manager", finance: "Finance", campaigns: "Campaigns", shop: "Shop" };

export default function AdminUsers() {
  return <AccountRequired><Users /></AccountRequired>;
}

function Users() {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  // Admin › Contact links here with ?q= to open the member who wrote (M-137).
  useEffect(() => { const q = new URLSearchParams(window.location.search).get("q")?.trim().slice(0, 80); if (q) { setSearch(q); setQuery(q); } }, []);
  const path = allowed ? `/api/admin/users?q=${encodeURIComponent(query)}&offset=${offset}` : null;
  const list = useResource<Page>(path, session?.user.id ?? "public");
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  function submit(event: FormEvent) { event.preventDefault(); setOffset(0); setQuery(search.trim()); }
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Users</h1><p>Every account, who signs in to it, its plan and staff roles. Plan changes need a reason and are not payments. A real member’s plan change waits for a second admin in Requests; a curated account’s changes at once. Staff roles are granted on the server only.</p></div><button className="ct-button ct-button-soft" type="button" onClick={list.reload} disabled={list.loading}>Refresh</button></header>
    <form className="ct-admin-toolbar" role="search" onSubmit={submit}>
      <label className="ct-field">Find a user<input value={search} onChange={event => setSearch(event.target.value)} maxLength={80} placeholder="Name, username or email" /></label>
      <button className="ct-button" type="submit">Search</button>
      {query && <button className="ct-button ct-button-soft" type="button" onClick={() => { setSearch(""); setQuery(""); setOffset(0); }}>Clear</button>}
    </form>
    {list.loading && !list.data ? <Loading text="Opening users…" /> : list.error ? <Problem message={list.error} retry={list.reload} /> : !list.data?.items.length ? <p className="ct-muted">{query ? "No users match that search." : "No users yet."}</p> : <>
      <p className="ct-admin-meta">{list.data.total} accounts{query ? ` · matches for “${query}”` : ""} · showing {offset + 1}–{offset + list.data.items.length}</p>
      <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Account</th><th scope="col">Signs in as</th><th scope="col">Staff role</th><th scope="col">Live posts</th><th scope="col">Joined</th><th scope="col">Plan</th></tr></thead>
        <tbody>{list.data.items.map(item => <UserRow key={item.id} item={item} plans={list.data!.plans} onChanged={list.reload} />)}</tbody>
      </table></div>
      <div className="ct-admin-toolbar" style={{ marginTop: 10 }}>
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
  // The account can change while this row is open, for example when a request is approved.
  const [from, setFrom] = useState(item.plan);
  if (from !== item.plan) { setFrom(item.plan); setPlan(item.plan); }
  const dirty = plan !== item.plan;
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !dirty || !reason.trim()) return;
    setBusy(true); setIssue(""); setDone("");
    try {
      const result = await api<{ pending?: boolean }>(`/api/admin/users/${encodeURIComponent(item.id)}/plan`, { method: "PUT", csrfToken: session.csrfToken, body: { plan, reason: reason.trim() } });
      setReason("");
      // M-109: a real member's plan change waits for a second admin in Admin > Requests.
      setDone(result.pending ? `Asked to change to ${plan}. Another admin approves it in Requests.` : `Changed to ${plan}.`);
      if (result.pending) setPlan(item.plan);
      onChanged();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const roles = Array.from(new Set(item.people.flatMap(person => person.staffRoles)));
  return <tr>
    <td><strong>{item.displayName}</strong>{item.handle && <small>@{item.handle}</small>}<small>{item.kind === "organization" ? "Organisation" : "Personal"}{item.curated ? " · curated" : ""}</small><details className="ct-field-note"><summary>Account id</summary><code>{item.id}</code></details></td>
    <td>{item.people.length ? item.people.map(person => <div key={person.id}>{person.displayName}<small>{person.email ?? "No email"} · {person.role}</small></div>) : <small>No sign-in</small>}</td>
    <td>{roles.length ? roles.map(role => <span key={role} className="ct-admin-badge">{ROLE_LABEL[role] ?? role}</span>) : <small>None</small>}</td>
    <td>{item.posts}</td>
    <td>{new Date(item.createdAt).toLocaleDateString()}</td>
    <td>
      <form className="ct-admin-plan-form" onSubmit={event => void save(event)}>
        <select aria-label={`Plan for ${item.displayName}`} value={plan} onChange={event => { setPlan(event.target.value); setDone(""); }} disabled={busy}>{plans.map(name => <option key={name} value={name}>{name}</option>)}</select>
        {dirty && <input aria-label="Reason for the plan change" value={reason} onChange={event => setReason(event.target.value)} maxLength={500} required placeholder="Reason" />}
        {dirty && <button className="ct-button" type="submit" disabled={busy || !reason.trim()}>{busy ? "Saving…" : "Save"}</button>}
        {dirty && <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => { setPlan(item.plan); setReason(""); }}>Cancel</button>}
      </form>
      {dirty && <small>{planNote(item.plan, plan)}</small>}
      {done && <small role="status">{done}</small>}
      {issue && <small role="alert">{issue}</small>}
      <NameControls item={item} onChanged={onChanged} />
      <Deactivation item={item} onChanged={onChanged} />
    </td>
  </tr>;
}

/**
 * M-109: staff rename an account or clear its handle, with a reason the member sees. Changes are
 * logged; a cleared handle stays unavailable to everyone for 30 days.
 */
export function NameControls({ item, onChanged }: { item: { id: string; displayName: string; handle: string | null }; onChanged(): void }) {
  const { session } = useSession();
  const [mode, setMode] = useState<"" | "rename" | "handle">("");
  const [name, setName] = useState(item.displayName);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  async function act(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !reason.trim()) return;
    setBusy(true); setIssue(""); setDone("");
    try {
      const result = mode === "rename"
        ? await api<{ applied: boolean }>(`/api/admin/users/${encodeURIComponent(item.id)}/name`, { method: "PUT", csrfToken: session.csrfToken, body: { displayName: name.trim(), reason: reason.trim() } })
        : await api<{ applied: boolean }>(`/api/admin/users/${encodeURIComponent(item.id)}/handle`, { method: "DELETE", csrfToken: session.csrfToken, body: { reason: reason.trim() } });
      setDone(result.applied ? (mode === "rename" ? "Renamed." : "Handle cleared.") : "Sent to an admin for approval.");
      setMode(""); setReason(""); onChanged();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div className="ct-admin-deactivation">
    {!mode ? <div className="ct-admin-toolbar">
      <button className="ct-button ct-button-soft" type="button" onClick={() => { setMode("rename"); setName(item.displayName); setDone(""); }}>Rename</button>
      {item.handle && <button className="ct-button ct-button-soft" type="button" onClick={() => { setMode("handle"); setDone(""); }}>Clear handle</button>}
    </div> : <form onSubmit={event => void act(event)}>
      {mode === "rename" && <input aria-label="New name" value={name} onChange={event => setName(event.target.value)} maxLength={60} required placeholder="New name" />}
      {mode === "handle" && <small>Removes @{item.handle}. Nobody can take it for 30 days.</small>}
      <input aria-label="Reason the member will see" value={reason} onChange={event => setReason(event.target.value)} maxLength={500} required placeholder="Reason the member will see" />
      <button className="ct-button" type="submit" disabled={busy || !reason.trim() || (mode === "rename" && name.trim().length < 2)}>{busy ? "Saving…" : mode === "rename" ? "Rename" : "Clear handle"}</button>
      <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => { setMode(""); setReason(""); }}>Cancel</button>
    </form>}
    {done && <small role="status">{done}</small>}
    {issue && <small role="alert">{issue}</small>}
  </div>;
}

/** M-100: staff deactivate an account that broke the community rules, or restore it after review. */
function Deactivation({ item, onChanged }: { item: Item; onChanged(): void }) {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const byStaff = item.deactivated?.by === "moderation";
  async function act(deactivate: boolean) {
    if (!session || busy || !reason.trim()) return;
    setBusy(true); setIssue("");
    try { await api(`/api/admin/users/${encodeURIComponent(item.id)}/deactivation`, { method: "PUT", csrfToken: session.csrfToken, body: { deactivate, reason: reason.trim() } }); setOpen(false); setReason(""); onChanged(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div className="ct-admin-deactivation">
    {item.deactivated?.suspendedInAccessLobby && <small>Suspended in AccessLobby. Hidden until AccessLobby admits this person again.</small>}
    {item.deactivated && item.deactivated.by !== "accesslobby" && <small>{byStaff ? `Deactivated by Matlao${item.deactivated.reason ? `: ${item.deactivated.reason}` : ""}` : "Deactivated by its owner"}</small>}
    {!open ? <button className="ct-button ct-button-soft" type="button" onClick={() => setOpen(true)}>{byStaff ? "Restore after review" : "Deactivate for breaking rules"}</button>
      : <form onSubmit={event => { event.preventDefault(); void act(!byStaff); }}>
        <input aria-label="Reason the member will see" value={reason} onChange={event => setReason(event.target.value)} maxLength={500} required placeholder="Reason the member will see" />
        <button className="ct-button" type="submit" disabled={busy || !reason.trim()}>{busy ? "Saving…" : byStaff ? "Restore" : "Deactivate"}</button>
        <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => { setOpen(false); setReason(""); }}>Cancel</button>
      </form>}
    {issue && <small role="alert">{issue}</small>}
  </div>;
}

function planNote(from: string, to: string) {
  const order = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"];
  return order.indexOf(to) > order.indexOf(from)
    ? `${to} unlocks more for this account straight away, without payment.`
    : `Moving down to ${to} keeps the stricter privacy settings already chosen, but the account loses features above ${to}.`;
}
