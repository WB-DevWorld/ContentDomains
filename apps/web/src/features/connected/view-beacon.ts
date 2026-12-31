"use client";
import { useEffect } from "react";

// Post and profile views (M-125). A view counts once the page has been in a foreground tab
// for one second, at most once per subject per page view. Views are gathered for a moment
// and sent together to POST /api/events, fire and forget: a refusal, an older API or no
// network changes nothing on the page. The server ignores the owner's own views and counts
// one view per person per subject in 30 minutes. Views are tiny, so Data Saver leaves them on.

export type ViewName = "post_viewed" | "profile_viewed" | "profile_shared" | "offer_opened";
export type ViewSurface = "post" | "feed" | "explore" | "profile" | "search" | "share" | "saved" | "shop";
export const VIEW_MS = 1000;
export const VIEW_BATCH = 20;
export const VIEW_FLUSH_MS = 2000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Timers = { set: (fn: () => void, ms: number) => unknown; clear: (handle: unknown) => void };
type Options = { fetcher?: typeof fetch; page?: () => string; timers?: Timers };
type View = { name: ViewName; subject: string; surface: ViewSurface };

/** Batching and the once-per-page-view rule, without timers of its own (testable). */
export class ViewQueue {
  private seen = new Set<string>();
  private page = "";
  private pending: View[] = [];
  private timer: unknown = null;
  private readonly fetcher: () => typeof fetch;
  private readonly pageKey: () => string;
  private readonly timers: Timers;
  constructor(options: Options = {}) {
    this.fetcher = () => options.fetcher ?? fetch;
    this.pageKey = options.page ?? (() => typeof location === "undefined" ? "" : location.pathname + location.search);
    this.timers = options.timers ?? { set: (fn, ms) => setTimeout(fn, ms), clear: handle => clearTimeout(handle as ReturnType<typeof setTimeout>) };
  }

  /** Queues one view; false when it was already counted on this page view or the id is not a uuid. */
  add(name: ViewName, subject: string, surface: ViewSurface): boolean {
    if (!UUID.test(subject)) return false;
    const page = this.pageKey();
    if (page !== this.page) { this.page = page; this.seen.clear(); }
    const key = name + " " + subject;
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    this.pending.push({ name, subject, surface });
    if (this.pending.length >= VIEW_BATCH) this.flush();
    else if (this.timer === null) this.timer = this.timers.set(() => this.flush(), VIEW_FLUSH_MS);
    return true;
  }

  /** Sends what is waiting. Never throws. */
  flush() {
    if (this.timer !== null) { this.timers.clear(this.timer); this.timer = null; }
    while (this.pending.length) {
      const events = this.pending.splice(0, VIEW_BATCH);
      try {
        void this.fetcher()("/api/events", {
          method: "POST", credentials: "same-origin", keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ events }),
        }).catch(() => undefined);
      } catch { /* measurement never breaks the page */ }
    }
  }
}

let shared: ViewQueue | null = null;
const queue = () => (shared ??= new ViewQueue());

/** A page that was shared, or whose link was copied (M-202). The maker's own share counts too. */
export function reportShare(accountId: string) { queue().add("profile_shared", accountId, "profile"); }

/** Somebody opened the product or service of a post, from its line in the feed, in a paid result of Explore or on the post page (M-220). */
export function reportOpened(postId: string) { queue().add("offer_opened", postId, location.pathname === "/" ? "feed" : /^\/(guest\/)?explore\/?$/.test(location.pathname) ? "explore" : "post"); }

/**
 * Counts one view of a post or profile after it has been on screen for a second in a
 * foreground tab. Pass null while the subject is loading or when it should not count
 * (the viewer's own post or profile).
 */
export function useView(name: ViewName, subject: string | null | undefined, surface: ViewSurface) {
  useEffect(() => {
    if (!subject || typeof document === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const start = () => {
      if (timer !== null || document.visibilityState !== "visible") return;
      timer = setTimeout(() => { queue().add(name, subject, surface); document.removeEventListener("visibilitychange", start); }, VIEW_MS);
    };
    const stop = () => { if (document.visibilityState !== "visible" && timer !== null) { clearTimeout(timer); timer = null; } };
    const changed = () => { stop(); start(); };
    start();
    document.addEventListener("visibilitychange", changed);
    const leave = () => queue().flush();
    window.addEventListener("pagehide", leave);
    return () => { if (timer !== null) clearTimeout(timer); document.removeEventListener("visibilitychange", changed); window.removeEventListener("pagehide", leave); };
  }, [name, subject, surface]);
}
