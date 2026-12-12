"use client";

import { useSyncExternalStore } from "react";
import {
  buildComment,
  displayThread,
  parseLocalComment,
  sampleThread,
  type ThreadComment,
} from "./thread-model";

import {
  getActorId,
  getAccount,
  communityAccounts,
  requireActor,
} from "../account/actor";
import {
  getFollows,
  getFollowers,
  isBlocked,
  ownBlocks,
  toggleFollow,
  followChangeEvent,
} from "../account/follows";
import { hiddenObjectIds, activityChange } from "../activity/activity-store";
import { useActor } from "../account/useActor";

const prefix = "mane-atlas:social:v1:";
const empty: ReadonlyMap<string, string> = new Map();
let cache: ReadonlyMap<string, string> | undefined;
// Fallback writes are specific to a single reaction or comment. Independent tabs
// never replace each other's entire thread or the complete follow list.
const memory = new Map<string, string | null>();
const listeners = new Set<() => void>();

function refresh() {
  cache = undefined;
  for (const listener of listeners) listener();
}

function snapshot(): ReadonlyMap<string, string> {
  if (cache) return cache;
  const values = new Map<string, string>();
  try {
    const store = window.localStorage;
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (!key?.startsWith(prefix)) continue;
      const raw = store.getItem(key);
      if (raw !== null) values.set(key.slice(prefix.length), raw);
    }
  } catch {
    /* Private browsing and a full store still permit in-memory actions. */
  }
  for (const [key, value] of memory) {
    if (value === null) values.delete(key);
    else values.set(key, value);
  }
  cache = values;
  return values;
}

function changedInAnotherTab(event: StorageEvent) {
  if (
    event.key === null ||
    event.key.startsWith(prefix) ||
    event.key.startsWith("matlao:activity:v1:report/")
  )
    refresh();
}
function subscribe(listener: () => void) {
  if (!listeners.size) {
    cache = undefined;
    window.addEventListener("storage", changedInAnotherTab);
    window.addEventListener("pageshow", refresh);
    window.addEventListener(followChangeEvent, refresh);
    window.addEventListener(activityChange, refresh);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener("storage", changedInAnotherTab);
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener(followChangeEvent, refresh);
      window.removeEventListener(activityChange, refresh);
      cache = undefined;
    }
  };
}
function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(prefix + key);
    else window.localStorage.setItem(prefix + key, value);
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
  refresh();
}

function useRecords() {
  return useSyncExternalStore(subscribe, snapshot, () => empty);
}
function boolToggle(key: string) {
  cache = undefined;
  write(key, snapshot().has(key) ? null : "1");
}

type Graph = {
  ids: string[];
  incoming: string[];
  blocks: string[];
  blockedPeers: string[];
};
const blankGraph: Graph = {
  ids: [],
  incoming: [],
  blocks: [],
  blockedPeers: [],
};
const graphCache = new WeakMap<
  ReadonlyMap<string, string>,
  Map<string, Graph>
>();
export function useFollow() {
  const records = useRecords();
  const actor = useActor();
  let graph = blankGraph;
  if (records !== empty && actor.id !== "guest") {
    let byActor = graphCache.get(records);
    if (!byActor) {
      byActor = new Map();
      graphCache.set(records, byActor);
    }
    let value = byActor.get(actor.id);
    if (!value) {
      value = {
        ids: getFollows(actor.id),
        incoming: getFollowers(actor.id),
        blocks: ownBlocks(actor.id),
        blockedPeers: communityAccounts
          .filter((a) => isBlocked(actor.id, a.id))
          .map((a) => a.id),
      };
      byActor.set(actor.id, value);
    }
    graph = value;
  }
  return { ...graph, toggle: toggleFollow, temporary: false };
}

function readComments(
  slug: string,
  records: ReadonlyMap<string, string>,
  actorId = getActorId(),
) {
  const start = "comment/" + encodeURIComponent(slug) + "/";
  const local: ThreadComment[] = [];
  const moderated = new Set(hiddenObjectIds("comment"));
  function hidden(id: string, ownerId: string) {
    return moderated.has(slug + "/" + id) || isBlocked(actorId, ownerId);
  }
  for (const [key, value] of records) {
    if (!key.startsWith(start)) continue;
    const comment = parseLocalComment(key.slice(start.length), value);
    if (comment) {
      const owner = getAccount(comment.ownerId ?? "personal");
      const suppress = hidden(comment.id, owner.id);
      local.push({
        ...comment,
        author: owner.name,
        deleted: comment.deleted || suppress,
        body: suppress ? "" : comment.body,
      });
    }
  }
  const sample = sampleThread(slug).map((item) => {
    const owner = communityAccounts.find(
      (account) => account.name === item.author,
    );
    const suppress = hidden(item.id, owner?.id ?? "guest");
    return {
      ...item,
      ownerId: owner?.id,
      deleted: suppress,
      body: suppress ? "" : item.body,
    };
  });
  return { sample, local, start };
}
// Reuse the same per-account projection across the action bar, conversation
// preview and open dialog. A moderation event replaces the records snapshot.
function postProjection(
  slug: string,
  records: ReadonlyMap<string, string>,
  actorId: string,
) {
  const { sample, local } =
    records === empty
      ? { sample: sampleThread(slug), local: [] }
      : readComments(slug, records, actorId);
  const comments = [...sample, ...local];
  return {
    groups: displayThread(sample, local),
    comments,
    byId: new Map(comments.map((item) => [item.id, item])),
    commentCount: comments.filter((item) => !item.deleted).length,
    localLikes: [...records.keys()].filter(
      (k) =>
        k === "like/" + slug ||
        (k.startsWith("account/") && k.endsWith("/like/" + slug)),
    ).length,
  };
}
const threadCache = new WeakMap<
  ReadonlyMap<string, string>,
  Map<string, ReturnType<typeof postProjection>>
>();

export function usePostSocial(slug: string) {
  const records = useRecords();
  const actor = useActor();
  const reaction =
    (actor.id === "personal" ? "" : "account/" + actor.id + "/") +
    "like/" +
    slug;
  let posts = threadCache.get(records);
  if (!posts) {
    posts = new Map();
    threadCache.set(records, posts);
  }
  const key = JSON.stringify([actor.id, slug]);
  let thread = posts.get(key);
  if (!thread) {
    thread = postProjection(slug, records, actor.id);
    posts.set(key, thread);
  }
  return {
    ready: records !== empty,
    liked: records.has(reaction),
    toggleLike: () => {
      if (requireActor()) boolToggle(reaction);
    },
    ...thread,
    temporary: memory.size > 0,
    add: (body: string, parentId: string | null) => {
      cache = undefined;
      if (!requireActor()) return false;
      const latest = readComments(slug, snapshot());
      const random =
        globalThis.crypto?.randomUUID?.() ??
        Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
      const comment = buildComment(
        "local:" + random,
        body,
        parentId,
        [...latest.sample, ...latest.local],
        Date.now(),
      );
      if (!comment) return false;
      write(
        latest.start + comment.id,
        JSON.stringify({ ...comment, ownerId: getActorId() }),
      );
      return comment.id;
    },
    remove: (id: string) => {
      cache = undefined;
      if (!requireActor()) return false;
      const latest = readComments(slug, snapshot());
      const comment = latest.local.find((item) => item.id === id);
      if (!comment || (comment.ownerId ?? "personal") !== getActorId()) return;
      // Keep a body-free tombstone for an original comment. Replies from other
      // tabs can then retain their thread even if their writes arrive later.
      write(
        latest.start + comment.id,
        JSON.stringify({ ...comment, deleted: true, body: "" }),
      );
    },
  };
}
