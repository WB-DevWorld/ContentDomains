"use client";
import Link from "next/link";
import { useState } from "react";
import type { Post } from "./contracts";
import { postPath, profilePath, safeMediaUrl } from "./mode";
import { useResource } from "./resource";
import { useSession } from "./session";
import { initials } from "./Shell";
import "./v10-featured.css";

// Featured members (v10 rail). For now staff choose who appears (migration 0034);
// the prototype's paid Max/Ultra activation waits for approved prices and quotas.
export type FeaturedItem = { id: string; member: { id: string; displayName: string }; endsAt: string; post: Post };
type FeaturedPage = { items: FeaturedItem[] };

export function featuredPath(country?: string) {
  return "/api/featured" + (country && /^[A-Za-z]{2}$/.test(country) ? "?country=" + country.toUpperCase() : "");
}

export function FeaturedMembers({ country }: { country?: string }) {
  const { session } = useSession();
  const featured = useResource<FeaturedPage>(featuredPath(country), session?.user.id ?? "public");
  const [opened, open] = useState("");
  const items = featured.data?.items ?? [];
  // The rail is extra discovery: it stays out of the way while loading, empty or failing.
  if (!items.length) return null;
  const current = items.find(item => item.id === opened);
  return <aside className="mb-placement" aria-labelledby="featured-members-title">
    <h2 id="featured-members-title">Featured members</h2>
    <small>Chosen by the Matlao team</small>
    <div className="mb-circles">
      {items.map(item => <button key={item.id} type="button" aria-expanded={opened === item.id} aria-controls="featured-member-detail"
        onClick={() => open(opened === item.id ? "" : item.id)}>
        <span className="mb-circle" aria-hidden="true">{initials(item.member.displayName)}</span>
        {item.member.displayName}
      </button>)}
    </div>
    <div id="featured-member-detail" aria-live="polite">
      {current && <FeaturedDetail item={current} />}
    </div>
  </aside>;
}

function FeaturedDetail({ item }: { item: FeaturedItem }) {
  const cover = item.post.media.find(media => media.kind === "image");
  const src = safeMediaUrl(cover?.smallUrl ?? cover?.url);
  const title = (item.post.caption || "Post").split("\n")[0].slice(0, 120);
  return <div className="mb-model">
    <strong>{item.member.displayName}</strong>
    <Link className="mb-feature-post" href={postPath(item.post.id)}>
      {src && <img src={src} alt="" loading="lazy" width={72} height={72} />}
      <span>{title}</span>
    </Link>
    <Link className="mb-feature-profile" href={profilePath(item.member.id)}>View profile</Link>
  </div>;
}
