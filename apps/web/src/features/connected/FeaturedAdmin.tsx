"use client";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { api, errorText } from "./api";
import { postPath, profilePath } from "./mode";
import { useResource } from "./resource";
import { AccountRequired, useSession } from "./session";
import { Loading, Problem } from "./Shell";

// Staff choose featured members (migration 0034). Paid activation waits for approved
// prices and quotas, so nothing here charges a member or depends on their plan.
type Feature = { id: string; member: { id: string; displayName: string }; post: { id: string; caption: string; showing: boolean };
  countryCode: string | null; startsAt: string; endsAt: string; endedAt: string | null; open: boolean };
type Page = { limit: number; items: Feature[] };

/** Accepts a post link or a bare post ID. */
export function postIdFrom(value: string) {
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
    <header className="ct-heading"><div><span className="ct-eyebrow">Admin</span><h1>Featured members</h1><p>Choose up to {list.data?.limit ?? 10} members to show in the Featured members rail on the feed, each with one of their own public posts. Members don’t pay for this and their plan doesn’t matter. Every change is recorded under your name.</p></div></header>
    <form className="ct-admin-toolbar" onSubmit={event => void feature(event)}>
      <label className="ct-field">Post link or ID<input value={post} onChange={event => setPost(event.target.value)} maxLength={300} required placeholder="https://…/post/?id=…" /></label>
      <label className="ct-field">For<select style={{ width: "auto" }} value={days} onChange={event => setDays(event.target.value)}>{[1, 3, 7, 14, 30].map(n => <option key={n} value={n}>{n === 1 ? "1 day" : `${n} days`}</option>)}</select></label>
      <label className="ct-field">Country (optional)<input value={country} onChange={event => setCountry(event.target.value.toUpperCase())} maxLength={2} pattern="[A-Za-z]{2}" placeholder="GH" style={{ width: "5em" }} /></label>
      <button className="ct-button" type="submit" disabled={Boolean(busy)}>{busy === "new" ? "Featuring…" : "Feature member"}</button>
    </form>
    {done && <p role="status" className="ct-admin-meta">{done}</p>}
    {issue && <p role="alert" className="ct-admin-meta">{issue}</p>}
    {list.loading && !list.data ? <Loading text="Opening featured members…" /> : list.error ? <Problem message={list.error} retry={list.reload} /> : <>
      <h2>Featured now</h2>
      {!open.length ? <p className="ct-muted">No one is featured. The rail stays hidden until someone is.</p> :
        <FeatureTable items={open} date={date} action={item => <button className="ct-button ct-button-soft" type="button" disabled={Boolean(busy)} onClick={() => void end(item)}>{busy === item.id ? "Ending…" : "End now"}</button>} />}
      {past.length > 0 && <><h2>Ended in the last 30 days</h2><FeatureTable items={past} date={date} /></>}
    </>}
  </div>;
}

function FeatureTable({ items, date, action }: { items: Feature[]; date(value: string | null): string; action?(item: Feature): ReactNode }) {
  return <div className="ct-admin-table-wrap"><table className="ct-admin-table">
    <thead><tr><th scope="col">Member</th><th scope="col">Post</th><th scope="col">Where</th><th scope="col">{action ? "Until" : "Ended"}</th>{action && <th scope="col" aria-label="Actions" />}</tr></thead>
    <tbody>{items.map(item => <tr key={item.id}>
      <td><Link href={profilePath(item.member.id)}>{item.member.displayName}</Link></td>
      <td><Link href={postPath(item.post.id)}>{(item.post.caption || "Post").split("\n")[0].slice(0, 80)}</Link>{!item.post.showing && <small>Hidden: the post is no longer public</small>}</td>
      <td>{item.countryCode ?? "Everywhere"}</td>
      <td>{date(action ? item.endsAt : item.endedAt)}</td>
      {action && <td>{action(item)}</td>}
    </tr>)}</tbody>
  </table></div>;
}
