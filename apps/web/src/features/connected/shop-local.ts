// What the shop keeps on this device only (M-144): a visitor's bag before they sign in, and the
// products they looked at. Neither is sent anywhere until the visitor signs in, when the bag
// moves into their account. Storage can be missing or full: the shop then works without it.

export type GuestLine = { id: string; quantity: number };
export type SeenProduct = { id: string; title: string; image: string | null; price: number; variable: boolean; currency: string };

const BAG_KEY = "matlao:guest-bag";
const SEEN_KEY = "matlao:shop-seen";
const COMPARE_KEY = "matlao:shop-compare";
export const SHOP_LOCAL_EVENT = "matlao:shop-local";
export const GUEST_LINES = 30;
export const SEEN_LIMIT = 12;
export const COMPARE_LIMIT = 4;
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
      && (seen!.image === null || typeof seen!.image === "string") && typeof seen!.currency === "string" && /^[A-Z]{3}$/.test(seen!.currency);
  }).slice(0, SEEN_LIMIT);
}

export const guestBagRaw = () => read(BAG_KEY);
export const seenRaw = () => read(SEEN_KEY);
/** The products chosen for comparing (M-146), oldest first. */
export const compareRaw = () => read(COMPARE_KEY);
export const parseCompare = (raw: string): string[] => [...new Set(list(raw).filter((id): id is string => typeof id === "string" && ID.test(id)))].slice(0, COMPARE_LIMIT);
/** Adds or removes one product. False when the list is full or this device cannot keep it. */
export function setCompared(id: string, on: boolean): boolean {
  beforeChange();
  const others = parseCompare(compareRaw()).filter(item => item !== id);
  if (on && others.length >= COMPARE_LIMIT) return false;
  return write(COMPARE_KEY, on ? [...others, id] : others);
}
export function subscribeShopLocal(refresh: () => void) {
  window.addEventListener(SHOP_LOCAL_EVENT, refresh); window.addEventListener("storage", refresh);
  return () => { window.removeEventListener(SHOP_LOCAL_EVENT, refresh); window.removeEventListener("storage", refresh); };
}

/** Called just before a list changes, so that a member's lists can be told from what the next person picks (EA-187). */
let beforeChange = () => {};
export function onShopChange(call: () => void) { beforeChange = call; }

/** Sets a guest line's quantity (0 removes it). False when this device cannot keep a bag. */
export function setGuestQuantity(id: string, quantity: number): boolean {
  beforeChange();
  const lines = parseGuestBag(guestBagRaw());
  const at = lines.findIndex(line => line.id === id);
  const next = Math.max(0, Math.min(MAX_QUANTITY, Math.floor(quantity)));
  if (at >= 0) { if (next) lines[at] = { id, quantity: next }; else lines.splice(at, 1); }
  else if (next) { if (lines.length >= GUEST_LINES) return false; lines.push({ id, quantity: next }); }
  return write(BAG_KEY, lines);
}

/** One tab at a time, where the browser can promise that, so two open tabs never move the same line twice. */
async function alone<T>(job: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  return locks ? await locks.request("matlao:guest-bag", job) : job();
}

/**
 * Moves a visitor's bag into their account after sign-in. Each line leaves the device only once the
 * shop has answered for it, so closing the page halfway loses nothing. A line the shop refuses for
 * good (no longer sold, or none left) is reported; one that failed for another reason, such as no
 * network, stays on the device to try again.
 */
export function moveGuestBag(server: { productId: string; quantity: number; stock?: number }[], put: (id: string, quantity: number) => Promise<void>, refused: (error: unknown) => boolean): Promise<{ moved: number; refused: number; kept: number }> {
  return alone(async () => {
    const result = { moved: 0, refused: 0, kept: 0 };
    for (const line of parseGuestBag(guestBagRaw())) {
      const there = server.find(item => item.productId === line.id);
      const most = Math.max(there?.quantity ?? 0, Math.min(MAX_QUANTITY, there?.stock ?? MAX_QUANTITY));
      try { await put(line.id, Math.min(most, (there?.quantity ?? 0) + line.quantity)); result.moved += 1; }
      catch (error) { if (!refused(error)) { result.kept += 1; continue; } result.refused += 1; }
      setGuestQuantity(line.id, 0);
    }
    return result;
  });
}
/** Signing out leaves nothing of one person's shopping for the next person on this device. */
export function clearShopLocal() { write(BAG_KEY, []); write(SEEN_KEY, []); write(COMPARE_KEY, []); }

type ShopThings = { bag: GuestLine[]; seen: SeenProduct[]; compare: string[] };
/** What a kept copy holds, checked again, since anything can stand in the browser's storage. */
function things(kept: unknown): ShopThings {
  const from = (kept && typeof kept === "object" ? kept : {}) as Partial<Record<keyof ShopThings, unknown>>;
  const raw = (value: unknown) => JSON.stringify(value ?? []);
  return { bag: parseGuestBag(raw(from.bag)), seen: parseSeen(raw(from.seen)), compare: parseCompare(raw(from.compare)) };
}
/** The lists as they are now. */
export const shopLocal = (): ShopThings => ({ bag: parseGuestBag(guestBagRaw()), seen: parseSeen(seenRaw()), compare: parseCompare(compareRaw()) });
/** Takes a member's lists off the shop pages (EA-187). What was picked on top of them stays: it is somebody else's. */
export function takeOffShopLocal(theirs: unknown) {
  const { bag, seen, compare } = things(theirs), now = shopLocal();
  write(BAG_KEY, now.bag.map(line => ({ ...line, quantity: line.quantity - (bag.find(item => item.id === line.id)?.quantity ?? 0) })).filter(line => line.quantity > 0));
  write(SEEN_KEY, now.seen.filter(item => !seen.some(other => other.id === item.id)));
  write(COMPARE_KEY, now.compare.filter(id => !compare.includes(id)));
}
/** Puts them back, together with what was chosen meanwhile without signing in. */
export function putBackShopLocal(kept: unknown) {
  const { bag, seen: before, compare: chosen } = things(kept);
  for (const line of parseGuestBag(guestBagRaw())) {
    const same = bag.find(item => item.id === line.id);
    if (same) same.quantity = Math.min(MAX_QUANTITY, same.quantity + line.quantity); else bag.push(line);
  }
  if (bag.length) write(BAG_KEY, bag.slice(0, GUEST_LINES));
  const now = parseSeen(seenRaw());
  const seen = [...now, ...before.filter(item => !now.some(other => other.id === item.id))];
  if (seen.length) write(SEEN_KEY, seen.slice(0, SEEN_LIMIT));
  const compare = [...new Set([...chosen, ...parseCompare(compareRaw())])];
  if (compare.length) write(COMPARE_KEY, compare.slice(0, COMPARE_LIMIT));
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
  beforeChange();
  const seen = parseSeen(seenRaw()).filter(item => item.id !== product.id);
  write(SEEN_KEY, [{ id: product.id, title: product.title.slice(0, 200), image: product.image, price: product.price, variable: product.variable, currency: product.currency }, ...seen].slice(0, SEEN_LIMIT));
}
export function clearSeen() { beforeChange(); write(SEEN_KEY, []); }
