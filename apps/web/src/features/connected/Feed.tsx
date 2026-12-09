"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import { api, errorText } from "./api";
import type { Page, Post } from "./contracts";
import { visualCountLabel, visualItemLabel, visualMedia } from "./media-selection";
import { PostFrame } from "./PostMedia";
import { postPath, safeMediaUrl } from "./mode";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Empty, initials, Loading, Problem } from "./Shell";

export default function ConnectedFeed() {
  const { session } = useSession();
  return <FeedContent key={session?.account.id ?? "guest"} />;
}

function FeedContent() {
  const feed = useResource<Page<Post>>("/api/posts");
  const [extra, setExtra] = useState<Post[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>();
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState("");
  useEffect(() => { setExtra([]); setCursor(undefined); setMoreError(""); }, [feed.data]);
  const next = cursor === undefined ? feed.data?.nextCursor : cursor;
  const seen = new Set<string>();
  const posts = [...(feed.data?.items ?? []), ...extra].filter(post => post.status === "published" && !seen.has(post.id) && Boolean(seen.add(post.id)));
  async function loadMore() {
    if (!next || moreBusy) return;
    setMoreBusy(true); setMoreError("");
    try {
      const result = await api<Page<Post>>("/api/posts?cursor=" + encodeURIComponent(next));
      setExtra(previous => [...previous, ...result.items]);
      setCursor(result.nextCursor ?? null);
    } catch (error) { setMoreError(errorText(error)); }
    finally { setMoreBusy(false); }
  }
  return <div className="ct-page ct-feed-layout"><section>
    <header className="ct-heading"><div><span className="ct-eyebrow">A little inspiration, every day</span><h1>Discover a new look.</h1><p>Ideas, details and stories shared by the people behind them.</p></div></header>
    <div className="ct-feed-controls"><span className="ct-pill"><Icon name="leaf" size={15} />Hair</span><span>Latest posts</span><button className="ct-text-button" onClick={feed.reload} disabled={feed.loading}>Refresh</button></div>
    {feed.loading ? <Loading text="Finding fresh inspiration…" /> : feed.error ? <Problem message={feed.error} retry={feed.reload} /> : !posts.length ? <Empty title="Every idea starts somewhere."><p>New posts will appear here as they’re published. Share something that inspires you.</p><Link className="ct-button" href="/studio/">Create a post</Link></Empty> : <div className="ct-post-list">{posts.map(post => <PostCard key={post.id} post={post} />)}</div>}
    {moreError && <Problem message={moreError} retry={() => void loadMore()} />}
    {next && !feed.loading && <button className="ct-button ct-button-soft ct-load-more" disabled={moreBusy} onClick={() => void loadMore()}>{moreBusy ? "Opening more posts…" : "See more inspiration"}</button>}
  </section><aside className="ct-feed-aside"><div className="ct-aside-card"><span className="ct-eyebrow">Make it your own</span><h2>There’s a story behind every look.</h2><p>Share a photo, add your spoken explanation and let others see the details.</p><Link className="ct-button" href="/studio/">Share your inspiration<Icon name="plus" size={17} /></Link></div><p className="ct-aside-note">You don’t need to be a professional to share what inspires you.</p></aside></div>;
}

export function PostCard({ post }: { post: Post }) {
  const visual = visualMedia(post.media ?? []);
  const media = visual[0];
  const count = visualCountLabel(visual);
  return <article className="ct-post-card"><header className="ct-post-byline"><span className="ct-avatar" aria-hidden="true">{initials(post.author.displayName)}</span><div><strong>{post.author.displayName}</strong><p>{post.place ? [post.place.name, post.place.parentName].filter(Boolean).join(" · ") : ""}</p></div><span className="ct-post-domain">Hair</span></header>
    {media && <Link className="ct-post-visual" href={postPath(post.id)} aria-label={"Open post by " + post.author.displayName}><PostFrame item={media} preview label={visualItemLabel(media.kind, 0) + " shared by " + post.author.displayName + (post.caption ? ". " + post.caption : "")} />{media.kind === "video" && <span className="ct-video-label">Watch video</span>}{count && <span className="ct-media-count">{count}</span>}</Link>}
    <div className="ct-post-caption">{post.caption && <p>{post.caption}</p>}{post.ownOfferingKind && <Link href={postPath(post.id)} className="ct-attached-indicator"><Icon name="bag" size={15} />{post.ownOfferingKind === "product" ? "Product attached" : "Service available"}</Link>}<PublicNarration post={post} compact /><p className="ct-post-links"><Link className="ct-text-link" href={postPath(post.id)}>Join the conversation</Link><Link className="ct-text-link" href={postPath(post.id)}>Open post <span aria-hidden="true">↗</span></Link></p></div>
  </article>;
}

export function PublicNarration({ post, compact = false }: { post: Post; compact?: boolean }) {
  const source = safeMediaUrl(post.narration?.url);
  if (post.narrationVisibility !== "public" || !source || !post.narration?.transcript) return null;
  return <section className={"ct-narration" + (compact ? " ct-narration-compact" : "")} aria-label="Spoken explanation"><h2>Hear the story</h2><audio src={source} controls preload="none" /><details><summary>Read the transcript</summary><p className="ct-preserve-text">{post.narration.transcript}</p></details></section>;
}
