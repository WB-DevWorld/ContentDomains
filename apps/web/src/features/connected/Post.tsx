"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { RichView } from "@/features/studio/RichText";
import { api, errorText } from "./api";
import { narrationPlaybackProps } from "./audio-guard";
import type { Post } from "./contracts";
import { PublicNarration } from "./Feed";
import { Discussion, ReportPost } from "./Discussion";
import { ModerationPanel } from "./Moderation";
import { StaffArticlePanel } from "./StaffArticle";
import { PostOfferings } from "./Offerings";
import { PostPrivacy, VISIBILITY_LABEL } from "./CollectionPrivacy";
import { postPhotoPath, selectedVisualIndex, visualMedia } from "./media-selection";
import { collectionPath, profilePath, publicationMessage, safeMediaUrl } from "./mode";
import { FollowControl, PostActions } from "./PostActions";
import { PostMedia } from "./PostMedia";
import { useResource } from "./resource";
import { useSession } from "./session";
import { socialEventDetail, viewerScope } from "./social-scope";
import { initials, Loading, Problem } from "./Shell";
import { CuratedBadge } from "./Curated";

export default function ConnectedPost() {
  const search = useSearchParams();
  const id = search.get("id");
  const key = search.get("key");
  const query = search.toString();
  const { session } = useSession();
  const scope = viewerScope(session);
  const result = useResource<{ post: Post }>(id ? "/api/posts/" + encodeURIComponent(id) + (key ? "?key=" + encodeURIComponent(key) : "") : null, scope);
  const post = result.data?.post;
  const owner = Boolean(post && session?.account.id === post.accountId);
  const [copied, setCopied] = useState("");
  useEffect(() => {
    function changed(event: Event) {
      const detail = socialEventDetail(event, session);
      if (detail && (detail.postId === id || detail.accountId === post?.author.id)) result.reload();
    }
    window.addEventListener("matlao:comment", changed);
    window.addEventListener("matlao:follow", changed);
    return () => {
      window.removeEventListener("matlao:comment", changed);
      window.removeEventListener("matlao:follow", changed);
    };
  }, [scope, session, id, post?.author.id, result.reload]);
  useEffect(() => {
    if (post?.status !== "processing") return;
    const timer = setInterval(() => { if (!document.hidden) result.reload(); }, 10000);
    return () => clearInterval(timer);
  }, [post?.status, result.reload]);
  async function copy() {
    if (!post || post.status !== "published") return;
    const selected = selectedVisualIndex(query, visualMedia(post.media).length);
    const path = postPhotoPath(post.id, selected) + (key ? "&key=" + encodeURIComponent(key) : "");
    try { await navigator.clipboard.writeText(new URL(path, location.origin).href); setCopied("Link copied."); }
    catch { setCopied("Copy the address from your browser to share this post."); }
  }
  return <div className="ct-page ct-post-page"><Link href="/" className="ct-text-link">← Back to the feed</Link>
    {!id ? <div className="ct-empty"><h1>Open a post from the feed.</h1><Link className="ct-button" href="/">Explore posts</Link></div> : result.loading && !post ? <Loading text="Opening the post…" /> : result.error ? <Problem message={result.error} retry={result.reload} /> : post ? <article>
      {post.status !== "published" && <div className="ct-info" role="status"><strong>{publicationMessage(post.status)}</strong>{post.processingMessage && (post.status === "hidden" || post.status === "returned") && <p>Reason: {post.processingMessage}</p>}<p>This post is not visible in the public feed.</p><button className="ct-text-button" onClick={result.reload} disabled={result.loading}>Check status</button></div>}
      <header className="ct-post-byline"><Link href={profilePath(post.author.id)} className="ct-avatar" aria-label={"Open " + post.author.displayName + "’s profile"}>{initials(post.author.displayName)}</Link><div><h1><Link href={profilePath(post.author.id)}>{post.author.displayName}</Link>{post.author.curated && <> <CuratedBadge /></>}</h1><p>{post.place ? [post.place.name, post.place.parentName].filter(Boolean).join(" · ") : ""}</p></div>{post.status === "published" && <FollowControl accountId={post.author.id} name={post.author.displayName} following={Boolean(post.authorFollowed)} />}{post.status === "published" && <button className="ct-text-button" onClick={() => void copy()}>Copy link</button>}</header>
      {copied && <p className="ct-success-text" role="status">{copied}</p>}
      <PostMedia postId={post.id} items={post.media} authorName={post.author.displayName} caption={post.caption} query={query} />
      {post.status === "published" && <PostActions post={post} photoIndex={selectedVisualIndex(query, visualMedia(post.media).length)} />}
      <div className="ct-detail-copy">{post.collection && <Link className="ct-eyebrow" href={collectionPath(post.collection.id)}>{post.collection.name}</Link>}{post.caption && <p className="ct-caption-large">{post.caption}</p>}<PublicNarration post={post} />
        {owner && post.narrationVisibility === "private" && safeMediaUrl(post.narration?.url) && <section className="ct-narration"><h2>Your private recording</h2><p>Playback is private to your account.</p><audio src={safeMediaUrl(post.narration?.url)} controls preload="none" {...narrationPlaybackProps} />{post.narration?.transcript && <details><summary>Your source transcript</summary><p className="ct-preserve-text">{post.narration.transcript}</p></details>}</section>}
        {owner && post.privateContext && <details className="ct-context"><summary>Your private context</summary><RichView value={post.privateContext} /></details>}
        {post.visibility && <p className="ct-field-note">{VISIBILITY_LABEL[post.visibility]}</p>}
        {owner && post.status === "published" && <PostPrivacy postId={post.id} current={post.privacy ?? { visibility: "public" }} onChanged={result.reload} />}
        {owner ? <DeletePost postId={post.id} /> : <ReportPost postId={post.id} />}
        <ModerationPanel kind="post" id={post.id} />
        {!owner && <StaffArticlePanel postId={post.id} onChanged={result.reload} />}
        {post.status === "published" && <Discussion postId={post.id} linkKey={key ?? undefined} />}
        <div className="ct-secondary-detail">
          {post.article && <PostArticle post={post} owner={owner} onSaved={result.reload} />}
          {!post.article && post.articlePending && <section className="ct-article"><h2>About this post</h2><p className="ct-muted">{owner ? "Your article is on its way, from the AI writer or the Matlao team. We’ll let you know when it’s ready to check." : "The article for this post is on its way."}</p></section>}
          {post.status === "published" && <PostOfferings post={post} linkKey={key ?? undefined} />}
        </div>
      </div>
    </article> : null}
  </div>;
}

// The owner deletes their post. Its narration then becomes deletable from the
// Library; it can never move to another post (M-015).
function DeletePost({ postId }: { postId: string }) {
  const { session } = useSession();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function remove() {
    if (!session) return;
    setBusy(true); setIssue("");
    try {
      await api<{ deleted: boolean }>("/api/posts/" + encodeURIComponent(postId), { method: "DELETE", csrfToken: session.csrfToken });
      router.push("/library/");
    } catch (error) { setIssue(errorText(error)); setBusy(false); }
  }
  return <section className="ct-delete-post" aria-label="Delete this post">
    {!confirming ? <button className="ct-text-button" type="button" onClick={() => setConfirming(true)}>Delete post</button> : <div className="ct-info" role="alert"><strong>Delete this post?</strong><p>It leaves Matlao straight away and cannot be restored. Its narration stays in your Library, where you can delete it. A narration is never reused on another post.</p><div className="ct-actions"><button className="ct-button" type="button" disabled={busy} onClick={() => void remove()}>{busy ? "Deleting…" : "Delete post"}</button><button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => setConfirming(false)}>Keep post</button></div></div>}
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </section>;
}

// M-018: an AI-assisted article is labelled for everyone. The creator can edit it once
// the post is live; the label then says the creator edited it.
function articleLabel(post: Post, owner = false) {
  // The creator sees who wrote each part (M-025): AI work is the AI writer's, never staff's.
  if (owner && post.articleSources?.length) return articleHistory(post.articleSources);
  if (post.articleOrigin === "ai_assisted") return post.articleEditedAt ? "AI-assisted article, edited by the creator" : "AI-assisted article";
  if (post.articleOrigin === "human_reviewed") return post.articleEditedAt ? "Reviewed article, edited by the creator" : "Reviewed article";
  return "";
}

// The creator's own history. It never mentions staff (M-027): article work reads as the AI writer's.
const SOURCE_LABELS: Record<string, string> = { ai: "written by the AI writer", regenerated: "rewritten by the AI writer", creator: "edited by you" };
function articleHistory(sources: string[]) {
  const parts = sources.map((source, index) => {
    const label = source === "ai" && index > 0 ? "rewritten by the AI writer" : SOURCE_LABELS[source] ?? "updated by the AI writer";
    return index === 0 ? label.charAt(0).toUpperCase() + label.slice(1) : label;
  });
  return parts.join(", then ");
}

function countWords(text: string) {
  return text.split(/\s+/u).filter(word => /[\p{L}\p{N}]/u.test(word)).length;
}

function PostArticle({ post, owner, onSaved }: { post: Post; owner: boolean; onSaved: () => void }) {
  const { session } = useSession();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(post.article ?? "");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const label = articleLabel(post, owner);
  const editable = owner && post.status === "published" && typeof post.version === "number";
  const words = countWords(text);
  async function approve() {
    if (!session || typeof post.version !== "number") return;
    setBusy(true); setIssue("");
    try { await api<{ post: Post }>("/api/posts/" + encodeURIComponent(post.id) + "/article/approve", { method: "POST", csrfToken: session.csrfToken, body: { version: post.version } }); onSaved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  async function save() {
    if (!session || typeof post.version !== "number") return;
    setBusy(true); setIssue("");
    try {
      await api<{ post: Post }>("/api/posts/" + encodeURIComponent(post.id) + "/article", { method: "PATCH", csrfToken: session.csrfToken, body: { article: text.trim(), version: post.version } });
      setEditing(false); onSaved();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <section className="ct-article"><h2>About this post</h2>{label && <span className="ct-article-label">{label}</span>}
    {!editing ? <>
      <RichView value={post.article ?? ""} />
      {editable && <div className="ct-actions"><button className="ct-text-button" type="button" onClick={() => { setText(post.article ?? ""); setEditing(true); }}>Edit article</button>{!post.articleApprovedAt && <button className="ct-text-button" type="button" disabled={busy} onClick={() => void approve()}>Approve article</button>}</div>}
      {owner && post.articleApprovedAt && <p className="ct-field-note">You approved this article. The AI writer can no longer change it.</p>}
      {editable && !post.articleApprovedAt && <p className="ct-field-note">Until you approve or edit it, the AI writer may improve this article and its search keywords.</p>}
      {!editing && issue && <p className="ct-error-text" role="alert">{issue}</p>}
    </> : <form className="ct-article-editor" onSubmit={event => { event.preventDefault(); void save(); }}>
      <label htmlFor="article-text" className="ct-field-note">Plain text, at least 300 words, from what you said and know. Do not add facts you are unsure of.</label>
      <textarea id="article-text" value={text} onChange={event => setText(event.target.value)} maxLength={50000} />
      <p className="ct-field-note" role="status">{words} {words === 1 ? "word" : "words"}{words < 300 ? ", " + (300 - words) + " more needed" : ""}</p>
      {issue && <p className="ct-error-text" role="alert">{issue}</p>}
      <div className="ct-actions"><button className="ct-button" type="submit" disabled={busy || words < 300}>{busy ? "Saving…" : "Save article"}</button><button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={() => { setEditing(false); setIssue(""); }}>Cancel</button></div>
    </form>}
  </section>;
}
