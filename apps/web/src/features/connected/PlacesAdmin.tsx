"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { NumberBox } from "./number-box";
import "./v10-featured.css";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";

// Admin > Places (M-092): the weekly import from GeoNames, CountryStateCity and CETECH open places (M-171).
// Harmless changes are applied by the check itself (M-239); the rest waits here until an admin decides.
// The last applied import can be rolled back.
type Run = { id: string; status: string; countries: string[]; counts: { add?: number; update?: number; retire?: number; candidates?: number }; error: string | null; automatic: boolean; reasons: { whole?: string; replaced?: boolean; rest?: boolean; held?: Record<string, number> }; createdAt: string; finishedAt: string | null; decidedAt: string | null; canRollBack: boolean };
type Page = {
  settings: { countries: string[]; broadPopulation: number; weekly: boolean; worldwide?: boolean; automatic: boolean };
  catalogue: { countryCode: string; places: number; withCoordinates: number }[];
  runs: Run[];
  sample: Example[];
  applied: { runId: string; sample: Example[] } | null;
};
type Example = { action: string; held: string | null; uses: number; name: string; newName: string | null; parentName: string | null; country: string | null; fields: string[] };
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const STATUS: Record<string, string> = { running: "Downloading and comparing", ready: "Waiting for your decision", active: "Activated", discarded: "Discarded", rolled_back: "Rolled back", failed: "Failed" };
const ACTION: Record<string, string> = { add: "New", update: "Changed", retire: "Removed by the source" };
/** Why changes wait, in the order they are told. */
const WHY: [string, string, string][] = [
  ["used", "would change a place that a post, product, service or promotion uses, or the town it is shown with", "would change places that posts, products, services or promotions use, or the towns they are shown with"],
  ["size", "would make a place too big to choose, or suddenly very large", "would make places too big to choose, or suddenly very large"],
  ["moved", "would move a place far on the map", "would move places far on the map"],
  ["position", "gives a place a map position that could not be checked", "give places a map position that could not be checked"],
  ["name", "has a name that doesn’t look like a place", "have names that don’t look like places"],
  ["undone", "was rolled back before", "were rolled back before"],
  ["country", "is in a country that is new to the list", "are in countries that are new to the list"],
  ["many", "belongs to far more changes in one country than in a normal week", "belong to far more changes in one country than in a normal week"],
];
const WHOLE: Record<string, string> = {
  off: "All of it waits because harmless updates are not applied by themselves. You can change that in the settings below.",
  first: "All of it waits because no earlier import is active. The first one is always yours to decide.",
  large: "All of it waits because it changes far more places than a normal week.",
  check: "All of it waits because it could not be applied safely. Nothing was changed.",
};
const FIELD: Record<string, string> = { name: "name", aliases: "other names", parentName: "town", regionName: "region", kind: "kind", isFine: "can be chosen", status: "back in the list", latitude: "map position", population: "population" };
const state = (run: Run) => run.status === "active" && run.automatic ? (run.counts.add || run.counts.update || run.counts.retire ? "Applied by itself" : "Checked, nothing to change")
  : run.status === "discarded" && run.reasons.replaced ? "Replaced by a newer check" : STATUS[run.status] ?? run.status;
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
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Places</h1><p>Matlao keeps its own list of towns, villages and neighbourhoods. Each week the server downloads GeoNames, CountryStateCity and, where it has the country, the CETECH open places list, and compares them with the list. Harmless changes are applied by themselves. Anything that could take a place away from a post, service or promotion, or that looks unusual, waits here for you. Places your team corrected are never changed.</p></div></header>
    {page.loading && !page.data ? <Loading text="Opening places…" /> : page.error ? <Problem message={page.error} retry={page.reload} /> : page.data && <PlacesBody data={page.data} reload={page.reload} />}
  </div>;
}

function PlacesBody({ data, reload }: { data: Page; reload: () => void }) {
  const { session } = useSession();
  const [countries, setCountries] = useState(data.settings.countries.join(", "));
  const [broad, setBroad] = useState(String(data.settings.broadPopulation));
  const [weekly, setWeekly] = useState(data.settings.weekly);
  const [automatic, setAutomatic] = useState(data.settings.automatic);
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
    void run("save", "/api/admin/places/settings", "PUT", { countries: countries.split(/[\s,]+/).filter(Boolean), broadPopulation: Number(broad), weekly, worldwide, automatic }, "Saved. The next import uses these settings.");
  }
  const running = data.runs.some(item => item.status === "running");
  const waiting = data.runs.find(item => item.status === "ready");
  return <>
    <section className="ct-form-section"><h2>The list today</h2>
      {data.catalogue.length ? <div className="ct-admin-table-wrap" tabIndex={0} role="region" aria-label="Places by country"><table className="ct-admin-table"><thead><tr><th scope="col">Country</th><th scope="col">Places to choose from</th><th scope="col">With a map position</th></tr></thead>
        <tbody>{data.catalogue.map(row => <tr key={row.countryCode}><td>{regionNames.of(row.countryCode) ?? row.countryCode}</td><td>{row.places.toLocaleString()}</td><td>{row.withCoordinates.toLocaleString()}</td></tr>)}</tbody></table></div> : <p className="ct-muted">No places yet.</p>}
    </section>
    <Duplicates countries={data.catalogue.map(row => row.countryCode)} />
    <section className="ct-form-section"><h2>Imports</h2>
      <div className="ct-actions"><button type="button" className="ct-button" disabled={Boolean(busy) || running} onClick={() => void run("check", "/api/admin/places/imports", "POST", {}, "Import started. It takes a few minutes; reload to see it.")}>{busy === "check" ? "Starting…" : "Check for updates now"}</button></div>
      {waiting && <Waiting run={waiting} sample={data.sample} />}
      {data.runs.length ? <div className="ct-admin-table-wrap" tabIndex={0} role="region" aria-label="Imports"><table className="ct-admin-table"><thead><tr><th scope="col">Started</th><th scope="col">Countries</th><th scope="col">State</th><th scope="col">New</th><th scope="col">Changed</th><th scope="col">Removed</th><th scope="col">Decision</th></tr></thead>
        <tbody>{data.runs.map(item => <tr key={item.id}>
          <td>{when(item.createdAt)}</td><td>{item.countries.join(", ")}</td><td>{state(item)}{item.error ? <><br /><small className="ct-error-text">{item.error}</small></> : null}</td>
          <td>{item.counts.add?.toLocaleString() ?? "—"}</td><td>{item.counts.update?.toLocaleString() ?? "—"}</td><td>{item.counts.retire?.toLocaleString() ?? "—"}</td>
          <td>{item.status === "ready" ? <div className="ct-actions">
            <button type="button" className="ct-button ct-button-soft" disabled={Boolean(busy) || running} onClick={() => void run("activate", `/api/admin/places/imports/${item.id}/activate`, "POST", {}, "Activated. Members can choose the new places now.")}>{busy === "activate" ? "Activating…" : "Activate"}</button>
            <button type="button" className="ct-text-button" disabled={Boolean(busy) || running} onClick={() => void run("discard", `/api/admin/places/imports/${item.id}/discard`, "POST", {}, item.reasons.whole || !item.reasons.held ? "Discarded. Nothing changed. The next check looks again." : "Discarded. Nothing changed. You won’t be asked about the same change to a single place again.")}>Discard</button></div>
            : item.canRollBack ? <button type="button" className="ct-text-button" disabled={Boolean(busy)} onClick={() => void run("rollback", `/api/admin/places/imports/${item.id}/rollback`, "POST", {}, "Rolled back. Places it added are hidden again and its changes are undone. A place that somebody uses by now stays. The same changes wait for you from now on.")}>{busy === "rollback" ? "Rolling back…" : "Roll back"}</button>
            : when(item.decidedAt)}</td>
        </tr>)}</tbody></table></div> : <p className="ct-muted">No imports yet. The first one starts within a few minutes when weekly updates are on.</p>}
      {data.applied && data.applied.sample.length > 0 && <details className="ct-context"><summary>Examples of the last changes applied by themselves</summary><Examples items={data.applied.sample} /></details>}
    </section>
    <form className="ct-form-section" onSubmit={save}><h2>Settings</h2>
      <label className="ct-field">Countries to import<input value={countries} onChange={event => setCountries(event.target.value)} placeholder="GH, NG" /><small className="ct-field-note">Two-letter codes, separated by commas. A large country such as US adds hundreds of thousands of places and takes longer.</small></label>
      <label className="ct-field">A place this big or bigger counts as a city to search within<NumberBox min={100000} max={50000000} value={broad} onText={setBroad} /><small className="ct-field-note">People. Such a city narrows a search but cannot be chosen for a post.</small></label>
      <label className="ct-check"><input type="checkbox" checked={worldwide} onChange={event => setWorldwide(event.target.checked)} /><span>Also add towns of 1,000 people or more in every other country<small className="ct-field-note"> About 150,000 places from GeoNames, so members anywhere can post from their town. The countries above keep every village and neighbourhood.</small></span></label>
      <label className="ct-check"><input type="checkbox" checked={weekly} onChange={event => setWeekly(event.target.checked)} /><span>Check for updates every week</span></label>
      <label className="ct-check"><input type="checkbox" checked={automatic} onChange={event => setAutomatic(event.target.checked)} /><span>Apply harmless updates by themselves<small className="ct-field-note"> New places, more names and small corrections. Without this, every import waits for you.</small></span></label>
      <button type="submit" className="ct-button ct-button-soft" disabled={Boolean(busy)}>{busy === "save" ? "Saving…" : "Save settings"}</button>
    </form>
    {done && <p className="ct-info" role="status">{done}</p>}
    {issue && <Problem message={issue} />}
    <p className="ct-field-note">Place data: <a className="ct-text-link" href="https://www.geonames.org/" rel="noreferrer">GeoNames</a> (CC BY 4.0) and <a className="ct-text-link" href="https://github.com/dr5hn/countries-states-cities-database" rel="noreferrer">Countries States Cities Database</a> (ODbL 1.0), and <a className="ct-text-link" href="https://github.com/WB-DevWorld/cetech-open-places" rel="noreferrer">CETECH open places</a> (ODbL 1.0, © OpenStreetMap contributors).</p>
  </>;
}

/** What waits and why, with examples; the buttons are in its row of the table (M-239). */
function Waiting({ run, sample }: { run: Run; sample: Example[] }) {
  const held = run.reasons.held ?? {};
  const reasons = WHY.filter(([key]) => held[key]);
  return <div className="ct-info">
    <p><strong>An import waits for your decision.</strong> {run.reasons.whole ? WHOLE[run.reasons.whole] : run.reasons.rest ? "The harmless changes of this check are already applied. These are the rest." : run.reasons.held ? "Nothing of it was harmless enough to apply by itself." : "It comes from before harmless updates were applied by themselves."}</p>
    {reasons.length > 0 && <ul>{reasons.map(([key, one, many]) => <li key={key}>{held[key]!.toLocaleString()} {held[key] === 1 ? one : many}</li>)}</ul>}
    <p>Activate applies all of these. Discard keeps the list as it is.</p>
    {sample.length > 0 && <details className="ct-context"><summary>Examples</summary><Examples items={sample} /></details>}
  </div>;
}

function Examples({ items }: { items: Example[] }) {
  return <ul>{items.map((row, index) => <li key={index}><strong>{ACTION[row.action] ?? row.action}:</strong> {row.name}{row.parentName ? `, ${row.parentName}` : ""}{row.newName ? ` becomes ${row.newName}` : ""}
    {row.action === "update" && row.fields.some(field => FIELD[field]) ? ` (${row.fields.map(field => FIELD[field]).filter(Boolean).join(", ")})` : ""}{row.uses ? `. Used by ${row.uses === 1 ? "1 post, service or promotion" : `${row.uses} posts, services or promotions`}` : ""}</li>)}</ul>;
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
