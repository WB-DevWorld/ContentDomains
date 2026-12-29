/**
 * Whether this visitor has a Shop at all (M-218). The server decides, from Admin › Shop › Availability
 * and the country the visitor connects from, and says so with every API answer. Until it has said so
 * nothing of the Shop is shown, so somebody without it never sees it come and go. The last answer is
 * kept on the device, so the menu is right from the first moment of the next page.
 */
export type ShopShown = "on" | "off" | "unknown";
const KEY = "matlao:shop-shown";
const CHANGED = "matlao:shop-shown";
const known = (value: unknown): value is "on" | "off" => value === "on" || value === "off";
/** What this page heard last. It goes before the kept answer, which is old when the device could not store the new one. */
let heard: ShopShown = "unknown";

/** Runs before the page is drawn: the menu's place for the Shop follows the last answer. */
export const SHOP_SHOWN_SCRIPT = `try{var s=localStorage.getItem("${KEY}");if(s==="on"||s==="off")document.documentElement.setAttribute("data-shop",s)}catch(e){}`;

/** The header of an API answer. An answer a browser may have kept says nothing about now. */
export function noteShopShown(headers: { get(name: string): string | null }) {
  const value = headers.get("matlao-shop");
  if (typeof window === "undefined" || !known(value) || /max-age=[1-9]/.test(headers.get("cache-control") ?? "")) return;
  if (current() === value && document.documentElement.getAttribute("data-shop") === value) return;
  heard = value;
  try { localStorage.setItem(KEY, value); } catch {
    // Storage is full or off: `heard` goes first here, and the next page must not start from the old answer.
    try { localStorage.removeItem(KEY); } catch { /* nothing is kept at all */ }
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function current(): ShopShown {
  if (heard !== "unknown") return heard;
  try {
    const kept = localStorage.getItem(KEY);
    if (known(kept)) return kept;
  } catch { /* no storage */ }
  return heard;
}
export function subscribe(notify: () => void) {
  // One mark on the page for the style sheet, whoever listens.
  const changed = () => { document.documentElement.setAttribute("data-shop", current()); notify(); };
  changed();
  window.addEventListener(CHANGED, changed);
  // Another tab heard something newer.
  const elsewhere = (event: StorageEvent) => { if (event.key === KEY && known(event.newValue)) { heard = event.newValue; changed(); } };
  window.addEventListener("storage", elsewhere);
  return () => { window.removeEventListener(CHANGED, changed); window.removeEventListener("storage", elsewhere); };
}

/** The shop's own pages, not the staff's. */
export const isShopPath = (pathname: string) => /^\/shop(?:\/|$)/i.test(pathname);
