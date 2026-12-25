"use client";
import { idFromAddress } from "./readable-path";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { api, errorText } from "./api";
import { postPath, profilePath } from "./mode";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";
import "./v10-featured.css";

// Featured members (M-050). Max and Ultra members feature their own new posts within the
// allowances set here by admins; staff can also feature anyone, whatever their plan.
type Feature = { id: string; source: "staff" | "member"; member: { id: string; displayName: string; plan: string }; post: { id: string; caption: string; showing: boolean };
  countryCode: string | null; startsAt: string; endsAt: string; endedAt: string | null; open: boolean; appearances: number; opens: number };
const PLANS = ["Free", "Basic", "Plus", "Pro", "Max", "Ultra"] as const;
type PerPlan = Record<(typeof PLANS)[number], number>;
export type FeaturedSettings = { monthly: PerPlan; daily: PerPlan; postsBehind: PerPlan; windowHours: number; claimHours: number; railSize: number; appearancesPerViewerPerDay: number };
type Page = { limit: number; settings: FeaturedSettings; items: Feature[] };

/** Accepts a post link or a bare post ID. */
export function postIdFrom(value: string) {
  const readable = /\/looks\/([^/?#]+)/.exec(value)?.[1];
  if (readable) return idFromAddress(readable) ?? "";
  return value.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0]?.toLowerCase() ?? "";
}

export default function FeaturedAdmin() {
  return <AccountRequired><Featured /></AccountRequired>;
}

function Featured() {
  const { session } = useSession();
  const allowed = session?.capabilities.editorialReview === true;
  const list = useResource<Page>(allowed ? "/api/admin/featured" : null, session?.user.id ?? "public");
  const [post, setPost] = useState("");
  const [days, setDays] = useState("7");
  const [country, setCountry] = useState("");
  const [busy, setBusy] = useState("");
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  if (!allowed) return <div className="ct-page"><div className="ct-empty"><h1>This page isn’t available for your account.</h1><Link className="ct-button" href="/">Return to the feed</Link></div></div>;
  const open = list.data?.items.filter(item => item.open) ?? [];
  const past = list.data?.items.filter(item => !item.open) ?? [];
  async function feature(event: FormEvent) {
    event.preventDefault();
    const postId = postIdFrom(post);
    if (!session || busy) return;
    if (!postId) { setIssue("Paste a post link or post ID."); return; }
    setBusy("new"); setIssue(""); setDone("");
    try {
      await api("/api/admin/featured", { method: "POST", csrfToken: session.csrfToken, body: { postId, days: Number(days), countryCode: country.trim() || null } });
      setPost(""); setDone("Featured. It shows on the feed now."); list.reload();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  async function end(item: Feature) {
    if (!session || busy) return;
    setBusy(item.id); setIssue(""); setDone("");
    try {
      await api(`/api/admin/featured/${encodeURIComponent(item.id)}/end`, { method: "POST", csrfToken: session.csrfToken });
      setDone(`${item.member.displayName} is no longer featured.`); list.reload();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  const date = (value: string | null) => value ? new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
  return <div className="ct-page">
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Featured members</h1><p>Max and Ultra members feature their own new posts within the allowances below. Staff can also feature up to {list.data?.limit ?? 10} members with one of their public posts, whatever their plan. Every change is recorded under your name.</p></div></header>
    <form className="ct-admin-toolbar" onSubmit={event => void feature(event)}>
      <label className="ct-field">Post link or ID<input value={post} onChange={event => setPost(event.target.value)} maxLength={300} required placeholder="https://…/post/?id=…" /></label>
      <label className="ct-field">For<select style={{ width: "auto" }} value={days} onChange={event => setDays(event.target.value)}>{[1, 3, 7, 14, 30].map(n => <option key={n} value={n}>{n === 1 ? "1 day" : `${n} days`}</option>)}</select></label>
      <label className="ct-field">Country (optional)<input value={country} onChange={event => setCountry(event.target.value.toUpperCase())} maxLength={2} pattern="[A-Za-z]{2}" placeholder="GH" style={{ width: "5em" }} /></label>
      <button className="ct-button" type="submit" disabled={Boolean(busy)}>{busy === "new" ? "Featuring…" : "Feature member"}</button>
    </form>
    {done && <p role="status" className="ct-admin-meta">{done}</p>}
    {issue && <p role="alert" className="ct-admin-meta">{issue}</p>}
    {list.loading && !list.data ? <Loading text="Opening featured members…" /> : list.error ? <Problem message={list.error} retry={list.reload} /> : <>
      {session?.capabilities.platformSettings && list.data && <SettingsForm initial={list.data.settings} onSaved={list.reload} />}
      <h2>Featured now</h2>
      {!open.length ? <p className="ct-muted">No one is featured. The rail stays hidden until someone is.</p> :
        <FeatureTable items={open} date={date} action={item => <button className="ct-button ct-button-soft" type="button" disabled={Boolean(busy)} onClick={() => void end(item)}>{busy === item.id ? "Ending…" : "End now"}</button>} />}
      {past.length > 0 && <><h2>Ended in the last 30 days</h2><FeatureTable items={past} date={date} /></>}
    </>}
  </div>;
}

function FeatureTable({ items, date, action }: { items: Feature[]; date(value: string | null): string; action?(item: Feature): ReactNode }) {
  return <div className="ct-admin-table-wrap"><table className="ct-admin-table">
    <thead><tr><th scope="col">Member</th><th scope="col">How</th><th scope="col">Post</th><th scope="col">Where</th><th scope="col">{action ? "Until" : "Ended"}</th>{action && <th scope="col" aria-label="Actions" />}</tr></thead>
    <tbody>{items.map(item => <tr key={item.id}>
      <td><Link href={profilePath(item.member.id)}>{item.member.displayName}</Link><small>{item.member.plan}</small></td>
      <td>{item.source === "staff" ? "Staff pick" : "Member"}<small>{item.appearances} seen · {item.opens} opens</small></td>
      <td><Link href={postPath(item.post.id)}>{(item.post.caption || "Post").split("\n")[0].slice(0, 80)}</Link>{!item.post.showing && <small>Hidden: the post is no longer public</small>}</td>
      <td>{item.countryCode ?? "Everywhere"}</td>
      <td>{date(action ? item.endsAt : item.endedAt)}</td>
      {action && <td>{action(item)}</td>}
    </tr>)}</tbody>
  </table></div>;
}

function SettingsForm({ initial, onSaved }: { initial: FeaturedSettings; onSaved(): void }) {
  const { session } = useSession();
  const [draft, setDraft] = useState<FeaturedSettings>(initial);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const setPlan = (field: "monthly" | "daily" | "postsBehind", plan: (typeof PLANS)[number], value: string) =>
    setDraft(current => ({ ...current, [field]: { ...current[field], [plan]: Number(value) } }));
  const setNumber = (field: "windowHours" | "claimHours" | "railSize" | "appearancesPerViewerPerDay", value: string) =>
    setDraft(current => ({ ...current, [field]: Number(value) }));
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !dirty) return;
    setBusy(true); setIssue(""); setDone("");
    try { await api("/api/admin/featured/settings", { method: "PUT", csrfToken: session.csrfToken, body: draft }); setDone("Saved. New activations use these numbers."); onSaved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <details className="ct-featured-settings">
    <summary>Allowances and rules</summary>
    <form onSubmit={event => void save(event)}>
      <div className="ct-admin-table-wrap"><table className="ct-admin-table">
        <thead><tr><th scope="col">Plan</th><th scope="col">Activations a month</th><th scope="col">A day</th><th scope="col">Posts behind the circle</th></tr></thead>
        <tbody>{PLANS.map(plan => <tr key={plan}>
          <th scope="row">{plan}</th>
          <td><input aria-label={`Activations a month on ${plan}`} type="number" min={0} max={1000} value={draft.monthly[plan]} onChange={event => setPlan("monthly", plan, event.target.value)} /></td>
          <td><input aria-label={`Activations a day on ${plan}`} type="number" min={0} max={50} value={draft.daily[plan]} onChange={event => setPlan("daily", plan, event.target.value)} /></td>
          <td><select aria-label={`Posts behind the circle on ${plan}`} value={draft.postsBehind[plan]} onChange={event => setPlan("postsBehind", plan, event.target.value)}><option value={1}>1</option><option value={2}>2</option></select></td>
        </tr>)}</tbody>
      </table></div>
      <div className="ct-admin-toolbar">
        <label className="ct-field">Featured window (hours)<input type="number" min={1} max={720} value={draft.windowHours} onChange={event => setNumber("windowHours", event.target.value)} /></label>
        <label className="ct-field">Claim within (hours of publishing)<input type="number" min={1} max={168} value={draft.claimHours} onChange={event => setNumber("claimHours", event.target.value)} /></label>
        <label className="ct-field">Members in the rail<input type="number" min={1} max={20} value={draft.railSize} onChange={event => setNumber("railSize", event.target.value)} /></label>
        <label className="ct-field">Counted views per viewer a day<input type="number" min={1} max={20} value={draft.appearancesPerViewerPerDay} onChange={event => setNumber("appearancesPerViewerPerDay", event.target.value)} /></label>
      </div>
      <p className="ct-admin-meta">Saving asks for your password again if you haven’t entered it recently. Months and days are counted in UTC.</p>
      <button className="ct-button" type="submit" disabled={busy || !dirty}>{busy ? "Saving…" : "Save allowances"}</button>
      {dirty && <button className="ct-button ct-button-soft" type="button" onClick={() => setDraft(initial)}>Undo changes</button>}
      {done && <p role="status">{done}</p>}
      {issue && <p role="alert">{issue}</p>}
    </form>
  </details>;
}
