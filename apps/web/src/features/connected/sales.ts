import type { Session } from "./contracts";

/** What Matlao sells, each with its own switch for every country (M-235, apps/api/src/billing/sales-countries.ts). */
export const SALES = ["plans", "promotions", "ads"] as const;
export type Sale = (typeof SALES)[number];

/** Whether pages and menus may offer this to the person signed in. The server refuses the payment anyway. */
export const sells = (session: Pick<Session, "capabilities"> | null, sale: Sale): boolean => session?.capabilities.sales?.includes(sale) ?? true;

/** What a payment answer says about paying now. soldHere is false where it is not sold at all. */
export type PayingNow = { reason: string | null; soldHere?: boolean };

/** Admin › Countries: where each is sold, as the server keeps it. */
export type SalesCountries = { open: Record<Sale, string[]>; unknown: Record<Sale, boolean> };
export const SALE_LABEL: Record<Sale, string> = { plans: "Plans", promotions: "Promotions", ads: "Sponsored pages" };
/** The row for people whose country cannot be told. */
export const UNKNOWN = "";
/** The countries Matlao opens in first; always on the list, whatever is switched on. */
const FIRST = ["GH", "NG", "KE", "ZA"];

export const soldAt = (settings: SalesCountries, sale: Sale, code: string) => code === UNKNOWN ? settings.unknown[sale] : settings.open[sale].includes(code);

export function withSale(settings: SalesCountries, sale: Sale, code: string, on: boolean): SalesCountries {
  if (code === UNKNOWN) return { ...settings, unknown: { ...settings.unknown, [sale]: on } };
  const others = settings.open[sale].filter(item => item !== code);
  return { ...settings, open: { ...settings.open, [sale]: on ? [...others, code].sort() : others } };
}

/** The countries worth a row: the first four, those with a sign-up rule, and those that sell or sold anything. */
export function salesRows(settings: SalesCountries[], ruled: string[], name: (code: string) => string): string[] {
  const rest = new Set([...ruled, ...settings.flatMap(item => SALES.flatMap(sale => item.open[sale]))].filter(code => !FIRST.includes(code)));
  return [...FIRST, ...[...rest].sort((a, b) => name(a).localeCompare(name(b)))];
}

/** Each difference in words, for the bar above Save: "Kenya: plans on". */
export function salesChanges(before: SalesCountries, after: SalesCountries, rows: string[], name: (code: string) => string): string[] {
  return [...rows, UNKNOWN].flatMap(code => SALES.filter(sale => soldAt(before, sale, code) !== soldAt(after, sale, code))
    .map(sale => `${code === UNKNOWN ? "Country not known" : name(code)}: ${SALE_LABEL[sale].toLowerCase()} ${soldAt(after, sale, code) ? "on" : "off"}`));
}
