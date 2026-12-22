import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { DatabaseService, type SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { billingMode } from '../billing/woocommerce.js';
import { loadShopSettings } from '../shop/shop-settings.js';
import { FlairocCatalog } from './flairoc.js';

// The admin revenue report (M-074). It reports only money Matlao has verified:
// plan invoices read back as paid from WooCommerce (M-052) and shop goods and delivery
// payments recorded on shop orders (M-057), less refunds recorded on shop orders.
// Simulated rows (staging, M-056) and money from staff or curated accounts are shown
// separately and never counted. Currencies are never added together. FLAIROC is reported
// as clicks only: its sales and any commission are not reported to Matlao.

export const FLAIROC_NOTE = 'Clicks, not sales; FLAIROC sales and any commission are not reported to Matlao.';
export const CAMPAIGNS_NOTE = 'Promote campaigns paid in this period (read back from WooCommerce), less refunds made in this period. A campaign budget is prepaid; unspent or under-delivered money is refunded at settlement.';
export const COSTS_NOTE = 'Costs not recorded.';

type Money = { currency: string; amount: number; count: number };
type DayRow = { day: string; currency: string; plans: number; goods: number; delivery: number; refunds: number };
type Stream = 'plans' | 'goods' | 'delivery' | 'refunds';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const round = (value: number) => Math.round(value * 100) / 100;

/** from and to are UTC days, inclusive. Default: the last 30 days. At most 366 days. */
export function parseRange(fromValue: unknown, toValue: unknown, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const pick = (value: unknown, fallback: string, label: string) => {
    if (value === undefined || value === '') return fallback;
    if (typeof value !== 'string' || !DAY.test(value) || Number.isNaN(Date.parse(value + 'T00:00:00Z')) || new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) !== value) throw new BadRequestException(`${label} must be a date like 2026-12-01.`);
    return value;
  };
  const to = pick(toValue, today, 'To');
  const from = pick(fromValue, new Date(Date.parse(to + 'T00:00:00Z') - 29 * 86400000).toISOString().slice(0, 10), 'From');
  const days = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
  if (days < 1) throw new BadRequestException('From must be on or before To.');
  if (days > 366) throw new BadRequestException('Choose at most 366 days.');
  return { from, to, start: from + 'T00:00:00Z', end: new Date(Date.parse(to + 'T00:00:00Z') + 86400000).toISOString() };
}

/** Always pass a qualified column (alias.account_id): identities has its own account_id. */
/** Staff (the personal account of an identity with any staff role) or curated (managed). */
const EXCLUDED = (column: string) => `(EXISTS (SELECT 1 FROM accounts xa WHERE xa.id=${column} AND xa.managed) OR EXISTS (SELECT 1 FROM identities xi JOIN staff_roles xs ON xs.identity_id=xi.id WHERE xi.account_id=${column}))`;

@Injectable()
export class RevenueService {
  constructor(private readonly db: DatabaseService, private readonly flairoc: FlairocCatalog, private readonly env: NodeJS.ProcessEnv = process.env) {}

  async report(account: ActingAccount, fromValue: unknown, toValue: unknown) {
    const range = parseRange(fromValue, toValue);
    const client = this.db;
    await requireAdmin(client, account);
    const params = [range.start, range.end];

    // Each money line, tagged: counted (real, members), simulated, or excluded (staff or curated).
    const lines = await client.query<{ stream: Stream; bucket: 'counted' | 'simulated' | 'excluded'; day: string; currency: string; amount: string; count: string }>(
      `WITH money AS (
         SELECT 'plans' AS stream, i.simulated, i.account_id, i.paid_at AS at, i.currency::text AS currency, i.amount
           FROM billing_invoices i WHERE i.status='paid' AND i.paid_at >= $1 AND i.paid_at < $2
         UNION ALL
         SELECT 'goods', o.simulated, o.account_id, o.goods_paid_at, o.currency::text, o.goods_total
           FROM shop_orders o WHERE o.goods_paid_at >= $1 AND o.goods_paid_at < $2
         UNION ALL
         SELECT 'delivery', o.simulated, o.account_id, o.delivery_paid_at, o.currency::text, o.delivery_quote
           FROM shop_orders o WHERE o.delivery_paid_at >= $1 AND o.delivery_paid_at < $2 AND o.delivery_quote IS NOT NULL
         UNION ALL
         SELECT 'refunds', o.simulated, o.account_id, o.updated_at, o.currency::text,
                COALESCE(o.refund_amount, o.goods_total + CASE WHEN o.delivery_paid_at IS NOT NULL THEN COALESCE(o.delivery_quote,0) ELSE 0 END)
           FROM shop_orders o WHERE o.stage='refunded' AND o.refunded_total=0 AND o.goods_paid_at IS NOT NULL AND o.updated_at >= $1 AND o.updated_at < $2
         UNION ALL
         SELECT 'refunds', o.simulated, o.account_id, r.refunded_at, o.currency::text, r.amount
           FROM shop_order_refunds r JOIN shop_orders o ON o.id=r.order_id WHERE o.goods_paid_at IS NOT NULL AND r.refunded_at >= $1 AND r.refunded_at < $2
       )
       SELECT m.stream AS stream, CASE WHEN m.simulated THEN 'simulated' WHEN ${EXCLUDED('m.account_id')} THEN 'excluded' ELSE 'counted' END AS bucket,
              to_char(m.at AT TIME ZONE 'UTC','YYYY-MM-DD') AS day, m.currency AS currency, sum(m.amount)::text AS amount, count(*)::text AS count
         FROM money m GROUP BY 1,2,3,4 ORDER BY 3,4,1`, params);

    const counted = lines.rows.filter((row) => row.bucket === 'counted');
    const totals = new Map<string, { currency: string; plans: number; goods: number; delivery: number; refunds: number }>();
    const days = new Map<string, DayRow>();
    for (const row of counted) {
      const amount = Number(row.amount);
      const total = totals.get(row.currency) ?? { currency: row.currency, plans: 0, goods: 0, delivery: 0, refunds: 0 };
      total[row.stream] = round(total[row.stream] + amount);
      totals.set(row.currency, total);
      const key = row.day + row.currency;
      const day = days.get(key) ?? { day: row.day, currency: row.currency, plans: 0, goods: 0, delivery: 0, refunds: 0 };
      day[row.stream] = round(day[row.stream] + amount);
      days.set(key, day);
    }
    const aside = (bucket: 'simulated' | 'excluded') => {
      const map = new Map<string, Money & { stream: Stream }>();
      for (const row of lines.rows.filter((r) => r.bucket === bucket)) {
        const key = row.stream + row.currency;
        const entry = map.get(key) ?? { stream: row.stream, currency: row.currency, amount: 0, count: 0 };
        entry.amount = round(entry.amount + Number(row.amount));
        entry.count += Number(row.count);
        map.set(key, entry);
      }
      return [...map.values()];
    };

    // Plan money that arrived but is held for a person (late, mismatched or refunded after the plan started).
    const held = await client.query<{ currency: string; amount: string; count: string }>(
      `SELECT currency::text AS currency, sum(amount)::text AS amount, count(*)::text AS count FROM billing_invoices
        WHERE status='needs_review' AND paid_at >= $1 AND paid_at < $2 AND NOT simulated GROUP BY 1 ORDER BY 1`, params);

    // Events exclude staff and curated accounts. Guests are included.
    const events = await client.query<{ kind: string; surface: string; product_ref: string | null; count: string }>(
      `SELECT kind, surface, product_ref, count(*)::text AS count FROM commerce_events e
        WHERE e.created_at >= $1 AND e.created_at < $2 AND (e.account_id IS NULL OR NOT ${EXCLUDED('e.account_id')})
        GROUP BY 1,2,3`, params);
    const paidOrders = await client.query<{ simulated: boolean; count: string }>(
      `SELECT o.simulated, count(*)::text AS count FROM shop_orders o WHERE o.goods_paid_at >= $1 AND o.goods_paid_at < $2 AND NOT ${EXCLUDED('o.account_id')} GROUP BY 1`, params);
    // Promote (M-058): prepaid campaign budgets, refunds made, and refunds still owed. Minor units.
    const campaignRows = await client.query<{ bucket: 'counted' | 'simulated' | 'excluded'; currency: string; paid: string; refunded: string; due: string; count: string }>(
      `SELECT CASE WHEN c.simulated THEN 'simulated' WHEN ${EXCLUDED('c.payer_account_id')} THEN 'excluded' ELSE 'counted' END AS bucket, c.currency::text AS currency,
              coalesce(sum(c.budget_minor) FILTER (WHERE c.paid_at >= $1 AND c.paid_at < $2),0)::text AS paid,
              coalesce(sum(c.refund_minor) FILTER (WHERE c.refund_status IN ('refunded','simulated','credited') AND c.refunded_at >= $1 AND c.refunded_at < $2),0)::text AS refunded,
              coalesce(sum(c.refund_minor) FILTER (WHERE c.refund_status='due'),0)::text AS due,
              count(*) FILTER (WHERE c.paid_at >= $1 AND c.paid_at < $2)::text AS count
         FROM promotion_campaigns c WHERE c.paid_at IS NOT NULL GROUP BY 1,2 ORDER BY 1,2`, params);
    const campaigns = campaignRows.rows.map((row) => ({
      bucket: row.bucket, currency: row.currency, campaigns: Number(row.count),
      paid: round(Number(row.paid) / 100), refunded: round(Number(row.refunded) / 100), refundDue: round(Number(row.due) / 100),
      net: round((Number(row.paid) - Number(row.refunded)) / 100),
    }));
    // M-079: members' campaign money by UTC day, for accounting: budgets on the day they were
    // paid, refunds on the day they were made. Simulated, staff and curated rows are left out.
    const campaignDays = await client.query<{ day: string; currency: string; paid: string; refunded: string; paid_count: string; refund_count: string }>(
      `WITH money AS (
         SELECT c.paid_at AS at, c.currency::text AS currency, c.budget_minor AS paid, 0::bigint AS refunded, 1 AS paid_count, 0 AS refund_count, c.payer_account_id
           FROM promotion_campaigns c WHERE NOT c.simulated AND c.paid_at >= $1 AND c.paid_at < $2
         UNION ALL
         SELECT c.refunded_at, c.currency::text, 0::bigint, c.refund_minor, 0, 1, c.payer_account_id
           FROM promotion_campaigns c WHERE NOT c.simulated AND c.refund_status='refunded' AND c.refund_minor > 0 AND c.refunded_at >= $1 AND c.refunded_at < $2
       )
       SELECT to_char(m.at AT TIME ZONE 'UTC','YYYY-MM-DD') AS day, m.currency, sum(m.paid)::text AS paid, sum(m.refunded)::text AS refunded,
              sum(m.paid_count)::text AS paid_count, sum(m.refund_count)::text AS refund_count
         FROM money m WHERE NOT ${EXCLUDED('m.payer_account_id')} GROUP BY 1,2 ORDER BY 1,2`, params);
    const campaignByDay = campaignDays.rows.map((row) => ({
      day: row.day, currency: row.currency, campaignsPaid: Number(row.paid_count), refundsMade: Number(row.refund_count),
      paid: round(Number(row.paid) / 100), refunded: round(Number(row.refunded) / 100), net: round((Number(row.paid) - Number(row.refunded)) / 100),
    }));
    const kindTotal = (kind: string) => events.rows.filter((row) => row.kind === kind).reduce((sum, row) => sum + Number(row.count), 0);

    const { settings } = await loadShopSettings(client);
    let titles = new Map<string, string>();
    try { titles = new Map((await this.flairoc.source.products(settings)).map((p) => [p.id, p.title])); } catch { /* titles are a convenience */ }
    const clicks = events.rows.filter((row) => row.kind === 'flairoc_outbound' && row.product_ref);
    const byProduct = new Map<string, { product: string; title: string; total: number; surfaces: Record<string, number> }>();
    for (const row of clicks) {
      const id = row.product_ref!.slice('flairoc:'.length);
      const entry = byProduct.get(id) ?? { product: id, title: titles.get(id) ?? 'No longer listed', total: 0, surfaces: {} };
      entry.total += Number(row.count);
      entry.surfaces[row.surface] = (entry.surfaces[row.surface] ?? 0) + Number(row.count);
      byProduct.set(id, entry);
    }
    const bySurface: Record<string, number> = {};
    for (const row of clicks) bySurface[row.surface] = (bySurface[row.surface] ?? 0) + Number(row.count);
    const mode = billingMode(this.env);

    return {
      range: { from: range.from, to: range.to, timezone: 'UTC' },
      payments: { mode, note: mode === 'test' ? 'This server takes WooCommerce test payments: amounts below are test payments, not real money.' : mode === 'simulate' ? 'This server simulates payments; simulated rows are listed separately and never counted.' : null },
      revenue: [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency)).map((t) => ({ ...t, net: round(t.plans + t.goods + t.delivery - t.refunds) })),
      byDay: [...days.values()],
      simulated: aside('simulated'),
      excluded: aside('excluded'),
      held: held.rows.map((row) => ({ currency: row.currency, amount: round(Number(row.amount)), count: Number(row.count) })),
      flairoc: {
        note: FLAIROC_NOTE,
        source: this.flairoc.status(),
        clicks: clicks.reduce((sum, row) => sum + Number(row.count), 0),
        byProduct: [...byProduct.values()].sort((a, b) => b.total - a.total),
        bySurface,
      },
      funnel: {
        productImpressions: kindTotal('product_impression'),
        productViews: kindTotal('product_view'),
        bagAdds: kindTotal('bag_add'),
        checkoutStarts: kindTotal('checkout_start'),
        paidOrders: Number(paidOrders.rows.find((row) => !row.simulated)?.count ?? 0),
        simulatedPaidOrders: Number(paidOrders.rows.find((row) => row.simulated)?.count ?? 0),
      },
      campaigns: { note: CAMPAIGNS_NOTE, rows: campaigns, byDay: campaignByDay },
      costs: COSTS_NOTE,
      notes: [
        'Plan revenue is billing invoices Matlao read back from WooCommerce as paid, on the day they were paid.',
        'Plan refunds are made in WooCommerce and are not recorded here; a plan invoice refunded after the plan started moves to "held for a person" and leaves the paid total.',
        'Shop refunds are counted on the day the order was recorded as refunded.',
        'Staff and curated accounts are excluded from every total and count; their money is listed separately.',
      ],
    };
  }
}

async function requireAdmin(client: Pick<SqlClient, 'query'>, account: ActingAccount) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}
