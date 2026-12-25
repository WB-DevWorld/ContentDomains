"use client";
import { signInFor } from "./pending-action";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Icon from "@/components/Icon";
import type { Post, PublicProfile } from "./contracts";
import { api, errorText } from "./api";
import { postPhotoPath } from "./media-selection";
import { keyQuery, postPath, signInPath } from "./mode";
import { useSession } from "./session";
import { referralKeyFor, withReferral } from "./referral";
import { socialReadDecision, uncertainSocialWrite, unconfirmedSocialWrite } from "./social-recovery";
import { socialEventDetail, SocialAttempts, viewerScope, type SocialAttempt } from "./social-scope";
import "./v10-social.css";
import "./v10-account.css";

function useSocialAction(resourceKey: string) {
  const context = useSession();
  const session = context.status === "authenticated" ? context.session : null;
  const gate = useRef<SocialAttempts | null>(null);
  if (!gate.current) gate.current = new SocialAttempts();
  const attempts = gate.current;
  attempts.observe(resourceKey, session);
  useEffect(() => () => attempts.dispose(), [attempts]);
  return {
    session,
    scope: viewerScope(session),
    begin: () => attempts.begin(),
    current: (attempt: SocialAttempt) => attempts.current(attempt),
    openForNewerAction: (attempt: SocialAttempt) => attempts.openForNewerAction(attempt),
    finish: (attempt: SocialAttempt) => attempts.finish(attempt),
  };
}

type GlyphName = "like" | "comments" | "share" | "bookmark" | "check" | "plus";
const glyphs: Record<GlyphName, string> = {
  like: "M12 20.8C10.3 19.7 2.3 14.5 2.3 8.7a5.35 5.35 0 0 1 9.7-3.1 5.35 5.35 0 0 1 9.7 3.1c0 5.8-8 11-9.7 12.1Z",
  comments: "M12 3C6.5 3 2.5 6.6 2.5 11.4c0 2.3.9 4.1 2.5 5.6l-1.1 4.2 5-1.8q1.5.4 3.1.4c5.5 0 9.5-3.6 9.5-8.4S17.5 3 12 3ZM8 11.5h.1m3.8 0h.2m3.8 0h.1",
  share: "M7 13c0-4.2 2.8-6.9 7.7-6.9H21m-4.6-4.2L21 6.1l-4.6 4.4M3 10v7.3c0 2 1.4 3.3 3.5 3.3h10c2.1 0 3.5-1.3 3.5-3.3V15",
  bookmark: "M5 20.7V5.5C5 3.7 6 2.8 7.8 2.8h8.4c1.8 0 2.8.9 2.8 2.7v15.2c0 .4-.4.6-.8.4L12 17l-6.2 4.1c-.4.2-.8 0-.8-.4Z",
  check: "m5 12 4 4L19 6",
  plus: "M12 5v14M5 12h14",
};

async function confirmFollow(accountId: string, signal: AbortSignal) {
  try {
    const profile = await api<PublicProfile>("/api/accounts/" + encodeURIComponent(accountId) + "/profile", { signal });
    return { following: profile.followedByViewer, followerCount: profile.followerCount };
  } catch { return null; }
}

async function confirmPost(postId: string, signal: AbortSignal, linkKey?: string) {
  try {
    const result = await api<{ post: Post }>("/api/posts/" + encodeURIComponent(postId) + keyQuery(linkKey), { signal });
    return { liked: Boolean(result.post.liked), likeCount: result.post.likeCount ?? 0, saved: Boolean(result.post.saved) };
  } catch { return null; }
}

function Glyph({ name, filled = false, size = 21 }: { name: GlyphName; filled?: boolean; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" aria-hidden="true"><path d={glyphs[name]} /></svg>;
}

export function signInHere() {
  const here = location.pathname + location.search + location.hash;
  location.assign(signInPath(here));
}

/**
 * The latest follow state this tab confirmed with the server, per viewer and account.
 * A follow button that mounts later (another page, a cached list) starts from it, so
 * two buttons for the same person never disagree.
 */
const confirmedFollows = new Map<string, boolean>();
if (typeof window !== "undefined") window.addEventListener("matlao:follow", event => {
  const detail = (event as CustomEvent<{ scope?: string; accountId?: string; following?: unknown }>).detail;
  if (detail?.scope && detail.accountId && typeof detail.following === "boolean") confirmedFollows.set(detail.scope + "|" + detail.accountId, detail.following);
});

export function FollowControl({ accountId, name, following }: { accountId: string; name: string; following: boolean }) {
  const action = useSocialAction(accountId);
  const { session, scope } = action;
  const known = () => confirmedFollows.get(scope + "|" + accountId) ?? following;
  const [state, setState] = useState(known);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const shown = useRef({ following, accountId, scope });
  useEffect(() => {
    const before = shown.current;
    shown.current = { following, accountId, scope };
    // A new server value wins; otherwise keep what this tab last confirmed.
    if (before.accountId !== accountId || before.scope !== scope) { setState(known()); setIssue(""); return; }
    if (before.following !== following) { confirmedFollows.set(scope + "|" + accountId, following); setState(following); setIssue(""); }
  }, [following, accountId, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setBusy(false); }, [accountId, scope]);
  useEffect(() => {
    function sync(event: Event) {
      const detail = socialEventDetail(event, session);
      if (detail?.accountId === accountId && typeof detail.following === "boolean") setState(detail.following);
    }
    window.addEventListener("matlao:follow", sync);
    return () => window.removeEventListener("matlao:follow", sync);
  }, [accountId, scope, session]);
  if (session?.account.id === accountId) return <Link className="ma-follow" href="/me/">Your profile</Link>;
  async function toggle() {
    if (!session) { signInFor({ kind: "follow", id: accountId, label: name }); return; }
    const attempt = action.begin();
    if (!attempt) return;
    const next = !state;
    const csrfToken = session.csrfToken;
    setState(next); setBusy(true); setIssue("");
    try {
      const result = await api<{ following: boolean; followerCount: number }>("/api/accounts/" + encodeURIComponent(accountId) + "/follow", { method: next ? "POST" : "DELETE", csrfToken, signal: attempt.controller.signal });
      if (!action.current(attempt)) return;
      setState(result.following);
      window.dispatchEvent(new CustomEvent("matlao:follow", { detail: { scope: attempt.scope, accountId, following: result.following, followerCount: result.followerCount } }));
    } catch (error) {
      if (!action.current(attempt)) return;
      setState(!next);
      if (!uncertainSocialWrite(error)) { setIssue(errorText(error)); return; }
      action.openForNewerAction(attempt);
      setBusy(false);
      const confirmed = await confirmFollow(accountId, attempt.controller.signal);
      const decision = socialReadDecision(action.current(attempt), confirmed);
      if (decision === "ignore") return;
      if (decision === "uncertain" || !confirmed) { setIssue(unconfirmedSocialWrite); return; }
      setState(confirmed.following);
      window.dispatchEvent(new CustomEvent("matlao:follow", { detail: { scope: attempt.scope, accountId, following: confirmed.following, followerCount: confirmed.followerCount } }));
    } finally { if (action.finish(attempt)) setBusy(false); }
  }
  return <span className="ma-follow-wrap">
    <button type="button" className="ma-follow" aria-pressed={state} aria-label={(state ? "Unfollow " : "Follow ") + name} disabled={busy} onClick={() => void toggle()}>
      <Glyph name={state ? "check" : "plus"} size={14} />{state ? "Following" : "Follow"}
    </button>
    {issue && <span role="status" className="ma-follow-issue">{issue}</span>}
  </span>;
}

export function PostActions({ post, photoIndex = 0, linkKey, more }: { post: Post; photoIndex?: number; linkKey?: string; more?: ReactNode }) {
  const action = useSocialAction(post.id);
  const { session, scope } = action;
  const likeCountId = useId();
  const [liked, setLiked] = useState(Boolean(post.liked));
  const [likeCount, setLikeCount] = useState(post.likeCount ?? 0);
  const [saved, setSaved] = useState(Boolean(post.saved));
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [manualUrl, setManualUrl] = useState("");
  const title = post.caption || "Post by " + post.author.displayName;
  // Saved keeps no link key, so a post shared by link only could not be opened again from there.
  const canSave = !linkKey || post.visibility !== "link" || Boolean(post.saved) || saved || session?.account.id === post.accountId;
  useEffect(() => {
    setLiked(Boolean(post.liked));
    setLikeCount(post.likeCount ?? 0);
    setSaved(Boolean(post.saved));
    setStatus("");
    setManualUrl("");
  }, [post.id, post.liked, post.likeCount, post.saved, scope]);
  useEffect(() => { setBusy(""); }, [post.id, scope]);
  useEffect(() => {
    function sync(event: Event) {
      const detail = socialEventDetail(event, session);
      if (detail?.postId !== post.id) return;
      if (typeof detail.saved === "boolean") setSaved(detail.saved);
      if (typeof detail.liked === "boolean") setLiked(detail.liked);
      if (typeof detail.likeCount === "number" && Number.isFinite(detail.likeCount)) setLikeCount(Math.max(0, detail.likeCount));
    }
    window.addEventListener("matlao:save", sync);
    window.addEventListener("matlao:like", sync);
    return () => {
      window.removeEventListener("matlao:save", sync);
      window.removeEventListener("matlao:like", sync);
    };
  }, [post.id, scope, session]);
  async function mutate(kind: "like" | "save", next: boolean) {
    if (!session) { signInFor({ kind, id: post.id, label: postExploreTitle(post) }); return; }
    if (busy) return;
    const attempt = action.begin();
    if (!attempt) return;
    const csrfToken = session.csrfToken;
    const previousLiked = liked;
    const previousCount = likeCount;
    const previousSaved = saved;
    if (kind === "like") { setLiked(next); setLikeCount(count => Math.max(0, count + (next ? 1 : -1))); }
    else setSaved(next);
    setBusy(kind); setStatus("");
    try {
      if (kind === "like") {
        const result = await api<{ liked: boolean; likeCount: number }>("/api/posts/" + encodeURIComponent(post.id) + "/like" + keyQuery(linkKey), { method: next ? "POST" : "DELETE", csrfToken, signal: attempt.controller.signal });
        if (!action.current(attempt)) return;
        setLiked(result.liked); setLikeCount(result.likeCount);
        window.dispatchEvent(new CustomEvent("matlao:like", { detail: { scope: attempt.scope, postId: post.id, liked: result.liked, likeCount: result.likeCount } }));
      } else {
        const result = await api<{ saved: boolean }>("/api/posts/" + encodeURIComponent(post.id) + "/save", { method: next ? "POST" : "DELETE", csrfToken, signal: attempt.controller.signal });
        if (!action.current(attempt)) return;
        setSaved(result.saved);
        window.dispatchEvent(new CustomEvent("matlao:save", { detail: { scope: attempt.scope, postId: post.id, saved: result.saved } }));
      }
    } catch (error) {
      if (!action.current(attempt)) return;
      if (kind === "like") { setLiked(previousLiked); setLikeCount(previousCount); }
      else setSaved(previousSaved);
      if (!uncertainSocialWrite(error)) { setStatus(errorText(error)); return; }
      action.openForNewerAction(attempt);
      setBusy("");
      const confirmed = await confirmPost(post.id, attempt.controller.signal, linkKey);
      const decision = socialReadDecision(action.current(attempt), confirmed);
      if (decision === "ignore") return;
      if (decision === "uncertain" || !confirmed) { setStatus(unconfirmedSocialWrite); return; }
      setLiked(confirmed.liked); setLikeCount(confirmed.likeCount); setSaved(confirmed.saved);
      window.dispatchEvent(new CustomEvent("matlao:like", { detail: { scope: attempt.scope, postId: post.id, liked: confirmed.liked, likeCount: confirmed.likeCount } }));
      window.dispatchEvent(new CustomEvent("matlao:save", { detail: { scope: attempt.scope, postId: post.id, saved: confirmed.saved } }));
    } finally { if (action.finish(attempt)) setBusy(""); }
  }
  async function share() {
    // A link-only post keeps its key so the person receiving it can open it (M-037).
    // M-090: a signed-in member's link carries their ref key, so a friend who joins from it counts as theirs.
    const url = withReferral(new URL(postPhotoPath(post, photoIndex, linkKey), location.origin).href, referralKeyFor(session?.account.id));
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
      <button type="button" className={"ma-social-icon ma-like" + (liked ? " ma-is-liked" : "")} aria-pressed={liked} aria-describedby={likeCountId} aria-label={(liked ? "Unlike " : "Like ") + title} disabled={Boolean(busy)} onClick={() => void mutate("like", !liked)}>
        <Glyph name="like" filled={liked} /><span id={likeCountId}>{likeCount}<span className="ma-social-sr"> likes</span></span>
      </button>
      <Link className="ma-social-icon ma-comments" href={postPath(post, linkKey) + "#comments"} aria-label={"Open comments on " + title + ", " + (post.commentCount ?? 0) + " comments"}>
        <Glyph name="comments" /><span>{post.commentCount ?? 0}</span>
      </Link>
      <button type="button" className="ma-social-icon ma-share" aria-label={"Share " + title} title="Share" onClick={() => void share()}><Glyph name="share" /></button>
      {canSave && <button type="button" className={"ma-social-icon ma-social-bookmark" + (saved ? " ma-is-kept" : "")} aria-pressed={saved} aria-label={(saved ? "Unsave " : "Save ") + title} title={saved ? "Remove from saved" : "Save"} disabled={Boolean(busy)} onClick={() => void mutate("save", !saved)}>
        <Glyph name="bookmark" filled={saved} />
      </button>}
    </div>
    {more}
    {(status || manualUrl) && <p className="ma-social-feedback" role="status">{status}{manualUrl && <input readOnly value={manualUrl} aria-label="Post link" onFocus={event => event.target.select()} />}</p>}
  </div>;
}

export function postExploreTitle(post: Post) {
  return post.title?.trim() || post.caption.trim() || "Post by " + post.author.displayName;
}

/** The discovery tile keeps one real save control. Guests get the current Explore address back after sign-in. */
export function PostSaveButton({ post, returnTo, className = "" }: { post: Post; returnTo: string; className?: string }) {
  const { status } = useSession();
  const action = useSocialAction(post.id);
  const { session, scope } = action;
  const title = postExploreTitle(post);
  const [saved, setSaved] = useState(Boolean(post.saved));
  const [busy, setBusy] = useState(false);
  const [statusText, setStatusText] = useState("");
  useEffect(() => { setSaved(Boolean(post.saved)); setStatusText(""); }, [post.id, post.saved, scope]);
  useEffect(() => { setBusy(false); }, [post.id, scope]);
  useEffect(() => {
    function sync(event: Event) {
      const detail = socialEventDetail(event, session);
      if (detail?.postId !== post.id || typeof detail.saved !== "boolean") return;
      setSaved(detail.saved);
    }
    window.addEventListener("matlao:save", sync);
    return () => window.removeEventListener("matlao:save", sync);
  }, [post.id, scope, session]);
  async function toggle() {
    if (!session || busy) return;
    const attempt = action.begin();
    if (!attempt) return;
    const next = !saved;
    setSaved(next);
    setBusy(true);
    setStatusText("");
    try {
      const result = await api<{ saved: boolean }>("/api/posts/" + encodeURIComponent(post.id) + "/save", { method: next ? "POST" : "DELETE", csrfToken: session.csrfToken, signal: attempt.controller.signal });
      if (!action.current(attempt)) return;
      setSaved(result.saved);
      window.dispatchEvent(new CustomEvent("matlao:save", { detail: { scope: attempt.scope, postId: post.id, saved: result.saved } }));
    } catch (error) {
      if (!action.current(attempt)) return;
      setSaved(!next);
      if (!uncertainSocialWrite(error)) { setStatusText(errorText(error)); return; }
      action.openForNewerAction(attempt);
      setBusy(false);
      const confirmed = await confirmPost(post.id, attempt.controller.signal);
      const decision = socialReadDecision(action.current(attempt), confirmed);
      if (decision === "ignore") return;
      if (decision === "uncertain" || !confirmed) { setStatusText(unconfirmedSocialWrite); return; }
      setSaved(confirmed.saved);
      window.dispatchEvent(new CustomEvent("matlao:save", { detail: { scope: attempt.scope, postId: post.id, saved: confirmed.saved } }));
    } finally { if (action.finish(attempt)) setBusy(false); }
  }
  if (status === "loading") return <button type="button" className={className} disabled aria-label={"Save " + title}><Icon name="saved" size={19} /></button>;
  if (!session) return <button type="button" className={className} aria-label={"Sign in to save " + title} onClick={() => signInFor({ kind: "save", id: post.id, label: title }, returnTo)}><Icon name="saved" size={19} /></button>;
  return <>
    <button type="button" className={className} aria-pressed={saved} aria-label={(saved ? "Unsave " : "Save ") + title} disabled={busy} onClick={() => void toggle()}><Icon name="saved" size={19} /></button>
    {statusText && <span className="ct-ex-save-status" role="status">{statusText}</span>}
  </>;
}
