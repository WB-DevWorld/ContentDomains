"use client";

import PostVoice from "@/features/feed/PostVoice";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { domains } from "@/features/matlao/policy";
import TopicRail from "./TopicRail";
import { useSaved } from "@/features/saved/save-store";
import { useInterests } from "@/features/discovery/useInterests";
import { rankForViewer, shuffledIds } from "@/features/discovery/ranking";
import { useHiddenPosts } from "@/features/activity/useActivity";
import { FeaturedMembers } from "@/features/membership/DiscoveryBenefits";
import { FeedShopRail } from "@/features/shop/FeedShopRail";
import {
  CuratedResults,
  useCuratedProjection,
} from "@/features/community/Projection";
import Icon from "@/components/Icon";
import { areas, categories, looks, makers, type Look } from "@/data/catalog";
import { useServiceCount } from "@/features/look/useServiceCount";
import {
  FollowButton,
  SocialActions,
  useFollow,
} from "@/features/social/SocialActions";
import { DevicePosts, useLocalPosts } from "@/features/local-posts/DevicePosts";
import { Avatar, creatorInfo, PostMedia, postCaption } from "./PostMedia";
import "./feed.css";
import "./facets.css";

const postTimes: Record<string, string> = {
  "soft-knotless-braids": "Dec 7",
  "sculpted-coils": "Dec 6",
  "low-taper-fade": "Dec 5",
  "copper-locs": "Dec 4",
  "contour-cornrows": "Dec 3",
  "silk-press-bob": "Dec 2",
  "bantu-knot-map": "Dec 1",
  "graphic-flat-top": "Nov 30",
  "plum-rope-twists": "Nov 29",
  "sculpted-finger-waves": "Nov 28",
  "curl-burst-fade": "Nov 27",
  "braided-bridal-chignon": "Nov 26",
};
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
                "Open " + look.title + ", posted " + postTimes[look.slug]
              }
            >
              {postTimes[look.slug]}
            </Link>
          </div>
        </div>
        <FollowButton makerSlug={look.makerSlug} maker={look.maker} />
      </div>
      <PostMedia look={look} priority={priority} />
      <PostVoice slug={look.slug} />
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
  const suggested = [
    makers.find((x) => x.makerSlug === "esi-owusu")!,
    makers.find((x) => x.makerSlug === "kojo-asare")!,
    makers.find((x) => x.makerSlug === "naa-adjei")!,
  ].filter((person) => !blocked.includes(person.makerSlug));
  return (
    <aside className="sf-side" aria-label="Community discovery">
      <section className="sf-side-section">
        <div className="sf-side-title">
          <h2>People to follow</h2>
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
              <FollowButton makerSlug={person.makerSlug} maker={person.maker} />
            </div>
          ))}
        </div>
      </section>
      <section className="sf-side-section">
        <div className="sf-side-title">
          <h2>Explore styles</h2>
          <Link href="/explore/">See all</Link>
        </div>
        <div className="sf-style-grid">
          {[
            { label: "Braids", img: "/media/cornrows.webp" },
            { label: "Natural", img: "/media/coils.webp" },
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
              />
              <span>{label}</span>
            </Link>
          ))}
        </div>
        <div className="sf-side-context">
          <Icon name="pin" size={15} />
          <span>Explore posts from Accra</span>
        </div>
      </section>
      <div className="sf-demo-note">
        Preview community · Sample profiles and posts.
        <br />
        Your activity stays on this device.
      </div>
    </aside>
  );
}

export default function Feed() {
  const [mode, setMode] = useState<"discover" | "following" | "surprise">(
    "discover",
  );
  const [surprise, setSurprise] = useState<string[]>([]);
  const [maker, setMaker] = useState("");
  const [style, setStyle] = useState(allStyles);
  const [area, setArea] = useState("");
  const [tag, setTag] = useState("");
  const [domain, setDomain] = useState("Hair");
  const dialog = useRef<HTMLDialogElement>(null);
  const followers = useFollow();
  const hidden = useHiddenPosts();
  const interests = useInterests();
  const saved = useSaved();
  const { posts: local } = useLocalPosts("feed");
  const curated = useCuratedProjection({
    mode,
    style,
    creator: maker,
    area,
    domain,
    query: tag ? "#" + tag : "",
  });
  const own = local.filter(
    (post) =>
      (!maker || maker === (post.ownerId ?? "personal")) &&
      (mode !== "following" ||
        followers.ids.includes(post.ownerId ?? "personal")) &&
      !followers.blockedPeers.includes(post.ownerId ?? "personal") &&
      !hidden.includes(
        "device:" + (post.ownerId ?? "personal") + ":" + post.id,
      ) &&
      (!area || post.locality === area) &&
      (style === allStyles || post.category === style) &&
      (!tag || post.caption.toLowerCase().includes("#" + tag)),
  );
  const eligibleMakers = makers.filter(
    (p) =>
      !followers.blockedPeers.includes(p.makerSlug) &&
      looks.some(
        (l) => l.makerSlug === p.makerSlug && !hidden.includes(l.slug),
      ),
  );
  const tagOptions = Array.from(
    new Set(
      looks
        .filter((l) => style === allStyles || l.category === style)
        .flatMap((l) => l.tags ?? []),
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
  let posts = looks.filter(
    (l) =>
      (mode !== "following" || followers.ids.includes(l.makerSlug)) &&
      (!maker || maker === l.makerSlug) &&
      (style === allStyles || style === l.category) &&
      (!area || l.area === area) &&
      (!tag || l.tags?.includes(tag)) &&
      (domain === "All domains" || (l.domain ?? "Hair") === domain) &&
      !followers.blockedPeers.includes(l.makerSlug) &&
      !hidden.includes(l.slug),
  );
  if (mode === "discover")
    posts = rankForViewer(posts, interests, followers.ids, saved.ids, looks);
  if (mode === "surprise")
    posts.sort((a, b) => surprise.indexOf(a.slug) - surprise.indexOf(b.slug));
  function switchMode(value: typeof mode) {
    if (value === "surprise") {
      setSurprise(shuffledIds(looks.map((look) => look.slug)));
    }
    setMode(value);
  }
  const selected = makers.find((p) => p.makerSlug === maker);
  return (
    <div className="sf-layout">
      <section className="sf-stream" aria-label="Home feed">
        <div className="sf-feed-heading">
          <h1>
            Feed{" "}
            <label className="sf-domain-choice">
              <span className="sf-sr">Content domain</span>
              <select
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
              >
                {[...domains, "All domains"].map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
              <Icon name="down" size={12} />
            </label>
          </h1>
          <button
            type="button"
            className="sf-facets-trigger"
            onClick={() => dialog.current?.showModal()}
          >
            <Icon name="filter" size={16} /> Filters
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
                <Avatar makerSlug={p.makerSlug} size={50} />
              </span>
              <span>{p.maker.split(" ")[0]}</span>
            </button>
          ))}
        </div>
        <FeaturedMembers area={area} />
        <div className="sf-stream-bar">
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
              Surprise me
            </button>
          </div>
          {selected && (
            <button
              className="sf-clear-maker"
              aria-label={"Clear " + selected.maker + " filter"}
              onClick={() => setMaker("")}
            >
              {selected.maker.split(" ")[0]} <Icon name="x" size={13} />
            </button>
          )}
        </div>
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
                  ...categories.filter((c) => c !== "All looks"),
                ].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Where the work was created
              <select value={area} onChange={(e) => setArea(e.target.value)}>
                <option value="">All locations</option>
                {Array.from(
                  new Set([...areas, ...local.map((p) => p.locality)]),
                )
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
        {(area || tag || style !== allStyles) && (
          <div className="sf-selected-chips" aria-label="Active filters">
            {area && <button onClick={() => setArea("")}>{area} ×</button>}
            {style !== allStyles && (
              <button onClick={() => setStyle(allStyles)}>{style} ×</button>
            )}
            {tag && <button onClick={() => setTag("")}>#{tag} ×</button>}
          </div>
        )}
        <DevicePosts posts={own} />
        <CuratedResults items={curated} />
        <div className="sf-posts">
          {posts.map((look, i) => (
            <Fragment key={look.slug}>
              <PostCard look={look} priority={i === 0} />
              {(i + 1) % 12 === 0 && (
                <FeedShopRail
                  domain={domain === "All domains" ? "Hair" : domain}
                />
              )}
            </Fragment>
          ))}
        </div>
        {posts.length === 0 && own.length === 0 && curated.length === 0 && (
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
    </div>
  );
}
