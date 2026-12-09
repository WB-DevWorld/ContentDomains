"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import RelatedWorks from "../discovery/RelatedWorks";
import { useRouter, useSearchParams } from "next/navigation";
import { profilePath } from "../profile/portfolio";
import {
  PortfolioCollections,
  usePortfolio,
} from "../profile/PortfolioCollections";
import { ProfileBio } from "../profile/ProfileBio";
import { getAccount } from "../account/actor";
import { useActor } from "../account/useActor";
import { followChangeEvent } from "../account/follows";
import { FollowButton } from "../social/SocialActions";
import { PostCard } from "./DevicePosts";
import { readDevicePost, observePosts, type DevicePost } from "./post-store";

function DevicePortfolio({
  owner,
  collection,
}: {
  owner: string;
  collection: string;
}) {
  const profile = getAccount(owner);
  const canonical = profilePath(owner, collection);
  const alias = !canonical.startsWith("/post/");
  const router = useRouter();
  const portfolio = usePortfolio(alias ? "guest" : owner);
  useEffect(() => {
    if (alias) router.replace(canonical, { scroll: false });
  }, [alias, canonical, router]);
  if (profile.id === "guest" || portfolio.blocked)
    return (
      <main className="mt-post-detail">
        <h1>This profile is unavailable.</h1>
        <Link href="/">Return to feed</Link>
      </main>
    );
  if (alias)
    return (
      <main className="mt-post-detail">
        <Link href={canonical}>Open {profile.name}’s collections</Link>
      </main>
    );
  return (
    <main className="mt-post-detail">
      <nav className="mt-post-nav">
        <Link href="/">‹ Feed</Link>
      </nav>
      <h1>{profile.name}</h1>
      {!collection && <ProfileBio ownerId={owner} />}
      <FollowButton maker={profile.name} makerSlug={owner} />
      <p>
        <Link
          className="ld-collection-link"
          href={"/listings/?profile=" + encodeURIComponent(owner)}
        >
          Products and services
        </Link>
      </p>
      <PortfolioCollections
        owner={owner}
        portfolio={portfolio}
        queryCollection={collection}
      />
    </main>
  );
}

export default function LocalPostPage() {
  const args = useSearchParams(),
    actor = useActor();
  const owner = args.get("owner") || "personal",
    id = args.get("id");
  return id ? (
    <DeviceDetail
      key={owner + ":" + id + ":" + actor.id}
      owner={owner}
      id={id}
    />
  ) : (
    <DevicePortfolio
      key={owner}
      owner={owner}
      collection={args.get("collection") ?? ""}
    />
  );
}

function DeviceDetail({ owner, id }: { owner: string; id: string }) {
  const [post, setPost] = useState<DevicePost>();
  const [status, setStatus] = useState("Opening…");
  useEffect(() => {
    let revision = 0;
    async function refresh() {
      const request = ++revision;
      try {
        const next = await readDevicePost(owner, id);
        if (request === revision) {
          setPost(next);
          setStatus("");
        }
      } catch {
        if (request === revision) {
          setPost(undefined);
          setStatus("Device storage is unavailable.");
        }
      }
    }
    const stop = observePosts(refresh);
    window.addEventListener(followChangeEvent, refresh);
    void refresh();
    return () => {
      revision++;
      stop();
      window.removeEventListener(followChangeEvent, refresh);
    };
  }, [owner, id]);
  return (
    <main className="mt-post-detail">
      <nav className="mt-post-nav" aria-label="Back to discovery">
        <Link href="/">‹ Feed</Link>
        <Link href={profilePath(owner)}>
          {getAccount(owner).name}’s collections
        </Link>
      </nav>
      {status ? (
        <p role="status">{status}</p>
      ) : post ? (
        <>
          <PostCard key={id} post={post} detail />
          <RelatedWorks post={post} />
        </>
      ) : (
        <p>
          This device has no accessible copy of that post. Open it in the
          browser where it was published.
        </p>
      )}
    </main>
  );
}
