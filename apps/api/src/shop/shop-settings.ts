import { BadRequestException } from '@nestjs/common';
import type { SqlClient } from '../database.js';

// The official Matlao shop (M-057). Admins control where it sells, delivery and pickup,
// and the FLAIROC links, under the 'shop' key of commercial_settings. Products, prices
// and stock come from WooCommerce, which remains the catalogue and order authority.

// M-073: image, active and updatedAt are optional, so settings saved before them still parse.
// FLAIROC never has a price or currency here: the parser keeps only these fields.
export type ExternalProduct = { id: string; category: string; title: string; url: string; image?: string; active?: boolean; updatedAt?: string };
export type ShopSettings = {
  officialEnabled: boolean;
  officialCountries: string[];
  deliveryCountries: string[];
  pickupEnabled: boolean;
  pickupDesk: string;
  externalEnabled: boolean;
  externalCountries: string[];
  externalCategories: string[];
  externalProducts: ExternalProduct[];
  domains: string[];
  countries: Record<string, string>;
  /**
   * M-087: how long a delivery quote can be accepted and paid, in hours (1–720). After it
   * the member chooses pickup, a new quote, or cancellation with a full refund.
   */
  quoteValidityHours: number;
  /** M-087: a feed product group after every N posts (4–50); 0 turns the group off. */
  feedGroupEvery: number;
  /**
   * M-143: the areas a connected store delivers to. A member picks one of them at checkout.
   * An empty list means delivery is not offered there (pickup only), never "everywhere".
   */
  deliveryAreas: string[];
  /**
   * M-157: shoppers may see the shop in US dollars, and every product names its seller. Off until
   * dollars can be bought; while it is on, what is priced in dollars is shown but not sold.
   */
  dollarsEnabled: boolean;
};

export const DEFAULT_QUOTE_VALIDITY_HOURS = 72;
export const DEFAULT_FEED_GROUP_EVERY = 12;
/** The owner's pilot areas (18 December 2026); admins change them in Admin > Shop. */
export const DEFAULT_DELIVERY_AREAS = ['Madina', 'Adenta', 'Haatso', 'Legon', 'Spintex', 'Tema', 'East Legon', 'Labone', 'Cantonments'];

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  officialEnabled: true,
  officialCountries: ['GH'],
  deliveryCountries: ['GH'],
  pickupEnabled: true,
  pickupDesk: 'CETECH Ghana, School Junction, Ashaley Botwe',
  externalEnabled: true,
  externalCountries: ['GH'],
  externalCategories: ['Wigs'],
  externalProducts: [
    { id: 'curl-20', category: 'Wigs', title: '20-inch kinky curl lace-front wig', url: 'https://flairoc.com/intl/buy/20-inch-kinky-curl-lace-front-synthetic-wig-burgundy-red-wig-best-natural-looking-curly-wig-for-daily-wear-usa/' },
    { id: 'straight-32', category: 'Wigs', title: '32-inch straight blonde synthetic wig', url: 'https://flairoc.com/intl/buy/32-inch-straight-blonde-synthetic-wig-long-heat-resistant-synthetic-hair-for-women/' },
  ],
  domains: ['Hair'],
  countries: { GH: 'Ghana', NG: 'Nigeria', US: 'United States' },
  quoteValidityHours: DEFAULT_QUOTE_VALIDITY_HOURS,
  feedGroupEvery: DEFAULT_FEED_GROUP_EVERY,
  deliveryAreas: DEFAULT_DELIVERY_AREAS,
  dollarsEnabled: false,
};

/** Optional whole number in a range; absent means the default (settings saved before M-087). */
function wholeNumber(value: unknown, label: string, fallback: number, ok: (n: number) => boolean, rule: string): number {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || !ok(value)) throw new BadRequestException(`${label} must be ${rule}.`);
  return value;
}

function list(value: unknown, label: string, max: number, test: (item: string) => boolean): string[] {
  if (!Array.isArray(value) || value.length > max || value.some((item) => typeof item !== 'string' || !test(item))) throw new BadRequestException(`${label} is not valid.`);
  return Array.from(new Set(value as string[]));
}
function text(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /<\/?[a-z!][^>]*>/iu.test(value)) throw new BadRequestException(`${label} must be plain text of 1–${max} characters.`);
  return value.trim();
}
/** M-143: delivery areas, trimmed and unique whatever their case; absent means the pilot areas. */
function areaList(value: unknown): string[] {
  if (value === undefined || value === null) return [...DEFAULT_DELIVERY_AREAS];
  if (!Array.isArray(value) || value.length > 200) throw new BadRequestException('Delivery areas must be a list of up to 200.');
  const areas = new Map<string, string>();
  for (const item of value) { const name = text(item, 'A delivery area', 60); if (!areas.has(name.toLowerCase())) areas.set(name.toLowerCase(), name); }
  return [...areas.values()];
}
/** An optional switch; absent means off (settings saved before it existed). */
function flag(value: unknown, label: string): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') throw new BadRequestException(`Say whether ${label} is on.`);
  return value;
}
const country = (item: string) => /^[A-Z]{2}$/.test(item);
/** An https address without credentials, at most 500 characters; null otherwise. */
export function httpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 500) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !url.username && !url.password ? url.toString() : null;
  } catch { return null; }
}
/** The FLAIROC rule (M-057): https on flairoc.com or one of its subdomains. */
export function flairocUrl(value: unknown): string | null {
  const url = httpsUrl(value);
  return url && /(^|\.)flairoc\.com$/i.test(new URL(url).hostname) ? url : null;
}

export function parseShopSettings(value: unknown): ShopSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Shop settings must be an object.');
  const body = value as Record<string, unknown>;
  for (const key of ['officialEnabled', 'pickupEnabled', 'externalEnabled']) if (typeof body[key] !== 'boolean') throw new BadRequestException(`Say whether ${key} is on.`);
  const countriesInput = body.countries;
  if (!countriesInput || typeof countriesInput !== 'object' || Array.isArray(countriesInput)) throw new BadRequestException('Countries must map a two-letter code to a name.');
  const countries: Record<string, string> = {};
  for (const [code, name] of Object.entries(countriesInput as Record<string, unknown>)) {
    if (!country(code)) throw new BadRequestException(`${code} is not a two-letter country code.`);
    countries[code] = text(name, `The name for ${code}`, 60);
  }
  if (!Object.keys(countries).length || Object.keys(countries).length > 60) throw new BadRequestException('List between 1 and 60 shopping countries.');
  const known = (item: string) => country(item) && item in countries;
  const externalProducts = Array.isArray(body.externalProducts) && body.externalProducts.length <= 100 ? body.externalProducts.map((item, index) => {
    const row = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const url = text(row.url, `FLAIROC link ${index + 1}`, 500);
    let parsed: URL;
    try { parsed = new URL(url); } catch { throw new BadRequestException(`FLAIROC link ${index + 1} is not a web address.`); }
    if (parsed.protocol !== 'https:' || !/(^|\.)flairoc\.com$/i.test(parsed.hostname)) throw new BadRequestException(`FLAIROC link ${index + 1} must be an https address on flairoc.com.`);
    const product: ExternalProduct = { id: typeof row.id === 'string' && /^[a-z0-9-]{1,60}$/.test(row.id) ? row.id : `item-${index + 1}`, category: text(row.category, `FLAIROC category ${index + 1}`, 60), title: text(row.title, `FLAIROC title ${index + 1}`, 200), url: parsed.toString() };
    if (row.image !== undefined && row.image !== null && row.image !== '') {
      const image = httpsUrl(row.image);
      if (!image) throw new BadRequestException(`FLAIROC image ${index + 1} must be an https address.`);
      product.image = image;
    }
    if (row.active !== undefined) {
      if (typeof row.active !== 'boolean') throw new BadRequestException(`Say whether FLAIROC link ${index + 1} is active.`);
      product.active = row.active;
    }
    if (row.updatedAt !== undefined && row.updatedAt !== null) {
      if (typeof row.updatedAt !== 'string' || !Number.isFinite(Date.parse(row.updatedAt))) throw new BadRequestException(`FLAIROC link ${index + 1} has an unreadable update time.`);
      product.updatedAt = new Date(row.updatedAt).toISOString();
    }
    return product;
  }) : (() => { throw new BadRequestException('FLAIROC links must be a list of up to 100.'); })();
  // Ids name a product in outbound links and reports, so each must be unique. A repeated
  // id (never produced by Admin > Shop) gets its position appended rather than failing the
  // stored settings, which would otherwise fall back to the defaults.
  const seen = new Set<string>();
  for (const [index, product] of externalProducts.entries()) {
    if (seen.has(product.id)) product.id = `${product.id.slice(0, 50)}-${index + 1}`;
    seen.add(product.id);
  }
  return {
    officialEnabled: body.officialEnabled as boolean,
    officialCountries: list(body.officialCountries, 'Shop countries', 60, known),
    deliveryCountries: list(body.deliveryCountries, 'Delivery countries', 60, known),
    pickupEnabled: body.pickupEnabled as boolean,
    pickupDesk: text(body.pickupDesk, 'Pickup desk', 120),
    externalEnabled: body.externalEnabled as boolean,
    externalCountries: list(body.externalCountries, 'FLAIROC countries', 60, known),
    externalCategories: list(body.externalCategories, 'FLAIROC categories', 30, (item) => item.trim().length > 0 && item.length <= 60),
    externalProducts,
    domains: list(body.domains, 'Domains', 30, (item) => item.trim().length > 0 && item.length <= 60),
    countries,
    quoteValidityHours: wholeNumber(body.quoteValidityHours, 'Quote validity', DEFAULT_QUOTE_VALIDITY_HOURS, (n) => n >= 1 && n <= 720, 'a whole number of hours from 1 to 720'),
    feedGroupEvery: wholeNumber(body.feedGroupEvery, 'Feed product group spacing', DEFAULT_FEED_GROUP_EVERY, (n) => n === 0 || (n >= 4 && n <= 50), '0 (off) or a whole number of posts from 4 to 50'),
    deliveryAreas: areaList(body.deliveryAreas),
    dollarsEnabled: flag(body.dollarsEnabled, 'dollarsEnabled'),
  };
}

export async function loadShopSettings(client: Pick<SqlClient, 'query'>): Promise<{ settings: ShopSettings; updated: { by: string | null; at: string } | null }> {
  const rows = await client.query<{ value: unknown; updated_by: string | null; updated_at: Date | string }>("SELECT value,updated_by,updated_at FROM commercial_settings WHERE key='shop'");
  const row = rows.rows[0];
  if (!row) return { settings: DEFAULT_SHOP_SETTINGS, updated: null };
  try {
    return { settings: parseShopSettings(typeof row.value === 'string' ? JSON.parse(row.value) : row.value), updated: { by: row.updated_by, at: new Date(row.updated_at).toISOString() } };
  } catch { return { settings: DEFAULT_SHOP_SETTINGS, updated: null }; }
}
