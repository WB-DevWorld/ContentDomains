"use client";

import { profilePath } from "../profile/portfolio";
import StylingCreditField from "../studio/StylingCreditField";
import { creditName } from "../studio/styling-credit";
import Monetize from "./Monetize";
import FeedNote from "./FeedNote";
import PostOfferLinks from "./PostOfferLinks";
import WritingPanel from "./WritingPanel";
import { getAccount, activeAccounts } from "../account/actor";
import { followChangeEvent } from "../account/follows";
import { useActor } from "../account/useActor";
import AccountPortrait from "../account/AccountPortrait";
import Icon from "../../components/Icon";
import {
  SocialActions,
  Discussion,
  FollowButton,
} from "../social/SocialActions";
import Services from "../look/Services";
import type { Look } from "../../data/catalog";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  changeDevicePost,
  listDevicePosts,
  devicePostPath,
  loadDeviceAsset,
  observePosts,
  type DevicePost,
} from "./post-store";
import { timeLabel } from "../studio/narration";
import { NarrationPlayer } from "../feed/NarrationPlayer";
import "../feed/editorial.css";
import "./device-posts.css";

export type { DevicePost } from "./post-store";

export function useLocalPosts(scope: "owner" | "feed" = "owner") {
  const actor = useActor();
  const [posts, setPosts] = useState<DevicePost[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let version = 0;
    const refresh = async () => {
      const current = ++version;
      try {
        const next =
          scope === "owner"
            ? await listDevicePosts()
            : (
                await Promise.all(
                  activeAccounts.map((account) => listDevicePosts(account.id)),
                )
              )
                .flat()
                .sort((a, b) => b.createdAt - a.createdAt);
        if (current === version) {
          setPosts(next);
          setError("");
        }
      } catch {
        if (current === version)
          setError("Could not open device posts in this browser.");
      } finally {
        if (current === version) setReady(true);
      }
    };
    const stop = observePosts(refresh);
    window.addEventListener(followChangeEvent, refresh);
    void refresh();
    return () => {
      ++version;
      stop();
      window.removeEventListener(followChangeEvent, refresh);
    };
  }, [scope, actor.id]);
  return { posts, ready, error };
}

function useDeviceAsset(
  id: string,
  kind: "media" | "narration",
  enabled: boolean,
  owner?: string,
) {
  const [asset, setAsset] = useState({ id: "", url: "", error: false });
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let url: string | undefined;
    loadDeviceAsset(id, kind, owner)
      .then((blob) => {
        if (!active) return;
        url = blob ? URL.createObjectURL(blob) : undefined;
        setAsset({ id, url: url ?? "", error: !blob });
      })
      .catch(() => {
        if (active) setAsset({ id, url: "", error: true });
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, kind, enabled, owner]);
  return enabled && asset.id === id ? asset : { url: "", error: false };
}

export function DevicePostCover({
  post,
  interactive = false,
}: {
  post: DevicePost;
  interactive?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const target = container.current;
    if (!target || !("IntersectionObserver" in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "280px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  const asset = useDeviceAsset(
    post.id,
    "media",
    visible,
    post.ownerId ?? "personal",
  );
  return (
    <div ref={container} className="device-post-cover">
      {asset.error ? (
        <span>Media unavailable on this device.</span>
      ) : (
        asset.url &&
        (post.mediaKind === "video" ? (
          <video
            controls={interactive}
            playsInline
            preload="metadata"
            src={asset.url}
            aria-label={post.alt || post.title || "Post video"}
          />
        ) : (
          <img
            src={asset.url}
            loading="lazy"
            alt={post.alt || post.title || "Post photo"}
          />
        ))
      )}
    </div>
  );
}

function MemberVoice({ post }: { post: DevicePost }) {
  const target = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!target.current || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setVisible(true);
      observer.disconnect();
    });
    observer.observe(target.current);
    return () => observer.disconnect();
  }, []);
  const voice = useDeviceAsset(
    post.id,
    "narration",
    visible,
    post.ownerId ?? "personal",
  );
  const restricted = post.privateNarration || !post.publicTranscript;
  return (
    <div className="device-voice" ref={target}>
      {restricted && <small>Only you · Spoken explanation</small>}
      {voice.url ? (
        <NarrationPlayer
          key={voice.url}
          audio={voice.url}
          seconds={post.seconds}
          subject={post.title || post.collection}
          transcript={post.publicTranscript}
        />
      ) : (
        <>
          {visible ? (
            <span role="status">
              {voice.error
                ? "Audio unavailable on this device."
                : "Opening narration…"}
            </span>
          ) : (
            <button type="button" onClick={() => setVisible(true)}>
              Open narration · {timeLabel(post.seconds)}
            </button>
          )}
          {post.publicTranscript && (
            <details>
              <summary>Read transcript</summary>
              <p className="device-post-caption">{post.publicTranscript}</p>
            </details>
          )}
        </>
      )}
    </div>
  );
}

export function PostCard({
  post,
  detail = false,
}: {
  post: DevicePost;
  detail?: boolean;
}) {
  const actor = useActor(),
    owner = getAccount(post.ownerId ?? "personal"),
    own = actor.id === owner.id;
  const path = devicePostPath(post),
    portfolio = profilePath(owner.id);
  const [discussion, setDiscussion] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(false);
  const look: Look = {
    slug: "device:" + owner.id + ":" + post.id,
    title: post.title || post.collection,
    maker: owner.name,
    makerSlug: owner.id,
    collection: post.collection,
    area: post.locality,
    category: post.category || "Hair",
    image: "",
    alt: post.alt,
    description: post.caption,
    country: post.country,
  };
  const canHear =
    own || (!post.privateNarration && Boolean(post.publicTranscript));
  const [mode, setMode] = useState<"closed" | "options" | "edit" | "remove">(
    "closed",
  );
  const [text, setText] = useState({
    title: post.title,
    caption: post.caption,
    alt: post.alt,
    stylingCredit: post.stylingCredit,
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const id = "device-post-" + post.id;
  useEffect(() => {
    const followFragment = () => {
      const hash = location.hash;
      if (detail && hash === "#discussion") setDiscussion(true);
      if (detail && (hash === "#services" || hash === "#original-service"))
        setServicesOpen(true);
      const section =
        detail && hash === "#original-service" ? "services" : hash.slice(1);
      if (
        section === id ||
        (detail && ["services", "discussion"].includes(section))
      )
        document.getElementById(section)?.scrollIntoView({ block: "start" });
    };
    followFragment();
    window.addEventListener("hashchange", followFragment);
    return () => window.removeEventListener("hashchange", followFragment);
  }, [id, detail]);
  async function commit(remove: boolean) {
    setBusy(true);
    setNotice("");
    try {
      await changeDevicePost(post, remove ? "remove" : text);
      setMode("closed");
      if (!remove) setNotice("Changes saved on this device.");
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Could not save the change.",
      );
    } finally {
      setBusy(false);
    }
  }
  const place = [
    post.locality,
    new Intl.DisplayNames(["en"], { type: "region" }).of(post.country),
  ]
    .filter(Boolean)
    .join(", ");
  const actions = (
    <SocialActions
      look={look}
      sharePath={path}
      onComments={() => {
        if (detail) setDiscussion(!discussion);
        else window.location.assign(path + "#discussion");
      }}
    />
  );
  const narration = canHear && (
    <MemberVoice key={actor.id + ":" + id} post={post} />
  );
  const cover = <DevicePostCover post={post} interactive />;
  const collectionPath = own
    ? "/me/#collection=" + encodeURIComponent(post.collection)
    : profilePath(owner.id, post.collection);
  const credit = creditName(post.stylingCredit, owner.name);
  return (
    <article
      id={id}
      className={detail ? "device-post-card" : "sf-post device-feed-post"}
      aria-label={look.title + " by " + owner.name}
    >
      <header className={detail ? "device-post-top" : "sf-post-head"}>
        <Link
          href={own ? "/me/" : portfolio}
          aria-label={"View " + owner.name + "’s profile"}
        >
          <AccountPortrait account={owner} size={detail ? 43 : 40} />
        </Link>
        <div className={detail ? "device-post-publisher" : "sf-post-by"}>
          {detail && <small className="mt-publisher-label">Published by</small>}
          <Link href={own ? "/me/" : portfolio}>{owner.name}</Link>
          <div>
            <Icon name="pin" size={13} />
            <span>{place}</span>
            {!detail && (
              <Link href={path}>
                ·{" "}
                {new Date(post.createdAt).toLocaleDateString("en-GH", {
                  day: "numeric",
                  month: "short",
                })}
              </Link>
            )}
          </div>
        </div>
        {!own && <FollowButton makerSlug={owner.id} maker={owner.name} />}
        {own && (
          <button
            type="button"
            aria-label="Post options"
            aria-expanded={mode !== "closed"}
            onClick={() => {
              setMode(mode === "closed" ? "options" : "closed");
              setNotice("");
            }}
          >
            •••
          </button>
        )}
      </header>
      {own && mode === "options" && (
        <div className="device-post-tools">
          <button
            onClick={() => {
              setText({
                title: post.title,
                caption: post.caption,
                alt: post.alt,
                stylingCredit: post.stylingCredit,
              });
              setMode("edit");
            }}
          >
            Edit post
          </button>
          <button onClick={() => setMode("remove")}>
            Remove from device feed
          </button>
        </div>
      )}
      {detail ? (
        cover
      ) : post.mediaKind === "video" ? (
        <div className="sf-note-media">{cover}</div>
      ) : (
        <Link
          className="sf-note-media"
          href={path}
          aria-label={"Open " + look.title}
        >
          {cover}
        </Link>
      )}
      <div
        className={
          detail ? "device-post-body" : "device-post-body sf-note-body"
        }
      >
        {detail ? (
          <>
            {actions}
            {narration}
            <p className="device-post-meta">
              <Link href={collectionPath}>{post.collection}</Link>{" "}
              <span>·</span> {post.locality}
            </p>
            <h3>{look.title}</h3>
          </>
        ) : (
          <>
            {narration}
            {actions}
            <FeedNote
              owner={owner}
              profile={own ? "/me/" : portfolio}
              title={look.title}
              text={post.caption}
              path={path}
              collection={post.collection}
              collectionPath={collectionPath}
            />
          </>
        )}
        {credit && (
          <p className="st-credit-note" title={"Credited by " + owner.name}>
            Credit · <strong>{credit}</strong>
          </p>
        )}
        {post.sampleMedia && <small>Illustrative sample photo</small>}
        {detail && post.caption && (
          <p className="device-post-caption sf-caption">{post.caption}</p>
        )}
        {!detail && <PostOfferLinks post={post} />}
        {detail && (
          <details
            id="discussion"
            open={discussion}
            onToggle={(e) => setDiscussion(e.currentTarget.open)}
          >
            <summary>Comments</summary>
            <Discussion look={look} />
          </details>
        )}
        {detail && (
          <details
            id="services"
            open={servicesOpen}
            onToggle={(e) => setServicesOpen(e.currentTarget.open)}
          >
            <summary>Services and offerings</summary>
            {servicesOpen && (
              <Services
                look={look}
                services={{ original: null, alternatives: [] }}
                device={{
                  id: post.id,
                  path,
                  offer: post.attachedOffer,
                  visible: !!post.deviceVisible,
                  photo: post.mediaKind === "image",
                  refuse: post.refuseAlternatives,
                }}
              />
            )}
          </details>
        )}
        {detail && own && <Monetize post={post} />}
        {detail && <WritingPanel post={post} isOwner={own} />}
        {own && mode === "edit" && (
          <form
            className="device-post-form"
            onSubmit={(e) => {
              e.preventDefault();
              void commit(false);
            }}
          >
            <label>
              Post title
              <input
                maxLength={100}
                value={text.title}
                onChange={(e) => setText({ ...text, title: e.target.value })}
              />
            </label>
            <label>
              Caption
              <textarea
                maxLength={1000}
                value={text.caption}
                onChange={(e) => setText({ ...text, caption: e.target.value })}
              />
            </label>
            <StylingCreditField
              value={text.stylingCredit}
              publisher={owner.name}
              onChange={(stylingCredit) => setText({ ...text, stylingCredit })}
            />
            <label>
              Media description
              <textarea
                maxLength={500}
                value={text.alt}
                onChange={(e) => setText({ ...text, alt: e.target.value })}
              />
            </label>
            <div>
              <button disabled={busy} type="submit">
                Save changes
              </button>
              <button
                disabled={busy}
                type="button"
                onClick={() => setMode("closed")}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
        {own && mode === "remove" && (
          <div className="device-post-form">
            <p>Remove this post and its recordings from your device feed?</p>
            <div>
              <button disabled={busy} onClick={() => void commit(true)}>
                Remove post
              </button>
              <button disabled={busy} onClick={() => setMode("closed")}>
                Keep post
              </button>
            </div>
          </div>
        )}
        {notice && <p role="status">{notice}</p>}
      </div>
    </article>
  );
}

function PostList({
  posts,
  collectionFilter,
}: {
  posts: DevicePost[];
  collectionFilter?: string;
}) {
  const visible = collectionFilter
    ? posts.filter((post) => post.collection === collectionFilter)
    : posts;
  return visible.length ? (
    <div className="device-post-list">
      {visible.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
    </div>
  ) : null;
}
function ObservedPosts({ collectionFilter }: { collectionFilter?: string }) {
  const { posts } = useLocalPosts("feed");
  return <PostList posts={posts} collectionFilter={collectionFilter} />;
}
export function DevicePosts({
  posts,
  collectionFilter,
}: {
  posts?: DevicePost[];
  collectionFilter?: string;
}) {
  return posts ? (
    <PostList posts={posts} collectionFilter={collectionFilter} />
  ) : (
    <ObservedPosts collectionFilter={collectionFilter} />
  );
}
export default DevicePosts;
