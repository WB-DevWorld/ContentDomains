"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FeedPage, Post } from "./contracts";
import { feedRequest, postPath, safeMediaUrl } from "./mode";
import { tileImageUrl } from "./media-selection";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";
import { ShopPhoto } from "./ShopParts";

const cover = (post: Post) => safeMediaUrl(tileImageUrl(post.media.find(item => item.kind === "image" && item.status === "ready" && item.url)));

/**
 * Members' looks with the same kind of style, under a product (M-144). They are ideas, never
 * presented as this product being worn. Asked for only when the visitor scrolls near it.
 */
export default function ShopLooks({ tag }: { tag: string }) {
  const { session } = useSession();
  const spot = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!spot.current || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { setNear(true); watch.disconnect(); } }, { rootMargin: "400px" });
    watch.observe(spot.current);
    return () => watch.disconnect();
  }, []);
  const feed = useResource<FeedPage>(near ? feedRequest({ mode: "discover", tag }) : null, viewerScope(session));
  const posts = (feed.data?.items ?? []).filter(post => cover(post)).slice(0, 6);
  return <div ref={spot}>{posts.length > 0 && <section className="shp-looks" aria-labelledby="shp-looks-title">
    <div className="ms-heading"><h2 id="shp-looks-title">Looks for ideas</h2><Link href={"/explore/?q=" + encodeURIComponent("#" + tag)}>More #{tag}</Link></div>
    <p className="ms-fine">Members’ own #{tag} posts. They may not have used this product.</p>
    <ul className="shp-rail">{posts.map(post => <li key={post.id}><Link href={postPath(post.id)}><ShopPhoto src={cover(post) ?? null} alt={"Look shared by " + post.author.displayName} category="Look" size={160} /><strong>{post.author.displayName}</strong>{post.place && <span>{post.place.name}</span>}</Link></li>)}</ul>
  </section>}</div>;
}
