import type { SqlClient } from '../database.js';

/** Staff note for Paystack's refund.needs-attention; such bookings are listed first in Admin › Bookings. */
export const REFUND_NEEDS_ATTENTION_NOTE = 'Needs staff: Paystack could not pay this refund out. In the Paystack dashboard open the refund and use Retry Refund with the client’s bank or Mobile Money account details (ask the client for them).';

/** Paystack can take ten working days to pay a refund out, so only a longer wait needs a person. Alerts use it too. */
export const REFUND_ACCEPTED_DAYS = 14;

/**
 * SQL condition: booking `b` waits for a person on Matlao's staff (M-215). A no-show report, a payment
 * that did not match, or a refund that is due, failed or that Paystack could not pay out. A refund
 * Paystack is still working on waits for nobody until REFUND_ACCEPTED_DAYS have passed. `$n` is REFUND_NEEDS_ATTENTION_NOTE.
 * Admin › Bookings and the Overview's count both use it, so they never disagree.
 */
export const needsStaff = (n: number) =>
  `(b.status IN ('disputed','needs_review') OR b.refund_status IN ('due','failed') OR (b.refund_status='requested' AND (b.refund_note IS NOT DISTINCT FROM $${n}
    OR coalesce(b.refund_requested_at,b.updated_at) < now()-interval '${REFUND_ACCEPTED_DAYS} days')))`;

/** How many bookings wait for staff. */
export async function bookingWork(client: Pick<SqlClient, 'query'>): Promise<{ total: number }> {
  const row = (await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM bookings b WHERE ${needsStaff(1)}`, [REFUND_NEEDS_ATTENTION_NOTE])).rows[0];
  return { total: Number(row?.n ?? 0) };
}
