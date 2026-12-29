import { createHmac, timingSafeEqual } from 'node:crypto';
import { billingMode, type Fetcher } from './woocommerce.js';
import { billingProvider } from './paystack.js';

// Plan payments through CETECH's Medusa (M-150). Matlao still decides who is on which plan,
// what it costs and when it ends. For each invoice it asks Medusa, server to server, to take
// one exact amount; Medusa takes it on Paystack's page and keeps the order. Matlao then reads
// the payment back and starts the plan only when Medusa says the exact amount was paid.
// The contract is docs/handover/MATLAO-PLAN-PAYMENTS.md in WB-DevWorld/CETECH_Medusa (CM-032).

export type MedusaPlansConfig = { baseUrl: string; secret: string; mode: 'test' | 'live' };

/** Where Paystack sends the member back, and where Medusa sends its signed messages. */
export const MEDUSA_RETURN_PATH = '/api/billing/medusa/return';
export const MEDUSA_WEBHOOK_PATH = '/api/billing/medusa/webhook';
const MIN_SECRET = 32;
const LOCAL = ['localhost', '127.0.0.1'];

function baseUrlOf(raw: string, env: NodeJS.ProcessEnv): string | null {
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.username || url.password || url.search || url.hash) return null;
  // Plain http only to this machine, for local testing; the shared secret travels with every call.
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOCAL.includes(url.hostname) && env.NODE_ENV !== 'production')) return null;
  return url.origin + url.pathname.replace(/\/+$/, '');
}

/** How a wallet top-up is named in a request to Medusa: it buys no plan and has no period. */
export const WALLET_PAYMENT = { plan: 'Wallet', interval: 'once', kind: 'top_up' } as const;

/**
 * Whether new wallet top-ups go through Medusa. MATLAO_WALLET_TOPUPS names the kind of money allowed,
 * `test` or `live`, and must equal the billing mode: opening plans for real money never opens the
 * wallet too, which waits for its own legal check. Empty keeps the older routes.
 */
export function walletThroughMedusa(env: NodeJS.ProcessEnv = process.env): 'off' | 'open' | 'closed' {
  const allowed = env.MATLAO_WALLET_TOPUPS?.trim() ?? '';
  if (!allowed) return 'off';
  return medusaPlansConfig(env)?.mode === allowed ? 'open' : 'closed';
}

/** Why Medusa cannot take plan payments with these settings, or null when it can. */
export function medusaPlansProblem(env: NodeJS.ProcessEnv = process.env): string | null {
  const url = env.MATLAO_PLANS_MEDUSA_URL?.trim() ?? '';
  const secret = env.MATLAO_PLANS_SECRET?.trim() ?? '';
  const mode = billingMode(env);
  if (!url) return 'MATLAO_PLANS_MEDUSA_URL is not set.';
  if (!baseUrlOf(url, env)) return 'MATLAO_PLANS_MEDUSA_URL must be an https address.';
  if (!secret) return 'MATLAO_PLANS_SECRET is not set.';
  if (secret.length < MIN_SECRET) return `MATLAO_PLANS_SECRET must be at least ${MIN_SECRET} characters.`;
  if (mode !== 'test' && mode !== 'live') return `MATLAO_BILLING_MODE is ${mode}; Medusa is used only in test or live mode.`;
  return null;
}

/**
 * The connection, or null. Like Paystack's, it does not depend on MATLAO_BILLING_PROVIDER, so
 * payments already started are still confirmed after the provider is switched to another.
 */
export function medusaPlansConfig(env: NodeJS.ProcessEnv = process.env): MedusaPlansConfig | null {
  if (medusaPlansProblem(env)) return null;
  return { baseUrl: baseUrlOf(env.MATLAO_PLANS_MEDUSA_URL!.trim(), env)!, secret: env.MATLAO_PLANS_SECRET!.trim(), mode: billingMode(env) as 'test' | 'live' };
}

/** One startup log line when Medusa is chosen but cannot be used. Checkout then stays closed. */
export function medusaPlansStartupProblem(env: NodeJS.ProcessEnv = process.env): string | null {
  const mode = billingMode(env);
  if (billingProvider(env) !== 'medusa' || mode === 'off' || mode === 'simulate') return null;
  const problem = medusaPlansProblem(env);
  return problem ? `Plan payments through Medusa refused: ${problem}` : null;
}

/** base64(HMAC-SHA256(secret, timestamp + "." + raw body)), at most five minutes from now. */
export function verifyMedusaSignature(raw: Buffer, timestamp: string | undefined, signature: string | undefined, secret: string, nowMs = Date.now()): boolean {
  if (!timestamp || !signature || !/^\d{1,12}$/.test(timestamp) || Math.abs(nowMs / 1000 - Number(timestamp)) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(raw).digest();
  const given = Buffer.from(signature.trim(), 'base64');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export const PLAN_PAYMENT_STATUSES = ['awaiting_payment', 'confirming', 'paid', 'refused', 'partially_refunded', 'refunded', 'cancelled'] as const;
export type PlanPaymentStatus = (typeof PLAN_PAYMENT_STATUSES)[number];
/** Test or real money. Null when Medusa does not know, undefined when it is too old to say. */
export type PlanPaymentMode = 'test' | 'live' | null | undefined;
export type PlanPayment = {
  invoiceId: string; status: PlanPaymentStatus; amountMinor: number; currency: string; paymentUrl: string | null; reference: string | null;
  order: { id: string; displayId: number | null } | null; capturedMinor: number; refundedMinor: number; paymentMode: PlanPaymentMode;
};

/**
 * Whether a payment may start a plan here: only real money in live mode, and never real money in test
 * mode. A Medusa too old to say is accepted in test mode only, so a test payment can never pass as real.
 */
export function paymentModeFits(paymentMode: PlanPaymentMode, mode: 'test' | 'live'): boolean {
  return paymentMode === mode || (paymentMode === undefined && mode === 'test');
}

/** No usable answer: whether the payment exists is not known. Asking again is safe. */
export class MedusaPlansUnavailable extends Error {}
/** Medusa answered and said no. `status` is its HTTP status. */
export class MedusaPlansRefused extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function paymentFrom(value: unknown, invoiceId: string): PlanPayment {
  const row = ((value as { plan_payment?: unknown } | null)?.plan_payment ?? {}) as Record<string, unknown>;
  const order = (row.order ?? null) as { id?: unknown; display_id?: unknown } | null;
  // An answer that is not understood is treated as no answer, so nothing is ever guessed about money.
  const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
  if (row.invoice_id !== invoiceId || !PLAN_PAYMENT_STATUSES.includes(row.status as PlanPaymentStatus) || !whole(row.amount_minor) || !whole(row.captured_minor) || !whole(row.refunded_minor)
    || typeof row.currency !== 'string' || (order !== null && typeof order.id !== 'string')) throw new MedusaPlansUnavailable('Medusa sent an answer Matlao does not understand.');
  return {
    invoiceId, status: row.status as PlanPaymentStatus, amountMinor: row.amount_minor, currency: row.currency.toUpperCase(),
    paymentUrl: typeof row.payment_url === 'string' ? row.payment_url : null, reference: typeof row.reference === 'string' ? row.reference : null,
    order: order ? { id: (order.id as string).slice(0, 100), displayId: Number.isSafeInteger(order.display_id) ? order.display_id as number : null } : null,
    capturedMinor: row.captured_minor, refundedMinor: row.refunded_minor,
    paymentMode: row.payment_mode === undefined ? undefined : row.payment_mode === 'test' || row.payment_mode === 'live' ? row.payment_mode : null,
  };
}

export class MedusaPlansClient {
  constructor(private readonly config: MedusaPlansConfig, private readonly fetcher: Fetcher = fetch) {}

  get mode() { return this.config.mode; }

  private async call(path: string, invoiceId: string, body?: unknown): Promise<PlanPayment> {
    let response: Response;
    try {
      response = await this.fetcher(`${this.config.baseUrl}/matlao/plan-payments${path}`, {
        method: 'POST', headers: { Authorization: `Bearer ${this.config.secret}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(20_000),
      });
    } catch { throw new MedusaPlansUnavailable('Medusa did not answer.'); }
    if (response.status >= 500 || response.status === 429) throw new MedusaPlansUnavailable(`Medusa answered ${response.status}.`);
    let parsed: unknown = null;
    try { parsed = await response.json(); } catch { parsed = null; }
    if (!response.ok) {
      const message = (parsed as { message?: unknown } | null)?.message;
      throw new MedusaPlansRefused(typeof message === 'string' && message ? message.slice(0, 200) : `Medusa answered ${response.status}.`, response.status);
    }
    return paymentFrom(parsed, invoiceId);
  }

  /** Starts an invoice's payment, or gets back the one it already has. Never makes a second payment page. */
  start(input: { invoiceId: string; plan: string; interval: string; kind: string; amountMinor: number; currency: string; email: string; name: string | null }): Promise<PlanPayment> {
    const name = input.name?.trim().slice(0, 200);
    return this.call('', input.invoiceId, {
      invoice_id: input.invoiceId, plan: input.plan, interval: input.interval, kind: input.kind, amount_minor: input.amountMinor, currency: input.currency, email: input.email,
      ...(name ? { name } : {}),
    });
  }

  /** Has Medusa ask Paystack now and finish the order when it is paid. Null when Medusa has no such payment. */
  async check(invoiceId: string): Promise<PlanPayment | null> {
    try { return await this.call(`/${encodeURIComponent(invoiceId)}/check`, invoiceId); } catch (error) {
      if (error instanceof MedusaPlansRefused && error.status === 404) return null;
      // A wrong secret says nothing about the payment.
      if (error instanceof MedusaPlansRefused) throw new MedusaPlansUnavailable(error.message);
      throw error;
    }
  }
}
