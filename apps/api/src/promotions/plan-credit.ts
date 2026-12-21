import type { SqlClient } from '../database.js';
import { isCreditPlan, loadBusinessSettings } from '../billing/business-settings.js';

// Monthly Promote credit on Pro, Max and Ultra (M-131). A separate pool from the wallet:
// it pays for Promote only, cannot pay plans, is never cashed out and lapses when the
// calendar month (UTC, which is Ghana time) ends. Budget left over from a campaign paid
// with credit goes back to the credit month it came from, never to the wallet.

type Client = Pick<SqlClient, 'query'>;

export type PlanCredit = {
  month: string;
  plan: string | null;
  currency: string;
  grantedMinor: number;
  usedMinor: number;
  availableMinor: number;
  /** Why there is no credit, in words for the member. */
  reason: string | null;
  lapsesAt: string;
};

export function creditMonth(now: Date): string {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

function lapsesAt(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString();
}

/**
 * The account's credit for this month. Grants the month's row the first time it is needed,
 * raises it after an upgrade, and caps what is available by the current plan after a downgrade.
 * Pass lock=true inside a transaction that will spend it.
 */
export async function planCredit(client: Client, accountId: string, now: Date, lock = false): Promise<PlanCredit> {
  const month = creditMonth(now);
  const { settings } = await loadBusinessSettings(client);
  const found = await client.query<{ plan: string; paying: boolean }>(
    `SELECT a.plan, EXISTS (SELECT 1 FROM account_subscriptions s WHERE s.account_id=a.id AND s.status IN ('active','grace') AND s.plan=a.plan) AS paying
     FROM accounts a WHERE a.id=$1`, [accountId]);
  const account = found.rows[0];
  const plan = account?.plan ?? null;
  const amount = plan && isCreditPlan(plan) && account?.paying ? settings.promoteCreditMinor[plan] : 0;
  if (amount > 0) {
    await client.query(
      `INSERT INTO promote_plan_credits(account_id,month,plan,granted_minor,currency) VALUES($1,$2::date,$3,$4,$5)
       ON CONFLICT (account_id,month) DO UPDATE SET granted_minor=GREATEST(promote_plan_credits.granted_minor,excluded.granted_minor),
         plan=CASE WHEN excluded.granted_minor>promote_plan_credits.granted_minor THEN excluded.plan ELSE promote_plan_credits.plan END,updated_at=now()`,
      [accountId, month, plan, amount, settings.currency]);
  }
  const row = (await client.query<{ granted_minor: string | number; used_minor: string | number; currency: string }>(
    `SELECT granted_minor,used_minor,currency FROM promote_plan_credits WHERE account_id=$1 AND month=$2::date${lock ? ' FOR UPDATE' : ''}`, [accountId, month])).rows[0];
  const granted = row ? Number(row.granted_minor) : 0;
  const used = row ? Number(row.used_minor) : 0;
  const available = Math.max(0, Math.min(granted, amount) - used);
  const reason = available > 0 ? null
    : !plan || !isCreditPlan(plan) ? 'Monthly Promote credit comes with Pro, Max and Ultra.'
    : !account?.paying ? 'Monthly Promote credit comes with a paid Pro, Max or Ultra plan.'
    : 'This month’s Promote credit is used. It renews on the 1st.';
  return { month, plan, currency: row?.currency ?? settings.currency, grantedMinor: Math.min(granted, amount), usedMinor: used, availableMinor: available, reason, lapsesAt: lapsesAt(month) };
}

/** Puts a campaign's unspent or declined budget back into the credit month it was paid from. */
export async function restorePlanCredit(client: Client, campaignId: string, amountMinor: number) {
  if (amountMinor <= 0) return;
  await client.query(
    `UPDATE promote_plan_credits p SET used_minor=GREATEST(0,p.used_minor-$2),updated_at=now()
     FROM promotion_campaigns c WHERE c.id=$1 AND p.account_id=c.payer_account_id AND p.month=c.paid_from_plan_credit`, [campaignId, amountMinor]);
}
