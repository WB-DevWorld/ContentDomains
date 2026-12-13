"use client";
import { useCallback, useEffect, useRef } from "react";

// Product impressions (M-078, building on M-074's commerce events). An official product
// card counts once it has been at least half visible for one second in a foreground tab,
// at most once per product per surface per page view. Impressions are gathered and sent
// together (up to 20 per request) to POST /api/commerce/events, fire and forget: a refusal,
// an older API or no network changes nothing on the page. FLAIROC links are never sent:
// they are measured by the outbound redirect (M-073). Impressions are tiny, so Data Saver
// does not switch them off.

export type ImpressionSurface = "shop" | "feed" | "explore" | "post";
export const IMPRESSION_RATIO = 0.5;
export const IMPRESSION_MS = 1000;
export const IMPRESSION_BATCH = 20;
export const IMPRESSION_FLUSH_MS = 2000;
/** Official Matlao products only: woo-<id>, a variation woo-<id>-<id>, or a staging sample. */
const OFFICIAL = /^(woo-[0-9]{1,18}(-[0-9]{1,18})?|sample-[a-z0-9-]{1,40})$/;
export const isOfficialProduct = (id: string) => OFFICIAL.test(id);

type Timers = { set: (fn: () => void, ms: number) => unknown; clear: (handle: unknown) => void };
type QueueOptions = { fetcher?: typeof fetch; page?: () => string; timers?: Timers };
type Event = { kind: "product_impression"; surface: ImpressionSurface; product: string };

/** The batching and once-per-page-view rule, without the browser's observers (testable). */
export class ImpressionQueue {
  private seen = new Set<string>();
  private page = "";
  private pending: Event[] = [];
  private timer: unknown = null;
  private readonly fetcher: () => typeof fetch;
  private readonly pageKey: () => string;
  private readonly timers: Timers;
  constructor(options: QueueOptions = {}) {
    this.fetcher = () => options.fetcher ?? fetch;
    this.pageKey = options.page ?? (() => typeof location === "undefined" ? "" : location.pathname + location.search);
    this.timers = options.timers ?? { set: (fn, ms) => setTimeout(fn, ms), clear: handle => clearTimeout(handle as ReturnType<typeof setTimeout>) };
  }

  /** Queues one impression; false when it was already counted on this page view or is not an official product. */
  add(product: string, surface: ImpressionSurface): boolean {
    if (!isOfficialProduct(product)) return false;
    const page = this.pageKey();
    if (page !== this.page) { this.page = page; this.seen.clear(); }
    const key = surface + " " + product;
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    this.pending.push({ kind: "product_impression", surface, product });
    if (this.pending.length >= IMPRESSION_BATCH) this.flush();
    else if (this.timer === null) this.timer = this.timers.set(() => this.flush(), IMPRESSION_FLUSH_MS);
    return true;
  }

  /** Sends what is waiting. Never throws. */
  flush() {
    if (this.timer !== null) { this.timers.clear(this.timer); this.timer = null; }
    while (this.pending.length) {
      const events = this.pending.splice(0, IMPRESSION_BATCH);
      try {
        void this.fetcher()("/api/commerce/events", {
          method: "POST", credentials: "same-origin", keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ events }),
        }).catch(() => undefined);
      } catch { /* measurement never breaks the page */ }
    }
  }
}

type Watched = { product: string; surface: ImpressionSurface; visible: boolean; timer: ReturnType<typeof setTimeout> | null };

/** One IntersectionObserver for every card on the page, and the visibility rule. */
class ImpressionWatcher {
  readonly queue = new ImpressionQueue();
  private observer: IntersectionObserver | null = null;
  private readonly watched = new Map<Element, Watched>();
  private listening = false;

  private foreground() { return typeof document === "undefined" || document.visibilityState === "visible"; }

  private arm(element: Element, entry: Watched) {
    if (entry.timer !== null || !entry.visible || !this.foreground()) return;
    entry.timer = setTimeout(() => {
      entry.timer = null;
      if (this.watched.get(element) === entry && entry.visible && this.foreground()) {
        this.queue.add(entry.product, entry.surface);
        this.unwatch(element);
      }
    }, IMPRESSION_MS);
  }
  private disarm(entry: Watched) { if (entry.timer !== null) { clearTimeout(entry.timer); entry.timer = null; } }

  private readonly onVisibility = () => {
    if (this.foreground()) { for (const [element, entry] of this.watched) this.arm(element, entry); return; }
    for (const entry of this.watched.values()) this.disarm(entry);
    this.queue.flush();
  };

  watch(element: Element, product: string, surface: ImpressionSurface): () => void {
    if (typeof IntersectionObserver === "undefined" || !isOfficialProduct(product)) return () => undefined;
    if (!this.observer) {
      this.observer = new IntersectionObserver(entries => {
        for (const change of entries) {
          const entry = this.watched.get(change.target);
          if (!entry) continue;
          entry.visible = change.isIntersecting && change.intersectionRatio >= IMPRESSION_RATIO;
          if (entry.visible) this.arm(change.target, entry); else this.disarm(entry);
        }
      }, { threshold: [0, IMPRESSION_RATIO, 1] });
    }
    if (!this.listening && typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this.onVisibility);
      addEventListener("pagehide", () => this.queue.flush());
      this.listening = true;
    }
    this.unwatch(element);
    this.watched.set(element, { product, surface, visible: false, timer: null });
    this.observer.observe(element);
    return () => this.unwatch(element);
  }

  unwatch(element: Element) {
    const entry = this.watched.get(element);
    if (!entry) return;
    this.disarm(entry);
    this.watched.delete(element);
    this.observer?.unobserve(element);
  }
}

let shared: ImpressionWatcher | null = null;
const watcher = () => (shared ??= new ImpressionWatcher());

/**
 * `const impression = useProductImpressions("feed")`, then `ref={impression(product.id)}` on
 * each official product card. The ref for a product stays the same between renders, so a
 * re-render never restarts the one-second clock.
 */
export function useProductImpressions(surface: ImpressionSurface) {
  const refs = useRef(new Map<string, (element: Element | null) => void>());
  const cleanups = useRef(new Map<string, () => void>());
  useEffect(() => () => { for (const stop of cleanups.current.values()) stop(); cleanups.current.clear(); }, []);
  return useCallback((product: string) => {
    const key = surface + " " + product;
    let ref = refs.current.get(key);
    if (!ref) {
      ref = (element: Element | null) => {
        cleanups.current.get(key)?.();
        cleanups.current.delete(key);
        if (element) cleanups.current.set(key, watcher().watch(element, product, surface));
      };
      refs.current.set(key, ref);
    }
    return ref;
  }, [surface]);
}
