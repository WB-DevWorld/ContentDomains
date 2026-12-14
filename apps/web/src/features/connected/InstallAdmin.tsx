"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import "./install.css";
import "./v10-featured.css";
import { api, errorText } from "./api";
import type { InstallSettings } from "./install-rules";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { AdminHeading } from "./AdminHub";

// App install (M-053, M-060): the switches for the install offer and the anonymous
// daily counts of install steps. Staff see the counts; admins change the switches.
type Total = { event: string; route: string; place: string; count: number };
type Page = { days: number; settings: InstallSettings; totals: Total[]; weekly: { week: string; event: string; count: number }[] };

const EVENTS: [string, string][] = [["shown", "Offer shown"], ["tapped", "Install tapped"], ["guide", "Steps opened"], ["accepted", "Accepted in the browser"], ["declined", "Declined in the browser"], ["installed", "Installed"], ["hidden", "Hidden"], ["launched", "Opened as an app"], ["phone_code", "Phone code shown"]];
const ROUTES: Record<string, string> = { prompt: "One-tap install (Chrome, Edge)", "browser-menu": "Browser menu", "ios-safari": "iPhone and iPad Safari", "ios-browser": "Other iPhone browsers", "in-app-android": "In-app browser, Android", "in-app-ios": "In-app browser, iPhone", samsung: "Samsung Internet", "firefox-android": "Firefox, Android", "firefox-windows": "Firefox, Windows", "mac-safari": "Safari on Mac" };

export default function InstallAdmin({ embedded = false }: { embedded?: boolean } = {}) {
  return <AccountRequired><Install embedded={embedded} /></AccountRequired>;
}

function Install({ embedded }: { embedded: boolean }) {
  const { session } = useSession();
  const allowed = session?.capabilities.editorialReview === true || session?.capabilities.platformSettings === true;
  const [days, setDays] = useState("28");
  const page = useResource<Page>(allowed ? `/api/admin/install?days=${days}` : null, (session?.user.id ?? "public") + days);
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  const totals = page.data?.totals ?? [];
  const sum = (event: string, route?: string) => totals.filter(row => row.event === event && (!route || row.route === route)).reduce((a, row) => a + row.count, 0);
  const routes = [...new Set(totals.map(row => row.route))].sort((a, b) => sum("shown", b) - sum("shown", a));
  return <div className="ct-page">
    <AdminHeading embedded={embedded} eyebrow="Admin" title="App install">How often the install offer is shown and used. Counts are anonymous daily totals: no account, device or address is stored. A device counts “shown” at most once a day per place.</AdminHeading>
    <div className="ct-admin-toolbar">
      <label className="ct-field">Period<select style={{ width: "auto" }} value={days} onChange={event => setDays(event.target.value)}>{[7, 28, 90, 365].map(n => <option key={n} value={n}>Last {n} days</option>)}</select></label>
    </div>
    {page.loading && !page.data ? <Loading text="Opening install counts…" /> : page.error ? <Problem message={page.error} retry={page.reload} /> : <>
      <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Step</th><th scope="col">Total</th></tr></thead>
        <tbody>{EVENTS.map(([event, label]) => <tr key={event}><th scope="row">{label}</th><td>{sum(event).toLocaleString()}</td></tr>)}</tbody>
      </table></div>
      <h2 className="ct-admin-subheading">By browser</h2>
      {!routes.length ? <p className="ct-muted">Nothing counted in this period yet.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Browser</th><th scope="col">Shown</th><th scope="col">Tapped</th><th scope="col">Installed</th><th scope="col">Hidden</th></tr></thead>
        <tbody>{routes.map(route => <tr key={route}><th scope="row">{ROUTES[route] ?? route}</th><td>{sum("shown", route)}</td><td>{sum("tapped", route)}</td><td>{sum("installed", route) + sum("accepted", route)}</td><td>{sum("hidden", route)}</td></tr>)}</tbody>
      </table></div>}
      <p className="ct-admin-meta">“Installed” adds browser acceptances to installs the browser reported, so one install can count twice on Chrome and Edge. iPhone and iPad installs cannot be seen until the app is opened (“Opened as an app”).</p>
      {page.data && <SettingsForm initial={page.data.settings} canEdit={session?.capabilities.platformSettings === true} onSaved={page.reload} />}
    </>}
  </div>;
}

function SettingsForm({ initial, canEdit, onSaved }: { initial: InstallSettings; canEdit: boolean; onSaved: () => void }) {
  const { session } = useSession();
  const [draft, setDraft] = useState<InstallSettings>(initial);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const toggle = (key: "bar" | "moments" | "menu" | "phoneCode") => setDraft(current => ({ ...current, [key]: !current[key] }));
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !dirty) return;
    setBusy(true); setIssue(""); setDone("");
    try { await api("/api/admin/install/settings", { method: "PUT", csrfToken: session.csrfToken, body: draft }); setDone("Saved. Visitors get the change the next time they open Matlao."); onSaved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const rows: ["bar" | "moments" | "menu" | "phoneCode", string, string][] = [
    ["bar", "Install bar", "The bar at the bottom of the screen, shown until Matlao is installed."],
    ["moments", "Moments", "One-time messages after a first post, save or follow."],
    ["menu", "Account menu entry", "“Install Matlao” in the account menu, shown even while the bar is hidden."],
    ["phoneCode", "Phone code on computers", "“Get it on your phone” with a QR code."],
  ];
  return <section className="ct-featured-settings" aria-labelledby="install-settings-title">
    <h2 id="install-settings-title" className="ct-admin-subheading">Settings in effect</h2>
    <form onSubmit={event => void save(event)}>
      <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Part</th><th scope="col">What it does</th><th scope="col">State</th></tr></thead>
        <tbody>{rows.map(([key, label, hint]) => <tr key={key}><th scope="row">{label}</th><td>{hint}</td><td>
          {canEdit ? <label><input type="checkbox" checked={draft[key]} onChange={() => toggle(key)} /> {draft[key] ? "On" : "Off"}</label> : (draft[key] ? "On" : "Off")}
        </td></tr>)}</tbody>
      </table></div>
      <div className="ct-admin-toolbar">
        <label className="ct-field">“Hide” lasts (days)<input type="number" min={1} max={30} value={draft.hideDays} disabled={!canEdit} onChange={event => setDraft(current => ({ ...current, hideDays: Number(event.target.value) }))} /></label>
      </div>
      <p className="ct-admin-meta">Defaults: every part on and 7 days, the owner’s rule from 12 December 2026 (M-053). The offer never stops for good: after the hide period it returns until Matlao is installed. {canEdit ? "Saving asks for your password again if you haven’t entered it recently, and is recorded under your name." : "Only admins can change these."}</p>
      {canEdit && <button className="ct-button" type="submit" disabled={busy || !dirty}>{busy ? "Saving…" : "Save settings"}</button>}
      {canEdit && dirty && <button className="ct-button ct-button-soft" type="button" onClick={() => setDraft(initial)}>Undo changes</button>}
      {done && <p role="status">{done}</p>}
      {issue && <p role="alert">{issue}</p>}
    </form>
  </section>;
}
