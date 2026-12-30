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
