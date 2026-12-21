"use client";
import Link from "next/link";
import { useState } from "react";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { DailyBars, Periods, Tiles, change, type Pair } from "./insights-view";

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
  </div>;
}
