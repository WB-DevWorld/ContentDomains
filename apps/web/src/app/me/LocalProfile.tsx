"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { useLowData } from "@/components/Media";
import {
  DevicePosts,
  DevicePostCover,
  useLocalPosts,
} from "@/features/local-posts/DevicePosts";

import { ProfileBio } from "@/features/profile/ProfileBio";
import { useActor } from "@/features/account/useActor";
import { useFollow } from "@/features/social/social-store";
import { accountUrl } from "@/features/account/actor";

function countLabel(count: number, singular: string) {
  return `${count} ${singular}${count === 1 ? "" : "s"}`;
}
export default function LocalProfile() {
  const actor = useActor();
  const graph = useFollow();
  const { posts, ready, error } = useLocalPosts();
  const { enabled, change } = useLowData();
  const [selected, selectCollection] = useState("");
  const collectionHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    function sync() {
      selectCollection(
        new URLSearchParams(location.hash.slice(1)).get("collection") ?? "",
      );
    }
    function navigateCollection() {
      sync();
      requestAnimationFrame(() => collectionHeading.current?.focus());
    }
    sync();
    window.addEventListener("hashchange", navigateCollection);
    return () => window.removeEventListener("hashchange", navigateCollection);
  }, []);

  const collections = [...new Set(posts.map((post) => post.collection))];
  const opened = collections.includes(selected) ? selected : "";

  return (
    <div className="mn-me">
      <header className="mn-me-head">
        <span className="mn-me-avatar">
          <Icon name="user" size={36} />
        </span>
        <div className="mn-me-intro">
          <h1>{actor.name}</h1>
          <p>
            {actor.kind} · {actor.plan} ·{" "}
            <Link href={accountUrl("/me/")}>Switch account</Link>
          </p>
          <p>
            <Link href="/discover-people/">
              {graph.ids.length} following · {graph.incoming.length} followers
            </Link>
          </p>
          {ready && !error && (
            <div className="mn-counts">
              <span>{countLabel(posts.length, "post")}</span>
              <span>{countLabel(collections.length, "collection")}</span>
            </div>
          )}
        </div>
        <Link href="/studio/" className="mn-post-link">
          <Icon name="plus" size={18} />
          Add post
        </Link>
      </header>
      <ProfileBio ownerId={actor.id} />

      <section
        id="collections"
        className="mn-me-posts"
        aria-labelledby="mn-collections-label"
      >
        <div className="mn-me-tabhead">
          {opened && <a href="#collections">‹ All collections</a>}
          <h2 ref={collectionHeading} tabIndex={-1} id="mn-collections-label">
            {opened || "Collections"}
          </h2>
        </div>

        {!ready && <p role="status">Opening your collections…</p>}
        {error && <p role="status">{error}</p>}
        {ready &&
          !error &&
          (opened ? (
            <DevicePosts posts={posts} collectionFilter={opened} />
          ) : collections.length > 0 ? (
            <div className="mn-my-grid">
              {collections.map((name) => {
                const entries = posts.filter(
                  (post) => post.collection === name,
                );
                return (
                  <a
                    className="mn-my-collection"
                    key={name}
                    href={`#collection=${encodeURIComponent(name)}`}
                  >
                    <div className="mn-collection-cover">
                      <DevicePostCover post={entries[0]} />
                    </div>
                    <h3>{name}</h3>
                    <small>{countLabel(entries.length, "post")}</small>
                  </a>
                );
              })}
            </div>
          ) : (
            <div className="mn-empty-collection">
              <Icon name="collection" size={28} />
              <h3>Start your first collection</h3>
              <p>
                Add a post and choose the collection it belongs to. You’ll find
                it here.
              </p>
            </div>
          ))}
      </section>

      <div className="mn-me-links">
        <Link href="/discover-people/">
          <Icon name="makers" size={19} /> Find accounts to follow
        </Link>
        <Link href="/activity/">
          <Icon name="activity" size={19} /> Activity and enquiries
        </Link>
        <Link href="/listings/">
          <Icon name="collection" size={19} /> Your products and services
        </Link>
        <Link href="/community/">
          <Icon name="makers" size={19} /> Editorial community
        </Link>
        <Link href="/library/">
          <Icon name="collection" size={19} /> Your library
        </Link>
        <Link href="/plans/">
          <Icon name="user" size={19} /> Manage membership
        </Link>
        <Link href="/saved/">
          <Icon name="saved" size={19} />
          Saved posts
        </Link>
        <details className="mn-me-settings">
          <summary>Preview settings</summary>
          <label>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => change(e.target.checked)}
            />
            <span>
              <strong>Use smaller images</strong>
              <small>Use less data when browsing posts.</small>
            </span>
          </label>
          <p>
            This preview includes fictional creators, generated images and
            example services. Your posts, comments and saved items stay in this
            browser.
          </p>
          <Link href="/shop/">Shopping area and orders</Link>
          <br />
          <Link href="/admin/">Staff preview</Link>
          <br />
          <a href="/views/" target="_top">
            Compare desktop, tablet and mobile
          </a>
        </details>
      </div>
    </div>
  );
}
