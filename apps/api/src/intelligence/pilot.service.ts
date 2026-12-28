import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { readAgreed, requireSame, stamp } from '../billing/agreed-change.js';
import { lossEffects, loadPlanParts, planReview, type PlanParts, type PlanReview } from '../billing/plan-review.js';
import { PAID_PLANS, isPlan, loadSettings, planRank, type LoadedSettings, type Plan } from '../billing/plan-settings.js';
import { memberPricing, type Pricing } from '../billing/pricing.js';
import { paidThrough, type Term } from '../billing/terms.js';

// Business pilot offer (M-135; strategy doc section 10, owner approved the business ladder
// on 21 Dec 2026): one free month of Pro for the first 100 businesses. Nothing is charged,
// so the prepaid rule holds. A claim starts an ordinary monthly term with the free months
// already covered; after that the usual reminders, grace period and move to Free apply,
// and the business can pay to stay on Pro like anyone else. Every number is admin-set:
// commercial_settings key 'pilot', edited in Admin › Data & Intelligence.

export type PilotSettings = {
  enabled: boolean;
  plan: Exclude<Plan, 'Free'>;
  months: number;
  /** How many businesses can claim, in claim order. */
  cap: number;
  /** Last day to claim (ISO date), or null for no end date. */
  endsOn: string | null;
  /** Who counts as a business: organisation accounts, or also anyone who has listed a service. */
  who: 'organisations' | 'organisations_and_sellers';
};

export const DEFAULT_PILOT_SETTINGS: PilotSettings = { enabled: true, plan: 'Pro', months: 1, cap: 100, endsOn: null, who: 'organisations_and_sellers' };

export function parsePilotSettings(value: unknown): PilotSettings {
  const body = (value && typeof value === 'object' && !Array.isArray(value) ? value : null) as Record<string, unknown> | null;
  if (!body) throw new BadRequestException('Pilot settings must be an object.');
  if (typeof body.enabled !== 'boolean') throw new BadRequestException('Say whether the pilot offer is on.');
  if (!isPlan(body.plan) || body.plan === 'Free') throw new BadRequestException('Choose a paid plan for the pilot offer.');
  const months = body.months;
  if (typeof months !== 'number' || !Number.isSafeInteger(months) || months < 1 || months > 12) throw new BadRequestException('Free months must be a whole number from 1 to 12.');
  const cap = body.cap;
  if (typeof cap !== 'number' || !Number.isSafeInteger(cap) || cap < 0 || cap > 100_000) throw new BadRequestException('The number of businesses must be a whole number from 0 to 100,000.');
  let endsOn: string | null = null;
  if (body.endsOn !== null && body.endsOn !== undefined && body.endsOn !== '') {
    if (typeof body.endsOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.endsOn) || !Number.isFinite(Date.parse(`${body.endsOn}T00:00:00Z`))) throw new BadRequestException('The last day must be a date such as 2027-03-31.');
    endsOn = body.endsOn;
  }
  if (body.who !== 'organisations' && body.who !== 'organisations_and_sellers') throw new BadRequestException('Choose who counts as a business.');
  return { enabled: body.enabled, plan: body.plan as PilotSettings['plan'], months, cap, endsOn, who: body.who };
}

export async function loadPilotSettings(client: Pick<SqlClient, 'query'>): Promise<{ settings: PilotSettings; updated: { by: string | null; at: string } | null }> {
  const row = (await client.query<{ value: unknown; updated_by: string | null; updated_at: Date | string }>("SELECT value,updated_by,updated_at FROM commercial_settings WHERE key='pilot'")).rows[0];
  if (!row) return { settings: DEFAULT_PILOT_SETTINGS, updated: null };
  let settings = DEFAULT_PILOT_SETTINGS;
  try { settings = parsePilotSettings(typeof row.value === 'string' ? JSON.parse(row.value) : row.value); } catch { settings = DEFAULT_PILOT_SETTINGS; }
  return { settings, updated: { by: row.updated_by, at: new Date(row.updated_at).toISOString() } };
}

const iso = (value: number | Date | string) => new Date(value).toISOString();
/** End of the last claim day, Accra time (UTC+0). */
const closesAt = (endsOn: string) => Date.parse(`${endsOn}T23:59:59.999Z`);

export type PilotOptions = { now?: () => number };

@Injectable()
export class PilotService {
  private readonly now: () => number;
  constructor(private readonly db: DatabaseService, options?: PilotOptions) {
    this.now = options?.now ?? Date.now;
  }

  /** Why this account cannot claim now, or null when it can. */
  private async refusal(client: Pick<SqlClient, 'query'>, account: ActingAccount, settings: PilotSettings): Promise<string | null> {
    if (!settings.enabled) return 'The pilot offer is not running.';
    if (settings.endsOn && this.now() > closesAt(settings.endsOn)) return 'The pilot offer has closed.';
    const [acc, owner, sub, claimed, claims, waiting] = await Promise.all([
      client.query<{ kind: string; managed: boolean; plan: Plan; services: number }>(
        "SELECT a.kind,a.managed,a.plan,(SELECT count(*)::int FROM content_offerings o WHERE o.account_id=a.id AND o.kind='service') AS services FROM accounts a WHERE a.id=$1", [account.accountId]),
      client.query("SELECT 1 FROM account_memberships WHERE identity_id=$1 AND account_id=$2 AND role='owner'", [account.identityId, account.accountId]),
      client.query<{ status: string }>('SELECT status FROM account_subscriptions WHERE account_id=$1', [account.accountId]),
      client.query('SELECT 1 FROM business_pilot_claims WHERE account_id=$1', [account.accountId]),
      client.query<{ n: number }>('SELECT count(*)::int AS n FROM business_pilot_claims'),
      client.query("SELECT 1 FROM billing_invoices WHERE account_id=$1 AND status IN ('open','awaiting_payment') LIMIT 1", [account.accountId]),
    ]);
    const row = acc.rows[0];
    if (!row) return 'Account not found.';
    if (claimed.rows.length) return 'This business has already used the pilot offer.';
    if (Number(claims.rows[0]?.n ?? 0) >= settings.cap) return `All ${settings.cap.toLocaleString('en-GB')} pilot places have been taken.`;
    if (row.managed) return 'Curated accounts cannot claim the pilot offer.';
    if (!owner.rows.length) return 'Only the account owner can claim the pilot offer.';
    const business = row.kind === 'organization' || (settings.who === 'organisations_and_sellers' && Number(row.services) > 0);
    if (!business) return settings.who === 'organisations' ? 'The pilot offer is for business accounts. Switch to your business account to claim it.' : 'The pilot offer is for businesses. Switch to your business account, or list a service first.';
    // Claiming would change the membership under it, and money paid on the open page would then buy nothing (M-190).
    if (waiting.rows.length) return 'You have a plan payment waiting. Pay it or cancel it first.';
    if (sub.rows[0] && ['active', 'grace'].includes(sub.rows[0].status)) return 'The pilot offer is for businesses without a paid plan. Your current plan already runs.';
    // A plan staff gave has no end date. The free month would swap it for one that ends (M-190).
    if (planRank(row.plan) >= planRank(settings.plan)) return `You already have ${row.plan}, so the free month of ${settings.plan} would add nothing.`;
    return null;
  }

  /** The term a claim starts, its free months already covered. */
  private freeTerm(settings: PilotSettings, now: number): Term {
    return { plan: settings.plan, interval: 'monthly', anchor: now, anniversaryDay: new Date(now).getUTCDate(), paidPeriods: settings.months, scheduledPlan: null, scheduledInterval: null };
  }

  /** The plan settings and prices a claim is shown with. Read outside a transaction: an older database may lack a table. */
  private async basis(accountId: string): Promise<{ settings: LoadedSettings; pricing: Pricing; parts: PlanParts }> {
    const loaded = await loadSettings(this.db);
    const pricing = await memberPricing(this.db, loaded.plans, accountId);
    return { settings: { ...loaded, plans: pricing.plans }, pricing, parts: await loadPlanParts(this.db) };
  }

  /** What claiming changes, shown before it happens like every other plan change (M-190). */
  private async review(client: Pick<SqlClient, 'query'>, accountId: string, pilot: PilotSettings, basis: { settings: LoadedSettings; pricing: Pricing; parts: PlanParts }, now: number): Promise<PlanReview> {
    const next = this.freeTerm(pilot, now);
    const accountPlan = (await client.query<{ plan: Plan }>('SELECT plan FROM accounts WHERE id=$1', [accountId])).rows[0]?.plan ?? 'Free';
    return planReview({
      outcome: { action: 'pay', quote: { kind: 'new', plan: pilot.plan, interval: 'monthly', amount: 0, periodStart: now, periodEnd: paidThrough(next), next } },
      plan: pilot.plan, interval: 'monthly', accountPlan, term: null, live: false, ...basis, waiting: null, now,
    });
  }

  /** The offer as this account sees it: shown on Membership. */
  async mine(account: ActingAccount) {
    const { settings } = await loadPilotSettings(this.db);
    const claimed = (await this.db.query<{ plan: string; months: number; granted_through: Date | string; claimed_at: Date | string }>(
      'SELECT plan,months,granted_through,claimed_at FROM business_pilot_claims WHERE account_id=$1', [account.accountId])).rows[0];
    const taken = Number((await this.db.query<{ n: number }>('SELECT count(*)::int AS n FROM business_pilot_claims')).rows[0]?.n ?? 0);
    const reason = claimed ? null : await this.refusal(this.db, account, settings);
    const canClaim = !claimed && reason === null;
    const now = this.now();
    const review = canClaim ? await this.review(this.db, account.accountId, settings, await this.basis(account.accountId), now) : null;
    return {
      ...(review ? { review, effects: await lossEffects(this.db, account.accountId, review), agreed: stamp(review, now) } : {}),
      offer: { enabled: settings.enabled, plan: settings.plan, months: settings.months, cap: settings.cap, left: Math.max(0, settings.cap - taken), endsOn: settings.endsOn },
      claimed: claimed ? { plan: claimed.plan, months: Number(claimed.months), grantedThrough: iso(claimed.granted_through), claimedAt: iso(claimed.claimed_at) } : null,
      canClaim,
      reason,
    };
  }

  /** Claims the offer: the plan starts now, its free months already covered. First come, first served. */
  async claim(account: ActingAccount, value?: unknown, mustAgree = false) {
    const agreed = readAgreed(value, mustAgree, this.now());
    const basis = agreed ? await this.basis(account.accountId) : null;
    return this.db.transaction(async (client) => {
      // One claim at a time, so the cap holds under simultaneous taps.
      await client.query("SELECT pg_advisory_xact_lock(hashtext('matlao.business_pilot'))");
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      const { settings } = await loadPilotSettings(client);
      const reason = await this.refusal(client, account, settings);
      if (reason) throw new ConflictException(reason);
      const now = agreed ? Date.parse(agreed.at) : this.now();
      if (agreed && basis) requireSame(agreed, await this.review(client, account.accountId, settings, basis, now));
      const term = this.freeTerm(settings, now);
      const through = paidThrough(term);
      await client.query(
        `INSERT INTO account_subscriptions(account_id,plan,billing_interval,anchor_at,anniversary_day,paid_periods,paid_through,status,scheduled_plan,scheduled_interval,version)
         VALUES($1,$2,'monthly',$3,$4,$5,$6,'active',NULL,NULL,1)
         ON CONFLICT (account_id) DO UPDATE SET plan=excluded.plan,billing_interval='monthly',anchor_at=excluded.anchor_at,anniversary_day=excluded.anniversary_day,
           paid_periods=excluded.paid_periods,paid_through=excluded.paid_through,status='active',scheduled_plan=NULL,scheduled_interval=NULL,
           lapsed_at=NULL,cleanup_due_at=NULL,version=account_subscriptions.version+1,updated_at=now()`,
        [account.accountId, settings.plan, iso(now), term.anniversaryDay, settings.months, iso(through)]);
      const before = (await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1', [account.accountId])).rows[0]?.plan;
      await client.query('UPDATE accounts SET plan=$2 WHERE id=$1', [account.accountId, settings.plan]);
      await client.query('INSERT INTO business_pilot_claims(account_id,claimed_by,plan,months,granted_through) VALUES($1,$2,$3,$4,$5)',
        [account.accountId, account.identityId, settings.plan, settings.months, iso(through)]);
      const until = new Date(through).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Accra' });
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'billing.pilot_claimed', account.accountId, JSON.stringify({ from: before, to: settings.plan, months: settings.months, paidThrough: iso(through) })]);
      await client.query('INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (event_key) DO NOTHING',
        [randomUUID(), account.accountId, `pilot:claimed:${account.accountId}`, 'billing', `${settings.plan} is active, free`,
          `Welcome to the Matlao business pilot. ${settings.plan} is free through ${until}. Nothing renews by itself: pay in Membership before then to keep ${settings.plan}, or the account moves to Free after the grace period.`]);
      return { plan: settings.plan, months: settings.months, paidThrough: iso(through), message: `${settings.plan} is active and free through ${until}.` };
    });
  }

  // ---------- Admin ----------

  async adminView(account: ActingAccount) {
    await requireAdmin(this.db, account);
    const loaded = await loadPilotSettings(this.db);
    const claims = await this.db.query<{ account_id: string; display_name: string; handle: string | null; plan: string; months: number; granted_through: Date | string; claimed_at: Date | string; account_plan: string }>(
      `SELECT c.*,a.display_name,a.handle,a.plan AS account_plan FROM business_pilot_claims c JOIN accounts a ON a.id=c.account_id ORDER BY c.claimed_at LIMIT 1000`);
    return {
      settings: loaded.settings, updated: loaded.updated, plans: PAID_PLANS,
      taken: claims.rows.length,
      claims: claims.rows.map((row, index) => ({ place: index + 1, accountId: row.account_id, displayName: row.display_name, handle: row.handle, plan: row.plan, months: Number(row.months), grantedThrough: iso(row.granted_through), claimedAt: iso(row.claimed_at), planNow: row.account_plan })),
    };
  }

  async updateSettings(account: ActingAccount, value: unknown) {
    await requireAdmin(this.db, account);
    const next = parsePilotSettings(value);
    return this.db.transaction(async (client) => {
      const before = await loadPilotSettings(client);
      await client.query(`INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('pilot',$1::jsonb,$2,now())
        ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`, [JSON.stringify(next), account.identityId]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'admin.pilot_changed', account.accountId, JSON.stringify({ before: before.settings, after: next })]);
      return { settings: next };
    });
  }
}

async function requireAdmin(client: Pick<SqlClient, 'query'>, account: ActingAccount) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}

