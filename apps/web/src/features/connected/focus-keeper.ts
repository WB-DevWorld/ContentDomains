import { shown } from "./shown";

/**
 * Keeps keyboard and screen reader users where they are (M-213). A button that switches itself off
 * while it works, or that its own press takes away, loses the focus: the browser then has nobody in
 * focus and the next Enter does nothing. One watcher for the whole app puts it back:
 *  - on the same button, once it can be used again, but only a switch, a "Show more" button or one
 *    marked data-repeatable: one where pressing again by accident costs nothing and is easily undone;
 *  - on the message, when the press was answered with one ("The price has just changed");
 *  - on the new copy of such a button, drawn afresh in the same place;
 *  - otherwise, for somebody using a keyboard, on the part of the page that now stands in its place:
 *    the question that opened, the next row, or the group around a button that stays off;
 *  - at the start of the content, or at the part a link names, when the press opened another page.
 * Somebody using a mouse is left alone: for them Space scrolls the page.
 * It never chooses a different button or link for anybody: the next Enter could then delete, pay or
 * leave the page unasked. It acts only while nothing is in focus, so a page that moves the focus
 * itself always wins.
 */
const CONTROL = 'a[href], button, input, select, textarea, summary, [role="button"]';
/** What Enter presses. */
const PRESSED = 'button, summary, [role="button"], a[href]';
/** This long after the button has gone the person has moved on, and a late move would only confuse. */
const KEEP_FOR_MS = 15_000;
/** A button still off after this has probably nothing left to do. If it does come back, so does the focus. */
const STAYS_OFF_MS = 2_500;

type Lost = {
  element: HTMLElement;
  key: string;
  /** The messages already on the page, so that a new one can be told from them. */
  alerts: Map<Element, string>;
  page: { pathname: string; search: string; hash: string };
  /** Each ancestor, nearest first, what was in it, and where in it the element stood. */
  path: { parent: Element; children: Set<Element>; index: number }[];
};

const words = (element: Element) => (element.getAttribute("aria-label") ?? element.textContent ?? "").replace(/\s+/g, " ").trim();
const keyOf = (element: Element) => element.tagName + "|" + element.className + "|" + words(element);
const usable = (element: HTMLElement) => element.isConnected && !element.matches(":disabled") && shown(element);
/** Something to stop at: it can be seen and has words or controls in it. */
const readable = (element: Element | null | undefined): element is HTMLElement => element instanceof HTMLElement && shown(element) && Boolean(element.textContent?.trim() || element.querySelector(CONTROL));
const alertsNow = () => [...document.querySelectorAll<HTMLElement>('[role="alert"]')].filter(readable);
/**
 * Whether a second press is harmless. Every other button may mean something else by now, such as a new price beside
 * "Pay now", and nothing on the page tells the keeper so.
 */
const repeatable = (element: Element) => element.matches('[aria-pressed], [role="switch"], .sf-more-posts, .ma-page-more, [data-repeatable]');

function remember(element: HTMLElement): Lost {
  const path: Lost["path"] = [];
  for (let child: Element = element, parent = element.parentElement; parent && parent !== document.body; child = parent, parent = parent.parentElement) {
    const children = [...parent.children];
    path.push({ parent, children: new Set(children), index: children.indexOf(child) });
  }
  const { pathname, search, hash } = location;
  return { element, key: keyOf(element), alerts: new Map(alertsNow().map(item => [item, words(item)])), page: { pathname, search, hash }, path };
}

/** Whether the press opened another page. A button that changes only the query filters this page; a link leads on. */
function movedOn({ element, page }: Lost) {
  if (page.pathname !== location.pathname) return true;
  if (!(element instanceof HTMLAnchorElement)) return false;
  return page.search !== location.search || page.hash !== location.hash || (Boolean(location.hash) && element.href === location.href);
}

/**
 * The button drawn afresh exactly where the old one stood. When the part around it was drawn afresh too, nothing
 * shows whose button it is: a list may have put another person's "Approve" there.
 */
function newCopy({ key, path: [place] }: Lost): HTMLElement | null {
  const copy = place?.parent.isConnected ? place.parent.children[place.index] : null;
  return copy instanceof HTMLElement && !place!.children.has(copy) && keyOf(copy) === key && usable(copy) ? copy : null;
}

/** The element to focus now, "wait" while the page is still working, or null when there is none. */
function nextFocus(lost: Lost, keyboard: boolean, waited: number): HTMLElement | "wait" | null {
  const { element } = lost;
  const content = keyboard ? document.getElementById("content") : null;
  if (movedOn(lost)) {
    if (!keyboard || !location.hash) return content;
    let id = location.hash.slice(1);
    try { id = decodeURIComponent(id); } catch { /* not encoded: use it as it stands */ }
    return document.getElementById(id) ?? (waited < STAYS_OFF_MS ? "wait" : content);
  }
  const beside = () => lost.path.find(place => readable(place.parent))?.parent as HTMLElement | undefined;
  if (usable(element)) {
    if (repeatable(element)) return element;
    return keyboard ? alertsNow().find(item => lost.alerts.get(item) !== words(item)) ?? beside() ?? null : null;
  }
  // Switched off while it works, or folded away: it may come back.
  if (element.isConnected) return waited < STAYS_OFF_MS || !keyboard ? "wait" : beside() ?? "wait";
  for (const { parent, children, index } of lost.path) {
    if (!parent.isConnected) continue;
    if (parent.querySelector('.ct-loading, [aria-busy="true"]')) return "wait";
    // A notice or card outside the content has gone: go on from the content, not from the menu.
    if (parent.querySelector("#content")) return content;
    const copy = repeatable(element) ? newCopy(lost) : null;
    if (copy || !keyboard) return copy;
    const now = [...parent.children];
    const instead = now.find(item => !children.has(item) && readable(item)) ?? now[index] ?? now.at(-1);
    if (readable(instead) && !instead.matches(CONTROL)) return instead;
    if (readable(parent)) return parent as HTMLElement;
  }
  return null;
}

export function startFocusKeeper(): () => void {
  let last: Lost | null = null;
  let lostAt = 0;
  let goneAt = 0;
  let keyboard = true;
  let mouse = false;
  let queued = 0;
  let looks = 0;
  let recheck: ReturnType<typeof setTimeout> | undefined;
  /** What the keeper put in focus, and whether it could be focused only because the keeper made it so. */
  let placed: { element: HTMLElement; lent: boolean } | null = null;
  /** The placed element is a stop beside a button that is still off. */
  let beside = false;
  let placing = false;
  /** The button in focus was switched off and on again before the browser drew the page, so it was never dropped. */
  let blinked = false;
  const nobody = () => !document.activeElement || document.activeElement === document.body;
  const waitingBeside = () => beside && placed !== null && document.activeElement === placed.element;
  const forget = () => { last = null; lostAt = goneAt = 0; looks = 0; beside = false; blinked = false; clearTimeout(recheck); };
  const takeBack = () => {
    if (placed?.lent) { placed.element.removeAttribute("tabindex"); placed.element.removeAttribute("data-kept-place"); }
    placed = null;
  };
  const place = (target: HTMLElement, lost: Lost) => {
    // Already there: beside a button that was off and can be used again.
    if (target === document.activeElement) { forget(); last = remember(target); return; }
    takeBack();
    const moved = movedOn(lost);
    const stillOff = !moved && lost.element.isConnected && !usable(lost.element);
    const lent = target.tabIndex < 0 && !target.hasAttribute("tabindex");
    if (lent) { target.tabIndex = -1; target.setAttribute("data-kept-place", ""); }
    placed = { element: target, lent };
    // A new page scrolls itself, and a part already in sight must not jump.
    const top = target.getBoundingClientRect().top;
    placing = true;
    target.focus({ preventScroll: moved || stillOff || target === lost.element || (top >= 0 && top < innerHeight) });
    placing = false;
    if (stillOff) { beside = true; return; }
    forget();
    if (target.id !== "content") last = remember(target);
  };
  const settle = () => {
    queued = 0;
    if (!last) return;
    if (mouse) return forget();
    if (waitingBeside()) { if (last.element.isConnected && !usable(last.element)) return; }
    else if (!nobody()) {
      lostAt = goneAt = 0; clearTimeout(recheck);
      // An answer that quick still has to be read before the same button, now perhaps another price, is pressed again.
      if (blinked && document.activeElement === last.element && !gone(last)) {
        const target = nextFocus(last, keyboard, 0);
        if (target instanceof HTMLElement) place(target, last);
        else blinked = false;
        return;
      }
      // Switched off but not yet dropped by the browser: look again shortly. Some browsers never drop it.
      if (document.activeElement === last.element && gone(last) && looks < 20) { looks += 1; recheck = setTimeout(queue, 100); }
      return;
    }
    const now = Date.now();
    if (!lostAt) { lostAt = now; recheck = setTimeout(settle, STAYS_OFF_MS + 100); }
    if (!last.element.isConnected && !goneAt) goneAt = now;
    if (goneAt && now - goneAt > KEEP_FOR_MS) return forget();
    const target = nextFocus(last, keyboard, now - lostAt);
    if (target === "wait") return;
    if (!target) return forget();
    place(target, last);
  };
  // Two frames later, so that a page which moves the focus itself has done so. The browser drops the
  // focus of a button only when it draws the page, so at this moment it may still be in focus.
  const gone = ({ element }: Lost) => !element.isConnected || element.matches(":disabled") || element.closest("[hidden]") !== null;
  const queue = () => { if (last && !queued && (blinked || lostAt || nobody() || gone(last))) queued = requestAnimationFrame(() => { queued = requestAnimationFrame(settle); }); };
  const took = (event: FocusEvent) => {
    const element = event.target;
    // Coming back to this window is not a move.
    if (placing || element === placed?.element) return;
    forget(); takeBack();
    if (element instanceof HTMLElement && element.matches(PRESSED)) last = remember(element);
  };
  // Leaving by hand is not a loss: a press elsewhere, Tab or an arrow says where the person wants to be.
  const pointer = (event: PointerEvent) => {
    keyboard = false; mouse = event.pointerType === "mouse";
    if (nobody() || !(event.target instanceof Element) || !last?.element.matches(CONTROL) || !last.element.contains(event.target)) forget();
    else last = remember(last.element);
  };
  const key = (event: KeyboardEvent) => {
    keyboard = true; mouse = false;
    // What the button says and which messages stand there now, as the person presses it.
    // After a mouse click nothing is kept, so a key pressed on the button that was clicked starts afresh.
    if (!event.repeat && (event.key === "Enter" || event.key === " ") && document.activeElement instanceof HTMLElement && document.activeElement.matches(PRESSED)) {
      if (!placed || document.activeElement !== placed.element) last = remember(document.activeElement);
      else if (last?.element === document.activeElement) last = remember(last.element);
    }
    // A key still held down from the press before must not press what has just been put in focus.
    if (event.repeat && (event.key === "Enter" || event.key === " ") && placed && document.activeElement === placed.element) event.preventDefault();
    if ((nobody() || waitingBeside()) && !["Enter", " ", "Shift", "Control", "Alt", "Meta"].includes(event.key)) forget();
  };
  // Scrolling away is moving on too, and it says nothing about keyboard or mouse.
  const scrolled = () => { if (nobody() || waitingBeside()) forget(); };
  const watcher = new MutationObserver(changes => {
    if (last && changes.some(change => change.attributeName === "disabled" && change.target === last!.element)) blinked = true;
    queue();
  });
  document.addEventListener("focusin", took);
  document.addEventListener("pointerdown", pointer, true);
  document.addEventListener("keydown", key, true);
  document.addEventListener("wheel", scrolled, { capture: true, passive: true });
  watcher.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "aria-busy", "hidden"] });
  return () => {
    forget(); takeBack(); cancelAnimationFrame(queued); watcher.disconnect();
    document.removeEventListener("focusin", took);
    document.removeEventListener("pointerdown", pointer, true);
    document.removeEventListener("keydown", key, true);
    document.removeEventListener("wheel", scrolled, true);
  };
}
