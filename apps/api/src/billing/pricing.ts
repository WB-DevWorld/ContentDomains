import type { SqlClient } from '../database.js';
import { currencyFor, loadCountrySettings, rateIsFresh, type CountrySettings } from '../countries/country-settings.js';
import { RATE_SOURCE_NAME } from '../countries/exchange-rates.js';
import { PAID_PLANS, INTERVALS, type Interval, type PaidPlan, type Plan, type PlanSettings } from './plan-settings.js';

/**
 * What a member sees and what they are charged (M-129). Paystack Ghana charges only GHS, so
 * every invoice stays in GHS. A member whose currency has a price book and a rate sees that
 * book; the GHS charged is the shown price times the admin's rate, rounded to the pesewa.
 * Without both, the member sees and pays the GHS prices, exactly as before. A rate older than
 * the admin's limit counts as none (M-214), so a forgotten rate never undercharges.
 */
export type Pricing = {
  /** Currency the member sees prices in. */
  shown: string;
  /** Cedis for one unit of the shown currency (1 for GHS). */
  rate: number;
  /** The plan settings with GHS prices as charged for this member. */
  plans: PlanSettings;
  /** Prices as shown, per plan and interval. */
  shownPrices: Record<Plan, Record<Interval, number>>;
  /** The source to credit when the rate is read daily (its terms ask for a link, M-214). */
  rateSource?: string;
};

const pesewas = (amount: number) => Math.round(amount * 100) / 100;

export function pricingFor(settings: PlanSettings, countries: CountrySettings, currency: string | null, now = Date.now()): Pricing {
  const book = currency && currency !== 'GHS' ? settings.localPrices[currency] : undefined;
  const rate = currency && rateIsFresh(countries, currency, now) ? countries.rates[currency] : undefined;
  if (!book || !rate || !currency) {
    return { shown: 'GHS', rate: 1, plans: settings, shownPrices: Object.fromEntries(Object.entries(settings.plans).map(([plan, entry]) => [plan, entry.prices])) as Pricing['shownPrices'] };
  }
  const plans = { ...settings.plans };
  const shownPrices = { Free: { monthly: 0, quarterly: 0, annual: 0 } } as Pricing['shownPrices'];
  for (const plan of PAID_PLANS) {
    const prices = {} as Record<Interval, number>;
    for (const interval of INTERVALS) prices[interval] = pesewas(book[plan as PaidPlan][interval] * rate);
    plans[plan] = { ...plans[plan], prices };
    shownPrices[plan] = book[plan as PaidPlan];
  }
  return { shown: currency, rate, plans: { ...settings, plans }, shownPrices, ...(countries.rateUpdates === 'daily' ? { rateSource: RATE_SOURCE_NAME } : {}) };
}

/** A GHS amount in the shown currency, for quotes such as a prorated upgrade. */
export function shownAmount(pricing: Pricing, ghs: number): number {
  return pricing.rate === 1 ? ghs : pesewas(ghs / pricing.rate);
}

/** The member's currency: their own choice, else their country's, else the default. */
export async function memberPricing(client: Pick<SqlClient, 'query'>, settings: PlanSettings, accountId: string): Promise<Pricing> {
  const [countries, row] = await Promise.all([
    loadCountrySettings(client),
    client.query<{ country: string | null; currency: string | null }>('SELECT country,currency FROM accounts WHERE id=$1', [accountId]),
  ]);
  const account = row.rows[0];
  const own = account?.currency && countries.currencies.includes(account.currency) ? account.currency : null;
  return pricingFor(settings, countries, own ?? currencyFor(countries, account?.country ?? null));
}

/** For a visitor: the currency of their network country. */
export async function visitorPricing(client: Pick<SqlClient, 'query'>, settings: PlanSettings, country: string | null): Promise<Pricing> {
  const countries = await loadCountrySettings(client);
  return pricingFor(settings, countries, currencyFor(countries, country));
}
