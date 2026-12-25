"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import "./v10-featured.css";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";

// Admin > Places (M-092): the weekly import from GeoNames, CountryStateCity and CETECH open places (M-171). Each import
// waits here until an admin activates or discards it; the last activated one can be rolled back.
type Run = { id: string; status: string; countries: string[]; counts: { add?: number; update?: number; retire?: number; candidates?: number }; error: string | null; createdAt: string; finishedAt: string | null; decidedAt: string | null; canRollBack: boolean };
type Page = {
  settings: { countries: string[]; broadPopulation: number; weekly: boolean; worldwide?: boolean };
  catalogue: { countryCode: string; places: number; withCoordinates: number }[];
  runs: Run[];
  sample: { action: string; name: string; parentName: string | null; country: string | null; fields: string[] }[];
};
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const STATUS: Record<string, string> = { running: "Downloading and comparing", ready: "Waiting for your decision", active: "Activated", discarded: "Discarded", rolled_back: "Rolled back", failed: "Failed" };
const ACTION: Record<string, string> = { add: "New", update: "Changed", retire: "Removed by the source" };
const when = (value: string | null) => value ? new Date(value).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—";

export default function PlacesAdmin() {
  return <AccountRequired><Places /></AccountRequired>;
}

function Places() {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const page = useResource<Page>(allowed ? "/api/admin/places" : null, session?.user.id ?? "public");
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Places</h1><p>Matlao keeps its own list of towns, villages and neighbourhoods. Each week the server downloads GeoNames, CountryStateCity and, where it has the country, the CETECH open places list, compares them with the list and waits here for you. Nothing changes until you activate an import. Places your team corrected are never changed by an import.</p></div></header>
    {page.loading && !page.data ? <Loading text="Opening places…" /> : page.error ? <Problem message={page.error} retry={page.reload} /> : page.data && <PlacesBody data={page.data} reload={page.reload} />}
  </div>;
}

function PlacesBody({ data, reload }: { data: Page; reload: () => void }) {
  const { session } = useSession();
  const [countries, setCountries] = useState(data.settings.countries.join(", "));
  const [broad, setBroad] = useState(String(data.settings.broadPopulation));
  const [weekly, setWeekly] = useState(data.settings.weekly);
  const [worldwide, setWorldwide] = useState(data.settings.worldwide === true);
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  async function run(label: string, path: string, method: "POST" | "PUT", body: unknown, message: string) {
    if (!session || busy) return;
    setBusy(label); setIssue(""); setDone("");
    try { await api(path, { method, csrfToken: session.csrfToken, body }); setDone(message); reload(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  function save(event: FormEvent) {
    event.preventDefault();
    void run("save", "/api/admin/places/settings", "PUT", { countries: countries.split(/[\s,]+/).filter(Boolean), broadPopulation: Number(broad), weekly, worldwide }, "Saved. The next import uses these settings.");
  }
  const waiting = data.runs.find(item => item.status === "ready" || item.status === "running");
  return <>
    <section className="ct-form-section"><h2>The list today</h2>
      {data.catalogue.length ? <div className="ct-admin-table-wrap"><table className="ct-admin-table"><thead><tr><th scope="col">Country</th><th scope="col">Places to choose from</th><th scope="col">With a map position</th></tr></thead>
        <tbody>{data.catalogue.map(row => <tr key={row.countryCode}><td>{regionNames.of(row.countryCode) ?? row.countryCode}</td><td>{row.places.toLocaleString()}</td><td>{row.withCoordinates.toLocaleString()}</td></tr>)}</tbody></table></div> : <p className="ct-muted">No places yet.</p>}
    </section>
    <Duplicates countries={data.catalogue.map(row => row.countryCode)} />
    <section className="ct-form-section"><h2>Imports</h2>
      <div className="ct-actions"><button type="button" className="ct-button" disabled={Boolean(busy) || Boolean(waiting)} onClick={() => void run("check", "/api/admin/places/imports", "POST", {}, "Import started. It takes a few minutes; reload to see it.")}>{busy === "check" ? "Starting…" : "Check for updates now"}</button></div>
      {data.runs.length ? <div className="ct-admin-table-wrap"><table className="ct-admin-table"><thead><tr><th scope="col">Started</th><th scope="col">Countries</th><th scope="col">State</th><th scope="col">New</th><th scope="col">Changed</th><th scope="col">Removed</th><th scope="col">Decision</th></tr></thead>
        <tbody>{data.runs.map(item => <tr key={item.id}>
          <td>{when(item.createdAt)}</td><td>{item.countries.join(", ")}</td><td>{STATUS[item.status] ?? item.status}{item.error ? <><br /><small className="ct-error-text">{item.error}</small></> : null}</td>
          <td>{item.counts.add?.toLocaleString() ?? "—"}</td><td>{item.counts.update?.toLocaleString() ?? "—"}</td><td>{item.counts.retire?.toLocaleString() ?? "—"}</td>
          <td>{item.status === "ready" ? <div className="ct-actions">
            <button type="button" className="ct-button ct-button-soft" disabled={Boolean(busy)} onClick={() => void run("activate", `/api/admin/places/imports/${item.id}/activate`, "POST", {}, "Activated. Members can choose the new places now.")}>{busy === "activate" ? "Activating…" : "Activate"}</button>
            <button type="button" className="ct-text-button" disabled={Boolean(busy)} onClick={() => void run("discard", `/api/admin/places/imports/${item.id}/discard`, "POST", {}, "Discarded. Nothing changed.")}>Discard</button></div>
            : item.canRollBack ? <button type="button" className="ct-text-button" disabled={Boolean(busy)} onClick={() => void run("rollback", `/api/admin/places/imports/${item.id}/rollback`, "POST", {}, "Rolled back. Places it added are hidden again and its changes are undone.")}>{busy === "rollback" ? "Rolling back…" : "Roll back"}</button>
            : when(item.decidedAt)}</td>
        </tr>)}</tbody></table></div> : <p className="ct-muted">No imports yet. The first one starts within the hour when weekly updates are on.</p>}
      {data.sample.length > 0 && <details className="ct-context"><summary>Examples from the import waiting for you</summary><ul>{data.sample.map((row, index) => <li key={index}><strong>{ACTION[row.action] ?? row.action}:</strong> {row.name}{row.parentName ? `, ${row.parentName}` : ""}{row.action === "update" && row.fields.length ? ` (${row.fields.join(", ")})` : ""}</li>)}</ul></details>}
    </section>
    <form className="ct-form-section" onSubmit={save}><h2>Settings</h2>
      <label className="ct-field">Countries to import<input value={countries} onChange={event => setCountries(event.target.value)} placeholder="GH, NG" /><small className="ct-field-note">Two-letter codes, separated by commas. A large country such as US adds hundreds of thousands of places and takes longer.</small></label>
      <label className="ct-field">A place this big or bigger counts as a city to search within<input type="number" min={100000} max={50000000} step={100000} value={broad} onChange={event => setBroad(event.target.value)} /><small className="ct-field-note">People. Such a city narrows a search but cannot be chosen for a post.</small></label>
      <label className="ct-check"><input type="checkbox" checked={worldwide} onChange={event => setWorldwide(event.target.checked)} /><span>Also add towns of 1,000 people or more in every other country<small className="ct-field-note"> About 150,000 places from GeoNames, so members anywhere can post from their town. The countries above keep every village and neighbourhood.</small></span></label>
      <label className="ct-check"><input type="checkbox" checked={weekly} onChange={event => setWeekly(event.target.checked)} /><span>Check for updates every week</span></label>
      <button type="submit" className="ct-button ct-button-soft" disabled={Boolean(busy)}>{busy === "save" ? "Saving…" : "Save settings"}</button>
    </form>
    {done && <p className="ct-info" role="status">{done}</p>}
    {issue && <Problem message={issue} />}
    <p className="ct-field-note">Place data: <a className="ct-text-link" href="https://www.geonames.org/" rel="noreferrer">GeoNames</a> (CC BY 4.0) and <a className="ct-text-link" href="https://github.com/dr5hn/countries-states-cities-database" rel="noreferrer">Countries States Cities Database</a> (ODbL 1.0), and <a className="ct-text-link" href="https://github.com/WB-DevWorld/cetech-open-places" rel="noreferrer">CETECH open places</a> (ODbL 1.0, © OpenStreetMap contributors).</p>
  </>;
}

type DuplicatePlace = { id: string; name: string; parentName: string | null; regionName: string | null; source: string | null; latitude: number | null; longitude: number | null; posts: number };
const IMPORTED = new Set(["geonames", "countrystatecity", "cetech-open-places"]);
const SOURCE: Record<string, string> = { "matlao-catalogue": "Matlao list", staff_review: "Added by staff", member_request: "Added by a member", "matlao-test-data": "Test data", geonames: "GeoNames", countrystatecity: "CountryStateCity", "cetech-open-places": "CETECH open places" };

/**
 * Possible duplicates (M-102): same name, close together or under the same town. Staff keep one;
 * posts, drafts, products, promotions and import links move to it, and the other name still finds it.
 */
function Duplicates({ countries }: { countries: string[] }) {
  const { session } = useSession();
  const [country, setCountry] = useState(countries[0] ?? "GH");
  const list = useResource<{ countryCode: string; pairs: { places: DuplicatePlace[] }[] }>(`/api/admin/places/duplicates?countryCode=${country}`, session?.user.id ?? "public");
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  async function act(key: string, path: string, body: unknown, message: string) {
    if (!session || busy) return;
    setBusy(key); setIssue(""); setDone("");
    try {
      const result = await api<{ merged?: number }>(path, { method: "POST", csrfToken: session.csrfToken, body });
      setDone(message || `Merged ${result.merged ?? 0} imported ${result.merged === 1 ? "copy" : "copies"} into our own places.`); list.reload();
    }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  const pairs = list.data?.pairs ?? [];
  return <section className="ct-form-section" aria-label="Possible duplicate places"><h2>Possible duplicates</h2>
    <p className="ct-field-note">Places with the same name that are close together or under the same town. Keep one: its posts, drafts, products and promotions move to it, and the other name still finds it in search.</p>
    {countries.length > 1 && <label className="ct-field">Country<select value={country} onChange={event => { setCountry(event.target.value); setDone(""); setIssue(""); }}>{countries.map(code => <option key={code} value={code}>{regionNames.of(code) ?? code}</option>)}</select></label>}
    {pairs.some(pair => pair.places.some(place => IMPORTED.has(place.source ?? "")) && pair.places.some(place => !IMPORTED.has(place.source ?? ""))) && <div className="ct-actions">
      <button type="button" className="ct-button ct-button-soft" disabled={Boolean(busy)} onClick={() => void act("copies", "/api/admin/places/duplicates/merge-imported", { countryCode: country }, "")}>{busy === "copies" ? "Merging…" : "Merge every imported copy of our own places"}</button>
      <small className="ct-field-note">GeoNames or CountryStateCity copies of places on Matlao’s own list are merged into ours. Pairs of two imported places are left for you.</small>
    </div>}
    {list.loading && !list.data ? <Loading text="Looking for duplicates…" /> : list.error ? <Problem message={list.error} retry={list.reload} />
      : pairs.length ? <ul className="ct-duplicate-list">{pairs.map(pair => {
        const [a, b] = pair.places;
        const key = `${a.id}:${b.id}`;
        return <li key={key} className="ct-duplicate-pair">
          {[a, b].map((place, index) => {
            const other = index === 0 ? b : a;
            return <div key={place.id} className="ct-duplicate-place">
              <strong>{place.name}</strong>
              <span>{[place.parentName, place.regionName && place.regionName !== place.parentName ? place.regionName : null].filter(Boolean).join(" · ") || "No town recorded"}</span>
              <span>{SOURCE[place.source ?? ""] ?? place.source ?? "Unknown source"} · {place.posts === 1 ? "1 post" : `${place.posts} posts`}{place.latitude !== null && place.longitude !== null ? <> · <a className="ct-text-link" href={`https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=15/${place.latitude}/${place.longitude}`} target="_blank" rel="noreferrer">map</a></> : " · no map position"}</span>
              <button type="button" className="ct-button ct-button-soft" disabled={Boolean(busy)} onClick={() => void act(key, `/api/admin/places/${other.id}/merge`, { intoPlaceId: place.id }, `Merged. ${other.posts ? `${other.posts === 1 ? "1 post" : `${other.posts} posts`} now use` : "Members now choose"} ${place.name}${place.parentName ? `, ${place.parentName}` : ""}.`)}>{busy === key ? "Merging…" : "Keep this one"}</button>
            </div>;
          })}
          <button type="button" className="ct-text-button" disabled={Boolean(busy)} onClick={() => void act(key, "/api/admin/places/duplicates/dismiss", { placeId: a.id, otherPlaceId: b.id }, "Noted. These stay as two places.")}>These are different places</button>
        </li>;
      })}</ul> : <p className="ct-muted">No possible duplicates in {regionNames.of(country) ?? country}.</p>}
    {done && <p className="ct-info" role="status">{done}</p>}
    {issue && <Problem message={issue} />}
  </section>;
}
