"use client";
import Link from "next/link";
import { useState } from "react";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { postPath } from "./mode";
import { DailyBars, Periods, Tiles, type Pair } from "./insights-view";

// A member's own insights (M-125): how their posts and profile did. Never who viewed them.
type MemberInsights = {
  period: { days: number; from: string; to: string };
  totals: { postViews: Pair; viewers: Pair; profileVisits: Pair; likes: Pair; saves: Pair; comments: Pair; newFollowers: Pair; enquiries: Pair; followers: number };
  byDay: { day: string; postViews: number; profileVisits: number }[];
  topPosts: { id: string; caption: string; views: number; likes: number; saves: number }[];
  surfaces: { surface: string; views: number }[];
  notes: string[];
};
const SURFACE: Record<string, string> = { post: "Post page", feed: "Feed", explore: "Explore", profile: "Profile", search: "Search", share: "Shared links", saved: "Saved", shop: "Shop" };

export default function Insights() {
  return <AccountRequired><InsightsContent /></AccountRequired>;
}

function InsightsContent() {
  const { session } = useSession();
  const [days, setDays] = useState(28);
  const result = useResource<MemberInsights>(session ? `/api/insights?days=${days}` : null, viewerScope(session));
  const view = result.data;
  return <div className="ct-page ct-settings-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Your account</span><h1>Insights</h1>
      <p>How your posts and profile are doing. Matlao never shows you who viewed them, and never shows anyone else your numbers.</p></div></header>
    <Periods days={days} onChange={setDays} />
    {result.error ? <Problem message={result.error} retry={result.reload} /> : !view ? <Loading text="Adding up your views…" /> : <>
      <Tiles items={[
        { label: "Post views", pair: view.totals.postViews },
        { label: "People who viewed", pair: view.totals.viewers },
        { label: "Profile visits", pair: view.totals.profileVisits },
        { label: "Saves", pair: view.totals.saves },
        { label: "Likes", pair: view.totals.likes },
        { label: "Comments", pair: view.totals.comments },
        { label: "New followers", pair: view.totals.newFollowers },
        { label: "Enquiries", pair: view.totals.enquiries },
        { label: "Followers now", value: view.totals.followers },
      ]} />
      <DailyBars title="Post views by day" unit="views" rows={view.byDay.map(d => ({ day: d.day, value: d.postViews }))} />
      <section className="ap-section" aria-labelledby="in-top"><h2 id="in-top">Your posts that did best</h2>
        {view.topPosts.length === 0 ? <p className="ct-muted">No views, likes or saves in this period yet. <Link className="ct-text-link" href="/studio/">Create a post</Link></p>
          : <ul className="in-list">{view.topPosts.map(p => <li key={p.id}><Link href={postPath(p.id)}>{p.caption || "Untitled post"}</Link><span>{p.views} views · {p.saves} saves · {p.likes} likes</span></li>)}</ul>}
      </section>
      {view.surfaces.length > 0 && <section className="ap-section" aria-labelledby="in-where"><h2 id="in-where">Where people saw your posts</h2>
        <ul className="in-list">{view.surfaces.map(s => <li key={s.surface}>{SURFACE[s.surface] ?? s.surface}<span>{s.views} views</span></li>)}</ul></section>}
      <ul className="in-notes">{view.notes.map(note => <li key={note}>{note}</li>)}</ul>
    </>}
  </div>;
}
