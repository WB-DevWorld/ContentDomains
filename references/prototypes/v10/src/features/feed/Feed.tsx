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
import { usePostSocial } from "@/features/social/social-store";
import { getAccount, communityAccounts } from "@/features/account/actor";
import { profilePath } from "@/features/profile/portfolio";
import AccountPortrait from "@/features/account/AccountPortrait";
import { feedPeople } from "./people";
import { useLowData } from "@/components/Media";
import Icon from "@/components/Icon";
import { areas, categories, looks, type Look } from "@/data/catalog";
import { useServiceCount } from "@/features/look/useServiceCount";
import {
  FollowButton,
  SocialActions,
  FeedConversation,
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
  const profile = profilePath(look.makerSlug);
  const [photo, setPhoto] = useState(0);
  const postUrl =
    "/look/" + look.slug + "/" + (photo ? "?photo=" + (photo + 1) : "");
  const count = useServiceCount(look);
  const isVideo = look.slug === "contour-cornrows";
  return (
    <article
      className="sf-post sf-feature"
      aria-label={look.title + " posted by " + look.maker}
    >
      <header className="sf-post-head">
        <Link href={profile} aria-label={"Open " + look.maker + "’s profile"}>
          <Avatar makerSlug={look.makerSlug} size={44} />
        </Link>
        <div className="sf-post-by">
          <Link href={profile}>{look.maker}</Link>
          <div>
            <span>
              {look.area}, {look.country}
            </span>
            <span>·</span>
            <Link
              href={postUrl}
              aria-label={"Open post from " + catalogueDate(look.slug)}
            >
              {catalogueDate(look.slug)}
            </Link>
          </div>
        </div>
        <FollowButton makerSlug={look.makerSlug} maker={look.maker} />
      </header>
      <div className={isVideo ? "sf-watch" : "sf-listen"}>
        <PostMedia look={look} priority={priority} onFrameChange={setPhoto} />
        {!isVideo && <span className="sf-origin">AI concept</span>}
        <PostVoice slug={look.slug} />
      </div>
      <div className="sf-post-copy">
        <SocialActions look={look} selectedFrame={photo} />
        <p className="sf-caption">
          <Link href={profile}>{creatorInfo(look.makerSlug).handle}</Link>{" "}
          {postCaption(look)}
        </p>
        <div className="sf-post-links">
          <Link
            className="sf-collection"
            href={profilePath(look.makerSlug, look.collection)}
          >
            <Icon name="collection" size={15} />
            {look.collection}
          </Link>
          {look.tags?.slice(0, 1).map((tag) => (
            <Link
              className="sf-hashtag"
              key={tag}
              href={"/explore/?q=" + encodeURIComponent("#" + tag)}
            >
              #{tag}
            </Link>
          ))}
          {count > 0 && (
            <Link
              className="sf-attached"
              href={postUrl + "#services"}
              aria-label={
                count + " attached " + (count === 1 ? "service" : "services")
              }
            >
              <Icon name="pin" size={14} />
              {count} {count === 1 ? "service" : "services"}
            </Link>
          )}
        </div>
        <FeedConversation look={look} />
      </div>
    </article>
  );
}

function ConversationLink({ look }: { look: Look }) {
  const social = usePostSocial(look.slug);
  const comment = social.comments
    .filter((c) => !c.deleted && !c.parentId)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!comment) return null;
  const person = communityAccounts.find(
    (a) =>
      a.id === comment.ownerId || (!comment.local && a.name === comment.author),
  );
  const known =
    person &&
    (person.id === "personal" ||
      person.kind === "Organization" ||
      looks.some((l) => l.makerSlug === person.id));
  return (
    <Link href={"/look/" + look.slug + "/#comments"} className="sf-talking">
      <div className="sf-bubble">
        <span className="sf-who">
          {person && known ? (
            <AccountPortrait account={person} size={30} />
          ) : (
            <b aria-hidden="true">{comment.author.slice(0, 1)}</b>
          )}
          <strong>{comment.author}</strong>
        </span>
        <span className="sf-thought">{comment.body}</span>
      </div>
      <img
        width="62"
        height="72"
        src={look.image.replace(".webp", "-sm.webp")}
        alt={look.title}
        loading="lazy"
        decoding="async"
      />
    </Link>
  );
}
function SocialAside({ visible }: { visible: OrganicEntry[] }) {
  const posts = visible.flatMap((row) =>
    row.kind === "catalogue" ? [row.look] : [],
  );
  const picks = posts.filter((l) =>
    ["sculpted-coils", "copper-locs", "contour-cornrows"].includes(l.slug),
  );
  const collage = posts.filter((l) =>
    [
      "low-taper-fade",
      "bantu-knot-map",
      "plum-rope-twists",
      "silk-press-bob",
    ].includes(l.slug),
  );
  if (!picks.length && !collage.length) return null;
  return (
    <aside aria-label="From the community" className="sf-community">
      {picks.length > 0 && (
        <section className="sf-chat-list">
          <h2>Conversations</h2>
          {picks.map((l) => (
            <ConversationLink key={l.slug} look={l} />
          ))}
        </section>
      )}
      {collage.length > 0 && (
        <section className="sf-grid-section">
          <div>
            <h2>More to explore</h2>
            <Link href="/explore/">
              See all <Icon name="next" size={15} />
            </Link>
          </div>
          <div className="sf-collage">
            {collage.map((l) => (
              <Link
                key={l.slug}
                href={"/look/" + l.slug + "/"}
                aria-label={l.title + " posted by " + l.maker}
              >
                <img
                  src={l.image.replace(".webp", "-sm.webp")}
                  width={160}
                  height={152}
                  loading="lazy"
                  alt={l.alt}
                />
              </Link>
            ))}
          </div>
        </section>
      )}
      <small>Private preview · Sample posts and conversations</small>
    </aside>
  );
}
function OrganicStream({
  feed,
  domain,
  shopping,
}: {
  feed: OrganicEntry[];
  shopping: boolean;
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
            {shopping && (i + 1) % 12 === 0 && (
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
  const people = useRef<HTMLDialogElement>(null);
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
  const eligibleMakers = feedPeople([...pool].sort((a, b) => b.published - a.published));
  const selected = eligibleMakers.find((p) => p.id === maker);
  const feed = rankOrganic(pool, {
    mode,
    style,
    domain,
    area,
    tag,
    maker: selected?.id ?? "",
    interests,
    follows: followers.ids,
    saved: saved.ids,
    seed: surprise,
  });
  const tagOptions = Array.from(
    new Set(
      pool
        .filter((row) => style === allStyles || row.style === style)
        .flatMap((row) => row.tags),
    ),
  ).sort();
  const filterCount =
    Number(Boolean(selected)) +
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
    if (value === "following" && !followers.ids.includes(maker)) setMaker("");
    setMode(value);
  }

  return (
    <div className="sf-layout">
      <section className="sf-stream" aria-label="Home feed">
        <div className="sf-feed-heading">
          <h1 className="sf-sr">Matlao feed</h1>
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
              aria-label="Surprise me"
              title="Surprise me"
              aria-pressed={mode === "surprise"}
              onClick={() => switchMode("surprise")}
            >
              <Icon name="shuffle" size={18} /> <span>Surprise me</span>
            </button>
          </div>
          <button
            type="button"
            aria-label={
              "Filters" + (filterCount ? " (" + filterCount + ")" : "")
            }
            aria-haspopup="dialog"
            className="sf-facets-trigger"
            onClick={() => dialog.current?.showModal()}
          >
            <Icon name="filter" size={20} /> <span>Filters</span>
            {filterCount > 0 && <b>{filterCount}</b>}
          </button>
        </div>
        {mode !== "following" && !selected && (
          <nav
            className="sf-faces"
            aria-label="Open a profile or create a post"
          >
            <Link className="sf-quick sf-add" href="/studio/">
              <span>
                <Icon name="plus" size={27} />
              </span>
              Post
            </Link>
            {eligibleMakers.slice(0, 5).map((p) => (
              <Link
                key={p.id}
                title={p.name}
                aria-label={"See " + p.name + "’s collections"}
                href={profilePath(p.id)}
                className="sf-quick"
              >
                <AccountPortrait account={getAccount(p.id)} size={56} />
                <span>{p.name.split(" ")[0]}</span>
              </Link>
            ))}
            <button
              type="button"
              className="sf-quick sf-all"
              onClick={() => people.current?.showModal()}
              aria-haspopup="dialog"
              aria-label="Filter by person or account"
            >
              <span>
                <Icon name="makers" size={23} />
              </span>
              People
            </button>
          </nav>
        )}
        <dialog
          ref={people}
          className="ma-dialog sf-creator-dialog"
          aria-labelledby="sf-people-label"
          onClick={(e) => {
            if (e.target === people.current) people.current.close();
          }}
        >
          <div className="dialog-pad">
            <button
              className="close-dialog"
              type="button"
              aria-label="Close people filter"
              onClick={() => people.current?.close()}
            >
              <Icon name="x" />
            </button>
            <h2 id="sf-people-label">Filter by person or account</h2>
            <button
              className="sf-all-creators"
              aria-pressed={!maker}
              onClick={() => {
                setMaker("");
                people.current?.close();
              }}
            >
              All accounts
            </button>
            {eligibleMakers.map((p) => (
              <div className="sf-person" key={p.id}>
                <button
                  aria-pressed={maker === p.id}
                  onClick={() => {
                    setMaker(p.id);
                    setMode("discover");
                    people.current?.close();
                  }}
                >
                  <AccountPortrait account={getAccount(p.id)} size={42} />
                  <span>
                    <strong>{p.name}</strong>
                    <small>
                      {p.kind === "catalogue"
                        ? creatorInfo(p.id).handle
                        : p.location}
                    </small>
                  </span>
                </button>
                <Link
                  href={profilePath(p.id)}
                  aria-label={"Open " + p.name + "’s profile"}
                >
                  Profile <Icon name="next" size={14} />
                </Link>
              </div>
            ))}
            <Link href="/community/" className="sf-browse-people">
              Browse community <Icon name="next" size={17} />
            </Link>
          </div>
        </dialog>
        {mode === "discover" && !selected && (
          <FeaturedMembers country="" area={area} />
        )}
        {selected && (
          <button
            className="sf-clear-maker"
            aria-label={"Clear " + selected.name + " filter"}
            onClick={() => setMaker("")}
          >
            {selected.name.split(" ")[0]} <Icon name="x" size={13} />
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
            <label>
              Person or account
              <select
                value={selected?.id ?? ""}
                onChange={(event) => setMaker(event.target.value)}
              >
                <option value="">Everyone</option>
                {eligibleMakers.filter(p => mode !== "following" || followers.ids.includes(p.id)).map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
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
              Post location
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
          shopping={mode === "discover" && filterCount === 0}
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
                ? "Follow someone to see their posts here."
                : "Try another style or return to the full feed."}
            </p>
            <button
              onClick={() => {
                switchMode("discover");
                setDomain("Hair");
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
      <SocialAside visible={pool} />
    </div>
  );
}
