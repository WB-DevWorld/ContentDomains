"use client";
import { useEffect, useRef } from "react";
import { viewable } from "./promotion-rules";

// Measurement for paid slots (M-058), shared by Explore results and the Feed column (M-107).

/** Measurement beacons are plain same-origin posts: the signed slot token is their authority. */
export function promotionEvent(kind: "impression" | "click", body: Record<string, unknown>) { beacon("/api/promotion-events/" + kind, body); }
/** Sponsor bands (M-132) use their own beacons: "view" and "click". */
export function adsEvent(kind: "view" | "click", body: Record<string, unknown>) { beacon("/api/ads/events/" + kind, body); }

function beacon(path: string, body: Record<string, unknown>) {
  try {
    void fetch(path, { method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) }).catch(() => undefined);
  } catch { /* measuring never blocks the page */ }
}

/**
 * Sends a slot's impression once it has been at least `percent` visible for `ms`
 * continuous milliseconds in a foreground tab. Returns the ref for the slot element.
 */
export function useViewabilityBeacon<T extends HTMLElement>(token: string, viewability: { percent: number; ms: number }, kind: "promotion" | "ads" = "promotion") {
  const ref = useRef<T>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | undefined, ratio = 0, sent = false;
    const prerendering = () => Boolean((document as Document & { prerendering?: boolean }).prerendering);
    const update = () => {
      clearTimeout(timer);
      if (sent || !viewable(ratio, viewability.percent, document.hidden, prerendering())) return;
      timer = setTimeout(() => {
        if (sent || !viewable(ratio, viewability.percent, document.hidden, prerendering())) return;
        sent = true;
        const body = { token, visible: document.visibilityState === "visible", prerendered: prerendering() };
        if (kind === "ads") adsEvent("view", body); else promotionEvent("impression", body);
      }, viewability.ms);
    };
    const threshold = Math.min(1, Math.max(0.01, viewability.percent / 100));
    const observer = new IntersectionObserver(([entry]) => { ratio = entry.isIntersecting ? entry.intersectionRatio : 0; update(); }, { threshold: [0, threshold] });
    observer.observe(node);
    document.addEventListener("visibilitychange", update);
    return () => { clearTimeout(timer); observer.disconnect(); document.removeEventListener("visibilitychange", update); };
  }, [token, viewability.percent, viewability.ms, kind]);
  return ref;
}
