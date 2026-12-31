/**
 * Links to a part of a page, such as /account/#invite, must end at that part (found in staff testing, M-222).
 * The browser jumps once, when the page opens. By then the part may not be drawn yet, or lists above it still
 * load and push it away. So the page keeps the part in place until it stands still or the person does something.
 */

/** How long a part may take to appear or to stop moving. */
export const ARRIVE_WITHIN_MS = 10_000;
/** Standing still this long is arrived. */
export const SETTLED_MS = 2_000;
const LOOK_EVERY_MS = 100;

/** Parts that are left alone: the skip link, which the browser does well, and a post's tabs, which Post.tsx brings into view whole. */
const ELSEWHERE = ["content", "comments", "services", "original-service"];
/** The id a link leads to, or "" when it leads to no part of ours. */
export function partOf(hash: string): string {
  let id = hash.replace(/^#/, "");
  try { id = decodeURIComponent(id); } catch { /* not encoded: use it as it stands */ }
  return ELSEWHERE.includes(id) ? "" : id;
}

/** What to do at one look: wait for the part, move to it, stay, or stop. */
export function nextLook(at: { waited: number; still: number; /** The page has scrolled since the last move. */ scrolled?: boolean; top: number | null; before: number | null }): "wait" | "move" | "stay" | "stop" {
  if (at.waited >= ARRIVE_WITHIN_MS) return "stop";
  if (at.top === null) return "wait";
  if (at.before === null) return "move";
  // A page that grows above the part pushes it without scrolling; when the page has scrolled, a person did it, or their screen reader.
  if (Math.abs(at.top - at.before) > 2) return at.scrolled ? "stop" : "move";
  return at.still >= SETTLED_MS ? "stop" : "stay";
}

export function startHashArrival(): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  const stop = () => { clearInterval(timer); timer = undefined; };
  /** `path` is the page the link leads to; until it is open there is nothing to look for. */
  const arrive = (path: string, hash: string) => {
    stop();
    const id = partOf(hash);
    if (!id) return;
    const started = Date.now();
    let moved = started;
    let before: number | null = null;
    let scrolledTo = 0;
    const look = () => {
      const here = location.pathname.replace(/\/$/, "") === path.replace(/\/$/, "") && location.hash === hash;
      const part = here ? document.getElementById(id) : null;
      const now = Date.now();
      const top = part && part.getClientRects().length ? part.getBoundingClientRect().top : null;
      const next = nextLook({ waited: now - started, still: now - moved, scrolled: Math.abs(scrollY - scrolledTo) > 2, top, before });
      if (next === "stop") return stop();
      // The browser may scroll by itself to hold the part in place while the page grows above it.
      if (next === "stay") scrolledTo = scrollY;
      if (next !== "move" || !part) return;
      part.scrollIntoView({ block: "start", behavior: "instant" });
      before = part.getBoundingClientRect().top;
      scrolledTo = scrollY;
      moved = now;
    };
    timer = setInterval(look, LOOK_EVERY_MS);
  };
  const clicked = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href*='#']") : null;
    if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (link.target && link.target !== "_self")) return;
    if (link.origin === location.origin) arrive(link.pathname, link.hash);
  };
  // The person decides from here: the page never pulls them back.
  const events = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
  document.addEventListener("click", clicked, true);
  for (const name of events) document.addEventListener(name, stop, { capture: true, passive: true });
  // After Refresh or Back the browser returns to where the person was.
  const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (location.hash && (!entry || entry.type === "navigate")) arrive(location.pathname, location.hash);
  return () => {
    stop();
    document.removeEventListener("click", clicked, true);
    for (const name of events) document.removeEventListener(name, stop, true);
  };
}
