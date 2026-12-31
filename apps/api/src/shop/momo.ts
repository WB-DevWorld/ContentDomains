import { BadRequestException } from '@nestjs/common';

// M-151: "Pay with MoMo on your phone" (Medusa CM-033). The member sends the money from their own
// phone to the shop's account, then gives the transaction ID and a screenshot. Medusa holds the
// goods, keeps the proof and lets staff confirm or refuse it; Matlao shows where that stands and
// passes the proof on without keeping or logging it.

export const MOMO_PROVIDER = 'pp_momo_momo';
export type MomoStatus = 'awaiting_payment' | 'submitted' | 'confirmed' | 'rejected' | 'expired';
/** Medusa's answer (storefront contract row 7a). */
export type MedusaMomo = {
  order_id: string; status: MomoStatus; amount: number; currency_code: string; expires_at: string; seconds_left: number; can_extend: boolean; extended: boolean;
  transaction_id: string | null; reason: string | null; account: { name: string; number: string; network: string } | null; check_hours: string | null; message: string;
  /** CETECH_Medusa PR 116: whether the shopper may still cancel, and who ended it (a paid order the shop cancels says so too). A shop without them cannot do it yet. */
  can_cancel?: boolean;
  cancelled_by?: 'shopper' | 'shop' | 'time' | null;
};
export type MomoView = {
  status: MomoStatus; amount: number; currency: string; expiresAt: string; secondsLeft: number; canExtend: boolean; extended: boolean;
  transactionId: string | null; reason: string | null; account: { name: string; number: string; network: string } | null; checkHours: string | null; message: string; canCancel: boolean; cancelledBy: 'shopper' | 'shop' | 'time' | null;
};

export function momoView(m: MedusaMomo): MomoView {
  return {
    status: m.status, amount: Number(m.amount), currency: String(m.currency_code ?? 'ghs').toUpperCase(), expiresAt: m.expires_at, secondsLeft: Math.max(0, Number(m.seconds_left) || 0),
    canExtend: m.can_extend === true, extended: m.extended === true, transactionId: m.transaction_id ?? null, reason: m.reason ?? null,
    account: m.account ? { name: m.account.name, number: m.account.number, network: m.account.network } : null, checkHours: m.check_hours ?? null, message: String(m.message ?? ''),
    canCancel: m.can_cancel === true && m.status === 'awaiting_payment' && m.cancelled_by === null, cancelledBy: m.cancelled_by ?? null,
  };
}

/** The page shrinks the picture first; Medusa takes at most 3 MB and reads the real type itself. */
const MAX_SCREENSHOT_CHARS = 1_900_000;
export type MomoProof = { transactionId: string; screenshot: string };

/** Both are required, as the owner asked. */
export function parseMomoProof(value: unknown): MomoProof {
  const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const transactionId = typeof body.transactionId === 'string' ? body.transactionId.replace(/\s+/g, '') : '';
  if (!/^[A-Za-z0-9.-]{6,40}$/.test(transactionId)) throw new BadRequestException('Enter the transaction ID from your MoMo message (letters and numbers, at least 6).');
  const screenshot = body.screenshot;
  if (typeof screenshot !== 'string' || !screenshot) throw new BadRequestException('Add a screenshot of the payment.');
  if (screenshot.length > MAX_SCREENSHOT_CHARS) throw new BadRequestException('The screenshot is too large. Please send a smaller picture.');
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(screenshot)) throw new BadRequestException('The screenshot must be a PNG, JPEG or WebP picture.');
  return { transactionId, screenshot };
}
