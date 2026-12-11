"use client";
import { useEffect, useRef, useState } from "react";
import type { Page, Post } from "./contracts";
import { api, errorText } from "./api";
import { useResource } from "./resource";
import { sessionRequestEpoch } from "./session-recovery";
import { Problem } from "./Shell";

export function usePostPages<T extends Page<Post>>(path: string | null, scope: string) {
  const first = useResource<T>(path, scope);
  const key = scope + "|" + path;
  type Paging = { key: string; base: T | null; extra: Post[]; cursor: string | null | undefined; busy: boolean; error: string };
  const [paging, setPaging] = useState<Paging>({ key, base: null, extra: [], cursor: undefined, busy: false, error: "" });
  const current = useRef({ key, base: first.data });
  current.current = { key, base: first.data };
  const pending = useRef<AbortController | null>(null);
  const active = paging.key === key && paging.base === first.data
    ? paging : { key, base: first.data, extra: [], cursor: undefined, busy: false, error: "" };
  useEffect(() => () => {
    pending.current?.abort();
    pending.current = null;
  }, [key, first.data]);
  const nextCursor = active.cursor === undefined ? first.data?.nextCursor : active.cursor;
  const seen = new Set<string>();
  const items = [...(first.data?.items ?? []), ...active.extra].filter(post => !seen.has(post.id) && Boolean(seen.add(post.id)));
  async function more() {
    if (!path || !nextCursor || first.loading || pending.current) return;
    const request = new AbortController();
    const epoch = sessionRequestEpoch();
    const base = first.data;
    const previous = active;
    pending.current = request;
    const accepts = () => pending.current === request && !request.signal.aborted &&
      epoch === sessionRequestEpoch() && current.current.key === key && current.current.base === base;
    setPaging({ ...previous, key, base, busy: true, error: "" });
    try {
      const result = await api<T>(path + (path.includes("?") ? "&" : "?") + "cursor=" + encodeURIComponent(nextCursor), { signal: request.signal });
      if (!accepts()) return;
      setPaging({ key, base, extra: [...previous.extra, ...result.items], cursor: result.nextCursor ?? null, busy: false, error: "" });
    } catch (cause) {
      if (accepts()) setPaging({ ...previous, key, base, busy: false, error: errorText(cause) });
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }
  return { ...first, items, nextCursor, more, moreBusy: active.busy, moreError: active.error };
}

export function MorePosts({ nextCursor, more, busy, error, count, label = "Show more posts" }: { nextCursor?: string | null; more(): Promise<void>; busy: boolean; error: string; count: number; label?: string }) {
  return <>
    {error && <Problem message={error} retry={() => void more()} />}
    {nextCursor && <button className="sf-more-posts" type="button" disabled={busy} onClick={() => void more()}>{busy ? "Opening more posts…" : label}</button>}
    <p className="sf-sr" role="status" aria-live="polite">Showing {count} {count === 1 ? "post" : "posts"}.</p>
  </>;
}
