import { BadRequestException } from '@nestjs/common';
import type { SqlClient } from '../database.js';

// Countries (M-129, owner 21 December 2026: "Be ready for global users and payments by
// Feb 2027"). One admin list says, per country, who may create a Matlao profile from there
// and which currency members there see. It lives in commercial_settings key 'countries',
// like every other admin-editable rule (M-050).
//
// Sign-up from a country follows its own rule when it has one, otherwise the global
// invite-only switch (M-066), so nothing changes until an admin sets a country rule.
// Existing members are never locked out by a country rule: rules apply to new profiles only.

/** Every ISO 3166-1 alpha-2 code. Names come from Intl.DisplayNames. */
export const COUNTRY_CODES = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT ' +
  'MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW ' +
  'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG ' +
  'UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');
const KNOWN = new Set(COUNTRY_CODES);
const names = new Intl.DisplayNames(['en'], { type: 'region' });

export function isCountryCode(value: unknown): value is string { return typeof value === 'string' && KNOWN.has(value); }
export function countryName(code: string): string { return names.of(code) ?? code; }

/** Who may create a profile from a country. 'default' follows the global invite switch. */
export const ACCESS = ['default', 'open', 'invite', 'closed'] as const;
export type CountryAccess = (typeof ACCESS)[number];
export type SignupRule = 'open' | 'invite' | 'closed';

export type CountryRule = { access: CountryAccess; currency: string | null };
export type CountrySettings = {
  /** Currencies Matlao prices in. A member's currency is always one of these. */
  currencies: string[];
  /** Currency for countries with no rule of their own. */
  defaultCurrency: string;
  /** Rule for a visitor whose country is unknown (no trusted network country). */
  unknownAccess: CountryAccess;
  rules: Record<string, CountryRule>;
  /**
   * Cedis for one unit of each other currency, set by an admin (M-129). A currency with no
   * rate is not charged in: its members see and pay GHS prices.
   */
  rates: Record<string, number>;
};

export const DEFAULT_COUNTRY_SETTINGS: CountrySettings = {
  currencies: ['GHS', 'USD'],
  defaultCurrency: 'USD',
  unknownAccess: 'default',
  rules: { GH: { access: 'default', currency: 'GHS' } },
  rates: {},
};

const CURRENCY = /^[A-Z]{3}$/;

function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException(`${label} must be an object.`);
  return value as Record<string, unknown>;
}
function access(value: unknown, label: string): CountryAccess {
  if (typeof value !== 'string' || !(ACCESS as readonly string[]).includes(value)) throw new BadRequestException(`${label}: choose default, open, invite or closed.`);
  return value as CountryAccess;
}

/** Validates an admin's country settings. */
export function parseCountrySettings(value: unknown): CountrySettings {
  const body = object(value, 'Country settings');
  const currencies = Array.isArray(body.currencies)
    ? [...new Set(body.currencies.map((item) => String(item).trim().toUpperCase()))]
    : [];
  if (!currencies.length || currencies.length > 12 || !currencies.every((item) => CURRENCY.test(item))) {
    throw new BadRequestException('List 1 to 12 currencies as three-letter codes, for example GHS and USD.');
  }
  if (!currencies.includes('GHS')) throw new BadRequestException('GHS stays a currency: Matlao’s base prices are in cedis.');
  const defaultCurrency = String(body.defaultCurrency ?? '').trim().toUpperCase();
  if (!currencies.includes(defaultCurrency)) throw new BadRequestException('The default currency must be one of the listed currencies.');
  const unknownAccess = access(body.unknownAccess ?? 'default', 'Unknown country');
  const input = object(body.rules ?? {}, 'Country rules');
  const rules: Record<string, CountryRule> = {};
  for (const [code, raw] of Object.entries(input)) {
    if (!isCountryCode(code)) throw new BadRequestException(`${code} is not a country code.`);
    const entry = object(raw, countryName(code));
    const currency = entry.currency === null || entry.currency === undefined || entry.currency === '' ? null : String(entry.currency).trim().toUpperCase();
    if (currency !== null && !currencies.includes(currency)) throw new BadRequestException(`${countryName(code)}: ${currency} is not one of the listed currencies.`);
    const rule = { access: access(entry.access ?? 'default', countryName(code)), currency };
    // A rule that changes nothing is not kept.
    if (rule.access !== 'default' || rule.currency !== null) rules[code] = rule;
  }
  if (Object.keys(rules).length > COUNTRY_CODES.length) throw new BadRequestException('Too many country rules.');
  const rateInput = object(body.rates ?? {}, 'Exchange rates');
  const rates: Record<string, number> = {};
  for (const [code, raw] of Object.entries(rateInput)) {
    if (raw === null || raw === '' || raw === undefined) continue;
    if (!currencies.includes(code) || code === 'GHS') throw new BadRequestException(`${code} needs to be one of the listed currencies other than GHS to have a rate.`);
    const rate = typeof raw === 'number' ? raw : Number(raw);
    if (!Number.isFinite(rate) || rate <= 0 || rate > 100_000 || Math.abs(Math.round(rate * 1_000_000) - rate * 1_000_000) > 1e-6) {
      throw new BadRequestException(`${code}: the rate is cedis for one ${code}, above zero, with at most six decimals.`);
    }
    rates[code] = rate;
  }
  return { currencies, defaultCurrency, unknownAccess, rules, rates };
}

export async function loadCountrySettings(client: Pick<SqlClient, 'query'>): Promise<CountrySettings> {
  const row = (await client.query<{ value: unknown }>("SELECT value FROM commercial_settings WHERE key='countries'")).rows[0];
  if (!row) return DEFAULT_COUNTRY_SETTINGS;
  try { return parseCountrySettings(row.value); } catch { return DEFAULT_COUNTRY_SETTINGS; }
}

/** Whether a new person from this country may create a profile, needs an invite, or may not join yet. */
export function signupRule(settings: CountrySettings, globalInviteOnly: boolean, country: string | null): SignupRule {
  const chosen = country ? settings.rules[country]?.access ?? 'default' : settings.unknownAccess;
  if (chosen === 'default') return globalInviteOnly ? 'invite' : 'open';
  return chosen;
}

/**
 * The currency a member in this country sees by default. With no known country it is GHS,
 * Matlao's home currency, so members from before countries see no change.
 */
export function currencyFor(settings: CountrySettings, country: string | null): string {
  if (!country) return 'GHS';
  const own = country ? settings.rules[country]?.currency : null;
  return own && settings.currencies.includes(own) ? own : settings.defaultCurrency;
}

/** An IANA time zone name, checked against the runtime's list. */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 64 || !/^[A-Za-z][A-Za-z0-9_+\-/]*$/.test(value)) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; }
}

/**
 * The visitor's country from Cloudflare's CF-IPCountry header, only when the deployment trusts
 * the Cloudflare edge (AUTH_TRUST_CF_CONNECTING_IP=true, as searchContext in content.controller).
 * Unknown (XX) and Tor (T1) give null.
 */
export function networkCountry(req: { headers: Record<string, string | string[] | undefined> }, env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.AUTH_TRUST_CF_CONNECTING_IP !== 'true') return null;
  const value = req.headers['cf-ipcountry'];
  return typeof value === 'string' && isCountryCode(value) ? value : null;
}
