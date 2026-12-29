import { BadRequestException } from '@nestjs/common';
import type { SqlClient } from '../database.js';

// Data & Intelligence plans (M-135). A separate, self-serve range beside the member plan
// ladder, for marketers, researchers, sales teams, consultants and investors. The owner
// asked for every number to be admin-editable (M-052), so these are defaults: the live
// values are commercial_settings key 'intelligence', edited in Admin › Data & Intelligence.
// Prices are test prices from the monetisation strategy (section 11) until the owner
// confirms them with the first buyers.

export const INTEL_PLANS = ['reports', 'pro', 'enterprise'] as const;
export type IntelPlan = (typeof INTEL_PLANS)[number];
export const INTEL_TERMS = [1, 3, 12] as const;
export type IntelTerm = (typeof INTEL_TERMS)[number];

export type IntelPlanEntry = {
  name: string;
  /** Prepaid price for 1, 3 and 12 months, in the settings currency. */
  prices: { monthly: number; quarterly: number; annual: number };
  /** Shown as "from": the price is the starting point and larger needs are quoted (Enterprise). */
  fromPrice: boolean;
  summary: string;
  /** Who it suits, one line. */
  audience: string;
  features: string[];
  /** Named users included. Shown only: nothing to sign in to yet. */
  seats: number;
};
export type IntelIssuer = { name: string; address: string; email: string; taxId: string; footer: string };
export type IntelligenceSettings = {
  currency: 'GHS';
  /** Admin switch for self-serve checkout. The server's MATLAO_BILLING_MODE must also allow it. */
  checkoutEnabled: boolean;
  /** Shows a "test prices" note on the plans page while the owner validates prices. */
  testPrices: boolean;
  plans: Record<IntelPlan, IntelPlanEntry>;
  /** The seller block printed on every invoice. */
  issuer: IntelIssuer;
};

export const TERM_KEY: Record<IntelTerm, keyof IntelPlanEntry['prices']> = { 1: 'monthly', 3: 'quarterly', 12: 'annual' };

export const DEFAULT_INTELLIGENCE_SETTINGS: IntelligenceSettings = {
  currency: 'GHS',
  checkoutEnabled: true,
  testPrices: true,
  plans: {
    reports: {
      name: 'Insight Reports',
      prices: { monthly: 1500, quarterly: 4500, annual: 15000 },
      fromPrice: false,
      summary: 'Researched reports on Ghana’s hair and beauty market, delivered every month and every quarter.',
      audience: 'Marketers, agencies and sales teams who need the trends without the data work.',
      features: [
        'Quarterly Ghana hair and beauty trend report',
        'Monthly trend digest',
        'Top searches, styles and brands by area',
        'Every figure labelled as researched or Matlao data',
      ],
      seats: 1,
    },
    pro: {
      name: 'Insight Pro',
      prices: { monthly: 5000, quarterly: 15000, annual: 50000 },
      fromPrice: false,
      summary: 'Everything in Insight Reports, plus dashboards on searches, saves, Rankings movement, prices and brand share of voice.',
      audience: 'Brands, researchers and consultants who track the market every week.',
      features: [
        'Everything in Insight Reports',
        'Dashboards: search and save trends, Rankings movement',
        'Price ranges by area and category',
        'Brand share of voice',
        '5 users',
      ],
      seats: 5,
    },
    enterprise: {
      name: 'Insight Enterprise',
      prices: { monthly: 15000, quarterly: 45000, annual: 150000 },
      fromPrice: true,
      summary: 'Everything in Insight Pro, plus custom reports, aggregated data exports and history back to launch.',
      audience: 'Investors, analysts, research institutions and large brands.',
      features: [
        'Everything in Insight Pro',
        'Custom reports on request',
        'Aggregated data exports or API',
        'History back to launch',
        'Named analyst',
        'More users',
      ],
      seats: 20,
    },
  },
  issuer: {
    name: 'Matlao',
    address: 'Accra, Ghana',
    email: '',
    taxId: '',
    footer: 'Matlao sells aggregated insights only. No figure covers fewer than 50 people, and no personal data is included. Prepaid: nothing renews by itself.',
  },
};

function object(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException(`${label} must be an object.`);
  return value as Record<string, unknown>;
}
function text(value: unknown, label: string, max: number, required = true): string {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (required && !clean) throw new BadRequestException(`${label} is required.`);
  if (clean.length > max || /<\/?[a-z!][^>]*>/iu.test(clean)) throw new BadRequestException(`${label} must be plain text of up to ${max} characters.`);
  return clean;
}
/** A tolerance, because 19.99 * 100 is 1998.9999999999998 (M-196). */
function money(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 10_000_000 || Math.abs(Math.round(value * 100) - value * 100) > 1e-6) {
    throw new BadRequestException(`${label} must be an amount above 0 and up to 10,000,000 with at most two decimals.`);
  }
  return value;
}

/** Validates an admin's settings. Every plan needs prices above zero that rise with the plan. */
export function parseIntelligenceSettings(value: unknown): IntelligenceSettings {
  const body = object(value, 'Data & Intelligence settings');
  if (typeof body.checkoutEnabled !== 'boolean') throw new BadRequestException('Say whether checkout is on.');
  if (typeof body.testPrices !== 'boolean') throw new BadRequestException('Say whether the prices are test prices.');
  const input = object(body.plans, 'Plans');
  const plans = {} as Record<IntelPlan, IntelPlanEntry>;
  for (const plan of INTEL_PLANS) {
    const entry = object(input[plan], plan);
    const name = text(entry.name, `${plan} name`, 40);
    const priceInput = object(entry.prices, `${name} prices`);
    const prices = {
      monthly: money(priceInput.monthly, `${name} 1-month price`),
      quarterly: money(priceInput.quarterly, `${name} 3-month price`),
      annual: money(priceInput.annual, `${name} 12-month price`),
    };
    if (!Array.isArray(entry.features) || entry.features.length > 12) throw new BadRequestException(`${name} needs a list of up to 12 features.`);
    const features = entry.features.map((feature, index) => text(feature, `${name} feature ${index + 1}`, 120)).filter(Boolean);
    if (typeof entry.seats !== 'number' || !Number.isSafeInteger(entry.seats) || entry.seats < 1 || entry.seats > 1000) throw new BadRequestException(`${name} users must be a whole number from 1 to 1,000.`);
    plans[plan] = {
      name, prices, fromPrice: entry.fromPrice === true,
      summary: text(entry.summary, `${name} summary`, 300), audience: text(entry.audience, `${name} audience`, 200, false),
      features, seats: entry.seats,
    };
  }
  for (const key of ['monthly', 'quarterly', 'annual'] as const) {
    for (let index = 1; index < INTEL_PLANS.length; index++) {
      const [lower, higher] = [plans[INTEL_PLANS[index - 1]], plans[INTEL_PLANS[index]]];
      if (higher.prices[key] <= lower.prices[key]) throw new BadRequestException(`${higher.name} must cost more than ${lower.name} (${key}).`);
    }
  }
  const issuerInput = object(body.issuer, 'Invoice details');
  const email = text(issuerInput.email, 'Invoice email', 200, false);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('Invoice email must be an email address.');
  const issuer = {
    name: text(issuerInput.name, 'Seller name on invoices', 120),
    address: text(issuerInput.address, 'Seller address', 300, false),
    email,
    taxId: text(issuerInput.taxId, 'Seller tax number', 60, false),
    footer: text(issuerInput.footer, 'Invoice footer', 600, false),
  };
  return { currency: 'GHS', checkoutEnabled: body.checkoutEnabled, testPrices: body.testPrices, plans, issuer };
}

type Stored = { value: unknown; updated_by: string | null; updated_at: Date | string };
export type LoadedIntelligence = { settings: IntelligenceSettings; updated: { by: string | null; at: string } | null };

/** The live settings, or the defaults when none are saved or the saved ones no longer parse. */
export async function loadIntelligenceSettings(client: Pick<SqlClient, 'query'>): Promise<LoadedIntelligence> {
  const rows = await client.query<Stored>("SELECT value,updated_by,updated_at FROM commercial_settings WHERE key='intelligence'");
  const row = rows.rows[0];
  if (!row) return { settings: DEFAULT_INTELLIGENCE_SETTINGS, updated: null };
  let settings = DEFAULT_INTELLIGENCE_SETTINGS;
  try { settings = parseIntelligenceSettings(typeof row.value === 'string' ? JSON.parse(row.value) : row.value); } catch { settings = DEFAULT_INTELLIGENCE_SETTINGS; }
  return { settings, updated: { by: row.updated_by, at: new Date(row.updated_at).toISOString() } };
}

export function isIntelPlan(value: unknown): value is IntelPlan { return typeof value === 'string' && (INTEL_PLANS as readonly string[]).includes(value); }
export function isIntelTerm(value: unknown): value is IntelTerm { return typeof value === 'number' && (INTEL_TERMS as readonly number[]).includes(value); }
export function intelRank(plan: IntelPlan) { return INTEL_PLANS.indexOf(plan); }
