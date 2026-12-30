"use client";
import Link from "next/link";
import { useState } from "react";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { viewerScope } from "./social-scope";
import { Loading, Problem } from "./Shell";
import { postPath } from "./mode";
import { DailyBars, Periods, Tiles, type Measure } from "./insights-view";
import { useShopShown } from "./use-shop-shown";

// A member's own insights (M-125): how their posts and profile did. Never who viewed them.
// Insights are paid: Free sees what each plan unlocks, and each higher plan sees more.
type Access = {
  plan: string; periods: number[]; parts: string[]; firstPlan: string | null;
  ladder: { plan: string; periods: number[]; parts: { part: string; label: string }[] }[];
};
type MemberInsights = { locked: true; access: Access } | {
  locked: false; access: Access;
  period: { days: number; from: string; to: string; bucket: "day" | "month" };
  totals: { postViews: Measure; viewers?: Measure; profileVisits: Measure; likes: Measure; saves: Measure; comments: Measure; newFollowers: Measure; enquiries?: Measure; followers: number };
  byDay?: { day: string; postViews: number; profileVisits: number }[];
  topPosts?: { id: string; caption: string; views: number; likes: number; saves: number }[];
  surfaces?: { surface: string; views: number }[];
  notes: string[];
};
const SURFACE: Record<string, string> = { post: "Post page", feed: "Feed", explore: "Explore", profile: "Profile", search: "Search", share: "Shared links", saved: "Saved", shop: "Shop" };

const many = (count: number, noun: string) => `${count.toLocaleString("en-GH")} ${noun}${count === 1 ? "" : "s"}`;

export default function Insights() {
  return <AccountRequired><InsightsContent /></AccountRequired>;
}

function InsightsContent() {
  const { session } = useSession();
  // No period until the member picks one: the server answers with its default for the plan.
  const [days, setDays] = useState<number | null>(null);
  const result = useResource<MemberInsights>(session ? `/api/insights?days=${days ?? ""}` : null, viewerScope(session));
  const view = result.data;
  const shop = useShopShown() === "on";
  const surfaces = view && !view.locked ? (view.surfaces ?? []).filter(row => shop || row.surface !== "shop") : [];
  return <div className="ct-page ct-settings-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Your account</span><h1>Insights</h1>
      <p>How your posts and profile are doing. Matlao never shows you who viewed them, and never shows anyone else your numbers.</p></div></header>
    {result.error ? <Problem message={result.error} retry={result.reload} /> : !view ? <Loading text="Adding up your views…" />
      : view.locked ? <Ladder access={view.access} /> : <>
      <Periods days={view.period.days} options={view.access.periods} onChange={setDays} />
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
      {view.byDay && <DailyBars title={view.period.bucket === "month" ? "Post views by month" : "Post views by day"} unit="views" bucket={view.period.bucket} rows={view.byDay.map(d => ({ day: d.day, value: d.postViews }))} />}
      {view.topPosts && <section className="ap-section" aria-labelledby="in-top"><h2 id="in-top">Your posts that did best</h2>
        {view.topPosts.length === 0 ? <p className="ct-muted">No views, likes or saves in this period yet. <Link className="ct-text-link" href="/studio/">Create a post</Link></p>
          : <ul className="in-list">{view.topPosts.map(p => <li key={p.id}><Link href={postPath(p.id)}>{p.caption || "Untitled post"}</Link><span>{many(p.views, "view")} · {many(p.saves, "save")} · {many(p.likes, "like")}</span></li>)}</ul>}
      </section>}
      {surfaces.length > 0 && <section className="ap-section" aria-labelledby="in-where"><h2 id="in-where">Where people saw your posts</h2>
        <ul className="in-list">{surfaces.map(s => <li key={s.surface}>{SURFACE[s.surface] ?? s.surface}<span>{many(s.views, "view")}</span></li>)}</ul></section>}
      <More access={view.access} />
      <ul className="in-notes">{view.notes.map(note => <li key={note}>{note}</li>)}</ul>
    </>}
  </div>;
}

/** Free: what Insights shows on each plan, and the way to the plans page. */
function Ladder({ access }: { access: Access }) {
  const paid = access.ladder.filter(tier => tier.periods.length > 0);
  return <section className="ap-section in-locked" aria-labelledby="in-locked">
    <h2 id="in-locked">Insights come with a paid plan</h2>
    <p>{access.firstPlan ? `Start with ${access.firstPlan} to see how your posts and profile are doing. Each plan above it shows more.` : "Insights are not open on any plan yet."}</p>
    <ul className="in-list">{paid.map(tier => <li key={tier.plan}><strong>{tier.plan}</strong><span>{reach(tier.periods)} · {tier.parts.map(p => p.label.toLowerCase()).join("; ")}</span></li>)}</ul>
    <Link className="ct-button" href="/plans/">See plans</Link>
  </section>;
}

/** A paid plan below the top: what the next plan adds. */
function More({ access }: { access: Access }) {
  const at = access.ladder.findIndex(tier => tier.plan === access.plan);
  const current = access.ladder[at];
  const next = access.ladder.slice(at + 1).find(tier => tier.periods.length > (current?.periods.length ?? 0) || tier.parts.length > (current?.parts.length ?? 0));
  if (!current || !next) return null;
  const added = next.parts.filter(p => !current.parts.some(c => c.part === p.part)).map(p => p.label.toLowerCase());
  const longer = next.periods.length > current.periods.length ? [reach(next.periods)] : [];
  return <p className="ct-muted in-more">{next.plan} adds {[...added, ...longer].join("; ")}. <Link className="ct-text-link" href="/plans/">See plans</Link></p>;
}

function reach(periods: number[]): string {
  const longest = periods[periods.length - 1];
  return longest === 1918 ? "up to 5 years and 3 months" : longest === 365 ? "up to a year" : `up to ${longest} days`;
}
