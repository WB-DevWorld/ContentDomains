"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "./api";
import type { Post } from "./contracts";
import { postPath, profilePath, safeMediaUrl } from "./mode";
import { useResource } from "./resource";
import { createCountBatcher } from "./featured-count";
import { useSession } from "./session";
import { initials } from "./Shell";
import "./v10-featured.css";
import { PlanHint } from "./plan-hint";

// Featured members (M-050): a Max and Ultra benefit. A new published post activates a
// 24-hour place in a fair rotation; staff can also feature members. Numbers come from
// the server, where admins set them.
export type FeaturedItem = { id: string; source: "staff" | "member"; member: { id: string; displayName: string }; endsAt: string; post: Post; posts: Post[] };
type FeaturedPage = { items: FeaturedItem[] };
export type FeaturedStatus = {
  plan: string; monthly: number; daily: number; usedMonth: number; usedToday: number; remainingMonth: number; remainingToday: number;
  windowHours: number; claimHours: number; postsBehind: number;
  current: null | { id: string; source: "staff" | "member"; endsAt: string; postIds: string[]; appearances?: number; viewers?: number; opens?: number };
  eligiblePosts: { id: string; caption: string; publishedAt: string }[];
};

export function featuredPath(country?: string, area?: string) {
  const params = new URLSearchParams();
  if (country && /^[A-Za-z]{2}$/.test(country)) params.set("country", country.toUpperCase());
  if (area?.trim()) params.set("area", area.trim().slice(0, 120));
  const query = params.toString();
  return "/api/featured" + (query ? "?" + query : "");
}

const timeFormat = (value: string) => new Date(value).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

export function FeaturedMembers({ country, area }: { country?: string; area?: string }) {
  const { session } = useSession();
  const featured = useResource<FeaturedPage>(featuredPath(country, area), session?.user.id ?? "public");
  const [opened, open] = useState("");
  const items = featured.data?.items ?? [];
  // The rail is extra discovery: it stays out of the way while loading, empty or failing.
  if (!items.length) return null;
  const current = items.find(item => item.id === opened);
  function choose(item: FeaturedItem) {
    const next = opened === item.id ? "" : item.id;
    open(next);
    if (next && session && session.account.id !== item.member.id) count(session.csrfToken, "open", [item.id]);
  }
  return <aside className="mb-placement" aria-labelledby="featured-members-title">
    <h2 id="featured-members-title">Featured members</h2>
    <div className="mb-circles">
      {items.map(item => <FeaturedCircle key={item.id} item={item} selected={opened === item.id} onClick={() => choose(item)} />)}
    </div>
    <div id="featured-member-detail" aria-live="polite">
      {current && <FeaturedDetail item={current} />}
    </div>
  </aside>;
}

const counter = createCountBatcher(async (csrfToken, kind, ids) => {
  try { await api("/api/featured/appearances", { method: "POST", csrfToken, body: { kind, ids } }); } catch { /* counting never blocks the page */ }
});
function count(csrfToken: string, kind: "seen" | "open", ids: string[]) { for (const id of ids) counter.add(csrfToken, kind, id); }

// An appearance counts once the circle has been at least half visible for a second while
// the page is in view, for signed-in viewers other than the member (server caps repeats).
function FeaturedCircle({ item, selected, onClick }: { item: FeaturedItem; selected: boolean; onClick: () => void }) {
  const { session } = useSession();
  const ref = useRef<HTMLButtonElement>(null);
  const viewer = session?.account.id;
  const csrf = session?.csrfToken;
  useEffect(() => {
    const node = ref.current;
    if (!node || !viewer || !csrf || viewer === item.member.id || typeof IntersectionObserver === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | undefined, visible = false, counted = false;
    const update = () => {
      clearTimeout(timer);
      if (!visible || document.hidden || counted) return;
      timer = setTimeout(() => { if (!document.hidden) { counted = true; count(csrf, "seen", [item.id]); } }, 1000);
    };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting && entry.intersectionRatio >= 0.5; update(); }, { threshold: [0, 0.5] });
    observer.observe(node);
    document.addEventListener("visibilitychange", update);
    return () => { clearTimeout(timer); observer.disconnect(); document.removeEventListener("visibilitychange", update); };
  }, [item.id, item.member.id, viewer, csrf]);
  return <button ref={ref} type="button" aria-expanded={selected} aria-controls="featured-member-detail" onClick={onClick}>
    <span className="mb-circle" aria-hidden="true">{initials(item.member.displayName)}</span>
    {item.member.displayName}
  </button>;
}

function FeaturedDetail({ item }: { item: FeaturedItem }) {
  return <div className="mb-model">
    <strong>{item.member.displayName}</strong>
    {item.source === "staff" && <small>Chosen by the Matlao team</small>}
    {(item.posts?.length ? item.posts : [item.post]).map(post => {
      const cover = post.media.find(media => media.kind === "image");
      const src = safeMediaUrl(cover?.smallUrl ?? cover?.url);
      const title = (post.caption || "Post").split("\n")[0].slice(0, 120);
      return <Link key={post.id} className="mb-feature-post" href={postPath(post.id)}>
        {src && <img src={src} alt="" loading="lazy" width={72} height={72} />}
        <span>{title}</span>
      </Link>;
    })}
    <Link className="mb-feature-profile" href={profilePath(item.member.id)}>View profile</Link>
  </div>;
}

/** On the owner's post page: feature this post, or extend the current window with it. */
export function FeaturePost({ postId }: { postId: string }) {
  const { session } = useSession();
  const status = useResource<FeaturedStatus>(session ? "/api/featured/me" : null, session?.user.id ?? "public");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [done, setDone] = useState("");
  const s = status.data;
  if (!session || !s || s.monthly <= 0) return null;
  const mine = s.current?.postIds.includes(postId);
  const eligible = s.eligiblePosts.some(post => post.id === postId);
  if (!mine && !eligible) return null;
  async function activate() {
    if (!session || busy) return;
    setBusy(true); setIssue(""); setDone("");
    try {
      const next = await api<FeaturedStatus>("/api/featured/activate", { method: "POST", csrfToken: session.csrfToken, body: { postId } });
      setDone(`Featured until ${timeFormat(next.current!.endsAt)}.`); status.reload();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const until = new Date(Date.now() + s.windowHours * 3600e3).toISOString();
  return <section className="ct-featured-post" aria-labelledby="feature-post-title">
    <h2 id="feature-post-title">Featured members</h2>
    {mine && s.current ? <>
      <p>This post is in the Featured members rotation until {timeFormat(s.current.endsAt)}.</p>
      <p className="ct-muted">{s.current.appearances ?? 0} counted appearances · {s.current.viewers ?? 0} people · {s.current.opens ?? 0} opens. Quiet areas can show none.</p>
    </> : <>
      <p>{s.current ? "You’re already in the rotation." : "Put your circle in the Featured members rail with this post."} Uses 1 of your {s.remainingMonth} activations left this month ({s.plan}).</p>
      <button className="ct-button" type="button" disabled={busy || s.remainingToday <= 0} onClick={() => void activate()}>
        {busy ? "Featuring…" : s.current ? `Extend your featured window until ${timeFormat(until)}` : "Feature this post"}
      </button>
      {s.remainingToday <= 0 && <p className="ct-muted">You’ve used today’s activations. Try again tomorrow.</p>}
    </>}
    {done && <p role="status">{done}</p>}
    {issue && <p role="alert">{issue}<PlanHint message={issue} /></p>}
  </section>;
}
