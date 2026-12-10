"use client";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import type { Post } from "./contracts";
import { api, errorText } from "./api";
import { postPhotoPath } from "./media-selection";
import { postPath, signInPath } from "./mode";
import { useSession } from "./session";

type GlyphName = "like" | "comments" | "share" | "bookmark" | "check" | "plus";
const glyphs: Record<GlyphName, string> = {
  like: "M12 20.8C10.3 19.7 2.3 14.5 2.3 8.7a5.35 5.35 0 0 1 9.7-3.1 5.35 5.35 0 0 1 9.7 3.1c0 5.8-8 11-9.7 12.1Z",
  comments: "M12 3C6.5 3 2.5 6.6 2.5 11.4c0 2.3.9 4.1 2.5 5.6l-1.1 4.2 5-1.8q1.5.4 3.1.4c5.5 0 9.5-3.6 9.5-8.4S17.5 3 12 3ZM8 11.5h.1m3.8 0h.2m3.8 0h.1",
  share: "M7 13c0-4.2 2.8-6.9 7.7-6.9H21m-4.6-4.2L21 6.1l-4.6 4.4M3 10v7.3c0 2 1.4 3.3 3.5 3.3h10c2.1 0 3.5-1.3 3.5-3.3V15",
  bookmark: "M5 20.7V5.5C5 3.7 6 2.8 7.8 2.8h8.4c1.8 0 2.8.9 2.8 2.7v15.2c0 .4-.4.6-.8.4L12 17l-6.2 4.1c-.4.2-.8 0-.8-.4Z",
  check: "m5 12 4 4L19 6",
  plus: "M12 5v14M5 12h14",
};

function Glyph({ name, filled = false, size = 21 }: { name: GlyphName; filled?: boolean; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" aria-hidden="true"><path d={glyphs[name]} /></svg>;
}

export function signInHere() {
  const here = location.pathname + location.search + location.hash;
  location.assign(signInPath(here));
}

export function FollowControl({ accountId, name, following }: { accountId: string; name: string; following: boolean }) {
  const { session } = useSession();
  const [state, setState] = useState(following);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  useEffect(() => { setState(following); setIssue(""); }, [following, accountId, session?.account.id]);
  useEffect(() => {
    function sync(event: Event) {
      const detail = (event as CustomEvent<{ accountId?: string; following?: boolean }>).detail;
      if (detail?.accountId === accountId) setState(Boolean(detail.following));
    }
    window.addEventListener("matlao:follow", sync);
    return () => window.removeEventListener("matlao:follow", sync);
  }, [accountId]);
  if (session?.account.id === accountId) return <Link className="ma-follow" href="/me/">Your profile</Link>;
  async function toggle() {
    if (!session) { signInHere(); return; }
    const next = !state;
    setState(next); setBusy(true); setIssue("");
    try {
      const result = await api<{ following: boolean }>("/api/accounts/" + encodeURIComponent(accountId) + "/follow", { method: next ? "POST" : "DELETE", csrfToken: session.csrfToken });
      setState(result.following);
      window.dispatchEvent(new CustomEvent("matlao:follow", { detail: { accountId, following: result.following } }));
    } catch (error) {
      setState(!next);
      setIssue(errorText(error));
    } finally { setBusy(false); }
  }
  return <span className="ma-follow-wrap">
    <button type="button" className="ma-follow" aria-pressed={state} aria-label={(state ? "Unfollow " : "Follow ") + name} disabled={busy} onClick={() => void toggle()}>
      <Glyph name={state ? "check" : "plus"} size={14} />{state ? "Following" : "Follow"}
    </button>
    {issue && <span role="status" className="ma-follow-issue">{issue}</span>}
  </span>;
}

export function PostActions({ post, photoIndex = 0 }: { post: Post; photoIndex?: number }) {
  const { session } = useSession();
  const likeCountId = useId();
  const [liked, setLiked] = useState(Boolean(post.liked));
  const [likeCount, setLikeCount] = useState(post.likeCount ?? 0);
  const [saved, setSaved] = useState(Boolean(post.saved));
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  const title = post.caption || "Post by " + post.author.displayName;
  useEffect(() => {
    setLiked(Boolean(post.liked));
    setLikeCount(post.likeCount ?? 0);
    setSaved(Boolean(post.saved));
    setStatus("");
    setManualUrl("");
  }, [post.id, post.liked, post.likeCount, post.saved, session?.account.id]);
  async function mutate(kind: "like" | "save", next: boolean) {
    if (!session) { signInHere(); return; }
    if (busy) return;
    const previousLiked = liked;
    const previousCount = likeCount;
    const previousSaved = saved;
    if (kind === "like") { setLiked(next); setLikeCount(count => Math.max(0, count + (next ? 1 : -1))); }
    else setSaved(next);
    setBusy(kind); setStatus("");
    try {
      if (kind === "like") {
        const result = await api<{ liked: boolean; likeCount: number }>("/api/posts/" + encodeURIComponent(post.id) + "/like", { method: next ? "POST" : "DELETE", csrfToken: session.csrfToken });
        setLiked(result.liked); setLikeCount(result.likeCount);
      } else {
        const result = await api<{ saved: boolean }>("/api/posts/" + encodeURIComponent(post.id) + "/save", { method: next ? "POST" : "DELETE", csrfToken: session.csrfToken });
        setSaved(result.saved);
        window.dispatchEvent(new CustomEvent("matlao:save", { detail: { postId: post.id, saved: result.saved } }));
      }
    } catch (error) {
      if (kind === "like") { setLiked(previousLiked); setLikeCount(previousCount); }
      else setSaved(previousSaved);
      setStatus(errorText(error));
    } finally { setBusy(""); }
  }
  async function share() {
    const url = new URL(postPhotoPath(post.id, photoIndex), location.origin).href;
    setStatus(""); setManualUrl("");
    if (navigator.share) {
      try { await navigator.share({ title, url }); return; }
      catch (error) { if (error instanceof Error && error.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(url); setStatus("Post link copied."); }
    catch { setManualUrl(url); setStatus("Select and copy this link."); }
  }
  return <div className="ma-social-block">
    <div className="ma-social-actions" role="group" aria-label={"Actions for " + title}>
      <button type="button" className={"ma-social-icon ma-like" + (liked ? " ma-is-liked" : "")} aria-pressed={liked} aria-describedby={likeCountId} aria-label={(liked ? "Unlike " : "Like ") + title} disabled={busy === "like"} onClick={() => void mutate("like", !liked)}>
        <Glyph name="like" filled={liked} /><span id={likeCountId}>{likeCount}<span className="ma-social-sr"> likes</span></span>
      </button>
      <Link className="ma-social-icon ma-comments" href={postPath(post.id) + "#comments"} aria-label={"Open comments on " + title + ", " + (post.commentCount ?? 0) + " comments"}>
        <Glyph name="comments" /><span>{post.commentCount ?? 0}</span>
      </Link>
      <button type="button" className="ma-social-icon ma-share" aria-label={"Share " + title} title="Share" onClick={() => void share()}><Glyph name="share" /></button>
      <button type="button" className={"ma-social-icon ma-social-bookmark" + (saved ? " ma-is-kept" : "")} aria-pressed={saved} aria-label={(saved ? "Unsave " : "Save ") + title} title={saved ? "Remove from saved" : "Save"} disabled={busy === "save"} onClick={() => void mutate("save", !saved)}>
        <Glyph name="bookmark" filled={saved} />
      </button>
    </div>
    {(status || manualUrl) && <p className="ma-social-feedback" role="status">{status}{manualUrl && <input readOnly value={manualUrl} aria-label="Post link" onFocus={event => event.target.select()} />}</p>}
  </div>;
}
