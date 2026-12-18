import { createHmac, timingSafeEqual } from 'node:crypto';
import { billingMode, type Fetcher } from './woocommerce.js';

// Paystack hosted checkout for plan payments (M-119). The owner chose "Paystack live from
// day one" for the invite-only pilot. Matlao stays the only subscription scheduler: each
// invoice becomes one Paystack transaction, the member pays on Paystack's own page (card or
// Mobile Money), and the plan changes only after Matlao has verified the transaction with
// Paystack itself (GET /transaction/verify) and the amount and currency match the invoice.
// A browser return or an unverified webhook body proves nothing. The secret key never
// leaves the server; card auto-renew is not built (members renew each period themselves).

export type BillingProvider = 'woocommerce' | 'paystack';
export type PaystackConfig = { secretKey: string; publicKey: string | null; mode: 'test' | 'live'; baseUrl: string };

export const PAYSTACK_API = 'https://api.paystack.co';
/** Paystack's checkout shows only these: card and Mobile Money (M-119, same as the shop, M-117). */
export const PAYSTACK_CHANNELS = ['card', 'mobile_money'] as const;

/** MATLAO_BILLING_PROVIDER: paystack, or woocommerce (the default, today's behaviour). */
export function billingProvider(env: NodeJS.ProcessEnv = process.env): BillingProvider {
  return env.MATLAO_BILLING_PROVIDER?.trim().toLowerCase() === 'paystack' ? 'paystack' : 'woocommerce';
}

/**
 * Why the Paystack keys cannot be used with this server's billing mode, or null when they
 * can. test needs sk_test_ (and pk_test_ if a public key is set), live needs sk_live_ (and
 * pk_live_). A live key on a test server, or a test key on a live one, is refused so a
 * pilot never charges real money by accident or takes "payments" that are not real.
 */
export function paystackKeyProblem(env: NodeJS.ProcessEnv = process.env): string | null {
  const secret = env.PAYSTACK_SECRET_KEY?.trim() ?? '';
  const pub = env.PAYSTACK_PUBLIC_KEY?.trim() ?? '';
  const mode = billingMode(env);
  if (!secret) return 'PAYSTACK_SECRET_KEY is not set.';
  if (!/^sk_(test|live)_[A-Za-z0-9]+$/.test(secret)) return 'PAYSTACK_SECRET_KEY is not a Paystack secret key (sk_test_… or sk_live_…).';
  if (pub && !/^pk_(test|live)_[A-Za-z0-9]+$/.test(pub)) return 'PAYSTACK_PUBLIC_KEY is not a Paystack public key (pk_test_… or pk_live_…).';
  if (mode !== 'test' && mode !== 'live') return `MATLAO_BILLING_MODE is ${mode}; Paystack is used only in test or live mode.`;
  const kind = secret.startsWith('sk_live_') ? 'live' : 'test';
  if (kind !== mode) return `MATLAO_BILLING_MODE is ${mode} but PAYSTACK_SECRET_KEY is a ${kind} key. Use sk_${mode}_ keys in ${mode} mode.`;
  if (pub && !pub.startsWith(`pk_${mode}_`)) return `PAYSTACK_PUBLIC_KEY is not a ${mode} key. Use pk_${mode}_ keys in ${mode} mode.`;
  return null;
}

/**
 * The Paystack connection, or null when its keys are missing or do not fit the mode. It
 * does not depend on MATLAO_BILLING_PROVIDER, so payments started with Paystack are still
 * verified (webhook, return, worker) after the provider is switched back to WooCommerce.
 * New checkouts use Paystack only when it is the provider.
 */
export function paystackConfig(env: NodeJS.ProcessEnv = process.env): PaystackConfig | null {
  if (paystackKeyProblem(env)) return null;
  const mode = billingMode(env) as 'test' | 'live';
  return { secretKey: env.PAYSTACK_SECRET_KEY!.trim(), publicKey: env.PAYSTACK_PUBLIC_KEY?.trim() || null, mode, baseUrl: PAYSTACK_API };
}

/**
 * Startup check for main.ts and the worker: one clear log line when Paystack is chosen but
 * its keys are missing or do not fit the mode. The provider then stays closed (checkout
 * says the payment service is not connected); nothing else in Matlao stops.
 */
export function paystackStartupProblem(env: NodeJS.ProcessEnv = process.env): string | null {
  if (billingProvider(env) !== 'paystack') return null;
  const mode = billingMode(env);
  if (mode === 'off') return null;
  if (mode === 'simulate') return env.PAYSTACK_SECRET_KEY?.trim() ? 'MATLAO_BILLING_MODE is simulate, so the Paystack keys are not used. Simulated payments never reach Paystack.' : null;
  const problem = paystackKeyProblem(env);
  return problem ? `Paystack plan payments refused: ${problem}` : null;
}

/** Paystack signs the raw body: hex(HMAC-SHA512(body, secret key)) in x-paystack-signature. */
export function verifyPaystackSignature(raw: Buffer, signature: string | undefined, secretKey: string): boolean {
  if (!signature || !/^[a-f0-9]{128}$/i.test(signature.trim())) return false;
  const expected = createHmac('sha512', secretKey).update(raw).digest();
  const given = Buffer.from(signature.trim(), 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Only `-`, `.`, `=` and letters or digits, as Paystack allows. */
export function isPaystackReference(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9.=-]{6,100}$/.test(value);
}

export type PaystackTransaction = {
  id: number; status: string; reference: string; amount: number; currency: string; domain?: string;
  channel?: string | null; gateway_response?: string | null; paid_at?: string | null; paidAt?: string | null;
  metadata?: unknown;
};

export class PaystackUnavailable extends Error {}

export class PaystackClient {
  constructor(private readonly config: PaystackConfig, private readonly fetcher: Fetcher = fetch) {}

  get mode() { return this.config.mode; }

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<{ status: number; data: T | null }> {
    let response: Response;
    try {
      response = await this.fetcher(`${this.config.baseUrl}${path}`, {
        method,
        headers: { Authorization: `Bearer ${this.config.secretKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(15000),
      });
    } catch { throw new PaystackUnavailable('Paystack did not answer.'); }
    if (response.status >= 500 || response.status === 429) throw new PaystackUnavailable(`Paystack answered ${response.status}.`);
    let parsed: { status?: unknown; data?: unknown } | null = null;
    try { parsed = (await response.json()) as { status?: unknown; data?: unknown }; } catch { parsed = null; }
    return { status: response.status, data: response.ok && parsed?.status === true ? (parsed.data as T) : null };
  }

  /** POST /transaction/initialize: amount in pesewas; returns Paystack's hosted checkout page. */
  async initialize(input: { reference: string; amountMinor: number; currency: string; email: string; callbackUrl: string; metadata: Record<string, string> }) {
    if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new PaystackUnavailable('Invalid amount.');
    const answer = await this.call<{ authorization_url?: unknown; access_code?: unknown; reference?: unknown }>('POST', '/transaction/initialize', {
      amount: String(input.amountMinor), currency: input.currency, email: input.email, reference: input.reference,
      callback_url: input.callbackUrl, channels: [...PAYSTACK_CHANNELS], metadata: JSON.stringify(input.metadata),
    });
    const data = answer.data;
    if (!data || typeof data.authorization_url !== 'string' || data.reference !== input.reference) throw new PaystackUnavailable(`Paystack refused the transaction (${answer.status}).`);
    let url: URL;
    try { url = new URL(data.authorization_url); } catch { throw new PaystackUnavailable('Paystack sent an unexpected checkout address.'); }
    if (url.protocol !== 'https:' || !/(^|\.)paystack\.(com|co)$/.test(url.hostname)) throw new PaystackUnavailable('Paystack sent an unexpected checkout address.');
    return { authorizationUrl: url.toString(), accessCode: typeof data.access_code === 'string' ? data.access_code : null };
  }

  /** GET /transaction/verify/:reference. Null when Paystack does not know the reference. */
  async verify(reference: string): Promise<PaystackTransaction | null> {
    if (!isPaystackReference(reference)) return null;
    const answer = await this.call<PaystackTransaction>('GET', `/transaction/verify/${encodeURIComponent(reference)}`);
    if (answer.status === 400 || answer.status === 404) return null;
    const data = answer.data;
    if (!data || typeof data.status !== 'string' || typeof data.reference !== 'string') throw new PaystackUnavailable(`Paystack could not verify (${answer.status}).`);
    return data;
  }
}
