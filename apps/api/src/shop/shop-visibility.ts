import { BadRequestException } from '@nestjs/common';
import { COUNTRY_CODES, isCountryCode } from '../countries/country-settings.js';

// Whether the Shop exists for a visitor at all (M-218). It is kept apart from the shop's own
// settings, which say where it sells: this one hides the whole Shop, and never changes products,
// orders or any other shop data. It lives in commercial_settings key 'shop_visibility'; with no row the Shop
// is shown everywhere, as it was before.
//
// The country is the one the visitor connects from, as Cloudflare reports it. The country in a
// member's own settings is not used for this, because anybody can change it there.

type Reader = { query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }> };

export type ShopVisibility = {
  /** The master switch. Off hides the Shop from everybody, whatever the countries say. */
  enabled: boolean;
  /** Countries where the Shop is hidden while the master switch is on. */
  hiddenCountries: string[];
  /** Whether people whose country cannot be told see the Shop while the master switch is on. */
  showUnknown: boolean;
};
export const DEFAULT_SHOP_VISIBILITY: ShopVisibility = { enabled: true, hiddenCountries: [], showUnknown: true };

export function parseShopVisibility(value: unknown): ShopVisibility {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Shop availability must be an object.');
  const body = value as Record<string, unknown>;
  if (typeof body.enabled !== 'boolean') throw new BadRequestException('Say whether the Shop is on.');
  if (typeof body.showUnknown !== 'boolean') throw new BadRequestException('Say whether people whose country is not known see the Shop.');
  if (!Array.isArray(body.hiddenCountries) || body.hiddenCountries.length > COUNTRY_CODES.length * 2 || !body.hiddenCountries.every(isCountryCode)) {
    throw new BadRequestException('List the hidden countries by their two-letter codes.');
  }
  return { enabled: body.enabled, showUnknown: body.showUnknown, hiddenCountries: [...new Set(body.hiddenCountries as string[])].sort() };
}

export async function loadShopVisibility(client: Reader): Promise<{ settings: ShopVisibility; updatedAt: string | null }> {
  const row = (await client.query<{ value: unknown; updated_at: Date | string }>("SELECT value,updated_at FROM commercial_settings WHERE key='shop_visibility'")).rows[0];
  if (!row) return { settings: DEFAULT_SHOP_VISIBILITY, updatedAt: null };
  return { settings: readShopVisibility(row.value), updatedAt: new Date(row.updated_at).toISOString() };
}

/** A stored value that cannot be read hides the Shop until an admin saves again: a hidden Shop never comes back by itself. */
function readShopVisibility(value: unknown): ShopVisibility {
  try {
    const row = value as { hiddenCountries?: unknown };
    return parseShopVisibility({ ...row, hiddenCountries: Array.isArray(row.hiddenCountries) ? row.hiddenCountries.filter(isCountryCode) : row.hiddenCountries });
  } catch { return { enabled: false, hiddenCountries: [], showUnknown: false }; }
}

/** The one rule. `country` is null when it cannot be told. */
export function shopShownIn(settings: ShopVisibility, country: string | null): boolean {
  if (!settings.enabled) return false;
  return country ? !settings.hiddenCountries.includes(country) : settings.showUnknown;
}

/**
 * For messages sent when nobody is connected (the worker): the country kept with the account,
 * learned from the network at sign-up unless the member changed it.
 */
export async function shopShownToAccount(client: Reader, accountId: string): Promise<boolean> {
  const { settings } = await loadShopVisibility(client);
  if (!settings.enabled) return false;
  if (settings.showUnknown && !settings.hiddenCountries.length) return true;
  const country = (await client.query<{ country: string | null }>('SELECT country FROM accounts WHERE id=$1', [accountId])).rows[0]?.country ?? null;
  return shopShownIn(settings, country);
}

/** Notices about the Shop, as SQL. A connected store's own bills ("shop-store:") are about its wallet and stay. */
export const SHOP_NOTICE = "(kind='shop' AND event_key NOT LIKE 'shop-store:%')";
export function isShopNotice(kind: string, eventKey: string): boolean { return kind === 'shop' && !eventKey.startsWith('shop-store:'); }

/** Addresses other systems call with their own token: they have no visitor and no country. */
const PARTNER_ROUTES = new Set(['/api/shop/hides', '/api/shop/demand', '/api/shop/stores/:key/conversions']);
/** Whether a route, as its pattern, belongs to the Shop that visitors see. New addresses under /api/shop are included by themselves. */
export function isShopRoute(pattern: string): boolean {
  if (PARTNER_ROUTES.has(pattern)) return false;
  return /^\/api\/shop(?:\/|$)/.test(pattern) || pattern === '/api/commerce/events' || /^\/api\/out\/(?:store|flairoc)\//.test(pattern);
}
