/**
 * Keeps keyboard and screen reader users where they are (M-213). A button that switches itself off
 * while it works, or that its own press takes away, loses the focus: the browser then has nobody in
 * focus and the next Enter does nothing. One watcher for the whole app puts it back:
 *  - on the same button, once it can be used again;
 *  - on its new copy, when the page drew the button afresh in the same place;
 *  - otherwise, for somebody using a keyboard, on the part of the page that now stands in its place:
 *    the question that opened, the next row, or the group around a button that stays off;
 *  - at the start of the content, or at the part a link names, when the press opened another page.
 * It never chooses a different button or link for anybody: the next Enter could then delete, pay or
 * leave the page unasked. It acts only while nothing is in focus, so a page that moves the focus
 * itself always wins.
 */
const CONTROL = 'a[href], button, input, select, textarea, summary, [role="button"]';
/** This long after the button has gone the person has moved on, and a late move would only confuse. */
const KEEP_FOR_MS = 15_000;
/** A button still off after this has probably nothing left to do. If it does come back, so does the focus. */
const STAYS_OFF_MS = 2_500;

type Lost = {
  element: HTMLElement;
  /** Buttons that looked the same already: none of them is its new copy. */
  others: Set<Element>;
  key: string;
  page: { pathname: string; search: string; hash: string };
  /** Each ancestor, nearest first, what was in it, and where in it the element stood. */
  path: { parent: Element; children: Set<Element>; index: number; tags: string }[];
};

const words = (element: Element) => (element.getAttribute("aria-label") ?? element.textContent ?? "").replace(/\s+/g, " ").trim();
const keyOf = (element: Element) => element.tagName + "|" + element.className + "|" + words(element);
const copiesOf = (key: string, tag: string, within: ParentNode) => [...within.querySelectorAll<HTMLElement>(tag)].filter(item => keyOf(item) === key);
const usable = (element: HTMLElement) => element.isConnected && !element.matches(":disabled") && element.getClientRects().length > 0;
/** Something to stop at: it can be seen and has words or controls in it. */
const readable = (element: Element | null | undefined): element is HTMLElement => element instanceof HTMLElement && element.getClientRects().length > 0 && Boolean(element.textContent?.trim() || element.querySelector(CONTROL));
/** The tags from an ancestor down to the element. A confirmation puts its button deeper than the one that asked. */
function tagsBetween(parent: Element, element: Element) {
  const tags = [];
  for (let step: Element | null = element; step && step !== parent; step = step.parentElement) tags.push(step.tagName);
  return tags.join(" ");
}

function remember(element: HTMLElement): Lost {
  const path: Lost["path"] = [];
  for (let child: Element = element, parent = element.parentElement; parent && parent !== document.body; child = parent, parent = parent.parentElement) {
    const children = [...parent.children];
    path.push({ parent, children: new Set(children), index: children.indexOf(child), tags: tagsBetween(parent, element) });
  }
  const key = keyOf(element);
  const { pathname, search, hash } = location;
  return { element, others: new Set(copiesOf(key, element.tagName, document)), key, page: { pathname, search, hash }, path };
}

/** Whether the press opened another page. A button that changes only the query filters this page; a link leads on. */
function movedOn({ element, page }: Lost) {
  if (page.pathname !== location.pathname) return true;
  if (!(element instanceof HTMLAnchorElement)) return false;
  return page.search !== location.search || page.hash !== location.hash || (Boolean(location.hash) && element.href === location.href);
}

/** The button drawn afresh where the old one stood. */
function newCopy(lost: Lost): HTMLElement | null {
  const place = lost.path.find(({ parent }) => parent.isConnected);
  if (!place) return null;
  const copies = copiesOf(lost.key, lost.element.tagName, place.parent).filter(item => !lost.others.has(item) && usable(item) && tagsBetween(place.parent, item) === place.tags);
  return copies.length === 1 ? copies[0]! : null;
}

/** The element to focus now, "wait" while the page is still working, or null when there is none. */
function nextFocus(lost: Lost, asked: Lost | null, keyboard: boolean, waited: number): HTMLElement | "wait" | null {
  const { element } = lost;
  const content = keyboard ? document.getElementById("content") : null;
  if (movedOn(lost)) {
    if (!keyboard || !location.hash) return content;
    let id = location.hash.slice(1);
    try { id = decodeURIComponent(id); } catch { /* not encoded: use it as it stands */ }
    return document.getElementById(id) ?? (waited < STAYS_OFF_MS ? "wait" : content);
  }
  if (usable(element)) return element;
  // Switched off while it works, or folded away: it may come back.
  if (element.isConnected) return waited < STAYS_OFF_MS || !keyboard ? "wait" : lost.path.find(place => readable(place.parent))?.parent as HTMLElement ?? "wait";
  for (const { parent, children, index } of lost.path) {
    if (!parent.isConnected) continue;
    if (parent.querySelector('.ct-loading, [aria-busy="true"]')) return "wait";
    // A notice or card outside the content has gone: go on from the content, not from the menu.
    if (parent.querySelector("#content")) return content;
    const copy = newCopy(lost);
    if (copy || !keyboard) return copy;
    // "Keep it": the question has closed, and the button that asked it is back.
    const back = asked && asked.page.pathname === location.pathname && !asked.element.isConnected ? newCopy(asked) : null;
    if (back) return back;
    const now = [...parent.children];
    const instead = now.find(item => !children.has(item) && readable(item)) ?? now[index] ?? now.at(-1);
    if (readable(instead) && !instead.matches(CONTROL)) return instead;
    if (readable(parent)) return parent as HTMLElement;
  }
  return null;
}

export function startFocusKeeper(): () => void {
  let last: Lost | null = null;
  /** The button that went away when its press opened something in its place. */
  let asked: Lost | null = null;
  let lostAt = 0;
  let goneAt = 0;
  let keyboard = true;
  let queued = 0;
  let recheck: ReturnType<typeof setTimeout> | undefined;
  /** What the keeper put in focus, and whether it could be focused only because the keeper made it so. */
  let placed: { element: HTMLElement; lent: boolean } | null = null;
  /** The placed element is a stop beside a button that is still off. */
  let beside = false;
  let placing = false;
  const nobody = () => !document.activeElement || document.activeElement === document.body;
  const waitingBeside = () => beside && placed !== null && document.activeElement === placed.element;
  const forget = () => { last = null; lostAt = goneAt = 0; beside = false; clearTimeout(recheck); };
  const takeBack = () => {
    if (placed?.lent) { placed.element.removeAttribute("tabindex"); placed.element.removeAttribute("data-kept-place"); }
    placed = null;
  };
  const place = (target: HTMLElement, lost: Lost) => {
    takeBack();
    const moved = movedOn(lost);
    const stillOff = !moved && target !== lost.element && lost.element.isConnected;
    const lent = target.tabIndex < 0 && !target.hasAttribute("tabindex");
    if (lent) { target.tabIndex = -1; target.setAttribute("data-kept-place", ""); }
    placed = { element: target, lent };
    // A new page scrolls itself, and a part already in sight must not jump.
    const top = target.getBoundingClientRect().top;
    placing = true;
    target.focus({ preventScroll: moved || target === lost.element || (top >= 0 && top < innerHeight) });
    placing = false;
    if (stillOff) { beside = true; return; }
    asked = lent && !moved ? lost : null;
    forget();
    if (target.id !== "content") last = remember(target);
  };
  const settle = () => {
    queued = 0;
    if (!last) return;
    if (waitingBeside()) { if (last.element.isConnected && !usable(last.element)) return; }
    else if (!nobody()) { lostAt = goneAt = 0; clearTimeout(recheck); return; }
    const now = Date.now();
    if (!lostAt) { lostAt = now; recheck = setTimeout(settle, STAYS_OFF_MS + 100); }
    if (!last.element.isConnected && !goneAt) goneAt = now;
    if (goneAt && now - goneAt > KEEP_FOR_MS) return forget();
    const target = nextFocus(last, asked, keyboard, now - lostAt);
    if (target === "wait") return;
    if (!target) return forget();
    place(target, last);
  };
  // Two frames later, so that a page which moves the focus itself has done so. The browser drops the
  // focus of a button only when it draws the page, so at this moment it may still be in focus.
  const gone = ({ element }: Lost) => !element.isConnected || element.matches(":disabled") || element.closest("[hidden]") !== null;
  const queue = () => { if (last && !queued && (lostAt || nobody() || gone(last))) queued = requestAnimationFrame(() => { queued = requestAnimationFrame(settle); }); };
  const took = (event: FocusEvent) => {
    const element = event.target;
    // Coming back to this window is not a move.
    if (placing || element === placed?.element) return;
    forget(); takeBack();
    if (element instanceof HTMLElement && element.matches("button, summary, [role=button], a[href]")) last = remember(element);
  };
  // Leaving by hand is not a loss: a press elsewhere, Tab or an arrow says where the person wants to be.
  const pointer = (event: PointerEvent) => { keyboard = false; if (nobody() || !(event.target instanceof Element) || !last?.element.matches(CONTROL) || !last.element.contains(event.target)) forget(); };
  const key = (event: KeyboardEvent) => {
    keyboard = true;
    // A key still held down from the press before must not press what has just been put in focus.
    if (event.repeat && (event.key === "Enter" || event.key === " ") && placed && document.activeElement === placed.element) event.preventDefault();
    if ((nobody() || waitingBeside()) && !["Enter", " ", "Shift", "Control", "Alt", "Meta"].includes(event.key)) forget();
  };
  const watcher = new MutationObserver(queue);
  document.addEventListener("focusin", took);
  document.addEventListener("pointerdown", pointer, true);
  document.addEventListener("keydown", key, true);
  watcher.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "aria-busy", "hidden"] });
  return () => {
    forget(); takeBack(); cancelAnimationFrame(queued); watcher.disconnect();
    document.removeEventListener("focusin", took);
    document.removeEventListener("pointerdown", pointer, true);
    document.removeEventListener("keydown", key, true);
  };
}
