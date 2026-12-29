import type { SqlClient } from '../database.js';
import { purchasingStates } from './purchasing.js';

// M-185: which orders wait for a person of the shop, said once, so that the Overview, the menu, the
// list and an order's own page never disagree. The words staff read are in the web app's shop-work.ts.

/** How long a closed order is still asked about, in case its payment arrives late. */
export const LATE_PAYMENT_DAYS = 14;
/** What staff do next with an order, in the order of urgency. */
export const SHOP_TASKS = ['person', 'momo', 'refund', 'quote', 'send', 'prepare'] as const;
export type ShopTask = typeof SHOP_TASKS[number];

/** The task of an order `o`, or null while nobody of the shop has to do anything. */
export const TASK_SQL = `CASE
  WHEN o.stage='needs-review' OR (o.stage IN ('cancelled','awaiting-payment') AND o.payment_refusal IS NOT NULL AND o.backend='medusa' AND o.medusa_order_id IS NULL
    AND coalesce(o.goods_payment_url,'')<>'' AND o.created_at > now() - interval '${LATE_PAYMENT_DAYS} days') THEN 'person'
  WHEN o.stage='awaiting-payment' AND o.momo_submitted_at IS NOT NULL THEN 'momo'
  WHEN o.stage='refund-pending' THEN 'refund'
  WHEN o.stage IN ('awaiting-quote','quote-expired') THEN 'quote'
  WHEN o.stage='ready-to-dispatch' THEN 'send'
  WHEN o.stage='pickup' AND o.ready_at IS NULL THEN 'prepare' END`;

/**
 * The things members ask for that wait for an answer from staff. A product the shop has a code for is asked for
 * and announced by itself (M-182, M-184); words, and a business that asks for a price, need a person: first to
 * read them, also when others asked before, and again when purchasing has the goods. Of all the lines at purchasing
 * (purchasingStates): one it closed or deleted while people wait for it, one it refuses, one that is ordered in a
 * number only ERPNext knows, and goods that came a day ago while people still wait for them.
 */
export async function requestsToAnswer(client: Pick<SqlClient, 'query'>): Promise<Set<string>> {
  const { rows } = await client.query<{ topic: string; by_hand: boolean; unread: boolean }>(`SELECT r.topic, bool_or(r.product_id IS NULL OR r.for_business) AS by_hand,
      bool_or(r.status='open' AND (r.product_id IS NULL OR r.for_business)) AS unread
    FROM shop_requests r JOIN accounts a ON a.id=r.account_id WHERE a.deactivated_at IS NULL AND r.status IN ('open','sourcing') GROUP BY r.topic`);
  const lines = await purchasingStates(client, rows.map((row) => row.topic));
  return new Set(rows.filter((row) => {
    const line = lines.get(row.topic);
    return row.unread || (line && (line.unsure || line.missing > 0 || line.stuck > 0 || line.refused || (row.by_hand && ['in_stock', 'arrived', 'told'].includes(line.status))));
  }).map((row) => row.topic));
}

/** How much waits for the shop's staff: orders by task, and the things members ask for without an answer. */
export async function shopWork(client: Pick<SqlClient, 'query'>) {
  const orders = await client.query<{ task: ShopTask; n: number }>(`SELECT task,count(*)::int AS n FROM (SELECT ${TASK_SQL} AS task FROM shop_orders o) t WHERE task IS NOT NULL GROUP BY task`);
  const requests = (await requestsToAnswer(client)).size;
  const counts = Object.fromEntries(SHOP_TASKS.map((task) => [task, Number(orders.rows.find((row) => row.task === task)?.n ?? 0)])) as Record<ShopTask, number>;
  return { orders: counts, requests, total: Object.values(counts).reduce((sum, n) => sum + n, requests) };
}
