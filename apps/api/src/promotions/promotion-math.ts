import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Promote's money rules and impression tokens (M-058). Pure functions, integer only.
//
// With base impression cost b, an impression's highest outcome costs:
//   impression only            1b
//   then a qualifying click     clickMultiplier b   (4b)
//   then a qualifying enquiry   enquiryMultiplier b (6b)
// An enquiry after a charged click adds only the difference (6b − 4b = 2b), never 4b + 6b.
// Spend = b(I + (c−1)C + (q−1)Q) = b(I + 3C + 5Q) with the default multipliers, where I
// counts every impression, C those whose highest outcome is a click and Q an enquiry.

/** Micro units per minor unit for two-decimal currencies: 1 pesewa = 10,000 micro-GHS. */
export const MICROS_PER_MINOR = 10_000;

export type Outcome = 'impression' | 'click' | 'enquiry';
export type Multipliers = { clickMultiplier: number; enquiryMultiplier: number };

export function outcomeMultiple(outcome: Outcome | null, m: Multipliers): number {
  if (outcome === null) return 0;
  return outcome === 'impression' ? 1 : outcome === 'click' ? m.clickMultiplier : m.enquiryMultiplier;
}

/**
 * The extra charge for moving an impression from its current highest outcome to `next`.
 * Null when `next` is not higher (a click after an enquiry, a second click): nothing is charged.
 */
export function upgradeCharge(current: Outcome | null, next: Outcome, baseMicros: number, m: Multipliers): number | null {
  const from = outcomeMultiple(current, m);
  const to = outcomeMultiple(next, m);
  if (to <= from) return null;
  return (to - from) * baseMicros;
}

/** Total spend for I impressions of which C ended at a click and Q at an enquiry. */
export function spendMicros(baseMicros: number, impressions: number, clicks: number, enquiries: number, m: Multipliers): number {
  if (clicks + enquiries > impressions) throw new Error('Each impression has at most one highest outcome.');
  return baseMicros * (impressions + (m.clickMultiplier - 1) * clicks + (m.enquiryMultiplier - 1) * enquiries);
}

/** The most one impression can end up costing: 6b with an enquiry beneficiary, 4b without. */
export function maxMultiple(hasBeneficiary: boolean, m: Multipliers): number {
  return hasBeneficiary ? m.enquiryMultiplier : m.clickMultiplier;
}

/** Conservative guarantee: every delivered impression could reach its highest outcome. */
export function guaranteedImpressions(budgetMinor: number, baseMicros: number, maxMult: number): number {
  return Math.floor((budgetMinor * MICROS_PER_MINOR) / (baseMicros * maxMult));
}

export type Balance = { budget: number; spent: number; reserved: number; available: number };
/**
 * Every impression still inside its attribution window reserves its highest possible cost,
 * less what it has already been charged, so delayed clicks and enquiries are always funded.
 */
export function balance(budgetMinor: number, spentMicros: number, openImpressions: number, openChargedMicros: number, baseMicros: number, maxMult: number): Balance {
  const budget = budgetMinor * MICROS_PER_MINOR;
  const reserved = Math.max(0, openImpressions * maxMult * baseMicros - openChargedMicros);
  return { budget, spent: spentMicros, reserved, available: budget - spentMicros - reserved };
}

/** Hard prepaid cap: an impression is admitted only when its maximum outcome is fully funded. */
export function canAdmit(b: Balance, baseMicros: number, maxMult: number): boolean {
  return b.available >= baseMicros * maxMult;
}

export type Settlement = { refundMinor: number; chargedMinor: number; reason: 'under_guarantee' | 'unspent' | 'fully_spent' };
/**
 * Below the guaranteed impressions the whole payment comes back. Otherwise the unspent
 * budget does; the charge rounds down to the minor unit, in the payer's favour.
 */
export function settle(budgetMinor: number, spentMicros: number, delivered: number, guaranteed: number): Settlement {
  if (delivered < guaranteed) return { refundMinor: budgetMinor, chargedMinor: 0, reason: 'under_guarantee' };
  const chargedMinor = Math.min(budgetMinor, Math.floor(spentMicros / MICROS_PER_MINOR));
  const refundMinor = budgetMinor - chargedMinor;
  return { refundMinor, chargedMinor, reason: refundMinor > 0 ? 'unspent' : 'fully_spent' };
}

/** "12.5", "12.50" or 12.5 → 1250 minor units. Null for anything else. */
export function parseMoneyMinor(value: unknown): number | null {
  const text = typeof value === 'number' ? (Number.isFinite(value) ? String(value) : '') : typeof value === 'string' ? value.trim() : '';
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

export function formatMinor(minor: number): string {
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, '0')}`;
}

// ---------- Served-slot tokens ----------
// v1.<campaign>.<serve>.<issuedSeconds>.<viewer>.<signature>. The signature is HMAC-SHA256
// with a server secret, so a beacon cannot be forged; the serve id is the impression's
// primary key, so it cannot be replayed; the viewer part binds it to the viewer it was
// served to, so it cannot be handed to someone else.

export type SlotToken = { campaignId: string; serveId: string; issuedAt: number; viewer: string };
const b64 = (value: Buffer) => value.toString('base64url');
const sign = (secret: string, body: string) => b64(createHmac('sha256', secret).update(body).digest());

/** A short, non-reversible tag for a viewer key, carried in the token. */
export function viewerTag(secret: string, viewerKey: string): string {
  return b64(createHmac('sha256', secret).update('viewer|' + viewerKey).digest()).slice(0, 22);
}

export function issueToken(secret: string, token: SlotToken): string {
  const body = ['v1', token.campaignId, token.serveId, String(Math.floor(token.issuedAt / 1000)), token.viewer].join('.');
  return body + '.' + sign(secret, body);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function readToken(secret: string, value: unknown): SlotToken | null {
  if (typeof value !== 'string' || value.length > 300) return null;
  const parts = value.split('.');
  if (parts.length !== 6 || parts[0] !== 'v1' || !UUID.test(parts[1]) || !UUID.test(parts[2]) || !/^\d{1,12}$/.test(parts[3]) || !/^[A-Za-z0-9_-]{22}$/.test(parts[4])) return null;
  const body = parts.slice(0, 5).join('.');
  const expected = Buffer.from(sign(secret, body));
  const given = Buffer.from(parts[5]);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return { campaignId: parts[1], serveId: parts[2], issuedAt: Number(parts[3]) * 1000, viewer: parts[4] };
}

let bootSecret: string | null = null;
/** PROMOTION_TOKEN_SECRET, or a secret generated once per process (tests, local runs). */
export function tokenSecret(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.PROMOTION_TOKEN_SECRET?.trim();
  if (configured && configured.length >= 32) return configured;
  bootSecret ??= randomBytes(32).toString('base64url');
  return bootSecret;
}
