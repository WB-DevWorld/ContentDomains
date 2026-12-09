"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { RichView } from "@/features/studio/RichText";
import type { Post } from "./contracts";
import { PublicNarration } from "./Feed";
import { Discussion, ReportPost } from "./Discussion";
import { PostOfferings } from "./Offerings";
import { postPath, publicationMessage, safeMediaUrl } from "./mode";
import { useResource } from "./resource";
import { useSession } from "./session";
import { initials, Loading, Problem } from "./Shell";

export default function ConnectedPost() {
  const id = useSearchParams().get("id");
  const { session } = useSession();
  const result = useResource<{ post: Post }>(id ? "/api/posts/" + encodeURIComponent(id) : null, session?.account.id ?? "guest");
  const post = result.data?.post;
  const owner = Boolean(post && session?.account.id === post.accountId);
  const [copied, setCopied] = useState("");
  useEffect(() => {
    if (post?.status !== "processing") return;
    const timer = setInterval(() => { if (!document.hidden) result.reload(); }, 10000);
    return () => clearInterval(timer);
  }, [post?.status, result.reload]);
  async function copy() {
    if (!post || post.status !== "published") return;
    try { await navigator.clipboard.writeText(new URL(postPath(post.id), location.origin).href); setCopied("Link copied."); }
    catch { setCopied("Copy the address from your browser to share this post."); }
  }
  return <div className="ct-page ct-post-page"><Link href="/" className="ct-text-link">← Back to the feed</Link>
    {!id ? <div className="ct-empty"><h1>Open a post from the feed.</h1><Link className="ct-button" href="/">Explore posts</Link></div> : result.loading && !post ? <Loading text="Opening the post…" /> : result.error ? <Problem message={result.error} retry={result.reload} /> : post ? <article>
      {post.status !== "published" && <div className="ct-info" role="status"><strong>{publicationMessage(post.status)}</strong><p>This post is not visible in the public feed.</p><button className="ct-text-button" onClick={result.reload} disabled={result.loading}>Check status</button></div>}
      <header className="ct-post-byline"><span className="ct-avatar" aria-hidden="true">{initials(post.author.displayName)}</span><div><h1>{post.author.displayName}</h1><p>{post.place ? [post.place.name, post.place.parentName].filter(Boolean).join(" · ") : ""}</p></div>{post.status === "published" && <button className="ct-text-button" onClick={() => void copy()}>Copy link</button>}</header>
      {copied && <p className="ct-success-text" role="status">{copied}</p>}
      <div className="ct-detail-media">{post.media.map((item, index) => { const source = safeMediaUrl(item.url); return source ? <div key={item.id}>{item.kind === "video" ? <video src={source} controls preload="metadata" playsInline /> : <img src={source} alt={post.caption || `Image ${index + 1} shared by ${post.author.displayName}`} loading={index ? "lazy" : "eager"} />}</div> : <div key={item.id} className="ct-media-wait">This file is being prepared.</div>; })}</div>
      <div className="ct-detail-copy">{post.collection && <span className="ct-eyebrow">{post.collection.name}</span>}{post.caption && <p className="ct-caption-large">{post.caption}</p>}<PublicNarration post={post} />
        {owner && post.narrationVisibility === "private" && safeMediaUrl(post.narration?.url) && <section className="ct-narration"><h2>Your private recording</h2><p>Playback is private to your account.</p><audio src={safeMediaUrl(post.narration?.url)} controls preload="none" />{post.narration?.transcript && <details><summary>Your source transcript</summary><p className="ct-preserve-text">{post.narration.transcript}</p></details>}</section>}
        {post.article && <section className="ct-article"><h2>About this post</h2>{post.articleOrigin === "human_reviewed" && <span className="ct-eyebrow">Reviewed article</span>}<RichView value={post.article} /></section>}
        {owner && post.privateContext && <details className="ct-context"><summary>Your private context</summary><RichView value={post.privateContext} /></details>}
        {post.status === "published" && <PostOfferings post={post} />}
        <ReportPost postId={post.id} />
        {post.status === "published" && <Discussion postId={post.id} />}
      </div>
    </article> : null}
  </div>;
}
