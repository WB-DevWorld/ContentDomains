// The remembered visitor action behind pending-action.tsx (M-136 EA-043), kept apart so it can be tested.
export type PendingKind = "save" | "like" | "follow" | "product" | "restock";
export type PendingAction = { kind: PendingKind; id: string; label: string; path: string; at: number };

const KEY = "matlao:pending-action";
/** An older pending action is dropped: the person has moved on. As long as a started sign-in waits (M-188). */
export const PENDING_MS = 45 * 60 * 1000;
/** Shop products (M-145) have their store's own ids, not Matlao's. */
const PRODUCT_ID = /^[A-Za-z0-9_-]{1,200}$/;
export const aboutProduct = (kind: PendingKind) => kind === "product" || kind === "restock";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function rememberPending(action: Omit<PendingAction, "at" | "path">, path: string, now = Date.now()) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ ...action, label: action.label.slice(0, 120), path, at: now })); } catch { /* private mode: the sign-in still works */ }
}

/** The remembered action, if it is recent and well formed; anything else is cleared. */
export function readPending(now = Date.now()): PendingAction | null {
  let raw: string | null = null;
  try { raw = sessionStorage.getItem(KEY); } catch { return null; }
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PendingAction>;
    const ok = (value.kind === "save" || value.kind === "like" || value.kind === "follow" || value.kind === "product" || value.kind === "restock")
      && typeof value.id === "string" && (aboutProduct(value.kind) ? PRODUCT_ID : UUID).test(value.id)
      && typeof value.label === "string" && typeof value.path === "string" && value.path.startsWith("/") && !value.path.startsWith("//")
      && typeof value.at === "number" && now - value.at >= 0 && now - value.at < PENDING_MS;
    if (ok) return value as PendingAction;
  } catch { /* fall through */ }
  clearPending();
  return null;
}

/** The link key of the post the person was on, when they opened it with its link (M-037). */
export function pendingLinkKey(action: Pick<PendingAction, "id" | "path">) {
  const url = new URL(action.path, "https://matlao.invalid");
  return url.pathname === "/post/" && url.searchParams.get("id") === action.id ? url.searchParams.get("key") ?? undefined : undefined;
}

export function clearPending() { try { sessionStorage.removeItem(KEY); } catch { /* nothing to clear */ } }

