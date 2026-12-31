"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorText } from "./api";
import { readAfterRemoval } from "./identity-gate";
import { useSession } from "./session";
import { sessionRequestEpoch } from "./session-recovery";
import { useFirstPart } from "./first-data";
import { createPrimer, createRequestSharing, createScopeCarry, keepsAfterFailure, mustAskAgain } from "./resource-cache";

const sharing = createRequestSharing();
const primer = createPrimer();

/**
 * Hand a part of the page data that a combined answer already holds (M-111). The part's
 * own useResource for exactly this path then uses it instead of asking the API again.
 */
export function primeResource(path: string, data: unknown) { primer.prime(path, data, sessionRequestEpoch()); }

/**
 * The scope to key a viewer-bound subtree by (`key={...}`), carried across the moment the
 * session is confirmed the same way useResource carries its reads (M-111). Keying a subtree
 * by the raw viewer scope remounted it, and so repeated all its reads, on every page load.
 */
export function useCarriedScope(scope: string) {
  const { status } = useSession();
  const carry = useRef<ReturnType<typeof createScopeCarry> | null>(null);
  carry.current ??= createScopeCarry();
  return carry.current.next(status === "loading", scope);
}

type ResourceOptions<T> = { onLoad?: (data: T) => void };

export function useResource<T>(path: string | null, scope = "public", options: ResourceOptions<T> = {}) {
  // A read made while the session was still loading stays valid once it is confirmed (M-111).
  const { status } = useSession();
  const carry = useRef<ReturnType<typeof createScopeCarry> | null>(null);
  carry.current ??= createScopeCarry();
  const carried = carry.current.next(status === "loading", scope) + "|" + path;
  const fresh = scope + "|" + path;
  const onLoad = useRef(options.onLoad);
  onLoad.current = options.onLoad;
  const [revision, setRevision] = useState(0);
  // M-175: a part sent inside the page is there from the first render, on the server too. It is a
  // visitor's answer, so it is asked again as soon as the visitor turns out to be a member.
  const sent = useFirstPart(status === "authenticated" ? null : path);
  const [state, setState] = useState<{ key: string; data: T | null; error: string; loading: boolean; cameWithPage?: boolean }>(() => sent
    ? { key: carried, data: sent.data as T, error: "", loading: false, cameWithPage: true }
    : { key: carried, data: null, error: "", loading: Boolean(path) });
  const unread = useRef(sent);
  // A read that failed while the session loaded (an ended sign-in, a release restart) is not
  // carried: once the session is known it is asked again under the viewer's own scope.
  const uncarried = useRef<string | null>(null);
  if (carried !== fresh && state.key === carried && mustAskAgain(status, state)) uncarried.current = carried;
  const key = uncarried.current === carried ? fresh : carried;
  const reload = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => path ? readAfterRemoval(reload) : undefined, [path, reload]);
  useEffect(() => {
    const controller = new AbortController();
    const first = unread.current;
    unread.current = null;
    if (!path) { setState({ key, data: null, error: "", loading: false }); return; }
    if (first?.fresh()) { onLoad.current?.(first.data as T); return; }
    if (revision === 0) {
      const primed = primer.take(path, sessionRequestEpoch());
      if (primed) { setState({ key, data: primed.data as T, error: "", loading: false }); return; }
    }
    setState(previous => ({ key, data: previous.key === key ? previous.data : null, error: "", loading: true, cameWithPage: previous.key === key && previous.cameWithPage }));
    // A reload always asks afresh; a first load shares an identical request already on its way.
    const load = revision === 0
      ? sharing.get<T>(key, signal => api<T>(path, { signal }), controller.signal)
      : api<T>(path, { signal: controller.signal });
    load.then(data => {
      if (controller.signal.aborted) return;
      onLoad.current?.(data);
      setState({ key, data, error: "", loading: false });
    }).catch(error => {
      // A failed background refresh keeps what is already on screen (M-076); only a first
      // load with nothing to show becomes an error.
      if (!controller.signal.aborted) setState(previous => previous.key === key && previous.data !== null
        && keepsAfterFailure(Boolean(previous.cameWithPage), error instanceof ApiError ? error.status : undefined)
        ? { ...previous, error: "", loading: false }
        : { key, data: null, error: errorText(error), loading: false });
    });
    return () => controller.abort();
  }, [path, key, revision]);
  return { ...(state.key === key ? state : { data: null, error: "", loading: Boolean(path) }), reload };
}
