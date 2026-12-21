"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { profilePath } from "./mode";
import { formatMinor } from "./promotion-rules";

// Admin › Ads (M-132): sponsor spots and their floor prices, bidding per spot, seasons and
// every other Matlao Ads number, the sponsorship review queue, and real traffic per page.
type Season = { name: string; from: string; to: string; percent: number };
type Settings = Record<string, number | boolean | Season[]> & { enabled: boolean; seasons: Season[] };
type Spot = { key: string; page: string; label: string; maxSponsors: number; floorMicros: number; biddingEnabled: boolean; active: boolean; fallbackDailyViews: number };
type Sponsorship = {
  id: string; status: string; statusLabel: string; simulated: boolean; spot: { label: string }; sponsorName: string; headline: string; firstDay: string; lastDay: string; days: string[];
  mode: string; pricing: string; tab: string; interests: string[]; hours: number[]; country: string; forecastViews: number; priceMinor: number; currency: string; decisionReason: string | null;
  payer: { id: string; displayName: string }; delivery: { views: number; clicks: number; people: number };
};
type Traffic = { surface: string; scope: string; measuredDays: number; visitorsPerDay: number; viewsPerDay: number; visitors: number; signedOutPercent: number };
type View = { settings: Settings; updated: { by: string | null; at: string } | null; spots: Spot[]; sponsorships: Sponsorship[]; traffic: Traffic[] };

const NUMBERS: [string, string][] = [
  ["exclusivePercent", "Exclusive price (% of page rate)"], ["coSponsorPercent", "Each co-sponsor (% of page rate)"],
  ["sellThroughAtPercent", "Sell-through starts at (% sold)"], ["sellThroughPercent", "Sell-through price (%)"],
  ["minDays", "Shortest booking (days)"], ["maxDays", "Longest booking (days)"], ["maxExtensions", "Free extensions for a shortfall"],
  ["deliveryShortfallPercent", "Run complete at (% of forecast views)"], ["defaultFrequencyCap", "Default views per person a day"], ["trafficDays", "Estimate from the last (days)"],
  ["feedInlineEvery", "Feed: one ad after every (posts, 0 = off)"], ["feedInlineSlots", "Feed: ads between posts (most)"], ["listEvery", "Explore and people lists: one ad every (items)"], ["peopleSlots", "People lists: ads (most)"],
];
const perThousand = (micros: number) => (micros * 1000 / 1_000_000).toFixed(2);

export default function AdminAds() {
  return <AccountRequired><AdminAdsContent /></AccountRequired>;
}

function AdminAdsContent() {
  const { session } = useSession();
  const allowed = session?.capabilities.editorialReview === true || session?.capabilities.platformSettings === true;
  const admin = session?.capabilities.platformSettings === true;
  const result = useResource<View>(allowed ? "/api/admin/ads" : null, viewerScope(session));
  const [draft, setDraft] = useState<Record<string, string | boolean> | null>(null);
  const [spots, setSpots] = useState<Record<string, Record<string, string | boolean>>>({});
  const [newKey, setNewKey] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [receipt, setReceipt] = useState("");
  useEffect(() => {
    const view = result.data;
    if (!view) return;
    setDraft({ ...Object.fromEntries(NUMBERS.map(([key]) => [key, String(view.settings[key])])), enabled: view.settings.enabled,
      seasons: view.settings.seasons.map(s => `${s.name} | ${s.from} | ${s.to} | ${s.percent}`).join("\n") });
    setSpots(Object.fromEntries(view.spots.map(spot => [spot.key, { label: spot.label, maxSponsors: String(spot.maxSponsors), floor: perThousand(spot.floorMicros), fallback: String(spot.fallbackDailyViews), biddingEnabled: spot.biddingEnabled, active: spot.active }])));
  }, [result.data]);

  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  if (result.error) return <div className="ct-page"><Problem message={result.error} retry={result.reload} /></div>;
  const view = result.data;
  if (!view || !draft) return <div className="ct-page"><Loading text="Opening ads…" /></div>;

  async function run(path: string, method: "PUT" | "POST", body: unknown, done: string) {
    if (!session) return;
    setBusy(true); setIssue(""); setReceipt("");
    try { await api(path, { method, csrfToken: session.csrfToken, body }); setReceipt(done); result.reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  function saveSettings() {
    const d = draft!;
    const seasons = String(d.seasons).split("\n").map(line => line.trim()).filter(Boolean).map(line => {
      const [name, from, to, percent] = line.split("|").map(part => part.trim());
      return { name, from, to, percent: Number(percent) };
    });
    void run("/api/admin/ads/settings", "PUT", { enabled: d.enabled, seasons, ...Object.fromEntries(NUMBERS.map(([key]) => [key, Number(d[key])])) }, "Ads settings saved.");
  }
  function saveSpot(key: string) {
    const s = spots[key] ?? { label: key, maxSponsors: "3", floor: "37.50", fallback: "200", biddingEnabled: false, active: true };
    const floor = Number(String(s.floor).replace(/,/g, ""));
    if (!Number.isFinite(floor) || floor <= 0) { setIssue("Enter the floor in cedis per 1,000 views, for example 37.50."); return; }
    void run(`/api/admin/ads/spots/${encodeURIComponent(key)}`, "PUT", {
      label: String(s.label), maxSponsors: Number(s.maxSponsors), floorMicros: Math.round(floor * 1000), fallbackDailyViews: Number(s.fallback),
      biddingEnabled: s.biddingEnabled === true, active: s.active === true,
    }, "Spot saved.");
  }
  const setSpot = (key: string, field: string, value: string | boolean) => setSpots({ ...spots, [key]: { ...spots[key], [field]: value } });
  const step = (s: Sponsorship, action: string, done: string) => run(`/api/admin/ads/sponsorships/${encodeURIComponent(s.id)}/steps`, "POST", { action, reason: reasons[s.id] ?? "" }, done);
  const queue = view.sponsorships.filter(s => s.status === "in_review");
  const rest = view.sponsorships.filter(s => s.status !== "in_review");
  const describe = (s: Sponsorship) => <>
    <strong>{s.sponsorName}</strong> on {s.spot.label} · {s.firstDay === s.lastDay ? s.firstDay : `${s.firstDay} to ${s.lastDay}`} ({s.days.length} d) · {s.mode}{s.pricing === "best_effort" ? " bid" : ""} · {formatMinor(s.currency, s.priceMinor)}{s.simulated ? " (simulated)" : ""}
    <br /><span className="ct-muted">By <Link href={profilePath(s.payer.id)}>{s.payer.displayName}</Link> · {s.country}{s.tab !== "everyone" ? " · " + s.tab : ""}{s.interests.length ? " · " + s.interests.join(", ") : ""}{s.hours.length ? ` · hours ${s.hours.join(",")}` : ""} · “{s.headline}” · {s.delivery.views}/{s.forecastViews} views, {s.delivery.clicks} clicks</span>
  </>;

  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin settings</span><h1>Ads and sponsorships</h1>
      <p>Matlao Ads (M-132): sponsor spots on Rankings, hub and category pages, paid from the wallet and reviewed here before they show. Sponsors sit beside lists, never in them; nothing here can change a ranking. Settings need the admin role and a recent password.</p></div>
      <button className="ct-button ct-button-soft" type="button" onClick={result.reload} disabled={result.loading}>Refresh</button></header>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
    {receipt && <p className="mb-notice" role="status">{receipt}</p>}

    <section className="ap-section"><h2>Waiting for review ({queue.length})</h2>
      {!queue.length ? <p className="ct-muted">Nothing to review.</p> : <ul className="ap-list">{queue.map(s => <li key={s.id}>
        <p>{describe(s)}</p>
        <span className="pr-inline"><input aria-label="Reason" placeholder="Reason (needed to decline)" value={reasons[s.id] ?? ""} onChange={event => setReasons({ ...reasons, [s.id]: event.target.value })} />
          <button type="button" className="ct-button" disabled={busy} onClick={() => void step(s, "approve", "Approved.")}>Approve</button>
          <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void step(s, "decline", "Declined; the payment is back in their wallet.")}>Decline</button></span>
      </li>)}</ul>}
    </section>

    <section className="ap-section"><h2>Real traffic, last {String(view.settings.trafficDays)} days</h2>
      <p className="ct-muted">People who opened each page, signed in or not (staff and curated accounts left out). Buyers’ estimates come from these numbers.</p>
      {!view.traffic.length ? <p className="ct-muted">No traffic measured yet.</p> : <div className="ct-table-scroll"><table className="pr-table">
        <thead><tr><th scope="col">Page</th><th scope="col">People a day</th><th scope="col">Views a day</th><th scope="col">Signed out</th><th scope="col">Days</th></tr></thead>
        <tbody>{view.traffic.map(row => <tr key={row.surface + row.scope}><td>{row.surface}{row.scope ? " · " + row.scope : ""}</td><td>{row.visitorsPerDay.toLocaleString("en-GB")}</td><td>{row.viewsPerDay.toLocaleString("en-GB")}</td><td>{row.signedOutPercent}%</td><td>{row.measuredDays}</td></tr>)}</tbody>
      </table></div>}
    </section>

    <section className="ap-section"><h2>Spots and floor prices</h2>
      <p className="ct-muted">Floor in cedis per 1,000 views, before season, sell-through and exclusivity. Bidding lets buyers bid above the floor for room fixed-price sponsors leave.</p>
      <div className="ct-table-scroll"><table className="pr-table">
        <thead><tr><th scope="col">Spot</th><th scope="col">Label</th><th scope="col">Sponsors (1–3)</th><th scope="col">Floor / 1,000</th><th scope="col">Starting views a day</th><th scope="col">Bidding</th><th scope="col">Sold</th><th scope="col" /></tr></thead>
        <tbody>{view.spots.map(spot => { const s = spots[spot.key] ?? {}; return <tr key={spot.key}>
          <td><code>{spot.key}</code></td>
          <td><input aria-label="Label" value={String(s.label ?? "")} onChange={event => setSpot(spot.key, "label", event.target.value)} disabled={!admin} /></td>
          <td><input aria-label="Most sponsors" inputMode="numeric" size={2} value={String(s.maxSponsors ?? "")} onChange={event => setSpot(spot.key, "maxSponsors", event.target.value)} disabled={!admin} /></td>
          <td><input aria-label="Floor per 1,000 views" inputMode="decimal" size={6} value={String(s.floor ?? "")} onChange={event => setSpot(spot.key, "floor", event.target.value)} disabled={!admin} /></td>
          <td><input aria-label="Starting views a day" inputMode="numeric" size={5} value={String(s.fallback ?? "")} onChange={event => setSpot(spot.key, "fallback", event.target.value)} disabled={!admin} /></td>
          <td><input type="checkbox" aria-label="Bidding on" checked={s.biddingEnabled === true} onChange={event => setSpot(spot.key, "biddingEnabled", event.target.checked)} disabled={!admin} /></td>
          <td><input type="checkbox" aria-label="Sold" checked={s.active === true} onChange={event => setSpot(spot.key, "active", event.target.checked)} disabled={!admin} /></td>
          <td>{admin && <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => saveSpot(spot.key)}>Save</button>}</td>
        </tr>; })}</tbody>
      </table></div>
      {admin && <span className="pr-inline"><input aria-label="New spot" placeholder="hub:wedding or category:braids" value={newKey} onChange={event => setNewKey(event.target.value.trim().toLowerCase())} />
        <button type="button" className="ct-button ct-button-soft" disabled={busy || !newKey} onClick={() => saveSpot(newKey)}>Add spot</button></span>}
    </section>

    <section className="ap-section"><h2>Prices and rules</h2>
      {view.updated && <p className="ct-muted">Last changed {new Date(view.updated.at).toLocaleString("en-GB")}.</p>}
      <label className="ap-switch"><input type="checkbox" checked={draft.enabled === true} disabled={!admin} onChange={event => setDraft({ ...draft, enabled: event.target.checked })} /> Sponsorships on</label>
      <div className="ap-grid">{NUMBERS.map(([key, label]) => <label className="ct-field" key={key}>{label}<input inputMode="numeric" value={String(draft[key])} disabled={!admin} onChange={event => setDraft({ ...draft, [key]: event.target.value })} /></label>)}</div>
      <label className="ct-field">Seasons, one a line: name | from MM-DD | to MM-DD | percent<textarea rows={6} value={String(draft.seasons)} disabled={!admin} onChange={event => setDraft({ ...draft, seasons: event.target.value })} />
        <small className="ap-hint">The highest season covering a day applies. A season may cross the new year (12-20 | 01-05). Easter moves each year: update its dates.</small></label>
      {admin && <button type="button" className="ct-button" disabled={busy} onClick={saveSettings}>Save prices and rules</button>}
    </section>

    <section className="ap-section"><h2>All sponsorships</h2>
      {!rest.length ? <p className="ct-muted">None yet.</p> : <ul className="ap-list">{rest.map(s => <li key={s.id}>
        <p>{s.statusLabel} · {describe(s)}{s.decisionReason ? <><br /><span className="ct-muted">Staff: {s.decisionReason}</span></> : null}</p>
        {s.status === "active" && <span className="pr-inline"><input aria-label="Reason" placeholder="Reason" value={reasons[s.id] ?? ""} onChange={event => setReasons({ ...reasons, [s.id]: event.target.value })} />
          <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void step(s, "suspend", "Stopped.")}>Stop</button></span>}
      </li>)}</ul>}
    </section>
  </div>;
}
