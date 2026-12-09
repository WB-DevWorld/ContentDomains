"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ProfileBio } from "../profile/ProfileBio";
import { getAccount } from "../account/actor";
import { useActor } from "../account/useActor";
import { activityChange } from "../activity/activity-store";
import { followChangeEvent } from "../account/follows";
import { FollowButton } from "../social/SocialActions";
import { useSaved } from "../saved/save-store";
import { DevicePostCover, DevicePosts, PostCard } from "./DevicePosts";
import {
  readDevicePost,
  listDevicePosts,
  observePosts,
  type DevicePost,
} from "./post-store";

export default function LocalPostPage() {
  const args = useSearchParams(),
    actor = useActor();
  const owner = args.get("owner") || "personal",
    id = args.get("id") || "",
    collection = args.get("collection") || "";
  const profile = getAccount(owner),
    base = "/post/?owner=" + encodeURIComponent(owner);
  const [posts, setPosts] = useState<DevicePost[]>([]),
    [status, setStatus] = useState("Opening…");
  useEffect(() => {
    let revision = 0;
    async function refresh() {
      const n = ++revision;
      try {
        const next = id
          ? [await readDevicePost(owner, id)].filter((p): p is DevicePost =>
              Boolean(p),
            )
          : await listDevicePosts(owner);
        if (n === revision) {
          setPosts(next);
          setStatus("");
        }
      } catch {
        if (n === revision) {
          setPosts([]);
          setStatus("Device storage is unavailable.");
        }
      }
    }
    setPosts([]);
    setStatus("Opening…");
    void refresh();
    const stop = observePosts(refresh);
    window.addEventListener(followChangeEvent, refresh);
    window.addEventListener(activityChange, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      revision++;
      stop();
      window.removeEventListener(followChangeEvent, refresh);
      window.removeEventListener(activityChange, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [owner, id, actor.id]);
  const groups = [...new Set(posts.map((p) => p.collection))];
  return (
    <main className="mt-post-detail">
      <nav className="mt-post-nav" aria-label="Back to discovery">
        <Link href="/">‹ Feed</Link>
        {(id || collection) && (
          <Link href={base}>{profile.name}’s collections</Link>
        )}
      </nav>
      {status ? (
        <p role="status">{status}</p>
      ) : id ? (
        posts[0] ? (
          <PostCard key={id} post={posts[0]} detail />
        ) : (
          <p>
            This device has no accessible copy of that post. Open it in the
            browser where it was published.
          </p>
        )
      ) : (
        <>
          <h1>{profile.name}</h1>
          {!collection && <ProfileBio ownerId={owner} />}
          <FollowButton maker={profile.name} makerSlug={owner} />
          {collection ? (
            <>
              <h2>{collection}</h2>
              <DevicePosts posts={posts} collectionFilter={collection} />
            </>
          ) : (
            <>
              <h2>Collections</h2>
              {groups.length ? (
                <div className="mt-post-collections">
                  {groups.map((group) => {
                    const entries = posts.filter((p) => p.collection === group);
                    return (
                      <Link
                        key={group}
                        href={base + "&collection=" + encodeURIComponent(group)}
                      >
                        <DevicePostCover post={entries[0]} />
                        <strong>{group}</strong>
                        <small>
                          {" "}
                          · {entries.length}{" "}
                          {entries.length === 1 ? "look" : "looks"}
                        </small>
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <p>No visible collections on this device.</p>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}

export function SavedDevicePosts() {
  const saved = useSaved(),
    actor = useActor();
  const keys = saved.ids.filter((key) => key.startsWith("device:")).join("|");
  const [posts, setPosts] = useState<DevicePost[]>([]);
  useEffect(() => {
    let version = 0;
    async function load() {
      const n = ++version;
      const next: (DevicePost | undefined)[] = await Promise.all(
        keys
          .split("|")
          .filter(Boolean)
          .map((key) => {
            const [, owner, id] = key.split(":");
            return readDevicePost(owner, id);
          }),
      ).catch(() => []);
      if (n === version) setPosts(next.flatMap((p) => (p ? [p] : [])));
    }
    void load();
    const stop = observePosts(load);
    window.addEventListener(activityChange, load);
    window.addEventListener(followChangeEvent, load);
    window.addEventListener("storage", load);
    return () => {
      version++;
      stop();
      window.removeEventListener(activityChange, load);
      window.removeEventListener(followChangeEvent, load);
      window.removeEventListener("storage", load);
    };
  }, [keys, actor.id]);
  return posts.length ? (
    <section className="mt-post-detail" aria-label="Saved device posts">
      <DevicePosts posts={posts} />
    </section>
  ) : null;
}
