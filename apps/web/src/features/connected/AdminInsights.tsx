"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { DailyBars, Periods, Tiles, change, periodLabel, type Pair } from "./insights-view";

// Admin > Insights (M-125): Matlao as a whole. Counts only; nothing names a member, and
// search words show only when at least three different people searched them.
type AdminInsightsReport = {
  period: { days: number; from: string; to: string };
  totals: { members: number; joined: Pair; active: Pair; posts: Pair; enquiries: Pair; follows: Pair; postViews: Pair; profileVisits: Pair; searches: Pair; emptySearches: Pair };
  byDay: { day: string; joined: number; posts: number; postViews: number; searches: number; enquiries: number }[];
  sources: { via: string; source: string | null; campaign: string | null; joined: number; paying: number }[];
  topSearches: { words: string; searches: number; people: number; empty: number }[];
  emptySearches: { words: string; searches: number; people: number }[];
  topPlaces: { area: string; searches: number; people: number }[];
  notes: string[];
};
const VIA: Record<string, string> = { invite: "Invite code", member_link: "Member’s link", campaign: "Campaign", direct: "Direct" };

export default function AdminInsights() {
  return <AccountRequired><AdminInsightsContent /></AccountRequired>;
}

function AdminInsightsContent() {
  const { session } = useSession();
  const allowed = session?.capabilities.platformSettings === true;
  const [days, setDays] = useState(28);
  const result = useResource<AdminInsightsReport>(allowed ? `/api/admin/insights?days=${days}` : null, viewerScope(session));
  if (!session) return <div className="ct-page"><Loading text="Checking your account…" /></div>;
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  const view = result.data;
  return <div className="ct-page ct-settings-page ap-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Insights</h1>
      <p>How Matlao is used: members, activity, searches and where members came from. Money is in Revenue. Days are UTC.</p></div>
      <div className="ap-save"><button className="ct-button ct-button-soft" type="button" onClick={result.reload} disabled={result.loading}>Refresh</button></div></header>
    <Periods days={days} options={[7, 28, 90, 365]} onChange={setDays} />
    {result.error ? <Problem message={result.error} retry={result.reload} /> : !view ? <Loading text="Adding up activity…" /> : <>
      <Tiles items={[
        { label: "Members", value: view.totals.members },
        { label: "New members", pair: view.totals.joined },
        { label: "Active members", pair: view.totals.active },
        { label: "Posts published", pair: view.totals.posts },
        { label: "Post views", pair: view.totals.postViews },
        { label: "Profile visits", pair: view.totals.profileVisits },
        { label: "Searches", pair: view.totals.searches },
        { label: "Searches with no results", pair: view.totals.emptySearches },
        { label: "Enquiries", pair: view.totals.enquiries },
        { label: "Follows", pair: view.totals.follows },
      ]} />
      <DailyBars title="New members by day" unit="new members" rows={view.byDay.map(d => ({ day: d.day, value: d.joined }))} />
      <DailyBars title="Post views by day" unit="views" rows={view.byDay.map(d => ({ day: d.day, value: d.postViews }))} />

      <section className="ap-section" aria-labelledby="ai-sources"><h2 id="ai-sources">Where new members came from</h2>
        {view.sources.length === 0 ? <p className="ct-muted">No sign-ups in this period.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">How</th><th scope="col">Source</th><th scope="col">Campaign</th><th scope="col">Joined</th><th scope="col">Paying since</th></tr></thead>
          <tbody>{view.sources.map(s => <tr key={`${s.via}|${s.source}|${s.campaign}`}><td>{VIA[s.via] ?? s.via}</td><td>{s.source ?? "—"}</td><td>{s.campaign ?? "—"}</td><td>{s.joined}</td><td>{s.paying}</td></tr>)}</tbody>
        </table></div>}
        <small className="ap-hint">Details for each sign-up are in <Link href="/admin/invites/">Invites</Link>.</small>
      </section>

      <section className="ap-section" aria-labelledby="ai-search"><h2 id="ai-search">What people search for</h2>
        {view.topSearches.length === 0 ? <p className="ct-muted">No search was made by three or more people in this period.</p> : <div className="ct-admin-table-wrap"><table className="ct-admin-table">
          <thead><tr><th scope="col">Words</th><th scope="col">Searches</th><th scope="col">People</th><th scope="col">With no results</th></tr></thead>
          <tbody>{view.topSearches.map(s => <tr key={s.words}><td>{s.words}</td><td>{s.searches}</td><td>{s.people}</td><td>{s.empty}</td></tr>)}</tbody>
        </table></div>}
      </section>

      <section className="ap-section" aria-labelledby="ai-empty"><h2 id="ai-empty">Searches that found nothing</h2>
        <p className="ct-muted">Ideas for posts, seed accounts and articles. {change(view.totals.emptySearches)}.</p>
        {view.emptySearches.length === 0 ? <p className="ct-muted">None searched by three or more people.</p> : <ul className="in-list">{view.emptySearches.map(s => <li key={s.words}>{s.words}<span>{s.searches} searches · {s.people} people</span></li>)}</ul>}
      </section>

      {view.topPlaces.length > 0 && <section className="ap-section" aria-labelledby="ai-places"><h2 id="ai-places">Places people search in</h2>
        <ul className="in-list">{view.topPlaces.map(p => <li key={p.area}>{p.area}<span>{p.searches} searches · {p.people} people</span></li>)}</ul></section>}

      <section className="ap-section"><h2>How this is counted</h2><ul>{view.notes.map(note => <li key={note}>{note}</li>)}</ul></section>
    </>}
    <TierSettings />
  </div>;
}

// Insights are paid (M-125): what each plan sees. Admins change it here (M-050); the plans
// page and the member page read the same table.
type Ladder = { plan: string; periods: number[]; parts: { part: string; label: string }[] }[];
type TierView = { tiers: Ladder; custom: boolean; periods: number[]; parts: { part: string; label: string }[]; defaults: Ladder };
type Draft = Record<string, { longest: number; parts: string[] }>;
const toDraft = (ladder: Ladder): Draft => Object.fromEntries(ladder.map(t => [t.plan, { longest: t.periods.at(-1) ?? 0, parts: t.parts.map(p => p.part) }]));

function TierSettings() {
  const { session } = useSession();
  const result = useResource<TierView>("/api/admin/insights/tiers", viewerScope(session));
  if (result.error) return <Problem message={result.error} retry={result.reload} />;
  if (!result.data) return null;
  return <TierForm key={JSON.stringify(result.data.tiers)} view={result.data} onSaved={result.reload} />;
}

function TierForm({ view, onSaved }: { view: TierView; onSaved: () => void }) {
  const { session } = useSession();
  const initial = toDraft(view.tiers);
  const [draft, setDraft] = useState<Draft>(initial);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const extras = view.parts.filter(p => p.part !== "totals");
  const setLongest = (plan: string, value: string) => setDraft(d => {
    const longest = Number(value);
    return { ...d, [plan]: { longest, parts: longest ? Array.from(new Set(["totals", ...d[plan].parts])) : [] } };
  });
  const toggle = (plan: string, part: string, on: boolean) => setDraft(d => ({ ...d, [plan]: { ...d[plan], parts: on ? [...d[plan].parts, part] : d[plan].parts.filter(p => p !== part) } }));
  async function send(body: unknown, message: string) {
    if (!session || busy) return;
    setBusy(true); setIssue(""); setDone("");
    try { await api("/api/admin/insights/tiers", { method: "PUT", csrfToken: session.csrfToken, body }); setDone(message); onSaved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  function save(event: FormEvent) {
    event.preventDefault();
    if (!dirty) return;
    const tiers = Object.fromEntries(Object.entries(draft).map(([plan, t]) => [plan, { periods: view.periods.filter(d => t.longest && d <= t.longest), parts: t.longest ? t.parts : [] }]));
    void send({ tiers }, "Saved. Members see the new tiers on their next visit.");
  }
  return <details className="ap-section in-tier-settings">
    <summary>What each plan’s Insights show{view.custom ? " (changed from the defaults)" : ""}</summary>
    <form onSubmit={save}>
      <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Plan</th><th scope="col">Longest period</th>{extras.map(p => <th scope="col" key={p.part}>{p.label}</th>)}</tr></thead>
        <tbody>{view.tiers.map(({ plan }) => <tr key={plan}>
          <th scope="row">{plan}</th>
          <td><select aria-label={`Longest period on ${plan}`} value={draft[plan].longest} onChange={e => setLongest(plan, e.target.value)}>
            <option value={0}>No Insights</option>{view.periods.map(d => <option key={d} value={d}>{periodLabel(d)}</option>)}</select></td>
          {extras.map(p => <td key={p.part}><input type="checkbox" aria-label={`${p.label} on ${plan}`} disabled={!draft[plan].longest} checked={draft[plan].parts.includes(p.part)} onChange={e => toggle(plan, p.part, e.target.checked)} /></td>)}
        </tr>)}</tbody>
      </table></div>
      <p className="ct-admin-meta">Each plan must keep everything the plan below it has. A plan with Insights always shows views, visits, likes, saves, comments and followers. Saving asks for your password again if you haven’t entered it recently.</p>
      <button className="ct-button" type="submit" disabled={busy || !dirty}>{busy ? "Saving…" : "Save tiers"}</button>
      {dirty && <button className="ct-button ct-button-soft" type="button" onClick={() => setDraft(initial)}>Undo changes</button>}
      {view.custom && !dirty && <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => void send({ reset: true }, "Back to the default tiers.")}>Use the defaults</button>}
      {done && <p role="status">{done}</p>}
      {issue && <p role="alert">{issue}</p>}
    </form>
  </details>;
}
