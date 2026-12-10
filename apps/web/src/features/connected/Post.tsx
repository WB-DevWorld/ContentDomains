"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { RichView } from "@/features/studio/RichText";
import type { Post } from "./contracts";
import { PublicNarration } from "./Feed";
import { Discussion, ReportPost } from "./Discussion";
import { PostOfferings } from "./Offerings";
import { postPhotoPath, selectedVisualIndex, visualMedia } from "./media-selection";
import { collectionPath, profilePath, publicationMessage, safeMediaUrl } from "./mode";
import { FollowControl, PostActions } from "./PostActions";
import { PostMedia } from "./PostMedia";
import { useResource } from "./resource";
import { useSession } from "./session";
import { socialEventDetail, viewerScope } from "./social-scope";
import { initials, Loading, Problem } from "./Shell";

export default function ConnectedPost() {
  const search = useSearchParams();
  const id = search.get("id");
  const query = search.toString();
  const { session } = useSession();
  const scope = viewerScope(session);
  const result = useResource<{ post: Post }>(id ? "/api/posts/" + encodeURIComponent(id) : null, scope);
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
    try { await navigator.clipboard.writeText(new URL(postPhotoPath(post.id, selected), location.origin).href); setCopied("Link copied."); }
    catch { setCopied("Copy the address from your browser to share this post."); }
  }
  return <div className="ct-page ct-post-page"><Link href="/" className="ct-text-link">← Back to the feed</Link>
    {!id ? <div className="ct-empty"><h1>Open a post from the feed.</h1><Link className="ct-button" href="/">Explore posts</Link></div> : result.loading && !post ? <Loading text="Opening the post…" /> : result.error ? <Problem message={result.error} retry={result.reload} /> : post ? <article>
      {post.status !== "published" && <div className="ct-info" role="status"><strong>{publicationMessage(post.status)}</strong><p>This post is not visible in the public feed.</p><button className="ct-text-button" onClick={result.reload} disabled={result.loading}>Check status</button></div>}
      <header className="ct-post-byline"><Link href={profilePath(post.author.id)} className="ct-avatar" aria-label={"Open " + post.author.displayName + "’s profile"}>{initials(post.author.displayName)}</Link><div><h1><Link href={profilePath(post.author.id)}>{post.author.displayName}</Link></h1><p>{post.place ? [post.place.name, post.place.parentName].filter(Boolean).join(" · ") : ""}</p></div>{post.status === "published" && <FollowControl accountId={post.author.id} name={post.author.displayName} following={Boolean(post.authorFollowed)} />}{post.status === "published" && <button className="ct-text-button" onClick={() => void copy()}>Copy link</button>}</header>
      {copied && <p className="ct-success-text" role="status">{copied}</p>}
      <PostMedia postId={post.id} items={post.media} authorName={post.author.displayName} caption={post.caption} query={query} />
      {post.status === "published" && <PostActions post={post} photoIndex={selectedVisualIndex(query, visualMedia(post.media).length)} />}
      <div className="ct-detail-copy">{post.collection && <Link className="ct-eyebrow" href={collectionPath(post.collection.id)}>{post.collection.name}</Link>}{post.caption && <p className="ct-caption-large">{post.caption}</p>}<PublicNarration post={post} />
        {owner && post.narrationVisibility === "private" && safeMediaUrl(post.narration?.url) && <section className="ct-narration"><h2>Your private recording</h2><p>Playback is private to your account.</p><audio src={safeMediaUrl(post.narration?.url)} controls preload="none" />{post.narration?.transcript && <details><summary>Your source transcript</summary><p className="ct-preserve-text">{post.narration.transcript}</p></details>}</section>}
        {owner && post.privateContext && <details className="ct-context"><summary>Your private context</summary><RichView value={post.privateContext} /></details>}
        <ReportPost postId={post.id} />
        {post.status === "published" && <Discussion postId={post.id} />}
        <div className="ct-secondary-detail">
          {post.article && <section className="ct-article"><h2>About this post</h2>{post.articleOrigin === "human_reviewed" && <span className="ct-eyebrow">Reviewed article</span>}<RichView value={post.article} /></section>}
          {post.status === "published" && <PostOfferings post={post} />}
        </div>
      </div>
    </article> : null}
  </div>;
}
