import type { ExternalProduct, ShopSettings } from '../shop/shop-settings.js';
import { flairocUrl, httpsUrl } from '../shop/shop-settings.js';

// FLAIROC as a commercial channel (M-073). FLAIROC is an external shop: Matlao lists some
// of its products, never shows a price or currency, never puts them in the bag, and is not
// the merchant of record. Members leave through GET /api/out/flairoc/:id, which counts the
// click and redirects to the exact stored address.
//
// Where the list comes from is a pluggable source. "manual" is the admin-entered list in
// commercial_settings 'shop' (Admin > Shop). "feed" reads a JSON feed at FLAIROC_FEED_URL
// (https on flairoc.com only); it is off unless that variable is set. No FLAIROC API or
// feed is known today, so the feed shape below is Matlao's own proposal.

/** What Matlao keeps about a FLAIROC product. There is deliberately no price or currency. */
export type FlairocProduct = { id: string; category: string; title: string; url: string; image?: string; active?: boolean; updatedAt?: string };

export interface FlairocSource {
  readonly kind: 'manual' | 'feed';
  /** Every known product, active or not. */
  products(settings: ShopSettings): Promise<FlairocProduct[]>;
}

/** Copies only the allowed fields, so a price, currency or anything else never travels on. */
export function project(product: ExternalProduct | FlairocProduct): FlairocProduct {
  const out: FlairocProduct = { id: product.id, category: product.category, title: product.title, url: product.url };
  if (product.image) out.image = product.image;
  if (product.active !== undefined) out.active = product.active;
  if (product.updatedAt) out.updatedAt = product.updatedAt;
  return out;
}

export class ManualFlairocSource implements FlairocSource {
  readonly kind = 'manual' as const;
  async products(settings: ShopSettings) { return settings.externalProducts.map(project); }
}

export type FeedFetcher = (url: string, init: RequestInit) => Promise<Response>;
export type FeedOptions = { fetcher?: FeedFetcher; now?: () => number; timeoutMs?: number; maxBytes?: number; refreshMs?: number; retryMs?: number };

/** FLAIROC_FEED_URL when it is an https address on flairoc.com; null when unset or not allowed. */
export function feedUrl(env: NodeJS.ProcessEnv): string | null {
  const raw = env.FLAIROC_FEED_URL?.trim();
  if (!raw) return null;
  return flairocUrl(raw);
}

const text = (value: unknown, max: number) => (typeof value === 'string' && value.trim() && value.trim().length <= max && !/<\/?[a-z!][^>]*>/iu.test(value) ? value.trim() : null);

/**
 * Reads one feed item. Only id, category, title, url, image, active and updatedAt are
 * read; price, currency and every other field are dropped here, at ingest.
 */
export function feedItem(value: unknown): FlairocProduct | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const id = typeof row.id === 'number' && Number.isSafeInteger(row.id) && row.id >= 0 ? String(row.id) : typeof row.id === 'string' ? row.id.trim().toLowerCase() : '';
  if (!/^[a-z0-9-]{1,60}$/.test(id)) return null;
  const category = text(row.category, 60);
  const title = text(row.title, 200);
  const url = flairocUrl(row.url);
  if (!category || !title || !url) return null;
  const product: FlairocProduct = { id, category, title, url };
  const image = row.image === undefined || row.image === null || row.image === '' ? undefined : httpsUrl(row.image);
  if (image === null) return null;
  if (image) product.image = image;
  if (row.active !== undefined) {
    if (typeof row.active !== 'boolean') return null;
    product.active = row.active;
  }
  if (row.updatedAt !== undefined && row.updatedAt !== null) {
    if (typeof row.updatedAt !== 'string' || !Number.isFinite(Date.parse(row.updatedAt))) return null;
    product.updatedAt = new Date(row.updatedAt).toISOString();
  }
  return product;
}

async function readCapped(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) throw new Error('feed too large');
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { await reader.cancel().catch(() => {}); throw new Error('feed too large'); }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Parses a feed body: a list of items, or { "products": [...] }. Duplicate ids keep the first. */
export function parseFeed(body: string): FlairocProduct[] {
  const data = JSON.parse(body) as unknown;
  const items = Array.isArray(data) ? data : data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).products) ? (data as { products: unknown[] }).products : null;
  if (!items || items.length > 1000) throw new Error('feed shape');
  const products: FlairocProduct[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const product = feedItem(item);
    if (!product || seen.has(product.id)) continue;
    seen.add(product.id);
    products.push(product);
  }
  if (items.length > 0 && products.length === 0) throw new Error('feed had no readable products');
  return products;
}

export type FeedStatus = { url: string; lastGoodAt: string | null; lastAttemptAt: string | null; lastError: string | null; count: number };

/**
 * The optional JSON feed. It refreshes at most every refreshMs (15 minutes by default),
 * waits at most timeoutMs, refuses bodies over maxBytes and redirects, and keeps the last
 * good copy when a refresh fails. Until the first good read the admin's manual list stands in.
 */
export class FeedFlairocSource implements FlairocSource {
  readonly kind = 'feed' as const;
  private readonly fetcher: FeedFetcher;
  private readonly now: () => number;
  private readonly timeoutMs: number;
  private readonly maxBytes: number;
  private readonly refreshMs: number;
  private readonly retryMs: number;
  private good: { at: number; products: FlairocProduct[] } | null = null;
  private attemptAt = 0;
  private error: string | null = null;
  private inflight: Promise<void> | null = null;
  constructor(readonly url: string, options: FeedOptions = {}) {
    this.fetcher = options.fetcher ?? ((input, init) => fetch(input, init));
    this.now = options.now ?? Date.now;
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.maxBytes = options.maxBytes ?? 512 * 1024;
    this.refreshMs = options.refreshMs ?? 15 * 60 * 1000;
    this.retryMs = options.retryMs ?? 60 * 1000;
  }

  status(): FeedStatus {
    return { url: this.url, lastGoodAt: this.good ? new Date(this.good.at).toISOString() : null, lastAttemptAt: this.attemptAt ? new Date(this.attemptAt).toISOString() : null, lastError: this.error, count: this.good?.products.length ?? 0 };
  }

  async products(settings: ShopSettings): Promise<FlairocProduct[]> {
    const now = this.now();
    const fresh = this.good && now - this.good.at < this.refreshMs;
    const waiting = this.attemptAt && now - this.attemptAt < this.retryMs;
    if (!fresh && !waiting) {
      const pending = this.inflight ??= this.refresh().finally(() => { this.inflight = null; });
      // With a good copy, refresh in the background and answer from it; only the very first read waits.
      if (!this.good) await pending;
    }
    return this.good ? this.good.products.map(project) : settings.externalProducts.map(project);
  }

  private async refresh() {
    this.attemptAt = this.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetcher(this.url, { method: 'GET', headers: { Accept: 'application/json' }, redirect: 'error', signal: controller.signal });
      if (!response.ok) throw new Error(`feed answered ${response.status}`);
      const products = parseFeed(await readCapped(response, this.maxBytes));
      this.good = { at: this.now(), products };
      this.error = null;
    } catch (error) {
      this.error = controller.signal.aborted ? 'feed timed out' : error instanceof SyntaxError ? 'feed was not JSON' : error instanceof Error ? error.message.slice(0, 120) : 'feed failed';
    } finally { clearTimeout(timer); }
  }
}

export type FlairocCatalogOptions = { env?: NodeJS.ProcessEnv; feed?: FeedOptions };
export type Surface = 'shop' | 'feed' | 'explore' | 'post';
export const SURFACES: readonly Surface[] = ['shop', 'feed', 'explore', 'post'];

/** Chooses the source and applies the admin's eligibility rules. One instance per API process. */
export class FlairocCatalog {
  readonly source: FlairocSource;
  constructor(options: FlairocCatalogOptions = {}) {
    const url = feedUrl(options.env ?? process.env);
    this.source = url ? new FeedFlairocSource(url, options.feed) : new ManualFlairocSource();
  }

  /** Products a member may be shown: from the current source, active ones only. */
  async listed(settings: ShopSettings): Promise<FlairocProduct[]> {
    return (await this.source.products(settings)).filter((p) => p.active !== false);
  }

  /**
   * The product to redirect to, or null when it is not currently eligible: FLAIROC is
   * switched on, the category is offered, the product is active, and the shopping
   * country (when given) is one where FLAIROC is offered.
   */
  async eligible(settings: ShopSettings, id: string, market?: string | null): Promise<FlairocProduct | null> {
    if (!settings.externalEnabled || !settings.externalCountries.length) return null;
    if (market && !settings.externalCountries.includes(market)) return null;
    const product = (await this.listed(settings)).find((p) => p.id === id);
    return product && settings.externalCategories.includes(product.category) ? product : null;
  }

  status() {
    return this.source instanceof FeedFlairocSource ? { source: 'feed' as const, feed: this.source.status() } : { source: 'manual' as const, feed: null };
  }
}

/**
 * Keeps each product's updatedAt honest when an admin saves Admin > Shop: unchanged
 * products keep theirs, new or changed ones get the save time.
 */
export function stampProducts(before: ExternalProduct[], after: ExternalProduct[], now = new Date()): ExternalProduct[] {
  const key = (p: ExternalProduct) => JSON.stringify([p.category, p.title, p.url, p.image ?? null, p.active ?? true]);
  return after.map((product) => {
    const old = before.find((p) => p.id === product.id);
    return { ...product, updatedAt: old && key(old) === key(product) ? old.updatedAt ?? product.updatedAt ?? now.toISOString() : now.toISOString() };
  });
}
