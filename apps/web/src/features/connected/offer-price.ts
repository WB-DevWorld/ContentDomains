import type { BookingFees } from "./bookings-shared";

/** "GH₵320" for a minor-unit amount, like v10's Services card. */
export function formatPrice(price: { minor: number; currency: string }) {
  const whole = price.minor % 100 === 0;
  try { return new Intl.NumberFormat("en-GH", { style: "currency", currency: price.currency, minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(price.minor / 100); }
  catch { return price.currency + " " + (price.minor / 100).toFixed(2).replace(/\.00$/u, ""); }
}

/** "4 hr", "3 hr 30 min" or "45 min", like v10. */
export function offeringDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 && hours + " hr", rest > 0 && rest + " min"].filter(Boolean).join(" ");
}

/** The lowest booking fee a client can pay, and whether another way of being served costs more. */
export function lowestFee(fees: BookingFees) {
  const salonFirst = fees.salonFeeMinor !== null && (fees.homeFeeMinor === null || fees.salonFeeMinor <= fees.homeFeeMinor);
  const minor = salonFirst ? fees.salonFeeMinor! : fees.homeFeeMinor!;
  return { minor, bps: salonFirst ? fees.salonFeeBps : fees.homeFeeBps, varies: fees.salonFeeMinor !== null && fees.homeFeeMinor !== null && fees.salonFeeMinor !== fees.homeFeeMinor };
}

/** What booking costs now, in a sentence, before anybody presses Book. */
export function bookingNote(fees: BookingFees, price: { minor: number; currency: string } | null | undefined) {
  const { minor, varies } = lowestFee(fees);
  if (price && minor >= price.minor) return "You pay the full price when you book.";
  const pay = (amount: number) => formatPrice({ minor: amount, currency: fees.currency });
  // Both ways of being served, so that a home visit never costs more than the card said (M-231).
  if (varies) {
    const salon = fees.salonFeeMinor!, home = fees.homeFeeMinor!;
    if (price && home >= price.minor) return `${pay(salon)} to book at the salon, the rest at your appointment. A home visit is paid in full when you book.`;
    if (price && salon >= price.minor) return `${pay(home)} to book a home visit, the rest at your appointment. A salon visit is paid in full when you book.`;
    return `${pay(salon)} to book at the salon, ${pay(home)} for a home visit. The rest at your appointment.`;
  }
  return `${pay(minor)} to book, the rest at your appointment.`;
}
