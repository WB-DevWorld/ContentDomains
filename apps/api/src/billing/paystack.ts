import { createHmac, timingSafeEqual } from 'node:crypto';
import { billingMode, type Fetcher } from './woocommerce.js';

// Paystack hosted checkout for plan payments (M-119). The owner chose "Paystack live from
// day one" for the invite-only pilot. Matlao stays the only subscription scheduler: each
// invoice becomes one Paystack transaction, the member pays on Paystack's own page (card or
// Mobile Money), and the plan changes only after Matlao has verified the transaction with
// Paystack itself (GET /transaction/verify) and the amount and currency match the invoice.
// A browser return or an unverified webhook body proves nothing. The secret key never
// leaves the server; card auto-renew is not built (members renew each period themselves).

export type BillingProvider = 'woocommerce' | 'paystack' | 'medusa';
export type PaystackConfig = { secretKey: string; publicKey: string | null; mode: 'test' | 'live'; baseUrl: string };

export const PAYSTACK_API = 'https://api.paystack.co';
/** Paystack's checkout shows only these: card and Mobile Money (M-119, same as the shop, M-117). */
export const PAYSTACK_CHANNELS = ['card', 'mobile_money'] as const;

/** MATLAO_BILLING_PROVIDER: medusa (M-150), paystack, or woocommerce (the default). */
export function billingProvider(env: NodeJS.ProcessEnv = process.env): BillingProvider {
  const chosen = env.MATLAO_BILLING_PROVIDER?.trim().toLowerCase();
  return chosen === 'paystack' || chosen === 'medusa' ? chosen : 'woocommerce';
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

/**
 * A Paystack hosted checkout page: https on paystack.com or paystack.co (or a subdomain).
 * Used for every payment address Matlao sends a member to, whoever produced it (Matlao's own
 * initialize call, or Medusa's Paystack provider for the shop), so a misconfigured or
 * compromised upstream can never send members to another site to pay.
 */
export function isPaystackCheckoutUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  let url: URL;
  try { url = new URL(value); } catch { return false; }
  return url.protocol === 'https:' && !url.username && !url.password && !url.port && /(^|\.)paystack\.(com|co)$/.test(url.hostname);
}

/** A refund as Paystack lists it. status: pending, processing, needs-attention, processed or failed. */
export type PaystackRefund = { id: number; status: string; amount: number | null; currency: string | null; refundedAt: string | null; createdAt: string | null };

export type PaystackTransaction = {
  id: number; status: string; reference: string; amount: number; currency: string; domain?: string;
  channel?: string | null; gateway_response?: string | null; paid_at?: string | null; paidAt?: string | null;
  metadata?: unknown; subaccount?: unknown;
};

export class PaystackUnavailable extends Error {}
/** Paystack answered, but said no (bad payout details, a refund it will not do). */
export class PaystackRefused extends Error {}

/** A split payment: the seller's subaccount gets the rest after Matlao's flat charge. */
export type PaystackSplit = { subaccount: string; transactionChargeMinor: number; bearer: 'subaccount' | 'account' };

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
  async initialize(input: { reference: string; amountMinor: number; currency: string; email: string; callbackUrl: string; metadata: Record<string, string>; split?: PaystackSplit }) {
    if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) throw new PaystackUnavailable('Invalid amount.');
    const split = input.split;
    if (split && (!Number.isSafeInteger(split.transactionChargeMinor) || split.transactionChargeMinor < 0 || split.transactionChargeMinor > input.amountMinor)) throw new PaystackUnavailable('Invalid split.');
    const answer = await this.call<{ authorization_url?: unknown; access_code?: unknown; reference?: unknown }>('POST', '/transaction/initialize', {
      amount: String(input.amountMinor), currency: input.currency, email: input.email, reference: input.reference,
      callback_url: input.callbackUrl, channels: [...PAYSTACK_CHANNELS], metadata: JSON.stringify(input.metadata),
      // Split payment (M-133): the money goes to the seller's subaccount and Matlao's flat
      // transaction_charge to Matlao's main account, so Matlao never holds seller money.
      ...(split ? { subaccount: split.subaccount, transaction_charge: split.transactionChargeMinor, bearer: split.bearer } : {}),
    });
    const data = answer.data;
    if (!data || typeof data.authorization_url !== 'string' || data.reference !== input.reference) throw new PaystackUnavailable(`Paystack refused the transaction (${answer.status}).`);
    if (!isPaystackCheckoutUrl(data.authorization_url)) throw new PaystackUnavailable('Paystack sent an unexpected checkout address.');
    return { authorizationUrl: new URL(data.authorization_url).toString(), accessCode: typeof data.access_code === 'string' ? data.access_code : null };
  }

  /** GET /bank: Ghana banks (ghipss) or Mobile Money networks for seller payouts (M-133). */
  async banks(type: 'ghipss' | 'mobile_money'): Promise<{ code: string; name: string }[]> {
    const answer = await this.call<unknown[]>('GET', `/bank?country=ghana&currency=GHS&type=${type}&perPage=100`);
    if (!Array.isArray(answer.data)) throw new PaystackUnavailable(`Paystack could not list banks (${answer.status}).`);
    return answer.data.flatMap((row) => {
      const bank = row as { code?: unknown; name?: unknown; active?: unknown; is_deleted?: unknown };
      return typeof bank.code === 'string' && typeof bank.name === 'string' && bank.active !== false && bank.is_deleted !== true ? [{ code: bank.code, name: bank.name }] : [];
    });
  }

  /** POST /subaccount: a seller's payout account. percentage_charge 0, because each booking sets Matlao's flat charge. */
  async createSubaccount(input: { businessName: string; bankCode: string; accountNumber: string; description: string }): Promise<{ code: string; bankName: string | null }> {
    const answer = await this.call<{ subaccount_code?: unknown; settlement_bank?: unknown }>('POST', '/subaccount', {
      business_name: input.businessName, settlement_bank: input.bankCode, account_number: input.accountNumber, percentage_charge: 0, description: input.description,
    });
    if (answer.status >= 400 && answer.status < 500) throw new PaystackRefused('Paystack could not use these payout details. Check the bank or network and the account number.');
    const code = answer.data?.subaccount_code;
    if (typeof code !== 'string' || !/^[A-Za-z0-9_]{3,60}$/.test(code)) throw new PaystackUnavailable(`Paystack did not create the payout account (${answer.status}).`);
    return { code, bankName: typeof answer.data?.settlement_bank === 'string' ? answer.data.settlement_bank.slice(0, 100) : null };
  }

  /** POST /refund: a full refund of a transaction. Paystack queues it; the status says how far it got. */
  async refund(input: { reference: string; merchantNote: string; customerNote: string }): Promise<{ status: string; id: number | null }> {
    const answer = await this.call<{ status?: unknown; id?: unknown }>('POST', '/refund', { transaction: input.reference, merchant_note: input.merchantNote, customer_note: input.customerNote });
    if (answer.status >= 400 && answer.status < 500) throw new PaystackRefused(`Paystack refused the refund (${answer.status}).`);
    if (!answer.data) throw new PaystackUnavailable(`Paystack did not accept the refund (${answer.status}).`);
    return { status: typeof answer.data.status === 'string' ? answer.data.status.slice(0, 40) : 'pending', id: Number.isSafeInteger(answer.data.id) ? answer.data.id as number : null };
  }

  /**
   * GET /refund?transaction=:id: the refunds Paystack holds for one transaction, newest first.
   * Used to learn how a refund ended (webhook or worker) and, before asking again, whether an
   * earlier request whose answer was lost already reached Paystack.
   */
  async refunds(transactionId: number): Promise<PaystackRefund[]> {
    if (!Number.isSafeInteger(transactionId) || transactionId <= 0) return [];
    const answer = await this.call<unknown[]>('GET', `/refund?transaction=${transactionId}&perPage=50`);
    if (!Array.isArray(answer.data)) {
      if (answer.status === 400 || answer.status === 404) return [];
      throw new PaystackUnavailable(`Paystack could not list refunds (${answer.status}).`);
    }
    const text = (v: unknown) => (typeof v === 'string' ? v.slice(0, 40) : null);
    return answer.data.flatMap((value) => {
      const row = value as { id?: unknown; status?: unknown; amount?: unknown; currency?: unknown; transaction?: unknown; refunded_at?: unknown; created_at?: unknown; createdAt?: unknown };
      const txn = typeof row.transaction === 'object' && row.transaction ? (row.transaction as { id?: unknown }).id : row.transaction;
      if (!Number.isSafeInteger(row.id) || typeof row.status !== 'string' || (txn !== undefined && Number(txn) !== transactionId)) return [];
      return [{ id: row.id as number, status: row.status.slice(0, 40), amount: Number.isFinite(Number(row.amount)) ? Number(row.amount) : null, currency: text(row.currency),
        refundedAt: text(row.refunded_at), createdAt: text(row.created_at ?? row.createdAt) }];
    }).sort((a, b) => b.id - a.id);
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
