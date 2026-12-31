import type { SqlClient } from '../database.js';
import { escapeHtml, type MailSender } from '../mailer.js';

// M-224: one email once the payment of a shop order is confirmed. The row is written with the order and
// becomes due in the transaction that marks it paid, so a payment reported twice is still one email.

type Client = Pick<SqlClient, 'query'>;
type EmailLine = { title: string; quantity: number; unitPrice: number; amount?: number; options?: string };
type EmailOrder = {
  id: string; number: string; method: 'pickup' | 'delivery'; area: string; optionName: string | null; address: string | null;
  lines: EmailLine[]; goods: number; delivery: number; currency: string;
};

const BATCH = 20;
const ATTEMPTS = 5;
/** A confirmation days late only confuses, so mail set up later does not send old ones. */
const FRESH_HOURS = 48;

/** The number a member quotes: the shop's own once it has one, else the short code their order page shows. */
export const orderRef = (row: { id: string; medusa_display_id?: number | string | null }): string =>
  row.medusa_display_id ? String(row.medusa_display_id) : row.id.slice(0, 8).toUpperCase();

/** Written with the order. A simulated order takes no money and gets no email. */
export async function planOrderEmail(client: Client, orderId: string, identityId: string) {
  await client.query('INSERT INTO shop_order_emails(order_id,identity_id) VALUES($1,$2) ON CONFLICT (order_id) DO NOTHING', [orderId, identityId]);
}
/** Called where an order becomes paid, in the same transaction. */
export async function orderEmailDue(client: Client, orderId: string) {
  await client.query('UPDATE shop_order_emails SET due_at=now() WHERE order_id=$1 AND due_at IS NULL', [orderId]);
}

const amount = (value: number, currency: string) => `${currency} ${value.toFixed(2)}`;

export function orderPaidMail(origin: string, order: EmailOrder) {
  const link = `${origin}/shop/orders/?order=${order.id}`;
  const subject = `Payment received for order ${order.number}`;
  const items = order.lines.map((line) => ({
    name: `${line.quantity} × ${line.title}${line.options ? ` (${line.options})` : ''}`, price: amount(line.amount ?? line.unitPrice * line.quantity, order.currency),
  }));
  const where = order.method === 'pickup'
    ? `Pickup at ${order.area}. Please don’t travel yet: we’ll tell you when it’s ready to collect.`
    : `${order.optionName ?? 'Delivery'}: ${[order.address, order.area].filter(Boolean).join(', ')}.`;
  const fee = `${order.method === 'pickup' ? 'Pickup' : 'Delivery'}: ${amount(order.delivery, order.currency)}`;
  const total = `Total paid: ${amount(order.goods + order.delivery, order.currency)}`;
  const thanks = 'Thank you. We have your payment and the shop is preparing your order.';
  const why = 'You are getting this because you ordered from the Matlao shop. If this wasn’t you, tell us from Contact Matlao.';
  const text = [thanks, '', `Order ${order.number}`, ...items.map((item) => `${item.name}: ${item.price}`), fee, total, '', where, '', `See your order: ${link}`, '', why, `${origin}/help/contact/`].join('\n');
  const html = `<p>${escapeHtml(thanks)}</p>
<h2 style="font-size:18px">Order ${escapeHtml(order.number)}</h2>
<ul>${items.map((item) => `<li>${escapeHtml(item.name)}: ${escapeHtml(item.price)}</li>`).join('')}</ul>
<p>${escapeHtml(fee)}<br><strong>${escapeHtml(total)}</strong></p>
<p>${escapeHtml(where)}</p>
<p><a href="${escapeHtml(link)}">See your order</a></p>
<p style="color:#666;font-size:13px">${escapeHtml(why)} <a href="${escapeHtml(origin)}/help/contact/">Contact Matlao</a></p>`;
  return { subject, text, html };
}

/** The worker's step, each minute. A failed send is tried again later, up to five times. */
export async function sendDueOrderEmails(db: Client, options: { send: MailSender | null; origin: string | undefined }): Promise<number> {
  if (!options.send || !options.origin) return 0;
  let sent = 0;
  for (let n = 0; n < BATCH; n++) {
    // Claiming moves the time on first, so a crash while sending cannot send again at once.
    const claimed = (await db.query<{ order_id: string; identity_id: string }>(
      `UPDATE shop_order_emails SET attempts=attempts+1,due_at=now()+make_interval(mins => (attempts+1)*15)
        WHERE order_id=(SELECT e.order_id FROM shop_order_emails e JOIN shop_orders o ON o.id=e.order_id JOIN identities i ON i.id=e.identity_id
          WHERE e.due_at<=now() AND e.sent_at IS NULL AND e.attempts<$1 AND i.email IS NOT NULL
            AND o.goods_paid_at > now()-make_interval(hours => $2) AND o.stage IN ('ready-to-dispatch','pickup','dispatched','collected')
          ORDER BY e.due_at LIMIT 1 FOR UPDATE OF e SKIP LOCKED)
        RETURNING order_id,identity_id`, [ATTEMPTS, FRESH_HOURS])).rows[0];
    if (!claimed) break;
    const row = (await db.query<any>(
      `SELECT o.id,o.medusa_display_id,o.method,o.area,o.delivery_option_name,o.delivery_address,o.lines,o.goods_total,o.delivery_quote,o.currency,i.email
        FROM shop_orders o JOIN identities i ON i.id=$2 WHERE o.id=$1`, [claimed.order_id, claimed.identity_id])).rows[0];
    if (!row?.email) continue;
    try {
      await options.send({ to: row.email, ...orderPaidMail(options.origin, {
        id: row.id, number: orderRef(row), method: row.method, area: row.area, optionName: row.delivery_option_name ?? null, address: row.delivery_address ?? null,
        lines: typeof row.lines === 'string' ? JSON.parse(row.lines) : row.lines, goods: Number(row.goods_total), delivery: Number(row.delivery_quote ?? 0), currency: row.currency,
      }) });
      await db.query('UPDATE shop_order_emails SET sent_at=now(),error=NULL WHERE order_id=$1', [row.id]);
      sent++;
    } catch (error) {
      const reason = (error instanceof Error ? error.message : 'Send failed').replace(/\s+/g, ' ').slice(0, 200);
      await db.query('UPDATE shop_order_emails SET error=$2 WHERE order_id=$1', [row.id, reason]);
      break;
    }
  }
  return sent;
}
