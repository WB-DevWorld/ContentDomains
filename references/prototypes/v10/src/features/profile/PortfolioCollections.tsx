"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { creditName } from "../studio/styling-credit";
import { getAccount } from "../account/actor";
import Media, { useLowData } from "@/components/Media";
import { useActor } from "../account/useActor";
import { followChangeEvent } from "../account/follows";
import { useHiddenPosts } from "../activity/useActivity";
import { useFollow } from "../social/social-store";
import { DevicePostCover } from "../local-posts/DevicePosts";
import {
  listDevicePosts,
  observePosts,
  type DevicePost,
} from "../local-posts/post-store";
import {
  portfolioCollections,
  profilePath,
  type PortfolioItem,
} from "./portfolio";
import "../look/detail.css";

function WorkCredit({ item, owner }: { item: PortfolioItem; owner: string }) {
  if (item.kind === "catalogue") return <small>AI concept</small>;
  const credit = creditName(item.post.stylingCredit, getAccount(owner).name);
  if (!credit) return null;
  return <small>Credit · {credit}</small>;
}

function Cover({ item }: { item: PortfolioItem }) {
  return item.kind === "catalogue" ? (
    <Media
      src={item.look.image}
      alt={item.look.alt}
      sizes="(max-width:640px) 48vw, 360px"
    />
  ) : (
    <DevicePostCover post={item.post} />
  );
}

export function usePortfolio(owner: string, management = false) {
  const actor = useActor();
  const hidden = useHiddenPosts();
  const blocked = useFollow().blockedPeers.includes(owner);
  const [loaded, setLoaded] = useState<{
    owner: string;
    viewer: string;
    posts: DevicePost[];
    error: boolean;
  } | null>(null);
  useEffect(() => {
    if (blocked || owner === "guest") return;
    let revision = 0;
    async function refresh() {
      const requested = ++revision;
      try {
        const posts = await listDevicePosts(owner);
        if (requested === revision)
          setLoaded({ owner, viewer: actor.id, posts, error: false });
      } catch {
        if (requested === revision)
          setLoaded({ owner, viewer: actor.id, posts: [], error: true });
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
  }, [owner, actor.id, blocked]);
  const result =
    loaded?.owner === owner && loaded.viewer === actor.id ? loaded : null;
  const groups = blocked
    ? new Map<string, PortfolioItem[]>()
    : portfolioCollections(
        owner,
        result?.posts ?? [],
        hidden,
        management && actor.id === owner,
      );
  return { groups, blocked, ready: !!result, error: result?.error === true };
}

export function PortfolioCollections({
  owner,
  portfolio,
  queryCollection = "",
  own = false,
}: {
  owner: string;
  portfolio: ReturnType<typeof usePortfolio>;
  queryCollection?: string;
  own?: boolean;
}) {
  const [hashName, setHashName] = useState("");
  const { enabled: lowData } = useLowData();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const read = () =>
      setHashName(
        new URLSearchParams(location.hash.slice(1)).get("collection") ?? "",
      );
    const navigate = () => {
      read();
      requestAnimationFrame(() => heading.current?.focus());
    };
    read();
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, [owner]);
  const selected = queryCollection || hashName;
  const entries = selected ? portfolio.groups.get(selected) : undefined;
  const path = (collection = "") =>
    own
      ? "/me/" +
        (collection
          ? "#collection=" + encodeURIComponent(collection)
          : "#collections")
      : profilePath(owner, collection);
  return (
    <section
      className="ld-page ld-profile-collections ld-portfolio-collections"
      id="collections"
      aria-label="Profile collections"
    >
      {selected && (
        <a className="ld-back" href={path()}>
          ‹ All collections
        </a>
      )}
      <h2 ref={heading} tabIndex={-1}>
        {selected || "Collections"}
      </h2>
      {portfolio.error && (
        <p role="status">
          Device posts could not be opened. Reload to try again.
        </p>
      )}
      {!portfolio.ready && !portfolio.groups.size && (
        <p role="status">Opening collections…</p>
      )}
      {selected && !entries && portfolio.ready && (
        <p>This collection has no available posts.</p>
      )}
      {!selected && !portfolio.groups.size && portfolio.ready && (
        <p>
          {own
            ? "Choose a collection when you add your first post."
            : "No visible collections on this device."}
        </p>
      )}
      <div className={entries ? "ld-collections" : "ld-collections ld-albums"}>
        {entries
          ? entries.map((item) => (
              <Link key={item.key} href={item.href} className="ld-tile">
                <div className="ld-tile-img">
                  <Cover item={item} />
                </div>
                <h3>{item.title}</h3>
                <small>{item.detail}</small>
                <WorkCredit item={item} owner={owner} />
              </Link>
            ))
          : !selected &&
            [...portfolio.groups].map(([name, members]) => (
              <a key={name} href={path(name)} className="ld-tile">
                <div
                  className="ld-tile-img ld-album-cover"
                  data-count={Math.min(members.length, lowData ? 1 : 3)}
                  aria-hidden="true"
                >
                  {members.slice(0, lowData ? 1 : 3).map((item) => (
                    <div className="ld-cover-cell" key={item.key}>
                      <Cover item={item} />
                    </div>
                  ))}
                </div>
                <div className="ld-album-summary">
                  <div>
                    <h3>{name}</h3>
                    <small>
                      {members.length} {members.length === 1 ? "post" : "posts"}
                    </small>
                  </div>
                  <span className="ld-open-album">
                    <Icon name="collection" size={17} /> Open collection
                  </span>
                </div>
              </a>
            ))}
      </div>
    </section>
  );
}
