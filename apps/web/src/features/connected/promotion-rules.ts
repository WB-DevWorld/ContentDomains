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

/** "15", "15.5", "1,250.50" to minor units; null otherwise, so "12,50" and "0,500" are never read as 1,250 and 500. */
export function budgetMinor(input: string): number | null {
  const text = input.trim();
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(text) ? text.replaceAll(",", "") : text);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

/** An amount as people type it: "GHS 1,000", "1,000.50" and "50." are fine. Null when it isn't one. */
export function typedMinor(input: string, currency: string): number | null {
  let text = input.trim();
  if (text.toUpperCase().startsWith(currency.toUpperCase())) text = text.slice(currency.length).trim();
  return budgetMinor(text.replace(/\.$/, ""));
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

/**
 * What Explore shows. A paid result never stands alone (M-132), so when every match is a paid one,
 * the same posts are ordinary results: nobody is told that nothing was found, and nobody pays.
 */
export function exploreResults<S extends { post: { id: string } }>(items: S["post"][], slots: S[]): { organic: S["post"][]; sponsored: S[] } {
  const organic = withoutSponsored(items, slots.map(slot => slot.post.id));
  return organic.length || !slots.length ? { organic, sponsored: slots } : { organic: slots.map(slot => slot.post), sponsored: [] };
}

/** Whether a slot was at least `percent` visible in a foreground, non-prerendered tab. */
export function viewable(ratio: number, percent: number, hidden: boolean, prerendering = false): boolean {
  return !hidden && !prerendering && ratio * 100 >= percent;
}

export const STATUS_HELP: Record<string, string> = {
  draft: "Pay to send it to us for a check.",
  awaiting_payment: "If you have already paid, this updates within a few minutes.",
  in_review: "Paid. We check every promotion before it runs.",
  active: "It’s running.",
  ended: "The run is over. Late opens and enquiries can still be counted for a while.",
  settled: "The run is over.",
  declined: "We didn’t approve this one.",
  cancelled: "Cancelled before it ran.",
  suspended: "Matlao stopped this promotion.",
  needs_review: "We’re checking your payment. You don’t need to do anything.",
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
