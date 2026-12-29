"use client";
import { useEffect, useState } from "react";
import { NotForYou } from "./AdminShop";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { SavedNote } from "./saved-note";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { findCountries, sameAvailability, whereShown, type Availability, type Country } from "./shop-availability";
import { viewerScope } from "./social-scope";
import "./shop-availability.css";

// Admin › Shop › Availability (M-218): one switch for the whole Shop and one for each country. The
// server decides who sees it; hiding never changes products, orders or members' things.
type View = { settings: Availability; updatedAt: string | null; countries: Country[]; openOrders: number; seenIn: { code: string; name: string } | null };

export default function AdminShopAvailability({ embedded: _ }: { embedded?: boolean }) {
  return <AccountRequired><AvailabilityForm /></AccountRequired>;
}

function Switch({ id, on, onChange, disabled }: { id: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return <button type="button" role="switch" className="ct-switch" aria-checked={on} aria-labelledby={id} aria-describedby={id + "-state"} disabled={disabled} onClick={() => onChange(!on)}><span aria-hidden="true" /></button>;
}

function AvailabilityForm() {
  const { session } = useSession();
  const admin = session?.capabilities.platformSettings === true;
  const result = useResource<View>(admin ? "/api/admin/shop/availability" : null, viewerScope(session));
  const [draft, setDraft] = useState<Availability | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  const view = result.data;
  useEffect(() => { if (view) setDraft(view.settings); }, [view]);
  if (!session) return <Loading text="Checking your account…" />;
  if (!admin) return <NotForYou />;
  if (result.error) return <Problem message={result.error} retry={result.reload} />;
  if (!view || !draft) return <Loading text="Opening the Shop’s availability…" />;

  const now = whereShown(view.settings, view.countries);
  const next = whereShown(draft, view.countries);
  const changed = !sameAvailability(draft, view.settings);
  const hidesMore = (view.settings.enabled && !draft.enabled) || (draft.enabled && (draft.hiddenCountries.some(code => !view.settings.hiddenCountries.includes(code)) || (view.settings.showUnknown && !draft.showUnknown)));
  const found = findCountries(view.countries, search);
  const change = (part: Partial<Availability>) => { setReceipt(""); setIssue(""); setDraft({ ...draft, ...part }); };
  const setCountry = (code: string, on: boolean) => change({ hiddenCountries: on ? draft.hiddenCountries.filter(hidden => hidden !== code) : [...draft.hiddenCountries, code] });
  const state = (on: boolean) => !draft.enabled ? (on ? "Hidden: the Shop is off" : "Hidden") : on ? "On" : "Hidden";

  async function save() {
    if (!session || busy || !changed || !draft || !view) return;
    setBusy(true); setIssue(""); setReceipt("");
    try {
      await api("/api/admin/shop/availability", { method: "PUT", csrfToken: session.csrfToken, body: { ...draft, updatedAt: view.updatedAt } });
      setReceipt(`Saved. ${next.title}. Open pages follow within a few minutes, and shop pages at once.`);
      result.reload();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }

  return <div className="ap-page">
    <SavedNote issue={issue} receipt={receipt} />
    <section className="av-now" data-off={!view.settings.enabled || undefined} aria-label="Now"><small>Now</small><strong>{now.title}</strong><p>{now.text}</p></section>

    <section className="ap-section" aria-labelledby="av-all"><h2 id="av-all">The whole Shop</h2>
      <div className="av-row"><div><strong id="av-master">Shop</strong><small id="av-master-state">{draft.enabled ? "On, except in the countries you hide below" : "Off everywhere, whatever the countries below say"}</small></div>
        <Switch id="av-master" on={draft.enabled} disabled={busy} onChange={enabled => change({ enabled })} /></div>
      <p className="ap-hint">Where the Shop is hidden, nothing on Matlao says there is one: no menu item, link, product or order, and its pages and addresses don’t open. Nothing is deleted, and all of it is back when you turn it on. Staff keep working on orders here.</p>
    </section>

    <section className="ap-section" aria-labelledby="av-countries"><h2 id="av-countries">Countries</h2>
      <p className="ap-hint">The country is where the person connects from, not what they chose in their settings. {view.seenIn ? `You are seen in ${view.seenIn.name}.` : "Your own country can’t be told right now, so the first switch below applies to you."}</p>
      <div className="av-tools">
        <label className="ct-field">Find a country<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Ghana" autoComplete="off" /></label>
        <button type="button" className="ct-button ct-button-soft" disabled={busy || !draft.hiddenCountries.length && draft.showUnknown} onClick={() => change({ hiddenCountries: [], showUnknown: true })}>Turn all on</button>
        <button type="button" className="ct-button ct-button-soft" disabled={busy || draft.hiddenCountries.length === view.countries.length && !draft.showUnknown} onClick={() => change({ hiddenCountries: view.countries.map(country => country.code), showUnknown: false })}>Turn all off</button>
      </div>
      <p className="ap-hint">To sell in one country only, turn all off, then turn that country on.</p>
      <p className="sf-sr" role="status">{search.trim() ? `${found.length} ${found.length === 1 ? "country" : "countries"} found` : ""}</p>
      <ul className="av-list">
        {!search.trim() && <li className="av-row"><div><strong id="av-unknown">Country not known</strong><small id="av-unknown-state">{state(draft.showUnknown)} · Tor, connections nobody can place, and places missing from this list</small></div>
          <Switch id="av-unknown" on={draft.showUnknown} disabled={busy} onChange={showUnknown => change({ showUnknown })} /></li>}
        {found.map(country => { const on = !draft.hiddenCountries.includes(country.code); const id = "av-" + country.code; return <li className="av-row" key={country.code}><div><strong id={id}>{country.name}</strong><small id={id + "-state"}>{state(on)}{country.members > 0 && ` · ${country.members.toLocaleString("en-GH")} ${country.members === 1 ? "member" : "members"}`}</small></div>
          <Switch id={id} on={on} disabled={busy} onChange={value => setCountry(country.code, value)} /></li>; })}
      </ul>
      {!found.length && <p className="ap-hint">No country is called that. Check the spelling, or type its two-letter code.</p>}
    </section>

    {changed && <div className="av-save" role="region" aria-label="Changes not saved"><div><strong>After saving: {next.title}</strong>
      {hidesMore && view.openOrders > 0 && <small>{view.openOrders === 1 ? "1 order is" : `${view.openOrders.toLocaleString("en-GH")} orders are`} not finished. Buyers can’t open their orders where the Shop is hidden, so tell them another way.</small>}</div>
      <div className="ct-actions"><button type="button" className="ct-button" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => { setDraft(view.settings); setIssue(""); }}>Undo</button></div></div>}
  </div>;
}
