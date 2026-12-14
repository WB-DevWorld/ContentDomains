"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from "react";
import Icon from "./Icon";
import "./scroll-row.css";

// A single row of tabs or links that scrolls sideways when it does not fit. On every
// screen it shows a soft fade and a round arrow button at each end that still has more
// to show, so mouse users on desktop can reach the hidden items. Wheel (Shift+wheel),
// trackpad, touch and keyboard scrolling keep working because the row is a plain
// overflow container. The active item ([aria-current="page"] or [aria-selected="true"])
// is scrolled into view when it changes.
//
// className styles the outer wrapper; viewportClassName and any other props go on the
// scrolling element, so role="tablist" and aria-label stay on the element that holds
// the items. Set --scroll-row-bg on the wrapper to the colour behind the row so the
// fade blends in.

type Props = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
  className?: string;
  viewportClassName?: string;
  /** What the arrows scroll through, for their tooltips, e.g. "admin pages". */
  itemsLabel?: string;
};

const ACTIVE = '[aria-current="page"], [aria-selected="true"]';
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function smooth(): ScrollBehavior {
  if (typeof window === "undefined" || !window.matchMedia) return "smooth";
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
}

export function ScrollRow({ children, className, viewportClassName, itemsLabel = "more", ...viewportProps }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const lastActive = useRef<Element | null>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const el = viewport.current;
    if (!el) return;
    // Allow a pixel of slack for fractional widths and zoom.
    const start = el.scrollLeft > 1;
    const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdges(prev => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);

  // Keep the active item visible, leaving room for the arrow and fade at each side.
  useIsoLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const active = el.querySelector<HTMLElement>(ACTIVE);
    if (active && active !== lastActive.current) {
      const firstRun = lastActive.current === null;
      lastActive.current = active;
      const room = 48;
      const left = active.offsetLeft - el.offsetLeft;
      const right = left + active.offsetWidth;
      let target: number | null = null;
      if (left < el.scrollLeft + room) target = left - room;
      else if (right > el.scrollLeft + el.clientWidth - room) target = right - el.clientWidth + room;
      if (target !== null) el.scrollTo({ left: Math.max(0, target), behavior: firstRun ? "auto" : smooth() });
    }
    measure();
  });

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    el.addEventListener("scroll", measure, { passive: true });
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    resize?.observe(el);
    Array.from(el.children).forEach(child => resize?.observe(child));
    window.addEventListener("resize", measure);
    // Web fonts can change item widths after the first paint.
    document.fonts?.ready.then(measure).catch(() => undefined);
    return () => {
      el.removeEventListener("scroll", measure);
      resize?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  const step = (direction: -1 | 1) => {
    const el = viewport.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(120, el.clientWidth * 0.75), behavior: smooth() });
  };

  return <div className={"scroll-row" + (className ? " " + className : "")} data-start={edges.start || undefined} data-end={edges.end || undefined}>
    <div {...viewportProps} ref={viewport} className={"scroll-row-viewport" + (viewportClassName ? " " + viewportClassName : "")}>
      {children}
    </div>
    {/* Mouse helpers only: keyboard users already reach every item with Tab or the arrow keys. */}
    <button type="button" className="scroll-row-arrow scroll-row-arrow-start" tabIndex={-1} aria-hidden="true" title={"Show earlier " + itemsLabel} onClick={() => step(-1)}>
      <span><Icon name="next" size={16} style={{ transform: "scaleX(-1)" }} /></span>
    </button>
    <button type="button" className="scroll-row-arrow scroll-row-arrow-end" tabIndex={-1} aria-hidden="true" title={"Show more " + itemsLabel} onClick={() => step(1)}>
      <span><Icon name="next" size={16} /></span>
    </button>
  </div>;
}
