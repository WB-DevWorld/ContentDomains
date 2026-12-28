"use client";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

/** True once the element is within a screen or so of being seen, and from then on. */
export function useNearView(ref: RefObject<HTMLElement | null>, waits = true) {
  const [near, setNear] = useState(!waits);
  useEffect(() => {
    if (near || !ref.current) return;
    if (typeof IntersectionObserver === "undefined") { setNear(true); return; }
    const watch = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setNear(true); }, { rootMargin: "600px 0px" });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [near, ref]);
  return near;
}

/** Leaves something far down a page unloaded until the person scrolls towards it. */
export function WhenNear({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const near = useNearView(ref);
  return near ? children : <div ref={ref} aria-hidden="true" />;
}
