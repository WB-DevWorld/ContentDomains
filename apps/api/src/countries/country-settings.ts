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
  /**
   * When each rate was last set (M-214), kept by the server. A rate older than rateMaxAgeDays is
   * not used: its members see and pay GHS prices until a fresh rate is set, so a forgotten rate
   * never undercharges.
   */
  rateSetAt: Record<string, string>;
  /** 'daily': the worker reads the day's rates once a day; 'manual': only staff set them. */
  rateUpdates: RateUpdates;
  /** Added on top of a rate read automatically, in percent (the card fee and the day's movement). */
  rateMarginPercent: number;
  /** A daily rate that moved more than this, in percent, waits for staff instead. */
  rateHoldPercent: number;
  /** Days a rate stays usable. */
  rateMaxAgeDays: number;
};

export const RATE_UPDATES = ['manual', 'daily'] as const;
export type RateUpdates = (typeof RATE_UPDATES)[number];

export const DEFAULT_COUNTRY_SETTINGS: CountrySettings = {
  currencies: ['GHS', 'USD'],
  defaultCurrency: 'USD',
  unknownAccess: 'default',
  rules: { GH: { access: 'default', currency: 'GHS' } },
  rates: {},
  rateSetAt: {},
  rateUpdates: 'manual',
  rateMarginPercent: 2,
  rateHoldPercent: 10,
  rateMaxAgeDays: 14,
};

function bounded(value: unknown, fallback: number, min: number, max: number, label: string): number {
  if (value === undefined || value === null || value === '') return fallback;
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number) || number < min || number > max || Math.abs(Math.round(number * 100) - number * 100) > 1e-6) {
    throw new BadRequestException(`${label} must be between ${min} and ${max}, with at most two decimals.`);
  }
  return number;
}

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
  const setInput = object(body.rateSetAt ?? {}, 'Rate dates');
  const rateSetAt: Record<string, string> = {};
  for (const code of Object.keys(rates)) {
    const at = setInput[code];
    if (typeof at === 'string' && Number.isFinite(Date.parse(at))) rateSetAt[code] = new Date(at).toISOString();
  }
  const rateUpdates = body.rateUpdates ?? 'manual';
  if (typeof rateUpdates !== 'string' || !(RATE_UPDATES as readonly string[]).includes(rateUpdates)) {
    throw new BadRequestException('Rate updates: choose manual or daily.');
  }
  return {
    currencies, defaultCurrency, unknownAccess, rules, rates, rateSetAt, rateUpdates: rateUpdates as RateUpdates,
    rateMarginPercent: bounded(body.rateMarginPercent, DEFAULT_COUNTRY_SETTINGS.rateMarginPercent, 0, 20, 'The margin on daily rates'),
    rateHoldPercent: bounded(body.rateHoldPercent, DEFAULT_COUNTRY_SETTINGS.rateHoldPercent, 1, 50, 'The change that waits for staff'),
    rateMaxAgeDays: bounded(body.rateMaxAgeDays, DEFAULT_COUNTRY_SETTINGS.rateMaxAgeDays, 1, 90, 'The days a rate stays usable'),
  };
}

/** Whether a currency's rate may be used now: set, and not older than rateMaxAgeDays. */
export function rateIsFresh(settings: CountrySettings, currency: string, now = Date.now()): boolean {
  if (!settings.rates[currency]) return false;
  const at = Date.parse(settings.rateSetAt[currency] ?? '');
  return Number.isFinite(at) && now - at <= settings.rateMaxAgeDays * 86_400_000;
}

/** Rates older than rateMaxAgeDays, for staff and the watch. */
export function staleRates(settings: CountrySettings, now = Date.now()): string[] {
  return Object.keys(settings.rates).filter((code) => !rateIsFresh(settings, code, now)).sort();
}

export async function loadCountrySettings(client: Pick<SqlClient, 'query'>): Promise<CountrySettings> {
  const row = (await client.query<{ value: unknown; updated_at: Date | string }>("SELECT value,updated_at FROM commercial_settings WHERE key='countries'")).rows[0];
  if (!row) return DEFAULT_COUNTRY_SETTINGS;
  try {
    const settings = parseCountrySettings(row.value);
    // Rates saved before M-214 have no date: they count from the settings' last save.
    const saved = new Date(row.updated_at).toISOString();
    for (const code of Object.keys(settings.rates)) settings.rateSetAt[code] ??= saved;
    return settings;
  } catch { return DEFAULT_COUNTRY_SETTINGS; }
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

/** Matlao's home clock: Ghana keeps UTC all year. */
export const HOME_TIME_ZONE = 'Africa/Accra';
const zoneOf = new Map<string, string | null>();
/** The one clock a country keeps, or null where people live by several, as in the United States. */
export function countryTimeZone(country: string): string | null {
  if (!isCountryCode(country)) return null;
  if (!zoneOf.has(country)) {
    const locale = new Intl.Locale('und-' + country) as Intl.Locale & { getTimeZones?(): string[]; timeZones?: string[] };
    const zones = locale.getTimeZones?.() ?? locale.timeZones ?? [];
    zoneOf.set(country, zones.length === 1 ? zones[0]! : null);
  }
  return zoneOf.get(country)!;
}
/** The clock a member lives by (M-236): the one they chose, else their country's, else Accra's. */
export function memberTimeZone(member: { country: string | null; time_zone: string | null } | undefined): string {
  if (member?.time_zone && isTimeZone(member.time_zone)) return member.time_zone;
  return (member?.country && countryTimeZone(member.country)) || HOME_TIME_ZONE;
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
