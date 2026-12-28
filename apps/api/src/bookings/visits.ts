import type { SqlClient } from '../database.js';

// Which bookings count as a visit the client may review (M-201). No service here, so that the
// reviews in content/ and the bookings can both use it.

type Query = Pick<SqlClient, 'query'>;
export type Visit = { id: string; endsAt: Date };

/**
 * SQL condition: booking `b` was paid, took place and is over at $n. A visit the seller never marked
 * as done counts once its time has passed, so a seller cannot stop a review by leaving it open.
 * Cancelled, refunded, missed and reported bookings do not count.
 */
export const visitOver = (b: string, n: number) => `(${b}.paid_at IS NOT NULL AND ${b}.payment_status<>'time_taken' AND ${b}.refund_status='none'
  AND ((${b}.status='completed' AND ${b}.starts_at<=$${n}::timestamptz) OR (${b}.status='confirmed' AND ${b}.ends_at<=$${n}::timestamptz)))`;

/** SQL condition: account `a` is neither switched off nor deleted. A deletion leaves the account row, without its name. */
export const stillHere = (a: string) => `(${a}.deactivated_at IS NULL AND NOT EXISTS(SELECT 1 FROM account_deletions d WHERE d.account_id=${a}.id AND d.completed_at IS NOT NULL))`;

/** The client's newest visit for this service that was over at `at`. */
export async function latestVisit(client: Query, offeringId: string, clientAccountId: string, at: number): Promise<Visit | null> {
  const row = (await client.query<{ id: string; ends_at: Date | string }>(
    `SELECT b.id,b.ends_at FROM bookings b WHERE b.offering_id=$1 AND b.client_account_id=$2 AND ${visitOver('b', 3)} ORDER BY b.ends_at DESC,b.id LIMIT 1`,
    [offeringId, clientAccountId, new Date(at).toISOString()])).rows[0];
  return row ? { id: row.id, endsAt: new Date(row.ends_at) } : null;
}
