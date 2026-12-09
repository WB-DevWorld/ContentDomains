"use client";

import PostVoice from "@/features/feed/PostVoice";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { domains } from "@/features/matlao/policy";
import TopicRail from "./TopicRail";
import { useSaved } from "@/features/saved/save-store";
import { useInterests } from "@/features/discovery/useInterests";
import {
  catalogueDate,
  organicEntries,
  rankOrganic,
  organicPage,
  type OrganicEntry,
  type FeedMode,
} from "./organic";
import EditorialCard from "./EditorialCard";
import { useHiddenPosts } from "@/features/activity/useActivity";
import { FeaturedMembers } from "@/features/membership/DiscoveryBenefits";
import { FeedShopRail } from "@/features/shop/FeedShopRail";
import { useCuratedProjection } from "@/features/community/Projection";
import { useActor } from "@/features/account/useActor";
import { useLowData } from "@/components/Media";
import Icon from "@/components/Icon";
import { areas, categories, looks, makers, type Look } from "@/data/catalog";
import { useServiceCount } from "@/features/look/useServiceCount";
import {
  FollowButton,
  SocialActions,
  useFollow,
} from "@/features/social/SocialActions";
import {
  PostCard as MemberCard,
  useLocalPosts,
} from "@/features/local-posts/DevicePosts";
import { Avatar, creatorInfo, PostMedia, postCaption } from "./PostMedia";
import "./feed.css";
import "./facets.css";

const allStyles = "All styles";

function PostCard({ look, priority }: { look: Look; priority: boolean }) {
  const creator = creatorInfo(look.makerSlug);
  const postUrl = "/look/" + look.slug + "/";
  const count = useServiceCount(look);
  return (
    <article className="sf-post" aria-label={look.title + " by " + look.maker}>
      <div className="sf-post-head">
        <Link
          href={"/maker/" + look.makerSlug + "/"}
          aria-label={"View " + look.maker + "'s profile"}
        >
          <Avatar makerSlug={look.makerSlug} size={43} />
        </Link>
        <div className="sf-post-by">
          <Link href={"/maker/" + look.makerSlug + "/"}>{look.maker}</Link>
          <div>
            <Icon name="pin" size={13} />
            <span>
              {look.area}, {look.country}
            </span>
            <span aria-hidden="true">·</span>
            <Link
              href={postUrl}
              aria-label={
                "Open " + look.title + ", posted " + catalogueDate(look.slug)
              }
            >
              {catalogueDate(look.slug)}
            </Link>
            <span aria-hidden="true">·</span>
            <span className="sf-source">AI concept</span>
          </div>
        </div>
        <FollowButton makerSlug={look.makerSlug} maker={look.maker} />
      </div>
      {look.slug === "contour-cornrows" ? (
        <>
          <PostMedia look={look} priority={priority} />
          <PostVoice slug={look.slug} />
        </>
      ) : (
        <div className="sf-media-voice">
          <PostMedia look={look} priority={priority} />
          <PostVoice slug={look.slug} overlay />
        </div>
      )}
      <SocialActions look={look} />
      <p className="sf-caption">
        <Link className="sf-handle" href={"/maker/" + look.makerSlug + "/"}>
          {creator.handle}
        </Link>{" "}
        {postCaption(look)}
      </p>
      <div className="sf-post-links">
        <Link
          className="sf-tag"
          href={"/explore/?style=" + encodeURIComponent(look.category)}
        >
          {look.category}
        </Link>
        {look.tags?.slice(0, 2).map((tag) => (
          <Link
            className="sf-hashtag"
            key={tag}
            href={"/explore/?q=" + encodeURIComponent("#" + tag)}
          >
            #{tag}
          </Link>
        ))}
        <Link
          className="sf-collection"
          href={
            "/maker/" +
            look.makerSlug +
            "/#collection=" +
            encodeURIComponent(look.collection)
          }
        >
          <Icon name="collection" size={15} />
          {look.collection}
        </Link>
      </div>
      <div className="sf-post-foot">
        <Link href={postUrl}>View post</Link>
        {count > 0 && (
          <Link href={postUrl + "#services"}>
            View {count === 1 ? "service" : "services"} ({count})
          </Link>
        )}
      </div>
    </article>
  );
}
function Sidebar({ blocked }: { blocked: string[] }) {
  const actor = useActor();
  const suggested = [
    makers.find((x) => x.makerSlug === "esi-owusu")!,
    makers.find((x) => x.makerSlug === "kojo-asare")!,
    makers.find((x) => x.makerSlug === "naa-adjei")!,
  ].filter(
    (person) =>
      person.makerSlug !== actor.id && !blocked.includes(person.makerSlug),
  );
  return (
    <aside className="sf-side" aria-label="Community discovery">
      <form className="sf-search" action="/explore/" method="get" role="search">
        <button aria-label="Submit search">
          <Icon name="search" size={22} />
        </button>
        <input
          id="sf-search"
          name="q"
          type="search"
          placeholder="Search looks and creators"
          aria-label="Search looks and creators"
        />
        <kbd aria-hidden="true">/</kbd>
      </form>
      <section className="sf-side-section">
        <div className="sf-side-title">
          <h2>Explore styles</h2>
          <Link href="/explore/">See all</Link>
        </div>
        <div className="sf-style-grid">
          {[
            { label: "Braids", img: "/media/cornrows.webp" },
            { label: "Natural", img: "/media/coils.webp" },
            { label: "Cuts", img: "/media/fade.webp" },
            { label: "Locs", img: "/media/locs.webp" },
          ].map(({ label, img }) => (
            <Link
              key={label}
              href={"/explore/?style=" + label}
              className="sf-style"
            >
              <img
                src={img.replace(".webp", "-sm.webp")}
                alt=""
                width="256"
                height="320"
                decoding="async"
                loading="lazy"
                fetchPriority="low"
              />
              <span>{label}</span>
            </Link>
          ))}
        </div>
      </section>
      {suggested.length > 0 && (
        <section className="sf-side-section">
          <div className="sf-side-title">
            <h2>Creators to follow</h2>
            <Link href="/community/">See all</Link>
          </div>
          <div className="sf-people">
            {suggested.map((person) => (
              <div className="sf-person" key={person.makerSlug}>
                <Link
                  href={"/maker/" + person.makerSlug + "/"}
                  className="sf-ppl-link"
                >
                  <Avatar makerSlug={person.makerSlug} size={43} />
                  <span>
                    <strong>{person.maker}</strong>
                    <small>{creatorInfo(person.makerSlug).handle}</small>
                  </span>
                </Link>
                <FollowButton
                  makerSlug={person.makerSlug}
                  maker={person.maker}
                />
              </div>
            ))}
          </div>
        </section>
      )}
      <div className="sf-demo-note">
        Private preview · Sample creators and AI images.
        <br />
        Your activity stays on this device.
      </div>
    </aside>
  );
}

function OrganicStream({
  feed,
  domain,
}: {
  feed: OrganicEntry[];
  domain: string;
}) {
  const [page, setPage] = useState(1);
  const { cards, nextCount } = organicPage(feed, page);
  return (
    <>
      <div className="sf-posts" id="organic-cards">
        {cards.map((entry, i) => (
          <Fragment key={entry.key}>
            {entry.kind === "catalogue" ? (
              <PostCard look={entry.look} priority={i === 0} />
            ) : entry.kind === "member" ? (
              <MemberCard post={entry.post} />
            ) : (
              <EditorialCard item={entry.item} />
            )}
            {(i + 1) % 12 === 0 && (
              <FeedShopRail
                domain={domain === "All domains" ? "Hair" : domain}
              />
            )}
          </Fragment>
        ))}
      </div>
      {nextCount > 0 && (
        <button
          type="button"
          className="sf-more-posts"
          aria-controls="organic-cards"
          onClick={() => setPage((current) => current + 1)}
        >
          Show {nextCount} more {nextCount === 1 ? "post" : "posts"}
        </button>
      )}
      {page > 1 && (
        <span className="sf-sr" role="status">
          Showing {cards.length} of {feed.length} posts.
        </span>
      )}
    </>
  );
}

export default function Feed() {
  const [mode, setMode] = useState<FeedMode>("discover");
  const [surprise, setSurprise] = useState(0);
  const [maker, setMaker] = useState("");
  const [style, setStyle] = useState(allStyles);
  const [area, setArea] = useState("");
  const [tag, setTag] = useState("");
  const [domain, setDomain] = useState("Hair");
  const dialog = useRef<HTMLDialogElement>(null);
  const lowData = useLowData();
  const followers = useFollow();
  const hidden = useHiddenPosts();
  const interests = useInterests();
  const saved = useSaved();
  const { posts: local } = useLocalPosts("feed");
  const curated = useCuratedProjection({});
  const pool = organicEntries(looks, local, curated).filter(
    (row) =>
      !hidden.includes(row.key) && !followers.blockedPeers.includes(row.author),
  );
  const feed = rankOrganic(pool, {
    mode,
    style,
    domain,
    area,
    tag,
    maker,
    interests,
    follows: followers.ids,
    saved: saved.ids,
    seed: surprise,
  });
  const eligibleMakers = makers.filter(
    (p) =>
      !followers.blockedPeers.includes(p.makerSlug) &&
      looks.some(
        (l) => l.makerSlug === p.makerSlug && !hidden.includes(l.slug),
      ),
  );
  const tagOptions = Array.from(
    new Set(
      pool
        .filter((row) => style === allStyles || row.style === style)
        .flatMap((row) => row.tags),
    ),
  ).sort();
  const filterCount =
    Number(Boolean(area)) +
    Number(Boolean(tag)) +
    Number(style !== allStyles) +
    Number(domain !== "Hair");
  useEffect(() => {
    const u = new URL(location.href);
    // Preserve shared discovery filter URLs from the first release.
    if (["q", "area", "style"].some((key) => u.searchParams.has(key))) {
      const next = new URL("/explore/", u.origin);
      next.search = u.search;
      location.replace(next.href);
    }
  }, []);
  function switchMode(value: FeedMode) {
    if (value === "surprise") {
      const generated = Math.floor(Math.random() * 2 ** 31);
      try {
        const storageKey = "matlao:feed-surprise-seed";
        const previous = window.sessionStorage.getItem(storageKey);
        const seed =
          mode === "surprise" || previous === null
            ? generated
            : Number(previous);
        const next = Number.isSafeInteger(seed) ? seed : generated;
        window.sessionStorage.setItem(storageKey, String(next));
        setSurprise(next);
      } catch {
        setSurprise(generated);
      }
    }
    setMode(value);
  }
  const selected = makers.find((p) => p.makerSlug === maker);
  return (
    <div className="sf-layout">
      <section className="sf-stream" aria-label="Home feed">
        <div className="sf-feed-heading">
          <h1 className="sf-sr">Matlao hair feed</h1>
          <div className="sf-modes" role="group" aria-label="Choose feed">
            <button
              aria-pressed={mode === "discover"}
              onClick={() => switchMode("discover")}
            >
              For you
            </button>
            <button
              aria-pressed={mode === "following"}
              onClick={() => switchMode("following")}
            >
              Following
            </button>
            <button
              aria-pressed={mode === "surprise"}
              onClick={() => switchMode("surprise")}
            >
              <Icon name="sparkle" size={19} /> Surprise me
            </button>
          </div>
          <button
            type="button"
            className="sf-facets-trigger"
            onClick={() => dialog.current?.showModal()}
          >
            <Icon name="filter" size={20} /> <span>Filters</span>
            {filterCount > 0 && <b>{filterCount}</b>}
          </button>
        </div>
        <div className="sf-creator-strip" aria-label="Browse posts by creator">
          <Link className="sf-creator sf-create" href="/studio/">
            <span className="sf-ring">
              <Icon name="plus" size={24} />
            </span>
            <span>Add post</span>
          </Link>
          {eligibleMakers.map((p) => (
            <button
              key={p.slug}
              type="button"
              aria-pressed={maker === p.makerSlug}
              aria-label={"Show posts from " + p.maker}
              className="sf-creator"
              onClick={() => {
                setMaker((old) => (old === p.makerSlug ? "" : p.makerSlug));
                setMode("discover");
              }}
            >
              <span className="sf-ring">
                <Avatar makerSlug={p.makerSlug} size={60} />
              </span>
              <span>{p.maker.split(" ")[0]}</span>
            </button>
          ))}
        </div>
        <FeaturedMembers country="" area={area} />
        {selected && (
          <button
            className="sf-clear-maker"
            aria-label={"Clear " + selected.maker + " filter"}
            onClick={() => setMaker("")}
          >
            {selected.maker.split(" ")[0]} <Icon name="x" size={13} />
          </button>
        )}
        <dialog
          ref={dialog}
          className="ma-dialog sf-filter-dialog"
          aria-labelledby="home-filter-title"
          onClick={(e) => {
            if (e.target === dialog.current) dialog.current.close();
          }}
        >
          <div className="dialog-pad">
            <button
              type="button"
              className="close-dialog"
              aria-label="Close feed filters"
              onClick={() => dialog.current?.close()}
            >
              <Icon name="x" />
            </button>
            <h2 id="home-filter-title">Filter your feed</h2>
            <label>
              Domain{" "}
              <select
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
              >
                {[...domains, "All domains"].map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <TopicRail
              selected={style}
              onStyle={(s) => {
                setStyle(s);
                setTag("");
              }}
              onTag={(t) => {
                setStyle(allStyles);
                setTag(t);
              }}
            />
            <label className="sf-data">
              <input
                type="checkbox"
                checked={lowData.enabled}
                onChange={(event) => lowData.change(event.target.checked)}
              />{" "}
              Data saver · use smaller photos
            </label>
            <label>
              Style
              <select
                value={style}
                onChange={(e) => {
                  setStyle(e.target.value);
                  setTag("");
                }}
              >
                {[
                  allStyles,
                  ...new Set([
                    ...categories.filter((c) => c !== "All looks"),
                    ...pool.map((row) => row.style),
                  ]),
                ].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Where the work was created
              <select value={area} onChange={(e) => setArea(e.target.value)}>
                <option value="">All locations</option>
                {Array.from(new Set([...areas, ...pool.map((row) => row.area)]))
                  .sort()
                  .map((a) => (
                    <option key={a}>{a}</option>
                  ))}
              </select>
            </label>
            <label>
              Hashtag
              <select value={tag} onChange={(e) => setTag(e.target.value)}>
                <option value="">All hashtags</option>
                {tagOptions.map((t) => (
                  <option value={t} key={t}>
                    #{t}
                  </option>
                ))}
              </select>
            </label>
            <div className="sf-filter-actions">
              <button
                type="button"
                onClick={() => {
                  setStyle(allStyles);
                  setTag("");
                  setArea("");
                  setMaker("");
                  setDomain("Hair");
                }}
              >
                Reset filters
              </button>
              <button
                className="solid-control"
                onClick={() => dialog.current?.close()}
              >
                Show feed
              </button>
            </div>
          </div>
        </dialog>
        {(area || tag || style !== allStyles || domain !== "Hair") && (
          <div className="sf-selected-chips" aria-label="Active filters">
            {domain !== "Hair" && (
              <button onClick={() => setDomain("Hair")}>{domain} ×</button>
            )}
            {area && <button onClick={() => setArea("")}>{area} ×</button>}
            {style !== allStyles && (
              <button
                onClick={() => {
                  setStyle(allStyles);
                  setTag("");
                }}
              >
                {style} ×
              </button>
            )}
            {tag && <button onClick={() => setTag("")}>#{tag} ×</button>}
          </div>
        )}
        <OrganicStream
          key={JSON.stringify([
            mode,
            domain,
            area,
            style,
            tag,
            maker,
            mode === "surprise" ? surprise : 0,
          ])}
          feed={feed}
          domain={domain}
        />
        {feed.length === 0 && (
          <div className="sf-empty">
            <Icon name={mode === "following" ? "makers" : "filter"} size={27} />
            <h2>
              {mode === "following" && !followers.ids.length
                ? "Whose posts do you want to see?"
                : "No posts in this view yet"}
            </h2>
            <p>
              {mode === "following" && !followers.ids.length
                ? "Follow a creator from a post to see their work here."
                : "Try another style or return to the full feed."}
            </p>
            <button
              onClick={() => {
                switchMode("discover");
                setStyle(allStyles);
                setTag("");
                setArea("");
                setMaker("");
              }}
            >
              Browse all posts
            </button>
          </div>
        )}
      </section>
      <Sidebar blocked={followers.blockedPeers} />
    </div>
  );
}
