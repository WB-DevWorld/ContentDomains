/**
 * Keeps keyboard and screen reader users where they are (M-213). A button that switches itself off
 * while it works, or that its own press takes away, loses the focus: the browser then has nobody in
 * focus and the next Enter does nothing. One watcher for the whole app puts it back:
 *  - on the same button, once it can be used again;
 *  - on its new copy, when the page drew the button afresh;
 *  - otherwise, for somebody using a keyboard, on what now stands in its place, or on the control
 *    beside a button that stays off (the last photo, the last one in stock);
 *  - at the start of the content, when the press opened another page.
 * It acts only while nothing is in focus, so a page that moves the focus itself always wins.
 */
export const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
/** After this long the person has moved on, and a late move of the focus would only confuse. */
export const KEEP_FOR_MS = 15_000;
/** A button still switched off after this is not working any more: it has nothing left to do. */
export const STAYS_OFF_MS = 2_500;

type Lost = { element: HTMLElement; twin: string; page: string; /** Each ancestor, nearest first, and where in it the element stood. */ path: { parent: Element; index: number }[] };

const words = (element: Element) => (element.getAttribute("aria-label") ?? element.textContent ?? "").replace(/\s+/g, " ").trim();
/** What the same button drawn again still has in common with the old one. */
const twinKey = (element: Element) => element.tagName + "|" + element.className + "|" + words(element);
const usable = (element: HTMLElement) => element.isConnected && !element.matches(":disabled") && element.getClientRects().length > 0;

export function remember(element: HTMLElement): Lost {
  const path: Lost["path"] = [];
  for (let child: Element = element, parent = element.parentElement; parent && parent !== document.body; child = parent, parent = parent.parentElement) {
    path.push({ parent, index: Array.prototype.indexOf.call(parent.children, child) });
  }
  return { element, twin: twinKey(element), page: location.pathname, path };
}

/** The element to focus now, "wait" while the page is still working, or null when there is none. */
export function nextFocus(lost: Lost, keyboard: boolean, waited: number): HTMLElement | "wait" | null {
  const { element } = lost;
  if (usable(element)) return element;
  if (lost.page !== location.pathname) return keyboard ? document.getElementById("content") : null;
  // Switched off while it works, or folded away: it may come back.
  if (element.isConnected) {
    if (waited < STAYS_OFF_MS || !keyboard) return "wait";
    return [...element.parentElement!.querySelectorAll<HTMLElement>(FOCUSABLE)].find(usable) ?? "wait";
  }
  for (const place of lost.path) {
    if (!place.parent.isConnected) continue;
    if (place.parent.querySelector('.ct-loading, [aria-busy="true"]')) return "wait";
    // A notice or card outside the content has gone: go on from the content, not from the menu.
    if (place.parent.querySelector("#content")) return keyboard ? document.getElementById("content") : null;
    const all = [...place.parent.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(usable);
    const twins = all.filter(item => twinKey(item) === lost.twin);
    if (twins.length === 1) return twins[0]!;
    if (!keyboard) return null;
    const now = place.parent.children[place.index];
    const after = now && all.find(item => now === item || now.contains(item) || Boolean(now.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING));
    if (after || all.length) return after || all.at(-1)!;
  }
  return null;
}

export function startFocusKeeper(): () => void {
  let last: Lost | null = null;
  let lostAt = 0;
  let keyboard = true;
  let queued = 0;
  let recheck: ReturnType<typeof setTimeout> | undefined;
  const nobody = () => !document.activeElement || document.activeElement === document.body;
  const forget = () => { last = null; lostAt = 0; clearTimeout(recheck); };
  const settle = () => {
    queued = 0;
    if (!last) return;
    if (!nobody()) { lostAt = 0; clearTimeout(recheck); return; }
    if (!lostAt) { lostAt = Date.now(); recheck = setTimeout(settle, STAYS_OFF_MS + 100); }
    const waited = Date.now() - lostAt;
    if (waited > KEEP_FOR_MS) return forget();
    const target = nextFocus(last, keyboard, waited);
    if (target === "wait") return;
    if (!target) return forget();
    target.focus({ preventScroll: target === last.element || target.id === "content" });
  };
  // Two frames later, so that a page which moves the focus itself has done so. The browser drops the
  // focus of a button only when it draws the page, so at this moment it may still be in focus.
  const queue = () => { if (last && !queued && (lostAt || !usable(last.element) || nobody())) queued = requestAnimationFrame(() => { queued = requestAnimationFrame(settle); }); };
  const took = (event: FocusEvent) => {
    forget();
    const element = event.target;
    last = element instanceof HTMLElement && element.matches("button, summary, [role=button], a[href]") ? remember(element) : null;
  };
  // Leaving by hand is not a loss: a press elsewhere, Tab or an arrow says where the person wants to be.
  const pointer = (event: PointerEvent) => { keyboard = false; if (nobody() || !(event.target instanceof Element) || !last?.element.contains(event.target)) forget(); };
  const key = (event: KeyboardEvent) => { keyboard = true; if (nobody() && !["Enter", " ", "Shift", "Control", "Alt", "Meta"].includes(event.key)) forget(); };
  const watcher = new MutationObserver(queue);
  document.addEventListener("focusin", took);
  document.addEventListener("pointerdown", pointer, true);
  document.addEventListener("keydown", key, true);
  watcher.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "aria-busy", "hidden"] });
  return () => {
    forget(); cancelAnimationFrame(queued); watcher.disconnect();
    document.removeEventListener("focusin", took);
    document.removeEventListener("pointerdown", pointer, true);
    document.removeEventListener("keydown", key, true);
  };
}
