// "Pay with MoMo on your phone" (M-151): the waiting page's small rules, apart from React.
export type MomoStatus = "awaiting_payment" | "submitted" | "confirmed" | "rejected" | "expired";
export type Momo = {
  status: MomoStatus; amount: number; currency: string; expiresAt: string; secondsLeft: number; canExtend: boolean; extended: boolean; transactionId: string | null; reason: string | null;
  account: { name: string; number: string; network: string } | null; checkHours: string | null; message: string;
  /** M-224: whether the shop still lets the member cancel, and who ended it. */
  canCancel?: boolean; cancelledBy?: "shopper" | "shop" | "time" | null;
};

/** "14:05". The clock counts from the seconds the shop says are left, never from the phone's own time. */
export function clock(seconds: number): string {
  const left = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
}
/**
 * How long until the page should ask the shop again: at five minutes left (the extra time opens) and
 * at zero (the order closes), otherwise every 30 seconds, and every 10 once the time is up. Asked
 * only while the order itself still waits, which can last a moment longer than its payment.
 */
export function nextAsk(status: MomoStatus | undefined, secondsLeft: number): number {
  if (status !== "awaiting_payment") return 30_000;
  if (secondsLeft <= 0) return 10_000;
  const mark = secondsLeft > 300 ? secondsLeft - 300 : secondsLeft;
  return Math.min(30_000, Math.ceil(mark + 1) * 1000);
}
/**
 * The sentence under the heading once the order has moved on without MoMo's own message. A note for
 * staff is never shown. momoExpiresAt is set only when the shop really placed the order.
 */
export function afterPayment(order: { stage: string; goodsPaidAt?: string | null; note?: string | null; momoExpiresAt?: string | null }): string {
  if (order.stage === "needs-review") return MOMO_REVIEW;
  if (order.stage === "cancelled" && !order.momoExpiresAt) return "This order could not be placed. Nothing was charged.";
  if (order.stage === "cancelled") return order.note || "This order is closed. If money left your wallet, contact us with the transaction ID.";
  if (order.stage === "refund-pending" || order.stage === "refunded") return "See your orders for the refund.";
  return order.goodsPaidAt ? "We have your payment. There’s nothing more to pay." : "This order is no longer waiting for a payment.";
}
export const MOMO_REVIEW = "The shop is checking this payment. Please don’t pay again. We’ll tell you what happens next.";
export const cleanTransactionId = (value: string) => value.replace(/\s+/g, "");
export const isTransactionId = (value: string) => /^[A-Za-z0-9.-]{6,40}$/.test(cleanTransactionId(value));

export type MomoDraft = { transactionId: string; screenshot: string; name: string };
export const EMPTY_DRAFT: MomoDraft = { transactionId: "", screenshot: "", name: "" };
const DRAFTS = "matlao:momo:";
const draftKey = (order: string) => DRAFTS + order;
/** Kept in this tab only, so signing in again finds the form as it was. Cleared once it is sent or the member signs out. */
export function readDraft(order: string): MomoDraft {
  try {
    const kept = JSON.parse(sessionStorage.getItem(draftKey(order)) ?? "null") as Partial<MomoDraft> | null;
    const text = (value: unknown) => typeof value === "string" ? value : "";
    return kept ? { transactionId: text(kept.transactionId), screenshot: text(kept.screenshot).startsWith("data:image/") ? kept.screenshot! : "", name: text(kept.name) } : EMPTY_DRAFT;
  } catch { return EMPTY_DRAFT; }
}
export function keepDraft(order: string, draft: MomoDraft) {
  try {
    if (!draft.transactionId && !draft.screenshot) sessionStorage.removeItem(draftKey(order));
    else sessionStorage.setItem(draftKey(order), JSON.stringify(draft));
  } catch { /* A full or blocked store only means the form is not kept. */ }
}

/** Signing out on purpose leaves nothing of a payment behind; a sign-in that ran out keeps the form. */
export function clearDrafts() {
  try { for (const key of Object.keys(sessionStorage)) if (key.startsWith(DRAFTS)) sessionStorage.removeItem(key); } catch { /* nothing to clear */ }
}

/** No answer for this long while the clock runs: three missed asks, so the page says so. */
export const QUIET_MS = 75_000;

/** Small enough for slow mobile data and for the shop's limit, still readable. */
const LONG_EDGE = 1600;
const MAX_CHARS = 1_500_000;
export const PICTURE_PROBLEM = "This picture couldn’t be opened. Choose a screenshot saved as PNG or JPEG.";
/** The chosen screenshot as a JPEG data address, reduced on the phone before it is sent. */
export async function readScreenshot(file: File): Promise<string> {
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { throw new Error(PICTURE_PROBLEM); }
  try {
    for (const [edge, quality] of [[LONG_EDGE, 0.85], [LONG_EDGE, 0.65], [1100, 0.6]]) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) break;
      // JPEG has no transparency: without this a see-through picture turns black.
      context.fillStyle = "white"; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL("image/jpeg", quality);
      if (data.startsWith("data:image/jpeg") && data.length <= MAX_CHARS) return data;
    }
  } finally { bitmap.close(); }
  throw new Error(PICTURE_PROBLEM);
}
