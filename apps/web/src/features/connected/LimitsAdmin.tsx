"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import "./v10-featured.css";
import { api, errorText } from "./api";
import { LIMIT_ACTIONS, LIMIT_PERIODS, parseLimitInput, type LimitAction, type LimitPeriod, type WriteLimitSettings } from "./limits-rules";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";

// Admin > Limits (M-065): how often one account may post, comment, report, enquire,
// reply, follow, upload, list and like or save, and how many AI articles it gets a day.
// Staff read them; admins change them. Members only ever see one calm message.
type Page = { settings: WriteLimitSettings; defaults: WriteLimitSettings; today: { action: string; accounts: number }[] };

export default function LimitsAdmin() {
  return <AccountRequired><Limits /></AccountRequired>;
}

function Limits() {
  const { session } = useSession();
  const allowed = session?.capabilities.editorialReview === true || session?.capabilities.platformSettings === true;
  const page = useResource<Page>(allowed ? "/api/admin/limits" : null, session?.user.id ?? "public");
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Limits</h1><p>How often one account may do each thing. Over a limit, members see “You’re doing that a lot. Please try again in a few minutes.” and never the numbers. Staff accounts are exempt. Windows are fixed: each minute, each hour and each day (UTC).</p></div></header>
    {page.loading && !page.data ? <Loading text="Opening limits…" /> : page.error ? <Problem message={page.error} retry={page.reload} /> : page.data && <LimitsForm data={page.data} canEdit={session?.capabilities.platformSettings === true} onSaved={page.reload} />}
    <DeletedAccounts canEdit={session?.capabilities.platformSettings === true} />
  </div>;
}

// Deleted accounts (M-177): how long the sign-in name and email stay after an account is deleted.
type DeletionPage = { settings: { signInKeptDays: number | null }; stillNamed: number };

function DeletedAccounts({ canEdit }: { canEdit: boolean }) {
  const { session } = useSession();
  const page = useResource<DeletionPage>("/api/admin/deletion-settings", session?.user.id ?? "public");
  return <section aria-labelledby="deleted-accounts">
    <h2 id="deleted-accounts">Deleted accounts</h2>
    {page.loading && !page.data ? <Loading text="Opening deleted accounts…" /> : page.error ? <Problem message={page.error} retry={page.reload} /> : page.data && <DeletedAccountsForm data={page.data} canEdit={canEdit} onSaved={page.reload} />}
  </section>;
}

function DeletedAccountsForm({ data, canEdit, onSaved }: { data: DeletionPage; canEdit: boolean; onSaved: () => void }) {
  const { session } = useSession();
  const saved = data.settings.signInKeptDays;
  const [days, setDays] = useState<number | null>(saved);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || days === saved) return;
    setBusy(true); setIssue(""); setDone("");
    try { await api("/api/admin/deletion-settings", { method: "PUT", csrfToken: session.csrfToken, body: { signInKeptDays: days } }); setDone("Saved."); onSaved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form onSubmit={event => void save(event)} className="ct-featured-settings">
    <div className="ct-admin-toolbar"><label className="ct-field">Keep the sign-in name and email for (days)<input type="number" min={1} max={3650} inputMode="numeric" placeholder="Not set" value={days ?? ""} disabled={!canEdit || busy} onChange={event => setDays(parseLimitInput(event.target.value))} /></label></div>
    <p className="ct-admin-meta">Counted from the day the account is deleted. After that Matlao keeps only the AccessLobby number, so the person can still sign in and start again. Erasing can’t be undone. The privacy notice says 90 days: change it too if you change this. An empty box erases nothing. {data.stillNamed.toLocaleString()} deleted {data.stillNamed === 1 ? "account still has" : "accounts still have"} a name or email.</p>
    {canEdit && <button className="ct-button" type="submit" disabled={busy || days === saved}>{busy ? "Saving…" : "Save"}</button>}
    {done && <p role="status">{done}</p>}
    {issue && <p role="alert">{issue}</p>}
  </form>;
}

function LimitsForm({ data, canEdit, onSaved }: { data: Page; canEdit: boolean; onSaved: () => void }) {
  const { session } = useSession();
  const [draft, setDraft] = useState<WriteLimitSettings>(data.settings);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.settings);
  const today = new Map(data.today.map(row => [row.action, row.accounts]));
  const setCell = (table: "standard" | "newAccount", action: LimitAction, period: LimitPeriod, value: string) =>
    setDraft(current => ({ ...current, [table]: { ...current[table], [action]: { ...current[table][action], [period]: parseLimitInput(value) } } }));
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !dirty) return;
    setBusy(true); setIssue(""); setDone("");
    try { await api("/api/admin/limits/settings", { method: "PUT", csrfToken: session.csrfToken, body: draft }); setDone("Saved. The new limits apply to the next write."); onSaved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const cell = (table: "standard" | "newAccount", action: LimitAction, period: LimitPeriod) => {
    const value = draft[table][action][period];
    const label = `${LIMIT_ACTIONS.find(([key]) => key === action)?.[1]}, ${table === "newAccount" ? "new accounts" : "established accounts"}, per ${period}`;
    return canEdit
      ? <input type="number" min={1} max={100000} inputMode="numeric" aria-label={label} placeholder="—" value={value ?? ""} style={{ width: "5.5rem" }} onChange={event => setCell(table, action, period, event.target.value)} />
      : <span aria-label={label}>{value ?? "—"}</span>;
  };
  return <form onSubmit={event => void save(event)} className="ct-featured-settings">
    <div className="ct-admin-table-wrap"><table className="ct-admin-table">
      <thead>
        <tr><th scope="col" rowSpan={2}>Action</th><th scope="colgroup" colSpan={3}>Established accounts</th><th scope="colgroup" colSpan={3}>New accounts</th><th scope="col" rowSpan={2}>Accounts today</th></tr>
        <tr>{LIMIT_PERIODS.map(period => <th scope="col" key={"s" + period}>Per {period}</th>)}{LIMIT_PERIODS.map(period => <th scope="col" key={"n" + period}>Per {period}</th>)}</tr>
      </thead>
      <tbody>{LIMIT_ACTIONS.map(([action, label]) => <tr key={action}>
        <th scope="row">{label}</th>
        {LIMIT_PERIODS.map(period => <td key={"s" + period}>{cell("standard", action, period)}</td>)}
        {LIMIT_PERIODS.map(period => <td key={"n" + period}>{cell("newAccount", action, period)}</td>)}
        <td>{(today.get(action) ?? 0).toLocaleString()}</td>
      </tr>)}</tbody>
    </table></div>
    <div className="ct-admin-toolbar">
      <label className="ct-field">New account for (hours)<input type="number" min={0} max={720} value={draft.newAccountHours} disabled={!canEdit} onChange={event => setDraft(current => ({ ...current, newAccountHours: Number(event.target.value) }))} /></label>
      <label className="ct-field">AI articles per account per day<input type="number" min={1} max={1000} placeholder="No limit" value={draft.aiArticlesPerDay ?? ""} disabled={!canEdit} onChange={event => setDraft(current => ({ ...current, aiArticlesPerDay: parseLimitInput(event.target.value) }))} /></label>
    </div>
    <p className="ct-admin-meta">An empty box means no limit for that window. New accounts never get more than established ones: the lower number applies. Over the AI article limit, the post still goes live and its article is written the next day (UTC); staff-requested articles and curated accounts are not limited. The monthly AI budget is set in <Link href="/admin/settings/ai/">AI and costs</Link>. “Accounts today” counts accounts that did each thing today (UTC), where a daily limit is set. {canEdit ? "Saving asks for your password again if you haven’t entered it recently, and is recorded under your name." : "Only admins can change these."}</p>
    {canEdit && <button className="ct-button" type="submit" disabled={busy || !dirty}>{busy ? "Saving…" : "Save limits"}</button>}
    {canEdit && dirty && <button className="ct-button ct-button-soft" type="button" onClick={() => setDraft(data.settings)}>Undo changes</button>}
    {canEdit && <button className="ct-button ct-button-soft" type="button" onClick={() => setDraft(data.defaults)}>Use the defaults</button>}
    {done && <p role="status">{done}</p>}
    {issue && <p role="alert">{issue}</p>}
  </form>;
}
