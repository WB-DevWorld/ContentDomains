import { dayWords, deliveryDay, storedTerms, today } from './delivery-day.js';
import { deliveryKind } from './delivery-options.js';

// The day an order was promised for (M-151 addendum). The order keeps the terms as they stood at checkout; the
// day is counted when it is read, from the moment that counts. So a payment confirmed later moves the day by itself.

type Moment = Date | string | null;
type Counted = { delivery_terms?: unknown; delivery_option?: string | null; delivery_quote: string | number | null; goods_paid_at: Moment; created_at: Moment };
/** `words` is "today, …", "tomorrow, …" or "on …", as at checkout. `passed` is true from the day after. */
export type DueDay = { date: string; words: string; passed: boolean };

/** YYYY-MM-DD, or null: no day was named at checkout, what is stored cannot be read, or it is not paid yet and the payment counts. */
export function promisedDay(row: Counted): string | null {
  const terms = storedTerms(row.delivery_terms);
  const from = terms?.countedFrom === 'order' ? row.created_at : row.goods_paid_at;
  if (!terms?.closed || !from) return null;
  const free = row.delivery_quote !== null && Number(row.delivery_quote) === 0;
  return deliveryDay(deliveryKind(row.delivery_option ?? ''), terms, free, new Date(from))?.date ?? null;
}

/** The promised day while paid goods are still to come: not before, not while a person checks the order, not once they arrived. */
export function dueDay(row: Counted & { stage: string; delivered_at?: Moment }, now = new Date()): DueDay | null {
  if (!['ready-to-dispatch', 'dispatched'].includes(row.stage) || row.delivered_at) return null;
  const date = promisedDay(row);
  const on = date && today(storedTerms(row.delivery_terms)!, now);
  return date && on ? { date, words: dayWords({ date, today: on }), passed: date < on } : null;
}
