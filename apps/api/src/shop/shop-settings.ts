import { BadRequestException } from '@nestjs/common';
import type { SqlClient } from '../database.js';

// The official Matlao shop (M-057). Admins control where it sells, delivery and pickup,
// and the FLAIROC links, under the 'shop' key of commercial_settings. Products, prices
// and stock come from WooCommerce, which remains the catalogue and order authority.

export type ExternalProduct = { id: string; category: string; title: string; url: string };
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
};

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  officialEnabled: true,
  officialCountries: ['GH'],
  deliveryCountries: ['GH'],
  pickupEnabled: true,
  pickupDesk: 'Osu pickup desk',
  externalEnabled: true,
  externalCountries: ['GH'],
  externalCategories: ['Wigs'],
  externalProducts: [
    { id: 'curl-20', category: 'Wigs', title: '20-inch kinky curl lace-front wig', url: 'https://flairoc.com/intl/buy/20-inch-kinky-curl-lace-front-synthetic-wig-burgundy-red-wig-best-natural-looking-curly-wig-for-daily-wear-usa/' },
    { id: 'straight-32', category: 'Wigs', title: '32-inch straight blonde synthetic wig', url: 'https://flairoc.com/intl/buy/32-inch-straight-blonde-synthetic-wig-long-heat-resistant-synthetic-hair-for-women/' },
  ],
  domains: ['Hair'],
  countries: { GH: 'Ghana', NG: 'Nigeria', US: 'United States' },
};

function list(value: unknown, label: string, max: number, test: (item: string) => boolean): string[] {
  if (!Array.isArray(value) || value.length > max || value.some((item) => typeof item !== 'string' || !test(item))) throw new BadRequestException(`${label} is not valid.`);
  return Array.from(new Set(value as string[]));
}
function text(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max || /<\/?[a-z!][^>]*>/iu.test(value)) throw new BadRequestException(`${label} must be plain text of 1–${max} characters.`);
  return value.trim();
}
const country = (item: string) => /^[A-Z]{2}$/.test(item);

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
    return { id: typeof row.id === 'string' && /^[a-z0-9-]{1,60}$/.test(row.id) ? row.id : `item-${index + 1}`, category: text(row.category, `FLAIROC category ${index + 1}`, 60), title: text(row.title, `FLAIROC title ${index + 1}`, 200), url: parsed.toString() };
  }) : (() => { throw new BadRequestException('FLAIROC links must be a list of up to 100.'); })();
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
