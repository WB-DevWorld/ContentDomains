// What the shop keeps on this device only (M-144): a visitor's bag before they sign in, and the
// products they looked at. Neither is sent anywhere until the visitor signs in, when the bag
// moves into their account. Storage can be missing or full: the shop then works without it.

export type GuestLine = { id: string; quantity: number };
export type SeenProduct = { id: string; title: string; image: string | null; price: number; variable: boolean };

const BAG_KEY = "matlao:guest-bag";
const SEEN_KEY = "matlao:shop-seen";
export const SHOP_LOCAL_EVENT = "matlao:shop-local";
export const GUEST_LINES = 30;
export const SEEN_LIMIT = 12;
const MAX_QUANTITY = 99;
const ID = /^[A-Za-z0-9_-]{1,200}$/;

function read(key: string): string { try { return localStorage.getItem(key) ?? ""; } catch { return ""; } }
function write(key: string, value: unknown[]) {
  try { if (value.length) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key); } catch { return false; }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(SHOP_LOCAL_EVENT));
  return true;
}
function list(raw: string): unknown[] { try { const value: unknown = JSON.parse(raw || "[]"); return Array.isArray(value) ? value : []; } catch { return []; } }

export function parseGuestBag(raw: string): GuestLine[] {
  const lines = new Map<string, GuestLine>();
  for (const item of list(raw)) {
    const line = item as Partial<GuestLine> | null;
    if (!line || typeof line.id !== "string" || !ID.test(line.id) || !Number.isSafeInteger(line.quantity) || line.quantity! < 1) continue;
    lines.set(line.id, { id: line.id, quantity: Math.min(MAX_QUANTITY, line.quantity!) });
  }
  return [...lines.values()].slice(0, GUEST_LINES);
}
export function parseSeen(raw: string): SeenProduct[] {
  return list(raw).filter((item): item is SeenProduct => {
    const seen = item as Partial<SeenProduct> | null;
    return Boolean(seen) && typeof seen!.id === "string" && ID.test(seen!.id) && typeof seen!.title === "string" && typeof seen!.price === "number" && Number.isFinite(seen!.price)
      && (seen!.image === null || typeof seen!.image === "string");
  }).slice(0, SEEN_LIMIT);
}

export const guestBagRaw = () => read(BAG_KEY);
export const seenRaw = () => read(SEEN_KEY);
export function subscribeShopLocal(refresh: () => void) {
  window.addEventListener(SHOP_LOCAL_EVENT, refresh); window.addEventListener("storage", refresh);
  return () => { window.removeEventListener(SHOP_LOCAL_EVENT, refresh); window.removeEventListener("storage", refresh); };
}

/** Sets a guest line's quantity (0 removes it). False when this device cannot keep a bag. */
export function setGuestQuantity(id: string, quantity: number): boolean {
  const lines = parseGuestBag(guestBagRaw());
  const at = lines.findIndex(line => line.id === id);
  const next = Math.max(0, Math.min(MAX_QUANTITY, Math.floor(quantity)));
  if (at >= 0) { if (next) lines[at] = { id, quantity: next }; else lines.splice(at, 1); }
  else if (next) { if (lines.length >= GUEST_LINES) return false; lines.push({ id, quantity: next }); }
  return write(BAG_KEY, lines);
}

/** Takes every guest line out of storage at once, so two tabs or a re-run never add the same items twice. */
export function takeGuestBag(): GuestLine[] {
  const lines = parseGuestBag(guestBagRaw());
  if (lines.length) write(BAG_KEY, []);
  return lines;
}

/**
 * Moves a visitor's bag into their account after sign-in. A line the shop refuses for good (no
 * longer sold, or fewer left) is reported; a line that failed for another reason, such as no
 * network, goes back on the device to try again.
 */
export async function moveGuestBag(server: { productId: string; quantity: number }[], put: (id: string, quantity: number) => Promise<void>, refused: (error: unknown) => boolean): Promise<{ moved: number; refused: number; kept: number }> {
  const lines = takeGuestBag();
  const result = { moved: 0, refused: 0, kept: 0 };
  for (const line of lines) {
    const already = server.find(item => item.productId === line.id)?.quantity ?? 0;
    try { await put(line.id, Math.min(MAX_QUANTITY, already + line.quantity)); result.moved += 1; }
    catch (error) {
      if (refused(error)) { result.refused += 1; continue; }
      const waiting = parseGuestBag(guestBagRaw()).find(item => item.id === line.id)?.quantity ?? 0;
      setGuestQuantity(line.id, waiting + line.quantity);
      result.kept += 1;
    }
  }
  return result;
}
export function movedMessage(result: { moved: number; refused: number; kept: number }): string {
  const items = (n: number) => n === 1 ? "1 item" : n + " items";
  const parts = [];
  if (result.moved) parts.push(`${items(result.moved)} you chose before signing in ${result.moved === 1 ? "is" : "are"} in your bag.`);
  if (result.refused) parts.push(`${items(result.refused)} couldn’t be added: no longer sold, or not enough left.`);
  if (result.kept) parts.push(`${items(result.kept)} couldn’t be added just now. Reload this page to try again.`);
  return parts.join(" ");
}

/** Remembers a product the visitor opened, newest first. */
export function rememberSeen(product: SeenProduct) {
  const seen = parseSeen(seenRaw()).filter(item => item.id !== product.id);
  write(SEEN_KEY, [{ id: product.id, title: product.title.slice(0, 200), image: product.image, price: product.price, variable: product.variable }, ...seen].slice(0, SEEN_LIMIT));
}
export function clearSeen() { write(SEEN_KEY, []); }
