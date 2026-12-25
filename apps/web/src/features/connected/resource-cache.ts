// Fewer round trips for page data (M-111). Pure helpers behind useResource, kept free of
// React so tests can run them directly.

/**
 * Pages open before /api/auth/me answers. Reads made then already carry the session
 * cookie, so the server answered them for the same person auth/me then confirms. Without
 * this, every viewer-keyed read ran twice on each page load: once while the session was
 * loading and again when the viewer's scope arrived.
 *
 * `next(loading, scope)` returns the scope a resource should be keyed by. While the
 * session loads it remembers the scope in use; the first scope seen after loading maps
 * back to it, so nothing reloads. Any later change (sign-out, another account) is a new
 * key and loads afresh, exactly as before.
 */
export function createScopeCarry() {
  let loadingScope: string | null = null;
  let firstResolved: string | null = null;
  return {
    next(loading: boolean, scope: string): string {
      if (loading) { loadingScope = scope; return scope; }
      if (loadingScope === null) return scope;
      if (firstResolved === null) firstResolved = scope;
      return scope === firstResolved ? loadingScope : scope;
    },
  };
}

type Fetcher<T> = (signal: AbortSignal) => Promise<T>;
type Shared = { promise: Promise<unknown>; controller: AbortController; users: number };

/**
 * One request for identical GETs in flight at the same moment. Several parts of a page
 * can ask for the same thing (the Feed's shop rails each asked for /api/shop). Each caller
 * keeps its own abort: the request is cancelled only when every caller has left.
 */
export function createRequestSharing() {
  const inFlight = new Map<string, Shared>();
  return {
    get<T>(key: string, fetcher: Fetcher<T>, signal: AbortSignal): Promise<T> {
      let shared = inFlight.get(key);
      if (!shared) {
        const controller = new AbortController();
        const entry: Shared = { controller, users: 0, promise: Promise.resolve() };
        entry.promise = fetcher(controller.signal).finally(() => { if (inFlight.get(key) === entry) inFlight.delete(key); });
        // A caller that leaves does not see this rejection; the others still do.
        entry.promise.catch(() => {});
        inFlight.set(key, entry);
        shared = entry;
      }
      const entry = shared;
      entry.users += 1;
      return new Promise<T>((resolve, reject) => {
        let settled = false;
        const leave = () => {
          if (settled) return;
          settled = true;
          entry.users -= 1;
          if (entry.users <= 0) {
            if (inFlight.get(key) === entry) inFlight.delete(key);
            entry.controller.abort();
          }
          reject(new DOMException("The request was cancelled.", "AbortError"));
        };
        if (signal.aborted) { leave(); return; }
        signal.addEventListener("abort", leave, { once: true });
        entry.promise.then(value => {
          if (settled) return;
          settled = true;
          signal.removeEventListener("abort", leave);
          resolve(value as T);
        }, error => {
          if (settled) return;
          settled = true;
          signal.removeEventListener("abort", leave);
          reject(error);
        });
      });
    },
    size() { return inFlight.size; },
  };
}

/**
 * A failed refresh keeps what is on screen (M-076). Not when that came inside the page (M-175)
 * and the API now says plainly that it is not there or not for this visitor: a post removed
 * since then must not come back with the browser's Back.
 */
export function keepsAfterFailure(cameWithPage: boolean, status: number | undefined) {
  return !(cameWithPage && status !== undefined && [401, 403, 404, 410].includes(status));
}

/**
 * Whether an answer kept from before the session was known must be asked again under the viewer's
 * own scope: a failed one always, and one that came inside the page once the visitor turns out to
 * be a member, because it is a signed-out visitor's answer (M-175).
 */
export function mustAskAgain(status: string, state: { error: string; cameWithPage?: boolean }) {
  return status !== "loading" && Boolean(state.error || (state.cameWithPage && status === "authenticated"));
}

/**
 * Data a combined page answer already holds for a part of the page (M-111): the post page
 * gets the post, its comments, attachments and related posts in one request, then each part
 * finds its own data here instead of asking again. A primed answer is used once, only by the
 * same session generation, and only for a short while.
 */
export function createPrimer(ttlMs = 15000) {
  const primed = new Map<string, { data: unknown; at: number; epoch: number }>();
  return {
    prime(path: string, data: unknown, epoch: number, now = Date.now()) { primed.set(path, { data, at: now, epoch }); },
    take(path: string, epoch: number, now = Date.now()): { data: unknown } | null {
      const entry = primed.get(path);
      if (!entry) return null;
      primed.delete(path);
      return entry.epoch === epoch && now - entry.at <= ttlMs ? { data: entry.data } : null;
    },
    clear() { primed.clear(); },
  };
}
