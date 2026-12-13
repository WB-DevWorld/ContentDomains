// Promote (M-058): display helpers for prices that the server sets and charges. The server
// is the authority for every amount; these only format and explain them, in integers.

/** Micro units per minor unit (1 pesewa = 10,000 micro-GHS), as on the server. */
export const MICROS_PER_MINOR = 10_000;

/** GHS 0.015 from 15000 micros: up to six decimals, trailing zeros trimmed to at least two. */
export function formatMicros(currency: string, micros: number): string {
  const sign = micros < 0 ? "-" : "";
  const value = Math.abs(Math.trunc(micros));
  const whole = Math.floor(value / 1_000_000);
  let fraction = String(value % 1_000_000).padStart(6, "0").replace(/0+$/, "");
  if (fraction.length < 2) fraction = fraction.padEnd(2, "0");
  return `${currency} ${sign}${whole.toLocaleString("en-GB")}.${fraction}`;
}

export function formatMinor(currency: string, minor: number): string {
  return `${currency} ${Math.floor(minor / 100).toLocaleString("en-GB")}.${String(minor % 100).padStart(2, "0")}`;
}

/** "15", "15.5", "15.50" to minor units; null otherwise. */
export function budgetMinor(input: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

/** The conservative guarantee the server promises: every impression may reach its highest outcome. */
export function guaranteedImpressions(minor: number, baseMicros: number, maxMultiple: number): number {
  return Math.floor((minor * MICROS_PER_MINOR) / (baseMicros * maxMultiple));
}

export type PriceRow = { outcome: string; multiple: number; micros: number };
/** The transparent price table: an impression b, a click total cb, an enquiry total qb. */
export function priceTable(baseMicros: number, clickMultiplier: number, enquiryMultiplier: number): PriceRow[] {
  return [
    { outcome: "Impression only", multiple: 1, micros: baseMicros },
    { outcome: "Impression, then a click", multiple: clickMultiplier, micros: baseMicros * clickMultiplier },
    { outcome: "Impression, then an enquiry", multiple: enquiryMultiplier, micros: baseMicros * enquiryMultiplier },
  ];
}

/** The spend formula in words, for example "b × (I + 3C + 5Q)". */
export function spendFormula(clickMultiplier: number, enquiryMultiplier: number): string {
  return `b × (I + ${clickMultiplier - 1}C + ${enquiryMultiplier - 1}Q)`;
}

/** Organic results without posts already shown in a sponsored slot on this page. */
export function withoutSponsored<T extends { id: string }>(items: T[], sponsoredPostIds: Iterable<string>): T[] {
  const ids = new Set(sponsoredPostIds);
  return ids.size ? items.filter(item => !ids.has(item.id)) : items;
}

/** Whether a slot was at least `percent` visible in a foreground, non-prerendered tab. */
export function viewable(ratio: number, percent: number, hidden: boolean, prerendering = false): boolean {
  return !hidden && !prerendering && ratio * 100 >= percent;
}

export const STATUS_HELP: Record<string, string> = {
  draft: "Review the details, then pay.",
  awaiting_payment: "Waiting for your payment.",
  in_review: "Paid. Staff check every campaign before it runs.",
  active: "Showing in matching searches.",
  ended: "Delivery has ended. Clicks and enquiries can still count until settlement.",
  settled: "Delivery finished. If budget is left, you can extend it.",
  declined: "Declined by staff. The full payment is refunded.",
  cancelled: "Cancelled before payment. Nothing was charged.",
  suspended: "Stopped by staff. It will be settled with what it delivered.",
  needs_review: "Staff are checking the payment.",
};

/** "0.015" to 15000 micro units (up to six decimals); null otherwise. */
export function parseMicros(input: string): number | null {
  const match = /^(\d{1,6})(?:\.(\d{1,6}))?$/.exec(input.trim());
  if (!match) return null;
  return Number(match[1]) * 1_000_000 + Number((match[2] ?? "").padEnd(6, "0"));
}

/** Micro units back to a plain decimal for an input box: 15000 → "0.015". */
export function microsInput(micros: number): string {
  const whole = Math.floor(micros / 1_000_000);
  const fraction = String(micros % 1_000_000).padStart(6, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
}
