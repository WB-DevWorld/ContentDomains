import type { Fetcher } from '../billing/woocommerce.js';
import { wooConfig } from '../billing/woocommerce.js';
import type { MedusaConfig } from './medusa.js';
import { firstParagraph, fullText, shortText } from './plain-text.js';

// Connected stores (M-117, owner 14 Dec 2026 20:43). Matlao sells from many WooCommerce and
// Medusa stores at the same time, and every product appears in one catalogue. Each store
// is connected in one of two ways:
//   sell      members check out inside Matlao and the order goes to that store;
//   redirect  the product is listed in Matlao and "Buy" sends the member to the store's
//             own page, the way FLAIROC works (M-073).
// The list is MATLAO_SHOP_STORES, a JSON list. Nothing in it is secret: a Medusa
// publishable key is public by design, and a redirect WooCommerce store is read through
// its public Store API. The original WooCommerce store (WOOCOMMERCE_* variables) stays
// connected as the store "woo" in sell mode, so nothing changes until a list is set.

export type StoreKind = 'medusa' | 'woocommerce';
export type StoreMode = 'sell' | 'redirect';
export type ConnectedStore = {
  key: string; kind: StoreKind; mode: StoreMode; label: string;
  /** Medusa: the Store API and the channel's publishable key. */
  medusa?: MedusaConfig;
  /** Medusa in redirect mode: the storefront's product address, {handle} replaced. */
  productUrl?: string;
  /** WooCommerce in redirect mode: the shop's address, read through /wp-json/wc/store/v1. */
  wooStoreUrl?: string;
  /**
   * WooCommerce in redirect mode: only products in one of these categories are listed
   * (case ignored). Unset lists every product. Keeps a broad shop (FLAIROC also sells
   * sewing machines) to what fits Matlao's domains (M-145).
   */
  categories?: string[];
  /** The original WooCommerce store from WOOCOMMERCE_* (key "woo", sell mode). */
  legacy?: boolean;
};

export const STORE_KEY = /^[a-z0-9]{1,16}$/;
const LOCAL = ['localhost', '127.0.0.1', 'commerce', 'medusa'];

function serviceUrl(raw: unknown, allowLocal: boolean): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let url: URL;
  try { url = new URL(raw.trim()); } catch { return null; }
  if (url.username || url.password) return null;
  if (url.protocol !== 'https:' && !(allowLocal && url.protocol === 'http:' && LOCAL.includes(url.hostname))) return null;
  return url.origin + url.pathname.replace(/\/+$/, '');
}

const label = (value: unknown, fallback: string) => (typeof value === 'string' && value.trim() ? value.replace(/\s+/g, ' ').trim().slice(0, 40) : fallback);

/**
 * Reads MATLAO_SHOP_STORES. An entry that cannot be read is left out and named in
 * `problems`, so one mistyped store never takes the others down.
 */
export function connectedStores(env: NodeJS.ProcessEnv = process.env): { stores: ConnectedStore[]; problems: string[] } {
  const stores: ConnectedStore[] = [];
  const problems: string[] = [];
  const keys = new Set<string>();
  const add = (store: ConnectedStore) => {
    if (keys.has(store.key)) { problems.push(`Store "${store.key}" is listed twice; the first is used.`); return; }
    keys.add(store.key);
    stores.push(store);
  };
  if (wooConfig(env) && env.MATLAO_SHOP_LEGACY_WOO !== 'off') add({ key: 'woo', kind: 'woocommerce', mode: 'sell', label: label(env.MATLAO_SHOP_LEGACY_WOO_LABEL, 'Matlao'), legacy: true });

  const raw = env.MATLAO_SHOP_STORES?.trim();
  if (!raw) return { stores, problems };
  let list: unknown;
  try { list = JSON.parse(raw); } catch { return { stores, problems: [...problems, 'MATLAO_SHOP_STORES is not readable JSON.'] }; }
  if (!Array.isArray(list)) return { stores, problems: [...problems, 'MATLAO_SHOP_STORES must be a list.'] };
  for (const [index, value] of list.slice(0, 20).entries()) {
    const row = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const name = `Store ${index + 1}`;
    const key = typeof row.key === 'string' ? row.key.trim() : '';
    if (!STORE_KEY.test(key) || key === 'woo') { problems.push(`${name}: key must be 1 to 16 lower-case letters or digits, and not "woo".`); continue; }
    const mode: StoreMode | null = row.mode === 'sell' || row.mode === 'redirect' ? row.mode : null;
    if (!mode) { problems.push(`${name} (${key}): mode must be "sell" or "redirect".`); continue; }
    if (row.kind === 'medusa') {
      const baseUrl = serviceUrl(row.url, true);
      const publishableKey = typeof row.publishableKey === 'string' ? row.publishableKey.trim() : '';
      if (!baseUrl || !/^pk_[A-Za-z0-9]{16,128}$/.test(publishableKey)) { problems.push(`${name} (${key}): a Medusa store needs an https url and a pk_ publishable key.`); continue; }
      const salesChannel = typeof row.salesChannel === 'string' ? row.salesChannel.trim() : '';
      if (row.salesChannel !== undefined && !/^sc_[A-Za-z0-9]{20,40}$/.test(salesChannel)) { problems.push(`${name} (${key}): salesChannel must be a Medusa sales channel id that starts with sc_.`); continue; }
      const store: ConnectedStore = {
        key, kind: 'medusa', mode, label: label(row.label, key.toUpperCase()),
        medusa: {
          baseUrl, publishableKey,
          paymentProvider: typeof row.paymentProvider === 'string' && /^pp_[A-Za-z0-9_-]{1,80}$/.test(row.paymentProvider) ? row.paymentProvider : 'pp_matlao-paystack_paystack',
          manualPayment: row.manualPayment === true,
          // M-124: who sells every order of this store; Consolidated Businesses unless set.
          seller: typeof row.seller === 'string' && /^[a-z0-9-]{1,40}$/.test(row.seller.trim()) ? row.seller.trim() : 'cb',
          // M-157: set only once this Medusa sends metadata.cetech_sellers; see docs/commerce/MEDUSA.md.
          ...(salesChannel ? { salesChannel } : {}),
        },
      };
      if (mode === 'redirect') {
        const template = typeof row.productUrl === 'string' && row.productUrl.includes('{handle}') ? serviceUrl(row.productUrl.replace('{handle}', 'HANDLE'), false) : null;
        if (!template) { problems.push(`${name} (${key}): a redirect Medusa store needs productUrl, an https address with {handle} in it.`); continue; }
        store.productUrl = template.replace('HANDLE', '{handle}');
      }
      add(store);
    } else if (row.kind === 'woocommerce') {
      if (mode === 'sell') { problems.push(`${name} (${key}): a second WooCommerce store can be connected in redirect mode for now; selling through it comes next.`); continue; }
      // A plain-http store on this machine is allowed outside production, for local testing.
      const url = serviceUrl(row.url, env.NODE_ENV !== 'production');
      if (!url) { problems.push(`${name} (${key}): a WooCommerce store needs an https url.`); continue; }
      const categories = Array.isArray(row.categories)
        ? [...new Set(row.categories.filter((c): c is string => typeof c === 'string').map((c) => c.replace(/\s+/g, ' ').trim().toLowerCase()).filter((c) => c.length > 0 && c.length <= 80))].slice(0, 30)
        : [];
      if (row.categories !== undefined && !categories.length) { problems.push(`${name} (${key}): categories must be a list of category names.`); continue; }
      add({ key, kind: 'woocommerce', mode, label: label(row.label, key.toUpperCase()), wooStoreUrl: url, ...(categories.length ? { categories } : {}) });
    } else {
      problems.push(`${name} (${key}): kind must be "medusa" or "woocommerce".`);
    }
  }
  return { stores, problems };
}

/**
 * The checkout a sell-mode bag line belongs to: its store. M-124 (ERPNext ADR-0011, 20 Dec
 * 2026): one company sells every order of a store, so goods supplied by different companies
 * share one checkout, one payment and one order. Only different stores are paid separately.
 */
export const sellerGroup = (storeKey: string) => storeKey;

// ---------- WooCommerce stores in redirect mode, through the public Store API ----------

export type WooStoreProduct = {
  id: number; name?: string; permalink?: string; type?: string; is_in_stock?: boolean; is_purchasable?: boolean;
  short_description?: string; description?: string; sku?: string;
  prices?: { price?: string; currency_code?: string; currency_minor_unit?: number };
  images?: { src?: string; alt?: string }[]; categories?: { name?: string }[];
};

/** Published products of a WooCommerce shop, 100 a page, at most `cap`. No key is used. */
export async function listWooStoreProducts(baseUrl: string, fetcher: Fetcher = fetch, cap = 500): Promise<WooStoreProduct[]> {
  const products: WooStoreProduct[] = [];
  for (let page = 1; products.length < cap && page <= 10; page += 1) {
    const response = await fetcher(`${baseUrl}/wp-json/wc/store/v1/products?per_page=100&page=${page}`, { headers: { accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(25_000) });
    if (!response.ok) throw new Error(`WooCommerce Store API answered ${response.status}`);
    const batch = await response.json() as unknown;
    if (!Array.isArray(batch)) throw new Error('WooCommerce Store API sent an unexpected answer.');
    products.push(...(batch as WooStoreProduct[]));
    const pages = Number(response.headers.get('x-wp-totalpages'));
    if (batch.length < 100 || (Number.isFinite(pages) && page >= pages)) break;
  }
  return products.slice(0, cap);
}

// WooCommerce sends names HTML-escaped, sometimes twice ("&amp;#8211;"), so &amp; is undone
// first and number references after it. Control characters are dropped; React escapes the rest.
const NAMED: Record<string, string> = { nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', ndash: '\u2013', mdash: '\u2014', rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c', hellip: '\u2026', times: '\u00d7', deg: '\u00b0', eacute: '\u00e9' };
const fromCode = (code: number) => (Number.isInteger(code) && code >= 32 && code <= 0x10ffff && !(code >= 0x7f && code < 0xa0) && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ' ');
export const decodeEntities = (value: string) => value.replace(/&amp;/g, '&')
  .replace(/&#(\d{1,7});/g, (_, d: string) => fromCode(Number(d))).replace(/&#x([0-9a-f]{1,6});/gi, (_, h: string) => fromCode(parseInt(h, 16)))
  .replace(/&([a-z]{2,8});/g, (whole, name: string) => NAMED[name] ?? whole);
const plainText = (value: unknown, max: number) => (typeof value === 'string' ? decodeEntities(value.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** wcs-<store>-<product>: a product of a WooCommerce store connected in redirect mode. */
export const WOO_STORE_PRODUCT_ID = /^wcs-([a-z0-9]{1,16})-([0-9]{1,18})$/;

/**
 * A redirect WooCommerce store's product as a listed product. Matlao shows its price and
 * sends the member to its own page; it never enters the bag. The page must be on the
 * store's own host, so a product cannot send members anywhere else.
 */
export function productFromWooStore(item: WooStoreProduct, store: ConnectedStore): import('./shop.service.js').Product | null {
  if (!item || !Number.isSafeInteger(item.id) || item.id <= 0 || item.is_purchasable === false || !store.wooStoreUrl) return null;
  let out: URL;
  try { out = new URL(String(item.permalink ?? '')); } catch { return null; }
  const home = new URL(store.wooStoreUrl);
  if (out.protocol !== home.protocol || out.host !== home.host) return null;
  const minor = Number(item.prices?.currency_minor_unit ?? 2);
  const price = Number(item.prices?.price) / 10 ** (Number.isInteger(minor) && minor >= 0 && minor <= 4 ? minor : 2);
  const currency = typeof item.prices?.currency_code === 'string' && /^[A-Z]{3}$/.test(item.prices.currency_code) ? item.prices.currency_code : '';
  const title = plainText(item.name, 200);
  if (!title || !Number.isFinite(price) || price <= 0 || !currency) return null;
  const images = (item.images ?? []).map((i) => (typeof i?.src === 'string' && i.src.startsWith('https://') ? { src: i.src, alt: plainText(i.alt, 200) || title } : null)).filter((i): i is { src: string; alt: string } => i !== null).slice(0, 12);
  const categories = (item.categories ?? []).map((c) => plainText(c?.name, 80)).filter(Boolean).slice(0, 10);
  if (store.categories?.length && !categories.some((c) => store.categories!.includes(c.toLowerCase()))) return null;
  return {
    id: `wcs-${store.key}-${item.id}`, title, description: shortText(item.short_description, 220) || firstParagraph(item.description, 220), category: categories[0] ?? 'Shop',
    price: Math.round(price * 100) / 100, currency, stock: item.is_in_stock === false ? 0 : 99, image: images[0]?.src ?? null, pickup: false, sample: false,
    images, details: fullText(item.description) || fullText(item.short_description), sku: plainText(item.sku, 60) || null, attributes: [], categories, createdAt: null,
    store: { key: store.key, label: store.label, mode: 'redirect' }, outUrl: out.toString(),
  };
}
