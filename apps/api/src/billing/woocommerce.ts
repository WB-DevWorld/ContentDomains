import { createHmac, timingSafeEqual } from 'node:crypto';

// Headless WooCommerce at headless.matlao.com (staging: staging-headless.matlao.com)
// collects plan payments (M-052). WooCommerce owns payment gateways, including the
// manual MoMo method; Matlao stays the only subscription scheduler and creates one
// WooCommerce order per invoice. The order is the payment truth: a browser return
// proves nothing, and every webhook is checked by reading the order back.

export type WooConfig = {
  baseUrl: string;
  consumerKey: string;
  consumerSecret: string;
  webhookSecret: string;
  /** Optional Cloudflare Access service token for the backend hostname. */
  accessClientId?: string;
  accessClientSecret?: string;
};
export type BillingMode = 'off' | 'simulate' | 'test' | 'live';

const PRODUCTION_HOSTS = new Set(['matlao.com', 'www.matlao.com']);

/** True when APP_ORIGIN is the public production site, where simulation is never allowed. */
export function isProductionOrigin(env: NodeJS.ProcessEnv = process.env): boolean {
  try { return PRODUCTION_HOSTS.has(new URL(env.APP_ORIGIN ?? '').hostname.toLowerCase()); } catch { return false; }
}

/**
 * Simulation is allowed only on an origin that is plainly not production: a host whose
 * first label starts with "staging" (staging.matlao.com, staging-x.example), localhost,
 * or a reserved test or local domain. Any other origin, or none, refuses it (M-056).
 */
export function isStagingOrigin(env: NodeJS.ProcessEnv = process.env): boolean {
  let host: string;
  try { host = new URL(env.APP_ORIGIN ?? '').hostname.toLowerCase(); } catch { return false; }
  if (PRODUCTION_HOSTS.has(host)) return false;
  if (host === 'localhost' || host === '127.0.0.1' || /\.(test|localhost|local)$/.test(host)) return true;
  return /^staging([.-]|$)/.test(host);
}

/**
 * off: no purchases. simulate: staging only, the v10 prototype's labelled simulated
 * payment, recorded on the server, never on the production origin (owner, M-056).
 * test/live: real WooCommerce orders (test or live gateway settings in WooCommerce).
 */
export function billingMode(env: NodeJS.ProcessEnv = process.env): BillingMode {
  const mode = env.MATLAO_BILLING_MODE?.trim();
  if (mode === 'simulate') return isStagingOrigin(env) ? 'simulate' : 'off';
  return mode === 'test' || mode === 'live' ? mode : 'off';
}

export function wooConfig(env: NodeJS.ProcessEnv = process.env): WooConfig | null {
  const baseUrl = env.WOOCOMMERCE_URL?.trim();
  const consumerKey = env.WOOCOMMERCE_CONSUMER_KEY?.trim();
  const consumerSecret = env.WOOCOMMERCE_CONSUMER_SECRET?.trim();
  const webhookSecret = env.WOOCOMMERCE_WEBHOOK_SECRET?.trim();
  if (!baseUrl || !consumerKey || !consumerSecret || !webhookSecret) return null;
  let url: URL;
  try { url = new URL(baseUrl); } catch { return null; }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) return null;
  return {
    baseUrl: url.origin, consumerKey, consumerSecret, webhookSecret,
    accessClientId: env.WOOCOMMERCE_ACCESS_CLIENT_ID?.trim() || undefined,
    accessClientSecret: env.WOOCOMMERCE_ACCESS_CLIENT_SECRET?.trim() || undefined,
  };
}

/** WooCommerce signs the raw body: base64(HMAC-SHA256(body, secret)). */
export function verifyWebhook(raw: Buffer, signature: string | undefined, secret: string): boolean {
  if (!signature) return false;
  const expected = createHmac('sha256', secret).update(raw).digest();
  let given: Buffer;
  try { given = Buffer.from(signature, 'base64'); } catch { return false; }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export type WooOrder = {
  id: number;
  status: string;
  currency: string;
  total: string;
  order_key?: string;
  payment_url?: string;
  payment_method?: string;
  payment_method_title?: string;
  transaction_id?: string;
  date_paid_gmt?: string | null;
  meta_data?: { key: string; value: unknown }[];
  /** Refunds made in WooCommerce; each total is negative, for example "-5.00". */
  refunds?: { id: number; total: string }[];
};

/** Statuses in which WooCommerce has taken the money. On-hold (manual MoMo awaiting a check) is not paid. */
export const PAID_STATUSES = new Set(['processing', 'completed']);
export const DEAD_STATUSES = new Set(['cancelled', 'failed', 'refunded', 'trash']);

export type Fetcher = typeof fetch;

export class WooClient {
  constructor(private readonly config: WooConfig, private readonly fetcher: Fetcher = fetch) {}

  private headers(): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: 'Basic ' + Buffer.from(`${this.config.consumerKey}:${this.config.consumerSecret}`).toString('base64'),
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (this.config.accessClientId && this.config.accessClientSecret) {
      headers['CF-Access-Client-Id'] = this.config.accessClientId;
      headers['CF-Access-Client-Secret'] = this.config.accessClientSecret;
    }
    return headers;
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await this.fetcher(`${this.config.baseUrl}/wp-json/wc/v3${path}`, {
      method, headers: this.headers(), body: body === undefined ? undefined : JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new WooUnavailable(`WooCommerce answered ${response.status}.`);
    return (await response.json()) as T;
  }

  createOrder(input: { invoiceId: string; accountId: string; environment: string; label: string; amount: number; currency: string; email: string | null; name: string }): Promise<WooOrder> {
    const [first, ...rest] = input.name.trim().split(/\s+/);
    return this.call<WooOrder>('POST', '/orders', {
      status: 'pending',
      set_paid: false,
      currency: input.currency,
      created_via: 'matlao',
      billing: { first_name: first ?? '', last_name: rest.join(' '), email: input.email ?? '' },
      fee_lines: [{ name: input.label, total: input.amount.toFixed(2), tax_status: 'none' }],
      meta_data: [
        { key: '_matlao_invoice', value: input.invoiceId },
        { key: '_matlao_account', value: input.accountId },
        { key: '_matlao_environment', value: input.environment },
      ],
    });
  }

  /** Published products, for the official shop (M-056). */
  listProducts(): Promise<WooProduct[]> {
    return this.call<WooProduct[]>('GET', '/products?status=publish&per_page=100&orderby=menu_order&order=asc');
  }

  /**
   * The variations of one variable product (M-077), 100 a page. Reads at most
   * VARIATION_PAGES pages so one product with thousands of variations cannot stall the
   * catalogue; a failed page throws, and the caller skips only that product.
   */
  async listVariations(productId: number): Promise<WooVariation[]> {
    if (!Number.isSafeInteger(productId) || productId <= 0) throw new WooUnavailable('Invalid product.');
    const all: WooVariation[] = [];
    for (let page = 1; page <= VARIATION_PAGES; page += 1) {
      const batch = await this.call<WooVariation[]>('GET', `/products/${productId}/variations?per_page=100${page > 1 ? `&page=${page}` : ''}`);
      if (!Array.isArray(batch)) throw new WooUnavailable('WooCommerce sent an unexpected variations answer.');
      all.push(...batch);
      if (batch.length < 100) break;
    }
    return all;
  }

  /**
   * A goods order. WooCommerce prices the lines itself, so totals come from WooCommerce.
   * A line for a variation (M-077) also carries variation_id; other lines are unchanged.
   */
  createGoodsOrder(input: { shopOrderId: string; accountId: string; environment: string; lines: { productId: number; quantity: number; variationId?: number }[]; email: string | null; name: string; note: string; dispatchHold?: boolean }): Promise<WooOrder> {
    const [first, ...rest] = input.name.trim().split(/\s+/);
    return this.call<WooOrder>('POST', '/orders', {
      status: 'pending', set_paid: false, created_via: 'matlao', customer_note: input.note,
      billing: { first_name: first ?? '', last_name: rest.join(' '), email: input.email ?? '' },
      line_items: input.lines.map((line) => (line.variationId ? { product_id: line.productId, variation_id: line.variationId, quantity: line.quantity } : { product_id: line.productId, quantity: line.quantity })),
      meta_data: [
        { key: '_matlao_shop_order', value: input.shopOrderId },
        { key: '_matlao_account', value: input.accountId },
        { key: '_matlao_environment', value: input.environment },
        // M-087: a delivery order must not ship until Matlao has read the delivery payment back.
        ...(input.dispatchHold ? [{ key: '_matlao_dispatch_hold', value: 'yes' }] : []),
      ],
    });
  }

  /** A delivery charge linked to a goods order: one fee line, its own payment. */
  createDeliveryOrder(input: { shopOrderId: string; goodsOrderId: number; amount: number; currency: string; environment: string; email: string | null; name: string }): Promise<WooOrder> {
    const [first, ...rest] = input.name.trim().split(/\s+/);
    return this.call<WooOrder>('POST', '/orders', {
      status: 'pending', set_paid: false, created_via: 'matlao', currency: input.currency,
      billing: { first_name: first ?? '', last_name: rest.join(' '), email: input.email ?? '' },
      fee_lines: [{ name: `Delivery for order ${input.goodsOrderId}`, total: input.amount.toFixed(2), tax_status: 'none' }],
      meta_data: [
        { key: '_matlao_shop_delivery', value: input.shopOrderId },
        { key: '_matlao_goods_order', value: String(input.goodsOrderId) },
        { key: '_matlao_environment', value: input.environment },
      ],
    });
  }

  /** A promotion campaign payment (M-058): one fee line, `_matlao_campaign` meta. */
  createCampaignOrder(input: { campaignId: string; accountId: string; environment: string; label: string; amount: string; currency: string; email: string | null; name: string }): Promise<WooOrder> {
    const [first, ...rest] = input.name.trim().split(/\s+/);
    return this.call<WooOrder>('POST', '/orders', {
      status: 'pending', set_paid: false, created_via: 'matlao', currency: input.currency,
      billing: { first_name: first ?? '', last_name: rest.join(' '), email: input.email ?? '' },
      fee_lines: [{ name: input.label, total: input.amount, tax_status: 'none' }],
      meta_data: [
        { key: '_matlao_campaign', value: input.campaignId },
        { key: '_matlao_account', value: input.accountId },
        { key: '_matlao_environment', value: input.environment },
      ],
    });
  }

  /** Several Promote campaigns paid together (M-108): one fee line, `_matlao_promotion_bundle` meta. */
  createBundleOrder(input: { bundleId: string; accountId: string; environment: string; label: string; amount: string; currency: string; email: string | null; name: string }): Promise<WooOrder> {
    const [first, ...rest] = input.name.trim().split(/\s+/);
    return this.call<WooOrder>('POST', '/orders', {
      status: 'pending', set_paid: false, created_via: 'matlao', currency: input.currency,
      billing: { first_name: first ?? '', last_name: rest.join(' '), email: input.email ?? '' },
      fee_lines: [{ name: input.label, total: input.amount, tax_status: 'none' }],
      meta_data: [
        { key: '_matlao_promotion_bundle', value: input.bundleId },
        { key: '_matlao_account', value: input.accountId },
        { key: '_matlao_environment', value: input.environment },
      ],
    });
  }

  /** A wallet top-up (M-100): one fee line, `_matlao_wallet_topup` meta. */
  createWalletOrder(input: { topUpId: string; accountId: string; environment: string; amount: string; currency: string; email: string | null; name: string }): Promise<WooOrder> {
    const [first, ...rest] = input.name.trim().split(/\s+/);
    return this.call<WooOrder>('POST', '/orders', {
      status: 'pending', set_paid: false, created_via: 'matlao', currency: input.currency,
      billing: { first_name: first ?? '', last_name: rest.join(' '), email: input.email ?? '' },
      fee_lines: [{ name: 'Matlao wallet top-up (credit for plans and promotions, not withdrawable)', total: input.amount, tax_status: 'none' }],
      meta_data: [
        { key: '_matlao_wallet_topup', value: input.topUpId },
        { key: '_matlao_account', value: input.accountId },
        { key: '_matlao_environment', value: input.environment },
      ],
    });
  }

  getOrder(id: number): Promise<WooOrder> { return this.call<WooOrder>('GET', `/orders/${id}`); }

  cancelOrder(id: number): Promise<WooOrder> { return this.call<WooOrder>('PUT', `/orders/${id}`, { status: 'cancelled' }); }

  /**
   * M-087: change an order's status or meta. Used only for the shop's dispatch hold
   * (on-hold while delivery is unpaid, processing once it is), never to mark money paid.
   */
  updateOrder(id: number, patch: { status?: 'on-hold' | 'processing'; meta_data?: { key: string; value: string }[] }): Promise<WooOrder> {
    if (!Number.isSafeInteger(id) || id <= 0) return Promise.reject(new WooUnavailable('Invalid order.'));
    return this.call<WooOrder>('PUT', `/orders/${id}`, patch);
  }

  /** M-087: a private order note for shop staff in WooCommerce admin (never sent to the customer). */
  async addOrderNote(id: number, note: string): Promise<void> {
    if (!Number.isSafeInteger(id) || id <= 0) throw new WooUnavailable('Invalid order.');
    await this.call<unknown>('POST', `/orders/${id}/notes`, { note: note.slice(0, 1000), customer_note: false });
  }

  /** The customer payment page. Older WooCommerce versions omit payment_url, so build it from the key. */
  paymentUrl(order: WooOrder): string | null {
    if (order.payment_url) {
      try { const url = new URL(order.payment_url); if (url.origin === this.config.baseUrl) return url.toString(); } catch { /* fall through */ }
    }
    if (!order.order_key) return null;
    return `${this.config.baseUrl}/checkout/order-pay/${order.id}/?pay_for_order=true&key=${encodeURIComponent(order.order_key)}`;
  }
}

export class WooUnavailable extends Error {}

/** At most this many pages of 100 variations are read for one product (M-077). */
export const VARIATION_PAGES = 3;

/** A variation of a variable product, as GET /products/:id/variations returns it. */
export type WooVariation = {
  id: number; status?: string; price?: string; purchasable?: boolean; stock_status?: string; stock_quantity?: number | null; manage_stock?: boolean | 'parent';
  sku?: string; image?: { src?: string; alt?: string } | null; attributes?: { id?: number; name?: string; option?: string }[];
};

export type WooProduct = {
  id: number; name: string; status: string; type: string; short_description?: string; description?: string;
  price: string; regular_price?: string; purchasable?: boolean; stock_status?: string; stock_quantity?: number | null; manage_stock?: boolean;
  images?: { src: string; alt?: string }[]; categories?: { id: number; name: string; slug: string }[]; tags?: { name: string; slug: string }[];
  shipping_class?: string;
};

export function metaValue(order: WooOrder, key: string): string | null {
  const found = order.meta_data?.find((entry) => entry.key === key);
  return typeof found?.value === 'string' ? found.value : null;
}
