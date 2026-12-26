import { typedMinor } from "./promotion-rules.ts";

/** What to say beside the price when it can't be read. */
export const PRICE_UNCLEAR = "Write the price like 320, 45.50 or 1,250. Use a full stop for pesewas.";

/** Turns the form's price and time into the API's fields (M-081), or explains what is wrong. */
export function offeringTerms(price: string, hours: string, minutes: string): { priceMinor: number | null; priceCurrency?: string; durationMinutes: number | null } | string {
  const cleanPrice = price.replace(/\s/gu, "").replace(/^GH[S₵¢]?/iu, "");
  let priceMinor: number | null = null;
  if (cleanPrice) {
    priceMinor = typedMinor(cleanPrice, "GHS");
    if (priceMinor === null) return PRICE_UNCLEAR;
    if (priceMinor > 100_000_000) return "Enter a price up to GHS 1,000,000.";
  }
  let durationMinutes: number | null = null;
  if (hours.trim() || minutes.trim()) {
    if (!/^\d{0,2}$/u.test(hours.trim()) || !/^\d{0,3}$/u.test(minutes.trim())) return "Enter the time in whole hours and minutes.";
    durationMinutes = Number(hours.trim() || 0) * 60 + Number(minutes.trim() || 0);
    if (durationMinutes < 5 || durationMinutes > 2880) return "Enter an approximate time from 5 minutes to 48 hours.";
  }
  return { priceMinor, ...(priceMinor === null ? {} : { priceCurrency: "GHS" }), durationMinutes };
}
