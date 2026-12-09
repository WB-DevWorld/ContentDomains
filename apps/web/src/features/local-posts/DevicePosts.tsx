"use client";

import Monetize from "./Monetize";
import WritingPanel from "./WritingPanel";
import { getAccount, activeAccounts } from "../account/actor";
import { followChangeEvent } from "../account/follows";
import { useActor } from "../account/useActor";
import { SocialActions, Discussion } from "../social/SocialActions";
import { MemberOffer } from "../listings/MemberOffer";
import { ThirdPartyServices } from "../listings/ThirdPartyServices";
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
            aria-label={post.alt || post.title || "Your hairstyle video"}
          />
        ) : (
          <img
            src={asset.url}
            loading="lazy"
            alt={post.alt || post.title || "Your hairstyle photo"}
          />
        ))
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
    portfolio = "/post/?owner=" + encodeURIComponent(owner.id);
  const [discussion, setDiscussion] = useState(false);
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
  });
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const voice = useDeviceAsset(
    post.id,
    "narration",
    voiceOpen && canHear,
    owner.id,
  );
  const id = "device-post-" + post.id;
  useEffect(() => {
    if (detail && location.hash === "#discussion") setDiscussion(true);
    if (location.hash === "#" + id)
      document.getElementById(id)?.scrollIntoView({ block: "start" });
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
  return (
    <article id={id} className="device-post-card">
      <div className="device-post-top">
        <Link className="device-post-you" href={own ? "/me/" : portfolio}>
          <span aria-hidden="true">{owner.name.charAt(0)}</span>
          <b>{owner.name}</b>
        </Link>
        <span className="device-post-place">{place}</span>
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
      </div>
      {mode === "options" && (
        <div className="device-post-tools">
          <button
            onClick={() => {
              setText({
                title: post.title,
                caption: post.caption,
                alt: post.alt,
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
      <DevicePostCover post={post} interactive />
      <div className="device-post-body">
        <p className="device-post-meta">
          <Link
            href={
              own
                ? "/me/#collection=" + encodeURIComponent(post.collection)
                : portfolio +
                  "&collection=" +
                  encodeURIComponent(post.collection)
            }
          >
            {post.collection}
          </Link>{" "}
          <span>·</span> {post.locality}
        </p>
        <h3>
          {detail ? (
            post.title || post.collection
          ) : (
            <Link href={path}>{post.title || "Open look"}</Link>
          )}
        </h3>
        {post.caption && <p className="device-post-caption">{post.caption}</p>}
        <SocialActions
          look={look}
          sharePath={path}
          onComments={() => {
            if (detail) setDiscussion(!discussion);
            else window.location.assign(path + "#discussion");
          }}
        />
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
        {detail && post.attachedOffer && !post.attachedOffer.listingId && (
          <p className="mn-pill">
            {post.attachedOffer.kind === "product"
              ? "Product attached"
              : "Service attached"}{" "}
            · {post.attachedOffer.name} · {post.attachedOffer.locality}
          </p>
        )}
        {detail && (
          <details id="services">
            <summary>Services and offerings</summary>
            {post.attachedOffer?.listingId && (
              <div className="mt-creator-offer">
                <span>Original creator</span>
                <MemberOffer
                  listingId={post.attachedOffer.listingId}
                  postSlug={post.id}
                />
              </div>
            )}
            <ThirdPartyServices
              target={{
                id: post.id,
                ownerId: owner.id,
                country: post.country,
                locality: post.locality,
                category: post.category ?? "",
                refuseAlternatives: post.refuseAlternatives,
              }}
            />
          </details>
        )}
        {detail && own && <Monetize post={post} />}
        {canHear && (
          <details onToggle={(e) => setVoiceOpen(e.currentTarget.open)}>
            <summary>
              {post.privateNarration || !post.publicTranscript
                ? "Only you · "
                : ""}
              Spoken explanation · {timeLabel(post.seconds)}
            </summary>
            {voiceOpen &&
              (voice.url ? (
                <audio
                  controls
                  preload="none"
                  src={voice.url}
                  aria-label={
                    post.privateNarration
                      ? "Private spoken explanation"
                      : "Creator’s spoken explanation"
                  }
                />
              ) : (
                <p role="status">
                  {voice.error
                    ? "Audio unavailable on this device."
                    : "Opening your audio…"}
                </p>
              ))}
            {post.publicTranscript && (
              <details>
                <summary>Read transcript</summary>
                <p className="device-post-caption">{post.publicTranscript}</p>
              </details>
            )}
          </details>
        )}
        {detail && <WritingPanel post={post} isOwner={own} />}
        {!detail && (
          <Link className="mt-open-post" href={path}>
            Open post
          </Link>
        )}
        {mode === "edit" && (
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
        {mode === "remove" && (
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
