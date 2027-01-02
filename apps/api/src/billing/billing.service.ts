import { DEFAULT_BUSINESS_SETTINGS, loadBusinessSettings, parseBusinessSettings } from './business-settings.js';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import { enforceWriteLimit } from '../content/write-limits.js';
import type { ActingAccount } from '../content/content.service.js';
import {
  ALLOWANCES, INTERVALS, PLANS, isInterval, isPlan, loadSettings, parseBillingSettings, parsePlanSettings,
  type BillingSettings, type Interval, type LoadedSettings, type Plan,
} from './plan-settings.js';
import { monthlyUse } from './monthly-use.js';
import { buyExtraSeats, extraSeatsTick, sale } from './extra-seats.js';
import { notSold, requireSold, type Buyer, type NotSold } from './sales-countries.js';
import { changedSince, readAgreed, requireSame, stamp } from './agreed-change.js';
import { lossEffects, loadPlanParts, planReview, type PlanParts } from './plan-review.js';
import { loadWalletSettings, walletDebit } from '../wallet/wallet-ledger.js';
import { memberPricing, shownAmount, visitorPricing, type Pricing } from './pricing.js';
import { DAY, changeOutcome, effectivePlan, paidThrough, type ChangeOutcome, type Quote, type Term } from './terms.js';
import { DEAD_STATUSES, PAID_STATUSES, WooClient, WooUnavailable, billingMode, metaValue, verifyWebhook, wooConfig, type Fetcher, type WooOrder } from './woocommerce.js';
import { MEDUSA_RETURN_PATH, MEDUSA_WEBHOOK_PATH, MedusaPlansClient, MedusaPlansUnavailable, medusaPlansConfig, medusaPlansProblem, paymentModeFits, verifyMedusaSignature, type PlanPayment } from './medusa-plans.js';
import { logEvent } from '../observability.js';
import { PaystackClient, PaystackUnavailable, billingProvider, isPaystackCheckoutUrl, isPaystackReference, paystackConfig, paystackKeyProblem, verifyPaystackSignature, type PaystackTransaction } from './paystack.js';

// Plans and billing (M-052). Matlao is the only subscription scheduler. Each payment is
// collected by the configured provider (MATLAO_BILLING_PROVIDER, M-119): WooCommerce as
// one order, through whatever gateways it offers, including manual MoMo, where staff
// confirm the transfer in WooCommerce and the order webhook activates the plan here; or
// Paystack as one hosted-checkout transaction (card or Mobile Money), verified with
// Paystack before anything changes; or CETECH's Medusa as one order, read back from it (M-150). accounts.plan stays the one field every rule reads.

type SubscriptionRow = {
  account_id: string; plan: Exclude<Plan, 'Free'>; billing_interval: Interval; anchor_at: Date | string; anniversary_day: number;
  paid_periods: number; paid_through: Date | string; status: 'active' | 'grace' | 'lapsed' | 'ended';
  scheduled_plan: Plan | null; scheduled_interval: Interval | null; lapsed_at: Date | string | null; cleanup_due_at: Date | string | null; version: number;
};
type InvoiceRow = {
  id: string; account_id: string; kind: Quote['kind']; plan: Plan; billing_interval: Interval; amount: string | number; currency: string;
  period_start: Date | string; period_end: Date | string; next_term: unknown; term_version: number | null; terms_version: number;
  status: 'open' | 'awaiting_payment' | 'paid' | 'void' | 'needs_review'; woo_order_id: string | number | null; payment_url: string | null;
  payment_method: string | null; created_at: Date | string; paid_at: Date | string | null; note: string | null; simulated?: boolean;
  shown_currency?: string | null; shown_amount?: string | number | null;
  /** Migration 0072 (M-119); absent before it, meaning WooCommerce. */
  provider?: 'woocommerce' | 'paystack' | 'simulated' | 'wallet' | 'medusa';
  /** Migration 0118 (M-150). */
  payment_reference?: string | null; medusa_order_id?: string | null; medusa_display_id?: string | number | null;
};
type PaystackRow = {
  reference: string; purpose: string; target_id: string; account_id: string; amount_minor: string | number; currency: string; mode: 'test' | 'live';
  status: string; authorization_url: string | null; created_at: Date | string;
};
/** Paystack statuses that may still turn into a payment; the worker closes them after 14 days. */
const PAYSTACK_WAITING = new Set(['initialized', 'ongoing', 'pending', 'processing', 'queued', 'abandoned', 'failed', 'not_found']);
/** Where Paystack sends the member back, and where its webhook is registered (M-119). */
export const PAYSTACK_CALLBACK_PATH = '/api/billing/paystack/callback';
export const PAYSTACK_WEBHOOK_PATH = '/api/billing/paystack/webhook';

const iso = (value: Date | string | number | null) => (value === null ? null : new Date(value).toISOString());
const ms = (value: Date | string) => new Date(value).getTime();
const earlyDays = (billing: BillingSettings) => Math.max(0, ...billing.reminderDays.map((d) => -d));
/** Medusa's answers for an invoice nobody has paid; the worker closes them after 14 days. */
const MEDUSA_UNPAID = new Set(['awaiting_payment', 'not_found']);
/** How resolveInvoice marks an invoice a person has dealt with. */
const RESOLVED = 'Resolved: ';
const REPLACED = 'A newer choice replaced this one. Check Membership for the current payment.';

export function termOf(row: SubscriptionRow): Term {
  return {
    plan: row.plan, interval: row.billing_interval, anchor: ms(row.anchor_at), anniversaryDay: Number(row.anniversary_day),
    paidPeriods: Number(row.paid_periods), scheduledPlan: row.scheduled_plan, scheduledInterval: row.scheduled_interval,
  };
}

/** Another payer through Medusa. Each answer is null for a payment that is not its own. */
export type MedusaPayer = {
  /** A signed message named this id: read the payment back and say how it stands. */
  message(id: string): Promise<string | null>;
  /** The member came back from Paystack with this reference: the address to send them to. */
  returned(reference: string): Promise<string | null>;
};

export type BillingOptions = { env?: NodeJS.ProcessEnv; fetcher?: Fetcher; now?: () => number };

@Injectable()
export class BillingService {
  private readonly env: NodeJS.ProcessEnv;
  private readonly fetcher?: Fetcher;
  private readonly now: () => number;
  constructor(private readonly db: DatabaseService, options?: BillingOptions) {
    this.env = options?.env ?? process.env;
    this.fetcher = options?.fetcher;
    this.now = options?.now ?? Date.now;
  }

  private readonly orderHandlers: ((orderId: number) => Promise<string | null>)[] = [];
  /** Lets other WooCommerce order owners (the shop) receive the same verified webhook. */
  onOtherOrder(handler: (orderId: number) => Promise<string | null>) { this.orderHandlers.push(handler); }

  private readonly referenceHandlers: ((reference: string) => Promise<string | null>)[] = [];
  /**
   * Lets other Paystack payers (Data & Intelligence plans, M-135) receive the same signed
   * webhook for references they own. A handler returns null for a reference that is not its own.
   */
  onPaystackReference(handler: (reference: string) => Promise<string | null>) { this.referenceHandlers.push(handler); }

  private medusaPayer: MedusaPayer | null = null;
  /** Lets the wallet receive Medusa's messages and Paystack's return for its own top-ups (M-150). */
  onMedusaPayment(payer: MedusaPayer) { this.medusaPayer = payer; }

  private readonly refundHandlers: ((reference: string) => Promise<string | null>)[] = [];
  /**
   * Lets payers that refund through Paystack (bookings, EA-051) receive the signed refund.*
   * events for their transaction references. The handler checks Paystack's own refund list
   * before changing anything and returns null for a reference that is not its own.
   */
  onPaystackRefund(handler: (reference: string) => Promise<string | null>) { this.refundHandlers.push(handler); }

  private woo(): WooClient | null {
    const config = wooConfig(this.env);
    return config ? new WooClient(config, this.fetcher) : null;
  }

  /** Paystack, when its keys fit the billing mode (M-119). Used for verifying whatever the provider. */
  private paystack(): PaystackClient | null {
    const config = paystackConfig(this.env);
    return config ? new PaystackClient(config, this.fetcher) : null;
  }

  /** Medusa for plan payments, when its settings are complete (M-150). Used for checking whatever the provider. */
  private medusa(): MedusaPlansClient | null {
    const config = medusaPlansConfig(this.env);
    return config ? new MedusaPlansClient(config, this.fetcher) : null;
  }

  /** Whether the provider that takes new plan payments is connected. */
  private providerConnected(): boolean {
    const provider = billingProvider(this.env);
    return provider === 'medusa' ? this.medusa() !== null : provider === 'paystack' ? this.paystack() !== null : wooConfig(this.env) !== null;
  }

  /** Why member checkout is closed, or null when it is open. */
  private checkoutClosed(settings: LoadedSettings): string | null {
    const mode = billingMode(this.env);
    if (mode === 'off') return 'Payments are not switched on for this server yet. Staff can still give plans.';
    if (mode !== 'simulate' && !this.providerConnected()) return 'The payment service is not connected yet. Staff can still give plans.';
    if (!settings.billing.checkoutEnabled) return 'Plan purchases are paused by an admin.';
    return null;
  }

  private environment() { try { return new URL(this.env.APP_ORIGIN ?? '').host || 'unknown'; } catch { return 'unknown'; } }

  // ---------- Members ----------

  /** M-129: a visitor sees prices in their network country's currency when it has prices and a rate. */
  async catalog(country: string | null = null) {
    const loaded = await loadSettings(this.db);
    const pricing = await visitorPricing(this.db, loaded.plans, country);
    const parts = await loadPlanParts(this.db);
    const visitor = { seenIn: country };
    return { ...this.catalogView({ ...loaded, plans: pricing.plans }, pricing, await notSold(this.db, visitor, 'plans')), features: parts.features, business: await this.businessView(parts, visitor) };
  }

  /** The settings with this member's charged prices (M-129), and how they are shown. */
  private async priced(client: Pick<SqlClient, 'query'>, accountId: string): Promise<{ settings: LoadedSettings; pricing: Pricing }> {
    const loaded = await loadSettings(client);
    const pricing = await memberPricing(client, loaded.plans, accountId);
    return { settings: { ...loaded, plans: pricing.plans }, pricing };
  }

  /** M-131: Promote credit and the extra-seat price, for the plans page. seatsCharged: extra seats can be bought (M-156). */
  private async businessView({ business }: PlanParts, buyer: Buyer) {
    return { currency: business.currency, promoteCreditMinor: business.promoteCreditMinor, extraSeatMinor: business.extraSeatMinor, seatsCharged: await sale(this.db, buyer).then((offer) => offer.closed === null, () => false) };
  }

  private catalogView(settings: LoadedSettings, pricing: Pricing, elsewhere: NotSold | null) {
    const closed = elsewhere?.reason ?? this.checkoutClosed(settings);
    return {
      currency: settings.plans.currency,
      // M-129: prices as the member sees them, and the cedis for one unit; plans[].prices stay the GHS charged.
      shownCurrency: pricing.shown,
      rate: pricing.rate,
      rateSource: pricing.rateSource ?? null,
      shownPrices: pricing.shownPrices,
      termsVersion: settings.plans.termsVersion,
      intervals: INTERVALS.filter((interval) => settings.billing.intervals[interval]),
      allowances: ALLOWANCES.map(({ key, label }) => ({ key, label })),
      plans: PLANS.map((plan) => ({ plan, ...settings.plans.plans[plan] })),
      reminderDays: settings.billing.reminderDays,
      graceDays: settings.billing.graceDays,
      cleanupDays: settings.billing.cleanupDays,
      // M-235: soldHere is false where plans are not sold, whatever way of paying.
      checkout: { available: closed === null, reason: closed, soldHere: elsewhere === null, testPayments: billingMode(this.env) === 'test', simulated: billingMode(this.env) === 'simulate', provider: billingProvider(this.env) },
    };
  }

  async mine(account: ActingAccount) {
    const { settings, pricing } = await this.priced(this.db, account.accountId);
    const rows = await this.db.query<SubscriptionRow & { account_plan: Plan; managed: boolean }>(
      `SELECT a.plan AS account_plan, a.managed, s.* FROM accounts a LEFT JOIN account_subscriptions s ON s.account_id=a.id WHERE a.id=$1`, [account.accountId]);
    const row = rows.rows[0];
    if (!row) throw new NotFoundException('Account not found.');
    const invoices = await this.db.query<InvoiceRow>('SELECT * FROM billing_invoices WHERE account_id=$1 ORDER BY created_at DESC LIMIT 10', [account.accountId]);
    const owner = await this.isOwner(this.db, account);
    const term = row.plan ? termOf(row) : null;
    const parts = await loadPlanParts(this.db);
    return {
      ...this.catalogView(settings, pricing, await notSold(this.db, account, 'plans')),
      features: parts.features,
      business: await this.businessView(parts, account),
      use: await monthlyUse(this.db, account.accountId),
      plan: row.account_plan,
      canManage: owner && !row.managed,
      manageReason: row.managed ? 'Curated accounts do not buy plans; an account manager sets them.' : owner ? null : 'Only the account owner can change its plan.',
      term: term && row.status !== 'ended' ? {
        plan: term.plan, interval: term.interval, status: row.status, anchorAt: iso(term.anchor), paidThrough: iso(paidThrough(term)),
        graceEndsAt: iso(paidThrough(term) + settings.billing.graceDays * DAY), scheduledPlan: term.scheduledPlan, scheduledInterval: term.scheduledInterval,
        cleanupDueAt: iso(row.cleanup_due_at), version: Number(row.version),
      } : null,
      invoices: invoices.rows.map((invoice) => this.invoiceView(invoice)),
    };
  }

  /** POST /billing/extra-seats: an organisation's owner buys or keeps extra team seats (M-156). */
  buyExtraSeats(account: ActingAccount, value: unknown) { return buyExtraSeats(this.db, account, value, this.now()); }

  /** GET /billing/use: this month's use, for Studio. */
  async use(account: ActingAccount) { return { use: await monthlyUse(this.db, account.accountId) }; }

  private invoiceView(row: InvoiceRow) {
    return {
      id: row.id, kind: row.kind, plan: row.plan, interval: row.billing_interval, amount: Number(row.amount), currency: row.currency,
      shownAmount: row.shown_currency ? Number(row.shown_amount) : null, shownCurrency: row.shown_currency ?? null,
      periodStart: iso(row.period_start), periodEnd: iso(row.period_end), status: row.status,
      paymentUrl: row.status === 'awaiting_payment' ? row.payment_url : null, paymentMethod: row.payment_method,
      createdAt: iso(row.created_at), paidAt: iso(row.paid_at), simulated: row.simulated === true,
      // M-150: the money has arrived and the order is being finished, so there is nothing left to pay.
      confirming: row.status === 'awaiting_payment' && row.provider === 'medusa' && !row.payment_url,
    };
  }

  private async isOwner(client: Pick<SqlClient, 'query'>, account: ActingAccount) {
    const role = await client.query("SELECT 1 FROM account_memberships WHERE identity_id=$1 AND account_id=$2 AND role='owner'", [account.identityId, account.accountId]);
    return role.rows.length > 0;
  }

  /** What the account has now, as both the preview and the change read it. */
  private async standing(client: Pick<SqlClient, 'query'>, accountId: string, lock = false) {
    const found = await client.query<SubscriptionRow>(`SELECT * FROM account_subscriptions WHERE account_id=$1${lock ? ' FOR UPDATE' : ''}`, [accountId]);
    const row = found.rows[0] && found.rows[0].status !== 'ended' ? found.rows[0] : null;
    const accountPlan = (await client.query<{ plan: Plan }>('SELECT plan FROM accounts WHERE id=$1', [accountId])).rows[0]?.plan ?? 'Free';
    const waiting = (await client.query<{ plan: string; amount: string | number }>(
      "SELECT plan,amount FROM billing_invoices WHERE account_id=$1 AND status IN ('open','awaiting_payment') ORDER BY created_at DESC LIMIT 1", [accountId])).rows[0];
    return { row, term: row ? termOf(row) : null, accountPlan, waiting: waiting ? { plan: waiting.plan, amount: Number(waiting.amount) } : null };
  }

  /** The change in the member's terms. The preview shows it and `choose` compares it, so the two can't drift apart (M-190). */
  private review(standing: Awaited<ReturnType<BillingService['standing']>>, outcome: Exclude<ChangeOutcome, { action: 'none' }>, chosen: { plan: Plan; interval: Interval }, settings: LoadedSettings, pricing: Pricing, parts: PlanParts, now: number) {
    const { row, term, accountPlan, waiting } = standing;
    return planReview({ outcome, ...chosen, accountPlan, term, live: row !== null && row.status !== 'lapsed', settings, pricing, parts, waiting, now });
  }

  /** Shows what choosing a plan means and costs now, without changing anything. */
  async quote(account: ActingAccount, value: unknown) {
    const { plan, interval } = choice(value);
    const { settings, pricing } = await this.priced(this.db, account.accountId);
    if (!settings.billing.intervals[interval] && plan !== 'Free') throw new BadRequestException('That billing interval is not offered.');
    const now = this.now();
    const standing = await this.standing(this.db, account.accountId);
    const byStaff = staffSetRefusal(standing.row, standing.accountPlan, plan);
    if (byStaff) return { action: 'none', message: byStaff };
    const outcome = changeOutcome(standing.term, plan, interval, now, settings.plans, earlyDays(settings.billing));
    if (outcome.action === 'none') return { action: 'none', message: outcome.message };
    const review = this.review(standing, outcome, { plan, interval }, settings, pricing, await loadPlanParts(this.db), now);
    const told = { review, effects: await lossEffects(this.db, account.accountId, review), agreed: stamp(review, now) };
    if (outcome.action === 'pay') return { action: 'pay', kind: outcome.quote.kind, plan, interval, amount: outcome.quote.amount, currency: settings.plans.currency, periodEnd: iso(outcome.quote.periodEnd),
      shownAmount: shownAmount(pricing, outcome.quote.amount), shownCurrency: pricing.shown, ...told };
    // Null when it starts on confirming: a due date that has passed is not a date to wait for.
    return { action: 'schedule', message: outcome.message, effectiveAt: review.startsAt, ...told };
  }

  /**
   * Applies a member's choice. Downgrades and interval changes are scheduled for the
   * end of the paid period. Anything that costs money creates an invoice and one
   * WooCommerce order, and returns its payment page.
   *
   * `value.agreed` is the stamp of the preview the member confirmed (M-190). The change is worked
   * out again for the moment of that preview and must come out the same, so the member is charged
   * exactly what they saw. Its id becomes the invoice's id: sending it twice finds the first one.
   * The site always requires it; without it (staff tools and tests) the change is made as it is now.
   */
  async choose(account: ActingAccount, value: unknown, mustAgree = false) {
    const { plan, interval } = choice(value);
    const agreed = readAgreed(value, mustAgree, this.now());
    const now = agreed ? Date.parse(agreed.at) : this.now();
    const { settings, pricing } = await this.priced(this.db, account.accountId);
    if (plan !== 'Free' && !settings.billing.intervals[interval]) throw new BadRequestException('That billing interval is not offered.');
    // M-100: pay from the Matlao wallet instead of WooCommerce. Spending needs no payment
    // service, so the checkout switch does not apply; the wallet's own switches do.
    const viaWallet = (value as { payWith?: unknown } | null)?.payWith === 'wallet';
    const wallet = viaWallet ? (await loadWalletSettings(this.db)).settings : null;
    if (wallet && !(wallet.enabled && wallet.payPlans)) throw new ServiceUnavailableException('Paying for plans from the wallet is paused by an admin.');
    if (wallet && wallet.currency !== settings.plans.currency) throw new ConflictException('The wallet and plan prices use different currencies.');
    // Every change closes a waiting payment, so first ask whether that one was just paid.
    await this.settleMedusaFirst('account_id', account.accountId);
    const parts = await loadPlanParts(this.db);
    const prepared = await this.db.transaction(async (client) => {
      const owner = await this.isOwner(client, account);
      const acc = await client.query<{ managed: boolean; display_name: string }>('SELECT managed,coalesce(billing_name,display_name) AS display_name FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      if (!acc.rows[0]) throw new NotFoundException('Account not found.');
      if (acc.rows[0].managed) throw new ForbiddenException('Curated accounts do not buy plans; an account manager sets them.');
      if (!owner) throw new ForbiddenException('Only the account owner can change its plan.');
      if (plan !== 'Free' && await this.deletionPending(client, account.accountId)) throw new ConflictException('This account is being deleted. Cancel the deletion request before choosing a plan.');
      // Checked again under the account lock: a payment whose money has arrived is never replaced, and the plan it buys is not changed under it (M-150).
      const arrived = await client.query(`SELECT 1 FROM billing_invoices WHERE account_id=$1 AND ${CONFIRMING_SQL}`, [account.accountId]);
      if (arrived.rows[0]) throw new ConflictException(CONFIRMING);
      // The same confirmation sent twice: answer with what the first one did, before any money moves.
      const earlier = agreed ? await this.earlier(client, account.accountId, agreed.id, plan, interval, viaWallet) : null;
      if (earlier) return { done: earlier };
      const standing = await this.standing(client, account.accountId, true);
      const { row, term } = standing;
      const byStaff = staffSetRefusal(row, standing.accountPlan, plan);
      if (byStaff) return { done: { action: 'none' as const, message: byStaff } };
      const outcome = changeOutcome(term, plan, interval, now, settings.plans, earlyDays(settings.billing));
      if (outcome.action === 'none') return { done: { action: 'none' as const, message: outcome.message } };
      if (agreed) {
        // The paid period, or the one being paid for, ended between looking and confirming, so other rules apply now.
        if (term && now < paidThrough(term) && this.now() >= paidThrough(term)) throw changedSince();
        if (outcome.action === 'pay' && outcome.quote.periodEnd <= this.now()) throw changedSince();
        requireSame(agreed, this.review(standing, outcome, { plan, interval }, settings, pricing, parts, now));
      }
      // Any new choice replaces an unpaid one. Its WooCommerce order is cancelled below.
      const replace = async () => (await client.query<{ id: string; woo_order_id: string | null }>(
        "UPDATE billing_invoices SET status='void',note='Replaced by a newer choice.',updated_at=now() WHERE account_id=$1 AND status IN ('open','awaiting_payment') RETURNING id,woo_order_id", [account.accountId])).rows;
      if (outcome.action === 'schedule') {
        const stale = await replace();
        await client.query('UPDATE account_subscriptions SET scheduled_plan=$2,scheduled_interval=$3,version=version+1,updated_at=now() WHERE account_id=$1',
          [account.accountId, outcome.term.scheduledPlan, outcome.term.scheduledInterval]);
        await audit(client, account.identityId, account.accountId, 'billing.change_scheduled', { plan, interval });
        return { done: { action: 'schedule' as const, message: outcome.message }, stale };
      }
      // M-235: for every way of paying. Moving down and cancelling above stay possible everywhere.
      await requireSold(client, account, 'plans');
      const closed = viaWallet ? null : this.checkoutClosed(settings);
      if (closed) throw new ServiceUnavailableException(closed);
      await enforceWriteLimit(client, account, 'checkout');
      const stale = await replace();
      const id = agreed?.id ?? randomUUID();
      const q = outcome.quote;
      await client.query(
        `INSERT INTO billing_invoices(id,account_id,kind,plan,billing_interval,amount,currency,period_start,period_end,next_term,term_version,terms_version,status,created_by,shown_currency,shown_amount,fx_rate)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,'open',$13,$14,$15,$16)`,
        [id, account.accountId, q.kind, q.plan, q.interval, q.amount, settings.plans.currency, iso(q.periodStart), iso(q.periodEnd), JSON.stringify(q.next),
          row ? Number(row.version) : null, settings.plans.termsVersion, account.identityId,
          ...(pricing.shown === 'GHS' ? [null, null, null] : [pricing.shown, shownAmount(pricing, Number(q.amount)), pricing.rate])]);
      if (viaWallet) {
        const amountMinor = Math.round(Number(q.amount) * 100);
        const paid = await walletDebit(client, { accountId: account.accountId, kind: 'plan', amountMinor, currency: settings.plans.currency, referenceType: 'billing_invoice', referenceId: id, createdBy: account.identityId, note: `${q.plan}, ${q.interval}` });
        await client.query("UPDATE billing_invoices SET simulated=$2,provider='wallet' WHERE id=$1", [id, paid.simulated]);
        const outcome = await this.applyPaymentWith(client, id, { id: 0, status: 'processing', currency: settings.plans.currency, total: Number(q.amount).toFixed(2), payment_method_title: WALLET_METHOD });
        if (outcome !== 'paid') throw new ConflictException('The membership changed. Review the current terms and try again.');
        return { done: { action: 'paid' as const, invoice: id, amount: q.amount, currency: settings.plans.currency, paidFrom: 'wallet' as const, message: `${q.plan} is active, paid from your wallet.` }, stale };
      }
      const email = await client.query<{ email: string | null }>('SELECT email FROM identities WHERE id=$1', [account.identityId]);
      return { invoice: { id, quote: q, name: acc.rows[0].display_name, email: email.rows[0]?.email ?? null }, stale };
    });
    if ('done' in prepared && prepared.done) {
      if ('stale' in prepared) for (const old of prepared.stale ?? []) if (old.woo_order_id) await this.woo()?.cancelOrder(Number(old.woo_order_id)).catch(() => undefined);
      return prepared.done;
    }
    const { invoice, stale } = prepared as { invoice: { id: string; quote: Quote; name: string; email: string | null }; stale: { id: string; woo_order_id: string | null }[] };
    if (billingMode(this.env) === 'simulate') {
      // Staging: the v10 simulated step. Nothing is sent to WooCommerce and no money moves.
      const moved = await this.db.query("UPDATE billing_invoices SET status='awaiting_payment',simulated=true,provider='simulated',updated_at=now() WHERE id=$1 AND status='open' RETURNING id", [invoice.id]);
      if (!moved.rows[0]) throw new ConflictException(REPLACED);
      await audit(this.db, account.identityId, account.accountId, 'billing.invoice_created', { invoice: invoice.id, plan: invoice.quote.plan, interval: invoice.quote.interval, amount: invoice.quote.amount, simulated: true });
      return { action: 'pay' as const, invoice: invoice.id, amount: invoice.quote.amount, currency: settings.plans.currency, paymentUrl: null, simulated: true };
    }
    if (billingProvider(this.env) === 'paystack') {
      for (const old of stale) if (old.woo_order_id) await this.woo()?.cancelOrder(Number(old.woo_order_id)).catch(() => undefined);
      return this.startPaystack(account, invoice, settings.plans.currency);
    }
    if (billingProvider(this.env) === 'medusa') {
      for (const old of stale) if (old.woo_order_id) await this.woo()?.cancelOrder(Number(old.woo_order_id)).catch(() => undefined);
      return this.startMedusa(account, invoice, settings.plans.currency);
    }
    const woo = this.woo();
    if (!woo) throw new ServiceUnavailableException('The payment service is not connected yet.');
    for (const old of stale) if (old.woo_order_id) await woo.cancelOrder(Number(old.woo_order_id)).catch(() => undefined);
    const label = `Matlao ${invoice.quote.plan} plan, ${invoice.quote.interval}${invoice.quote.kind === 'upgrade' ? ' upgrade' : ''}`;
    let order: WooOrder;
    try {
      order = await woo.createOrder({ invoiceId: invoice.id, accountId: account.accountId, environment: this.environment(), label, amount: invoice.quote.amount, currency: settings.plans.currency, email: invoice.email, name: invoice.name });
    } catch {
      await this.db.query("UPDATE billing_invoices SET status='void',note='The payment service could not create the order.',updated_at=now() WHERE id=$1 AND status='open'", [invoice.id]);
      throw new ServiceUnavailableException('The payment service did not answer. Nothing was charged. Please try again shortly.');
    }
    const paymentUrl = woo.paymentUrl(order);
    const moved = await this.db.query("UPDATE billing_invoices SET status='awaiting_payment',woo_order_id=$2,payment_url=$3,updated_at=now() WHERE id=$1 AND status='open' RETURNING id", [invoice.id, order.id, paymentUrl]);
    if (!moved.rows[0]) {
      // A second tap replaced this choice while its order was being created.
      await woo.cancelOrder(order.id).catch(() => undefined);
      throw new ConflictException(REPLACED);
    }
    await audit(this.db, account.identityId, account.accountId, 'billing.invoice_created', { invoice: invoice.id, plan: invoice.quote.plan, interval: invoice.quote.interval, amount: invoice.quote.amount, order: order.id });
    return { action: 'pay' as const, invoice: invoice.id, amount: invoice.quote.amount, currency: settings.plans.currency, paymentUrl };
  }

  /** What an earlier request with the same confirmation did, or null when this is the first. */
  private async earlier(client: Pick<SqlClient, 'query'>, accountId: string, id: string, plan: Plan, interval: Interval, viaWallet: boolean) {
    const invoice = (await client.query<InvoiceRow>('SELECT * FROM billing_invoices WHERE id=$1', [id])).rows[0];
    if (!invoice) return null;
    if (invoice.account_id !== accountId || invoice.plan !== plan || invoice.billing_interval !== interval) throw new BadRequestException('Refresh this page, then try again.');
    const answer = { invoice: invoice.id, amount: Number(invoice.amount), currency: invoice.currency };
    if (invoice.status === 'paid') return { action: 'paid' as const, ...answer, message: `${invoice.plan} is active. This payment was already made, so you were not charged again.` };
    // The first press started a card payment and this one is from the wallet: that is another choice, shown afresh.
    if (viaWallet) throw changedSince('You already started paying for this another way. Nothing was taken from your wallet. Check the change again before you confirm.');
    if (invoice.status === 'open') throw new ConflictException({ message: 'Your payment is being prepared. Try again in a moment.', error: 'plan_payment_preparing' });
    if (invoice.status === 'awaiting_payment') return { action: 'pay' as const, ...answer, paymentUrl: invoice.payment_url, ...(invoice.simulated ? { simulated: true } : {}) };
    // Closed or with staff: it is never opened again under the same confirmation.
    throw changedSince();
  }

  /** The member's view of one invoice. Asks WooCommerce when it is still waiting. */
  async invoice(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue);
    const found = await this.db.query<InvoiceRow>('SELECT * FROM billing_invoices WHERE id=$1 AND account_id=$2', [id, account.accountId]);
    if (!found.rows[0]) throw new NotFoundException('Invoice not found.');
    if (found.rows[0].status === 'awaiting_payment') await this.reconcileInvoice(found.rows[0]).catch(() => undefined);
    const fresh = await this.db.query<InvoiceRow>('SELECT * FROM billing_invoices WHERE id=$1', [id]);
    return this.invoiceView(fresh.rows[0]);
  }

  /** Staging only: completes a simulated invoice as v10's "Simulate payment" does. */
  async simulatePayment(account: ActingAccount, idValue: unknown) {
    if (billingMode(this.env) !== 'simulate') throw new ForbiddenException('Simulated payments are only available on staging.');
    const id = uuid(idValue);
    const found = await this.db.query<InvoiceRow>("SELECT * FROM billing_invoices WHERE id=$1 AND account_id=$2 AND simulated=true AND status='awaiting_payment'", [id, account.accountId]);
    if (!found.rows[0]) throw new ConflictException('This payment can no longer be simulated.');
    const outcome = await this.applyPayment(id, { id: 0, status: 'processing', currency: found.rows[0].currency, total: String(found.rows[0].amount), payment_method_title: 'Simulated payment (staging)' });
    if (outcome !== 'paid') throw new ConflictException('The membership changed. Review the current terms and try again.');
    const fresh = await this.db.query<InvoiceRow>('SELECT * FROM billing_invoices WHERE id=$1', [id]);
    return this.invoiceView(fresh.rows[0]);
  }

  async cancelInvoice(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue);
    await this.settleMedusaFirst('id', id, account.accountId);
    const found = await this.db.query<InvoiceRow>(`UPDATE billing_invoices SET status='void',note='Cancelled by the member.',updated_at=now() WHERE id=$1 AND account_id=$2 AND status IN ('open','awaiting_payment') AND NOT (${CONFIRMING_SQL}) RETURNING *`, [id, account.accountId]);
    const row = found.rows[0];
    if (!row) throw new ConflictException('This invoice can no longer be cancelled.');
    if (row.woo_order_id) await this.woo()?.cancelOrder(Number(row.woo_order_id)).catch(() => undefined);
    return this.invoiceView(row);
  }

  // ---------- Paystack (M-119) ----------

  /** Starts one Paystack transaction for a new invoice and returns its hosted checkout page. */
  private async startPaystack(account: ActingAccount, invoice: { id: string; quote: Quote; email: string | null }, currency: string) {
    const paystack = this.paystack();
    const closeInvoice = (note: string) => this.db.query("UPDATE billing_invoices SET status='void',note=$2,updated_at=now() WHERE id=$1 AND status='open'", [invoice.id, note]);
    if (!paystack) { await closeInvoice('The payment service is not connected.'); throw new ServiceUnavailableException('The payment service is not connected yet.'); }
    const amountMinor = Math.round(Number(invoice.quote.amount) * 100);
    if (amountMinor <= 0) {
      await closeInvoice('Nothing to pay online.');
      throw new ConflictException('This change has nothing to pay online. Ask Matlao staff to apply it, or choose it when your period renews.');
    }
    if (!invoice.email) {
      await closeInvoice('No email address for the payment receipt.');
      throw new BadRequestException('Paying by card or Mobile Money needs an email address on your sign-in account for the receipt. Add one, then try again.');
    }
    // One transaction per invoice, so the reference itself names the invoice.
    const reference = `mtl-plan-${invoice.id}`;
    await this.db.query(
      `INSERT INTO paystack_transactions(reference,purpose,target_id,account_id,amount_minor,currency,mode) VALUES($1,'plan',$2,$3,$4,$5,$6)`,
      [reference, invoice.id, account.accountId, amountMinor, currency, paystack.mode]);
    let started: { authorizationUrl: string; accessCode: string | null };
    try {
      started = await paystack.initialize({
        reference, amountMinor, currency, email: invoice.email, callbackUrl: this.callbackUrl(),
        metadata: { matlao_invoice: invoice.id, matlao_account: account.accountId, matlao_environment: this.environment(), plan: invoice.quote.plan, interval: invoice.quote.interval },
      });
    } catch {
      await this.db.query("UPDATE paystack_transactions SET status='not_started',updated_at=now() WHERE reference=$1", [reference]);
      await closeInvoice('The payment service could not start the payment.');
      throw new ServiceUnavailableException('The payment service did not answer. Nothing was charged. Please try again shortly.');
    }
    await this.db.query('UPDATE paystack_transactions SET authorization_url=$2,access_code=$3,updated_at=now() WHERE reference=$1', [reference, started.authorizationUrl, started.accessCode]);
    const moved = await this.db.query("UPDATE billing_invoices SET status='awaiting_payment',provider='paystack',payment_url=$2,updated_at=now() WHERE id=$1 AND status='open' RETURNING id", [invoice.id, started.authorizationUrl]);
    // A second tap replaced this choice meanwhile. The unpaid Paystack page simply expires;
    // if it is paid anyway, the void invoice goes to staff review like a late WooCommerce payment.
    if (!moved.rows[0]) throw new ConflictException(REPLACED);
    await audit(this.db, account.identityId, account.accountId, 'billing.invoice_created', { invoice: invoice.id, plan: invoice.quote.plan, interval: invoice.quote.interval, amount: invoice.quote.amount, provider: 'paystack', reference, mode: paystack.mode });
    return { action: 'pay' as const, invoice: invoice.id, amount: invoice.quote.amount, currency, paymentUrl: started.authorizationUrl };
  }

  private callbackUrl() {
    const origin = (() => { try { return new URL(this.env.APP_ORIGIN ?? '').origin; } catch { return ''; } })();
    return `${origin}${PAYSTACK_CALLBACK_PATH}`;
  }

  /** Where the member lands after Paystack's page: Membership, with a plain outcome. */
  returnUrl(outcome: string) {
    const origin = (() => { try { return new URL(this.env.APP_ORIGIN ?? '').origin; } catch { return ''; } })();
    const state = outcome === 'paid' || outcome === 'already_handled' ? 'paid' : outcome === 'needs_review' ? 'review' : outcome === 'unknown' ? 'unknown' : outcome === 'confirming' ? 'confirming' : 'pending';
    return `${origin}/plans/?payment=${state}`;
  }

  /**
   * Paystack's return to the callback address. The query only names a reference; Matlao
   * asks Paystack for the transaction and applies a verified payment once. Never trusts the browser.
   */
  async paystackReturn(referenceValue: unknown): Promise<string> {
    if (!isPaystackReference(referenceValue)) return 'unknown';
    const found = await this.db.query<PaystackRow>('SELECT * FROM paystack_transactions WHERE reference=$1', [referenceValue]);
    const txn = found.rows[0];
    if (!txn || txn.purpose !== 'plan') return 'unknown';
    const invoice = await this.db.query<InvoiceRow>('SELECT * FROM billing_invoices WHERE id=$1', [txn.target_id]);
    if (!invoice.rows[0]) return 'unknown';
    if (invoice.rows[0].status === 'paid') return 'paid';
    try { return await this.reconcilePaystack(invoice.rows[0]); } catch { return 'unavailable'; }
  }

  /**
   * Paystack webhooks. The signature is HMAC-SHA512 of the raw body with the secret key.
   * Each delivery is recorded once; a charge.success is then verified with Paystack before
   * anything changes, so a body alone never activates a plan.
   */
  async paystackWebhook(raw: Buffer | undefined, headers: Record<string, string | string[] | undefined>) {
    const config = paystackConfig(this.env);
    const paystack = this.paystack();
    if (!config || !paystack) throw new ServiceUnavailableException('Billing is not connected.');
    const header = (name: string) => { const v = headers[name]; return Array.isArray(v) ? v[0] : v; };
    const body = raw ?? Buffer.alloc(0);
    if (!verifyPaystackSignature(body, header('x-paystack-signature'), config.secretKey)) throw new ForbiddenException('Signature check failed.');
    let parsed: { event?: unknown; data?: { reference?: unknown; transaction_reference?: unknown } } | null = null;
    try { parsed = JSON.parse(body.toString('utf8')); } catch { parsed = null; }
    const event = typeof parsed?.event === 'string' ? parsed.event.slice(0, 100) : null;
    // refund.* events (pending, processing, needs-attention, processed, failed) name the refunded
    // transaction in data.transaction_reference; charge events name it in data.reference.
    const refundEvent = event !== null && event.startsWith('refund.');
    const rawReference = refundEvent ? parsed?.data?.transaction_reference : parsed?.data?.reference;
    const reference = isPaystackReference(rawReference) ? rawReference : null;
    // Paystack sends no delivery id; a repeated delivery repeats the same signed body. A repeat
    // is skipped once its first delivery reached a final outcome; an unconfirmed one is checked again.
    const delivery = createHash('sha256').update(body).digest('hex');
    const seen = await this.db.query<{ id: string }>(
      `INSERT INTO billing_events(id,source,delivery_id,topic,reference,outcome) VALUES($1,'paystack',$2,$3,$4,'received')
       ON CONFLICT (source,delivery_id) DO UPDATE SET outcome='received',received_at=now()
       WHERE billing_events.outcome NOT IN ('paid','already_handled','needs_review','not_matlao','ignored','refunded','refund_failed') RETURNING id`,
      [randomUUID(), delivery, event, reference]);
    if (!seen.rows[0]) return { received: true, duplicate: true };
    const record = (outcome: string, invoiceId: string | null = null) => this.db.query('UPDATE billing_events SET outcome=$2,invoice_id=$3 WHERE id=$1', [seen.rows[0].id, outcome, invoiceId]);
    if (refundEvent && reference) {
      for (const handler of this.refundHandlers) {
        let outcome: string | null;
        try { outcome = await handler(reference); } catch { outcome = 'unavailable'; }
        if (outcome === null) continue;
        if (outcome === 'unavailable') return this.retryLater(seen.rows[0].id);
        await record(outcome);
        return { received: true };
      }
      // Plan, shop and other refunds are made and recorded by staff in Paystack (M-119).
      await record('ignored'); return { received: true };
    }
    if (event !== 'charge.success' || !reference) { await record('ignored'); return { received: true }; }
    const txn = (await this.db.query<PaystackRow>('SELECT * FROM paystack_transactions WHERE reference=$1', [reference])).rows[0];
    if (!txn) {
      for (const handler of this.referenceHandlers) {
        let outcome: string | null;
        try { outcome = await handler(reference); } catch { outcome = 'unavailable'; }
        if (outcome === null) continue;
        if (outcome === 'unavailable') return this.retryLater(seen.rows[0].id);
        await record(outcome);
        return { received: true };
      }
    }
    if (!txn || txn.purpose !== 'plan') { await record('not_matlao'); return { received: true }; }
    const invoice = (await this.db.query<InvoiceRow>('SELECT * FROM billing_invoices WHERE id=$1', [txn.target_id])).rows[0];
    if (!invoice) { await record('not_matlao'); return { received: true }; }
    let outcome: string;
    try { outcome = await this.reconcilePaystack(invoice); } catch { outcome = 'unavailable'; }
    if (outcome === 'unavailable') return this.retryLater(seen.rows[0].id);
    await record(outcome, invoice.id);
    return { received: true };
  }

  /** Verifies an invoice's Paystack transaction with Paystack and applies a matching payment once. */
  private async reconcilePaystack(invoice: InvoiceRow): Promise<string> {
    const paystack = this.paystack();
    if (!paystack) return 'not_connected';
    const found = await this.db.query<PaystackRow>("SELECT * FROM paystack_transactions WHERE purpose='plan' AND target_id=$1 ORDER BY created_at DESC LIMIT 1", [invoice.id]);
    const txn = found.rows[0];
    if (!txn) return 'not_connected';
    if (txn.status === 'not_started') return 'not_started';
    let data: PaystackTransaction | null;
    try { data = await paystack.verify(txn.reference); } catch (error) {
      if (error instanceof PaystackUnavailable) return 'unavailable';
      throw error;
    }
    if (!data) return 'not_found';
    await this.db.query(
      `UPDATE paystack_transactions SET status=$2,paystack_id=$3,channel=$4,gateway_response=$5,paid_at=$6,verified_at=now(),updated_at=now() WHERE reference=$1 AND status<>'mismatch'`,
      [txn.reference, data.status.slice(0, 40), Number.isSafeInteger(data.id) ? data.id : null, typeof data.channel === 'string' ? data.channel.slice(0, 40) : null,
        typeof data.gateway_response === 'string' ? data.gateway_response.slice(0, 200) : null, validDate(data.paid_at ?? data.paidAt)]);
    if (data.reference !== txn.reference) return this.flag(invoice.id, 'Paystack answered for a different reference.');
    if (data.status === 'reversed' && invoice.status === 'paid') return this.flag(invoice.id, 'The Paystack payment was reversed after the plan was applied. Review the plan.');
    if (data.status !== 'success') return data.status;
    const expectedMinor = Math.round(Number(invoice.amount) * 100);
    const domainOk = !data.domain || data.domain === txn.mode;
    if (!domainOk || data.currency !== invoice.currency || data.currency !== txn.currency || data.amount !== expectedMinor || data.amount !== Number(txn.amount_minor)) {
      await this.db.query("UPDATE paystack_transactions SET status='mismatch',updated_at=now() WHERE reference=$1", [txn.reference]);
      const paid = `${data.currency} ${(Number(data.amount) / 100).toFixed(2)}${domainOk ? '' : ` (${data.domain} mode)`}`;
      // Money arrived but not what was asked for: never applied, staff refund or settle it in Paystack.
      if (invoice.status === 'paid' || invoice.status === 'needs_review') return 'already_handled';
      return this.flagPaid(invoice.id, `Paystack payment ${paid} does not match the invoice. Refund or settle it in Paystack.`);
    }
    const channel = data.channel === 'mobile_money' ? 'Mobile Money' : data.channel === 'card' ? 'card' : data.channel || 'Paystack';
    return this.applyPayment(invoice.id, { id: 0, status: 'processing', currency: data.currency, total: (data.amount / 100).toFixed(2), payment_method_title: `Paystack (${channel})`, transaction_id: txn.reference });
  }

  /** Like flag, but money did move: records when it was seen. What staff wrote when they closed it stays in view. */
  private async flagPaid(invoiceId: string, note: string) {
    await this.db.query(
      `UPDATE billing_invoices SET status='needs_review',paid_at=coalesce(paid_at,now()),updated_at=now(),
         note=$2::text || CASE WHEN note LIKE $3 THEN ' Staff closed it before and wrote: ' || substr(note,$4::int) ELSE '' END
       WHERE id=$1 AND status<>'needs_review'`, [invoiceId, note, `${RESOLVED}%`, RESOLVED.length + 1]);
    return 'needs_review';
  }

  // ---------- Medusa (M-150) ----------

  /** Asks Medusa to take a new invoice's exact amount and returns Paystack's page for it. */
  private async startMedusa(account: ActingAccount, invoice: { id: string; quote: Quote; name: string; email: string | null }, currency: string) {
    const medusa = this.medusa();
    const closeInvoice = (note: string) => this.db.query("UPDATE billing_invoices SET status='void',note=$2,updated_at=now() WHERE id=$1 AND status='open'", [invoice.id, note]);
    if (!medusa) { await closeInvoice('The payment service is not connected.'); throw new ServiceUnavailableException('The payment service is not connected yet.'); }
    const amountMinor = Math.round(Number(invoice.quote.amount) * 100);
    if (amountMinor <= 0) {
      await closeInvoice('Nothing to pay online.');
      throw new ConflictException('This change has nothing to pay online. Ask Matlao staff to apply it, or choose it when your period renews.');
    }
    if (!invoice.email) {
      await closeInvoice('No email address for the payment receipt.');
      throw new BadRequestException('Paying by card or Mobile Money needs an email address on your sign-in account for the receipt. Add one, then try again.');
    }
    // Recorded before the call: if the answer is lost, a payment made anyway is still found.
    await this.db.query("UPDATE billing_invoices SET provider='medusa' WHERE id=$1", [invoice.id]);
    const ask = { invoiceId: invoice.id, plan: invoice.quote.plan, interval: invoice.quote.interval, kind: invoice.quote.kind, amountMinor, currency, email: invoice.email, name: invoice.name };
    let started: PlanPayment;
    try {
      // Asking twice for one invoice is safe: Medusa answers with the payment it already has.
      started = await medusa.start(ask).catch((error) => { if (error instanceof MedusaPlansUnavailable) return medusa.start(ask); throw error; });
      if (started.status !== 'awaiting_payment' || started.amountMinor !== amountMinor || started.currency !== currency || !isPaystackReference(started.reference)) throw new Error('Medusa answered with another payment.');
      // A test page in live mode, or the other way round, is never shown.
      if (!paymentModeFits(started.paymentMode, medusa.mode)) throw new Error(`Medusa's payment is ${started.paymentMode ?? 'of unknown mode'}, but Matlao is in ${medusa.mode} mode.`);
      if (!isPaystackCheckoutUrl(started.paymentUrl)) throw new Error('Medusa sent an unexpected checkout address.');
    } catch (error) {
      // The member never saw a payment page, so nothing can have been charged.
      logEvent({ level: 'error', event: 'medusa_plan_payment_not_started', invoice: invoice.id, reason: (error as Error).message });
      await closeInvoice('The payment service could not start the payment.');
      throw new ServiceUnavailableException('The payment service did not answer. Nothing was charged. Please try again shortly.');
    }
    // Kept even when a second tap has replaced this choice, so its payment can still be recognised.
    await this.db.query('UPDATE billing_invoices SET payment_reference=$2,payment_url=$3,updated_at=now() WHERE id=$1', [invoice.id, started.reference, started.paymentUrl]);
    const moved = await this.db.query("UPDATE billing_invoices SET status='awaiting_payment',updated_at=now() WHERE id=$1 AND status='open' RETURNING id", [invoice.id]);
    if (!moved.rows[0]) throw new ConflictException(REPLACED);
    await audit(this.db, account.identityId, account.accountId, 'billing.invoice_created', { invoice: invoice.id, plan: invoice.quote.plan, interval: invoice.quote.interval, amount: invoice.quote.amount, provider: 'medusa', reference: started.reference, mode: medusa.mode });
    return { action: 'pay' as const, invoice: invoice.id, amount: invoice.quote.amount, currency, paymentUrl: started.paymentUrl };
  }

  /**
   * Before a waiting payment is cancelled or replaced, asks whether it was just paid. A member
   * who pays and then presses a button on an old page is told so, and never pays twice.
   */
  private async settleMedusaFirst(by: 'id' | 'account_id', value: string, accountId = value) {
    const found = await this.db.query<InvoiceRow>(`SELECT * FROM billing_invoices WHERE ${by}=$1 AND account_id=$2 AND provider='medusa' AND status='awaiting_payment'`, [value, accountId]);
    if (!found.rows[0]) return;
    const outcome = await this.reconcileMedusa(found.rows[0]);
    // What the invoice says now decides, so an outage never forgets money already known to have arrived.
    const now = (await this.db.query<{ status: string; confirming: boolean }>(`SELECT status,(${CONFIRMING_SQL}) AS confirming FROM billing_invoices WHERE id=$1`, [found.rows[0].id])).rows[0];
    if (now?.confirming) throw new ConflictException(CONFIRMING);
    if (now?.status === 'paid') throw new ConflictException(`Your earlier payment has arrived, so ${found.rows[0].plan} is active. Refresh this page before choosing again.`);
    if (now?.status === 'needs_review') throw new ConflictException('Your earlier payment is being checked by Matlao staff. Please do not pay for it again.');
    // Not knowing is not the same as unpaid: replacing it now could charge the member twice.
    if (outcome === 'unavailable' || outcome === 'not_connected') throw new ServiceUnavailableException('We cannot check your earlier payment right now, so nothing was changed. If you have paid, please do not pay again. Try again in a few minutes.');
  }

  /** Reads a payment back from Medusa and applies it once, only when the exact amount was paid. */
  private async reconcileMedusa(invoice: InvoiceRow): Promise<string> {
    const outcome = await this.readMedusa(invoice);
    // Since when a waiting payment has had no final answer; the worker hands it to staff after a day.
    if (outcome === 'unavailable' || outcome === 'not_connected' || outcome === 'confirming') {
      await this.db.query("UPDATE billing_invoices SET provider_unsettled_since=now() WHERE id=$1 AND status='awaiting_payment' AND provider_unsettled_since IS NULL", [invoice.id]);
    } else {
      await this.db.query("UPDATE billing_invoices SET provider_unsettled_since=NULL WHERE id=$1 AND status='awaiting_payment' AND payment_url IS NOT NULL AND provider_unsettled_since IS NOT NULL", [invoice.id]);
    }
    return outcome;
  }

  /** A waiting payment with no final answer for a day needs a person, and must not lock its member out. */
  private async flagUnsettledMedusa(invoiceId: string) {
    const flagged = await this.db.query(
      `UPDATE billing_invoices SET status='needs_review',updated_at=now(),paid_at=CASE WHEN payment_url IS NULL THEN coalesce(paid_at,now()) ELSE paid_at END,
         note=CASE WHEN payment_url IS NULL THEN 'Paystack has the money, but Medusa has not finished the order for a day. Check it in Medusa and Paystack.'
           ELSE 'Medusa has not been able to say for a day whether this was paid. Check it in Paystack before resolving.' END
       WHERE id=$1 AND status='awaiting_payment' AND provider_unsettled_since < now() - interval '24 hours' RETURNING id`, [invoiceId]);
    return Boolean(flagged.rows[0]);
  }

  private async readMedusa(invoice: InvoiceRow): Promise<string> {
    const medusa = this.medusa();
    if (!medusa) return 'not_connected';
    let payment: PlanPayment | null;
    try { payment = await medusa.check(invoice.id); } catch (error) {
      if (error instanceof MedusaPlansUnavailable) return 'unavailable';
      throw error;
    }
    if (!payment) return 'not_found';
    if (payment.order) await this.db.query('UPDATE billing_invoices SET medusa_order_id=$2,medusa_display_id=$3 WHERE id=$1 AND medusa_order_id IS DISTINCT FROM $2', [invoice.id, payment.order.id, payment.order.displayId]);
    const expectedMinor = Math.round(Number(invoice.amount) * 100);
    const refunded = `${payment.currency} ${(payment.refundedMinor / 100).toFixed(2)}`;
    // Money a person has already dealt with stays dealt with. A payment resolved as unpaid (no paid_at) can still be paid later.
    const current = (await this.db.query<InvoiceRow>('SELECT status,note,paid_at FROM billing_invoices WHERE id=$1', [invoice.id])).rows[0];
    if (!current || current.status === 'needs_review' || (current.status === 'void' && current.paid_at && current.note?.startsWith(RESOLVED))) return 'already_handled';
    switch (payment.status) {
      case 'awaiting_payment': return payment.status;
      case 'confirming':
        // Paystack has the money: take the payment link away so nobody pays again.
        await this.db.query("UPDATE billing_invoices SET payment_url=NULL WHERE id=$1 AND status='awaiting_payment'", [invoice.id]);
        return payment.status;
      case 'refused': return this.flagPaid(invoice.id, 'Paystack charged another amount or currency than the invoice. Medusa made no order. Refund it in Paystack.');
      case 'refunded': case 'cancelled':
        // Never applied and the money is back: only an applied plan needs a person. Cancelled means nothing was refunded.
        if (current.status === 'void' && payment.status === 'refunded') return payment.status;
        return this.flagPaid(invoice.id, payment.status === 'cancelled' ? 'The Medusa order was cancelled without a refund. Review the plan, and check in Paystack whether the money must go back.' : `Refunded in Medusa (${refunded}). Review the plan.`);
      case 'partially_refunded': return this.flagPaid(invoice.id, `Partly refunded in Medusa (${refunded}). Review the plan.`);
      case 'paid':
        // A plan that already started is questioned only when it was clearly test money, never because
        // Medusa cannot say, or because this server was put in test mode later.
        if (current.status === 'paid' ? medusa.mode === 'live' && payment.paymentMode === 'test' : !paymentModeFits(payment.paymentMode, medusa.mode)) {
          const why = payment.paymentMode === 'test' ? 'This was a test payment, so no real money arrived.'
            : payment.paymentMode === 'live' ? 'This was real money, but Matlao is in test mode. Refund it in Medusa.'
              : 'Medusa cannot say whether this was real money. Check it in Paystack before giving the plan or a refund.';
          return this.flagPaid(invoice.id, `${why} ${current.status === 'paid' ? 'The plan had already started. Review it.' : 'This payment started no plan.'}`);
        }
        if (payment.amountMinor !== expectedMinor || payment.capturedMinor !== expectedMinor || payment.currency !== invoice.currency) {
          return this.flagPaid(invoice.id, `Medusa took ${payment.currency} ${(payment.capturedMinor / 100).toFixed(2)}, which does not match the invoice. Refund or settle it in Medusa.`);
        }
        return this.applyPayment(invoice.id, { id: 0, status: 'processing', currency: payment.currency, total: (payment.capturedMinor / 100).toFixed(2), payment_method_title: 'Paystack' });
    }
  }

  /** Paystack's return after a Medusa payment. The reference only finds the invoice; Medusa says whether it is paid. */
  async medusaReturn(referenceValue: unknown): Promise<string> {
    if (!isPaystackReference(referenceValue)) return 'unknown';
    const invoice = (await this.db.query<InvoiceRow>("SELECT * FROM billing_invoices WHERE payment_reference=$1 AND provider='medusa'", [referenceValue])).rows[0];
    if (!invoice) return 'unknown';
    const outcome = invoice.status === 'awaiting_payment' || invoice.status === 'void' ? await this.reconcileMedusa(invoice).catch(() => 'unavailable') : invoice.status;
    // What the member is told is what the invoice says now, not what this one check did.
    const now = (await this.db.query<{ status: string }>('SELECT status FROM billing_invoices WHERE id=$1', [invoice.id])).rows[0]?.status;
    return now === 'paid' || now === 'needs_review' ? now : outcome === 'already_handled' ? 'unknown' : outcome;
  }

  /** Where to send a member who comes back from a Medusa payment: Membership, or the wallet for a top-up. */
  async medusaReturnUrl(reference: unknown): Promise<string> {
    const outcome = await this.medusaReturn(reference);
    const other = outcome === 'unknown' && isPaystackReference(reference) ? await this.medusaPayer?.returned(reference) : null;
    return other ?? this.returnUrl(outcome);
  }

  /**
   * Medusa's signed messages (plan.paid, plan.refunded, plan.cancelled). A message only names an
   * invoice; the payment is read back before anything changes. Repeats are recorded once.
   */
  async medusaWebhook(raw: Buffer | undefined, headers: Record<string, string | string[] | undefined>) {
    const config = medusaPlansConfig(this.env);
    if (!config) throw new ServiceUnavailableException('Billing is not connected.');
    const header = (name: string) => { const v = headers[name]; return Array.isArray(v) ? v[0] : v; };
    const body = raw ?? Buffer.alloc(0);
    if (!verifyMedusaSignature(body, header('x-medusa-timestamp'), header('x-medusa-signature'), config.secret, this.now())) throw new ForbiddenException('Signature check failed.');
    let parsed: { id?: unknown; topic?: unknown; invoice_id?: unknown } | null = null;
    try { parsed = JSON.parse(body.toString('utf8')); } catch { parsed = null; }
    const topic = typeof parsed?.topic === 'string' ? parsed.topic.slice(0, 100) : null;
    const delivery = typeof parsed?.id === 'string' && parsed.id ? parsed.id.slice(0, 100) : createHash('sha256').update(body).digest('hex');
    const seen = await this.db.query<{ id: string }>(
      `INSERT INTO billing_events(id,source,delivery_id,topic,outcome) VALUES($1,'medusa',$2,$3,'received')
       ON CONFLICT (source,delivery_id) DO UPDATE SET outcome='received',received_at=now()
       WHERE billing_events.outcome IN ('received','awaiting_payment','not_found') RETURNING id`, [randomUUID(), delivery, topic]);
    if (!seen.rows[0]) return { received: true, duplicate: true };
    const eventId = seen.rows[0].id;
    const invoiceId = typeof parsed?.invoice_id === 'string' && UUID.test(parsed.invoice_id) ? parsed.invoice_id.toLowerCase() : null;
    const invoice = invoiceId ? (await this.db.query<InvoiceRow>("SELECT * FROM billing_invoices WHERE id=$1 AND provider='medusa'", [invoiceId])).rows[0] : undefined;
    let outcome = 'not_matlao';
    if (invoice) {
      outcome = await this.reconcileMedusa(invoice).catch(() => 'unavailable');
      // Not settled yet: ask Medusa to send it again rather than leave it to the worker.
      if (outcome === 'unavailable' || outcome === 'confirming') return this.retryLater(eventId);
    } else if (invoiceId && this.medusaPayer) {
      outcome = await this.medusaPayer.message(invoiceId).catch(() => 'unavailable') ?? outcome;
      if (outcome === 'unavailable' || outcome === 'confirming') return this.retryLater(eventId);
    }
    await this.db.query('UPDATE billing_events SET outcome=$2,invoice_id=$3 WHERE id=$1', [eventId, outcome, invoice?.id ?? null]);
    return { received: true };
  }

  /**
   * A lost message must not lose money. Closed invoices made in the last 30 days are checked for a late
   * payment, and paid ones for a refund while the period they bought still runs.
   */
  private async recheckMedusa() {
    const due = await this.db.query<InvoiceRow>(
      `SELECT * FROM billing_invoices WHERE provider='medusa' AND (provider_checked_at IS NULL OR provider_checked_at < now() - interval '6 hours')
         AND updated_at < now() - interval '10 minutes'
         AND ((status='void' AND created_at > now() - interval '30 days' AND (paid_at IS NULL OR coalesce(note,'') NOT LIKE $1)) OR (status='paid' AND period_end > now()))
       ORDER BY provider_checked_at NULLS FIRST LIMIT 20`, [`${RESOLVED}%`]);
    let failures = 0;
    for (const invoice of due.rows) {
      const outcome = await this.reconcileMedusa(invoice).catch(() => 'error');
      failures = outcome === 'unavailable' ? failures + 1 : 0;
      // Marked as checked whatever the answer, so one payment that always fails cannot hold up the rest.
      await this.db.query('UPDATE billing_invoices SET provider_checked_at=now() WHERE id=$1', [invoice.id]);
      if (failures >= MEDUSA_GIVE_UP) return;
    }
  }

  // ---------- WooCommerce ----------

  /** Order webhooks. The body only says which order changed; the order is read back before anything changes. */
  async webhook(raw: Buffer | undefined, headers: Record<string, string | string[] | undefined>) {
    const config = wooConfig(this.env);
    if (!config) throw new ServiceUnavailableException('Billing is not connected.');
    const header = (name: string) => { const v = headers[name]; return Array.isArray(v) ? v[0] : v; };
    const body = raw ?? Buffer.alloc(0);
    let parsed: { id?: unknown } | null = null;
    try { parsed = JSON.parse(body.toString('utf8')); } catch { parsed = null; }
    // WooCommerce's first delivery is an unsigned form-encoded ping when a webhook is saved.
    if (!parsed && /^webhook_id=\d+$/.test(body.toString('utf8').trim())) return { received: true };
    if (!verifyWebhook(body, header('x-wc-webhook-signature'), config.webhookSecret)) throw new ForbiddenException('Signature check failed.');
    const orderId = typeof parsed?.id === 'number' && Number.isSafeInteger(parsed.id) ? parsed.id : null;
    const delivery = header('x-wc-webhook-delivery-id') || createHash('sha256').update(body).digest('hex');
    const seen = await this.db.query<{ id: string }>("INSERT INTO billing_events(id,source,delivery_id,topic,woo_order_id,outcome) VALUES($1,'woocommerce',$2,$3,$4,'received') ON CONFLICT (source,delivery_id) DO NOTHING RETURNING id",
      [randomUUID(), delivery, header('x-wc-webhook-topic') ?? null, orderId]);
    if (!seen.rows[0]) return { received: true, duplicate: true };
    if (orderId === null) return { received: true };
    const invoice = await this.db.query<InvoiceRow>('SELECT * FROM billing_invoices WHERE woo_order_id=$1', [orderId]);
    if (!invoice.rows[0]) {
      // Shop orders share this webhook (M-056).
      let outcome = 'not_matlao';
      try {
        for (const handler of this.orderHandlers) {
          const handled = await handler(orderId);
          if (handled) { outcome = handled; break; }
        }
      } catch { outcome = 'unavailable'; }
      if (outcome === 'unavailable') return this.retryLater(seen.rows[0].id);
      await this.db.query('UPDATE billing_events SET outcome=$2 WHERE id=$1', [seen.rows[0].id, outcome]);
      return { received: true };
    }
    let outcome: string;
    try { outcome = await this.reconcileInvoice(invoice.rows[0]); } catch { outcome = 'unavailable'; }
    if (outcome === 'unavailable') return this.retryLater(seen.rows[0].id);
    await this.db.query('UPDATE billing_events SET outcome=$2,invoice_id=$3 WHERE id=$1', [seen.rows[0].id, outcome, invoice.rows[0].id]);
    return { received: true };
  }

  /** Forgets a delivery that could not be processed and answers 503, so WooCommerce sends it again. */
  private async retryLater(eventId: string): Promise<never> {
    await this.db.query('DELETE FROM billing_events WHERE id=$1', [eventId]);
    throw new ServiceUnavailableException('Could not read the order yet. Please retry.');
  }

  /** Reads the order from WooCommerce and applies a verified payment once. */
  async reconcileInvoice(invoice: InvoiceRow): Promise<string> {
    if (invoice.provider === 'paystack') return this.reconcilePaystack(invoice);
    if (invoice.provider === 'medusa') return this.reconcileMedusa(invoice);
    const woo = this.woo();
    if (!woo || !invoice.woo_order_id) return 'not_connected';
    let order: WooOrder;
    try { order = await woo.getOrder(Number(invoice.woo_order_id)); } catch (error) {
      if (error instanceof WooUnavailable) return 'unavailable';
      throw error;
    }
    if (metaValue(order, '_matlao_invoice') !== invoice.id) return this.flag(invoice.id, 'The WooCommerce order does not carry this invoice.');
    if (DEAD_STATUSES.has(order.status)) {
      if (['open', 'awaiting_payment'].includes(invoice.status)) await this.db.query("UPDATE billing_invoices SET status='void',note=$2,updated_at=now() WHERE id=$1", [invoice.id, `WooCommerce order ${order.status}.`]);
      if (invoice.status === 'paid' && order.status === 'refunded') return this.flag(invoice.id, 'The WooCommerce order was refunded after the plan was applied. Review the plan.');
      return order.status;
    }
    if (!PAID_STATUSES.has(order.status)) return order.status;
    if (order.currency !== invoice.currency || Math.round(Number(order.total) * 100) !== Math.round(Number(invoice.amount) * 100)) {
      return this.flag(invoice.id, `Paid amount ${order.currency} ${order.total} does not match the invoice.`);
    }
    return this.applyPayment(invoice.id, order);
  }

  private async flag(invoiceId: string, note: string) {
    await this.db.query("UPDATE billing_invoices SET status='needs_review',note=$2,updated_at=now() WHERE id=$1 AND status<>'needs_review'", [invoiceId, note]);
    return 'needs_review';
  }

  private async applyPayment(invoiceId: string, order: WooOrder): Promise<string> {
    const owner = await this.db.query<{ account_id: string }>('SELECT account_id FROM billing_invoices WHERE id=$1', [invoiceId]);
    if (!owner.rows[0]) return 'already_handled';
    return this.db.transaction((client) => this.applyPaymentWith(client, invoiceId, order, owner.rows[0].account_id));
  }

  /** Applies a verified payment inside the caller's transaction (WooCommerce read-back, simulation or wallet). */
  private async applyPaymentWith(client: Pick<SqlClient, 'query'>, invoiceId: string, order: WooOrder, accountId?: string): Promise<string> {
    {
      const ownerId = accountId ?? (await client.query<{ account_id: string }>('SELECT account_id FROM billing_invoices WHERE id=$1', [invoiceId])).rows[0]?.account_id;
      if (!ownerId) return 'already_handled';
      const owner = { rows: [{ account_id: ownerId }] };
      // Same lock order as the renewal cycle and choose: account, then invoice and subscription.
      const before = await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1 FOR UPDATE', [owner.rows[0].account_id]);
      const found = await client.query<InvoiceRow>('SELECT * FROM billing_invoices WHERE id=$1 FOR UPDATE', [invoiceId]);
      const invoice = found.rows[0];
      if (!invoice || invoice.status === 'paid' || invoice.status === 'needs_review') return 'already_handled';
      const method = order.payment_method_title || order.payment_method || null;
      if (invoice.status === 'void') {
        // Money arrived for a replaced or cancelled invoice. Staff credit or refund it in WooCommerce.
        // Staff may already have settled it by hand while the provider was down, so their note stays in view.
        const settled = invoice.note?.startsWith(RESOLVED) ? invoice.note.slice(RESOLVED.length) : null;
        const note = settled ? `Paid after staff closed it. Check what was done before crediting or refunding it. Staff wrote: ${settled}` : 'Paid after it was replaced or cancelled. Credit or refund it.';
        await client.query("UPDATE billing_invoices SET status='needs_review',payment_method=$2,paid_at=now(),note=$3,updated_at=now() WHERE id=$1", [invoiceId, method, note]);
        return 'needs_review';
      }
      const sub = await client.query<SubscriptionRow>('SELECT * FROM account_subscriptions WHERE account_id=$1 FOR UPDATE', [invoice.account_id]);
      const current = sub.rows[0];
      const expected = invoice.term_version === null ? null : Number(invoice.term_version);
      const live = current && current.status !== 'ended' ? Number(current.version) : null;
      if (expected !== live) {
        await client.query("UPDATE billing_invoices SET status='needs_review',payment_method=$2,paid_at=now(),note='The membership changed after this invoice was made. Apply or refund it by hand.',updated_at=now() WHERE id=$1", [invoiceId, method]);
        return 'needs_review';
      }
      const next = (typeof invoice.next_term === 'string' ? JSON.parse(invoice.next_term) : invoice.next_term) as Term;
      const through = paidThrough(next);
      await client.query(
        `INSERT INTO account_subscriptions(account_id,plan,billing_interval,anchor_at,anniversary_day,paid_periods,paid_through,status,scheduled_plan,scheduled_interval,version)
         VALUES($1,$2,$3,$4,$5,$6,$7,'active',$8,$9,1)
         ON CONFLICT (account_id) DO UPDATE SET plan=excluded.plan,billing_interval=excluded.billing_interval,anchor_at=excluded.anchor_at,
           anniversary_day=excluded.anniversary_day,paid_periods=excluded.paid_periods,paid_through=excluded.paid_through,status='active',
           scheduled_plan=excluded.scheduled_plan,scheduled_interval=excluded.scheduled_interval,lapsed_at=NULL,cleanup_due_at=NULL,
           version=account_subscriptions.version+1,updated_at=now()`,
        [invoice.account_id, next.plan, next.interval, iso(next.anchor), next.anniversaryDay, next.paidPeriods, iso(through), next.scheduledPlan, next.scheduledInterval]);
      await client.query('UPDATE accounts SET plan=$2 WHERE id=$1', [invoice.account_id, next.plan]);
      await client.query("UPDATE billing_invoices SET status='paid',paid_at=now(),payment_method=$2,updated_at=now() WHERE id=$1", [invoiceId, method]);
      await audit(client, null, invoice.account_id, 'billing.paid', { invoice: invoiceId, order: order.id || null, simulated: invoice.simulated === true, from: before.rows[0]?.plan, to: next.plan, interval: next.interval, amount: Number(invoice.amount), paidThrough: iso(through), method });
      await notify(client, invoice.account_id, `billing:paid:${invoiceId}`, 'billing', `${next.plan} is active`,
        `${method === WALLET_METHOD ? `Paid from your Matlao wallet${invoice.simulated ? ' (simulated money on staging)' : ''}` : invoice.simulated ? 'Simulated payment recorded (staging, no money moved)' : 'Payment received'}. Your ${next.plan} plan runs through ${day(through)}.`);
      return 'paid';
    }
  }

  // ---------- Renewal cycle (worker) ----------

  /** Sends due reminders, moves unpaid terms to grace and then to Free, and checks waiting orders. */
  async runCycle() {
    const settings = await loadSettings(this.db);
    const now = this.now();
    const result = { reminders: 0, grace: 0, lapsed: 0, scheduled: 0, reconciled: 0, voided: 0, cleanupDue: 0, deleted: 0 };
    const deletions = await this.deletionStates(this.db);
    // A finished account deletion (M-063) ends billing: membership ends, unpaid orders close, nothing renews.
    for (const accountId of deletions.completed) {
      if (await this.endForDeletion(accountId)) result.deleted++;
    }
    // Only rows with something to do: the earliest reminder day onward, and every lapsed row.
    const lead = Math.max(0, ...settings.billing.reminderDays.map((d) => -d)) + 1;
    const subs = await this.db.query<SubscriptionRow>(
      "SELECT * FROM account_subscriptions WHERE status='lapsed' OR (status IN ('active','grace') AND paid_through <= $1)", [iso(now + lead * DAY)]);
    for (const row of subs.rows) {
      if (deletions.completed.has(row.account_id)) continue;
      const outcome = await this.advance(row, settings.billing, now, deletions.open.has(row.account_id));
      for (const key of Object.keys(outcome) as (keyof typeof outcome)[]) result[key] += outcome[key];
    }
    // Waiting payments: WooCommerce orders and Paystack transactions (M-119) while connected, and Medusa payments (M-150)
    // always, so one that can no longer be checked still reaches staff.
    const providers = [...(this.woo() ? ['woocommerce'] : []), ...(this.paystack() ? ['paystack'] : []), 'medusa'];
    const waiting = await this.db.query<InvoiceRow>("SELECT * FROM billing_invoices WHERE status='awaiting_payment' AND provider = ANY($1::text[]) AND updated_at < now() - interval '2 minutes' ORDER BY updated_at LIMIT 20", [providers]);
    let medusaFailures = 0;
    for (const invoice of waiting.rows) {
      // Medusa is down: leave the rest for the next cycle rather than wait for each one.
      if (invoice.provider === 'medusa' && medusaFailures >= MEDUSA_GIVE_UP) continue;
      const outcome = await this.reconcileInvoice(invoice).catch(() => 'error');
      if (invoice.provider === 'medusa') {
        medusaFailures = outcome === 'unavailable' ? medusaFailures + 1 : 0;
        if (await this.flagUnsettledMedusa(invoice.id)) continue;
      }
      const unpaid = invoice.provider === 'medusa' ? MEDUSA_UNPAID.has(outcome) : invoice.provider === 'paystack' ? PAYSTACK_WAITING.has(outcome) : ['pending', 'on-hold'].includes(outcome);
      if (outcome === 'paid') result.reconciled++;
      else if (unpaid && now - ms(invoice.created_at) > 14 * DAY) {
        // Two weeks without payment: close it so a stale order cannot buy the wrong period.
        // A Paystack page cannot be cancelled, Matlao's own or Medusa's; if it is paid later, the void invoice goes to staff review.
        await this.db.query(`UPDATE billing_invoices SET status='void',note='Not paid within 14 days.',updated_at=now() WHERE id=$1 AND status='awaiting_payment' AND NOT (${CONFIRMING_SQL})`, [invoice.id]);
        if (invoice.woo_order_id) await this.woo()?.cancelOrder(Number(invoice.woo_order_id)).catch(() => undefined);
        result.voided++;
      } else await this.db.query('UPDATE billing_invoices SET updated_at=now() WHERE id=$1', [invoice.id]);
    }
    if (this.medusa()) await this.recheckMedusa();
    // On its own: a problem with team seats never stops plan billing.
    await extraSeatsTick(this.db, () => this.now()).catch((error) => logEvent({ level: 'error', event: 'extra_team_seats_failed', reason: (error as Error).message }));
    return result;
  }

  /**
   * Account deletion requests (M-063, migration 0042). Works before and after that
   * migration: without the table there are no requests.
   */
  private async deletionStates(client: Pick<SqlClient, 'query'>) {
    const open = new Set<string>(), completed = new Set<string>();
    const exists = await client.query<{ ok: boolean }>("SELECT to_regclass('account_deletions') IS NOT NULL AS ok");
    if (!exists.rows[0]?.ok) return { open, completed };
    const rows = await client.query<{ account_id: string; completed: boolean }>(
      `SELECT d.account_id,(d.completed_at IS NOT NULL) AS completed FROM account_deletions d
       WHERE d.cancelled_at IS NULL AND (d.completed_at IS NULL OR EXISTS (
         SELECT 1 FROM account_subscriptions s WHERE s.account_id=d.account_id AND s.status<>'ended'
         UNION ALL SELECT 1 FROM billing_invoices i WHERE i.account_id=d.account_id AND i.status IN ('open','awaiting_payment')))`);
    for (const row of rows.rows) (row.completed ? completed : open).add(row.account_id);
    return { open, completed };
  }

  /** True when the account has an open deletion request (M-063). */
  async deletionPending(client: Pick<SqlClient, 'query'>, accountId: string) {
    return (await this.deletionStates(client)).open.has(accountId);
  }

  private async endForDeletion(accountId: string) {
    const orders: number[] = [];
    const changed = await this.db.transaction(async (client) => {
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [accountId]);
      const ended = await client.query("UPDATE account_subscriptions SET status='ended',version=version+1,updated_at=now() WHERE account_id=$1 AND status<>'ended' RETURNING account_id", [accountId]);
      const voided = await client.query<{ woo_order_id: string | null }>(
        "UPDATE billing_invoices SET status='void',note='Account deleted.',updated_at=now() WHERE account_id=$1 AND status IN ('open','awaiting_payment') RETURNING woo_order_id", [accountId]);
      for (const row of voided.rows) if (row.woo_order_id) orders.push(Number(row.woo_order_id));
      const any = (ended.rowCount ?? 0) + (voided.rowCount ?? 0) > 0;
      if (any) await audit(client, null, accountId, 'billing.ended_for_deletion', { subscriptionEnded: (ended.rowCount ?? 0) > 0, invoicesVoided: voided.rowCount ?? 0 });
      return any;
    });
    for (const id of orders) await this.woo()?.cancelOrder(id).catch(() => undefined);
    return changed;
  }

  private async advance(stale: SubscriptionRow, billing: BillingSettings, now: number, deletionPending = false) {
    const out = { reminders: 0, grace: 0, lapsed: 0, scheduled: 0, reconciled: 0, voided: 0, cleanupDue: 0, deleted: 0 };
    return this.db.transaction(async (client) => {
      // Lock order everywhere: account, then subscription, then invoices. Re-read the
      // subscription under the lock so a payment that landed meanwhile is never overwritten.
      const account = await client.query<{ plan: Plan }>('SELECT plan FROM accounts WHERE id=$1 FOR UPDATE', [stale.account_id]);
      const fresh = await client.query<SubscriptionRow>("SELECT * FROM account_subscriptions WHERE account_id=$1 AND status IN ('active','grace','lapsed') FOR UPDATE", [stale.account_id]);
      const row = fresh.rows[0];
      if (!row) return out;
      const term = termOf(row);
      const due = paidThrough(term);
      const accountPlan = account.rows[0]?.plan;
      // Staff can give a different plan by hand (M-040); billing then leaves the account's plan alone.
      const billingOwnsPlan = accountPlan === term.plan || accountPlan === term.scheduledPlan || (row.status === 'lapsed' && accountPlan === 'Free');
      const setPlan = async (plan: Plan, reason: string) => {
        if (!billingOwnsPlan || accountPlan === plan) return;
        await client.query('UPDATE accounts SET plan=$2 WHERE id=$1', [row.account_id, plan]);
        await audit(client, null, row.account_id, 'billing.plan_changed', { from: accountPlan, to: plan, reason });
      };
      if (row.status === 'lapsed') {
        if (row.cleanup_due_at && now >= ms(row.cleanup_due_at)) {
          // Cleanup is recorded, not executed: deletion needs the itemised retention review (M-052).
          await client.query("UPDATE account_subscriptions SET status='ended',updated_at=now(),version=version+1 WHERE account_id=$1", [row.account_id]);
          await audit(client, null, row.account_id, 'billing.cleanup_due', { cleanupDueAt: iso(row.cleanup_due_at), executed: false });
          out.cleanupDue++;
        }
        return out;
      }
      // A scheduled move to Free ends the term on the due date, with no reminders or grace.
      if (term.scheduledPlan === 'Free') {
        if (now >= due) {
          await client.query("UPDATE account_subscriptions SET status='lapsed',lapsed_at=now(),cleanup_due_at=$2,updated_at=now() WHERE account_id=$1", [row.account_id, iso(due + billing.cleanupDays * DAY)]);
          await setPlan('Free', 'Cancelled at period end.');
          await notify(client, row.account_id, `billing:ended:${row.account_id}:${iso(due)}`, 'billing', 'Your plan has ended', 'You are on Free now. You can choose a plan again at any time.');
          out.scheduled++;
        }
        return out;
      }
      // Reminders: the latest reached day only, so a late worker never sends a backlog.
      // On the day the grace period ends, the move-to-Free notice replaces the reminder.
      const lapsing = now >= due + billing.graceDays * DAY;
      const reached = lapsing ? [] : billing.reminderDays.filter((offset) => now >= due + offset * DAY && now < due + (offset + 1) * DAY);
      // No renewal reminders while the member is deleting the account (M-063).
      for (const offset of deletionPending ? [] : reached.slice(-1)) {
        const when = offset < 0 ? `on ${day(due)}` : offset === 0 ? 'today' : `${offset} day${offset === 1 ? '' : 's'} ago`;
        const graceEnd = day(due + billing.graceDays * DAY);
        const text = offset < 0 ? `Your ${term.plan} plan renews ${when}. Renew from Membership to keep its benefits.`
          : `Your ${term.plan} renewal was due ${when}. Benefits stay until ${graceEnd}; after that the account moves to Free.`;
        const sent = await notify(client, row.account_id, `billing:reminder:${row.account_id}:${iso(due)}:${offset}`, 'billing', offset < 0 ? 'Renewal coming up' : 'Renewal overdue', text);
        if (sent) out.reminders++;
      }
      if (lapsing) {
        await client.query("UPDATE account_subscriptions SET status='lapsed',lapsed_at=now(),cleanup_due_at=$2,updated_at=now() WHERE account_id=$1", [row.account_id, iso(due + billing.cleanupDays * DAY)]);
        await setPlan('Free', `Not renewed within ${billing.graceDays} days.`);
        await notify(client, row.account_id, `billing:lapsed:${row.account_id}:${iso(due)}`, 'billing', 'You are on Free now',
          `Your ${term.plan} renewal was not paid. Renew by ${day(due + billing.cleanupDays * DAY)} to keep what the plan added.`);
        out.lapsed++;
      } else if (now >= due && row.status === 'active') {
        await client.query("UPDATE account_subscriptions SET status='grace',updated_at=now() WHERE account_id=$1", [row.account_id]);
        const plan = effectivePlan(term, now, billing.graceDays);
        if (plan !== term.plan) await setPlan(plan, 'Scheduled change at period end.');
        out.grace++;
      }
      return out;
    });
  }

  // ---------- Admin ----------

  async adminView(account: ActingAccount) {
    await requireAdmin(this.db, account);
    const settings = await loadSettings(this.db);
    const subs = await this.db.query<SubscriptionRow & { display_name: string; handle: string | null; account_plan: string }>(
      `SELECT s.*,a.display_name,a.handle,a.plan AS account_plan FROM account_subscriptions s JOIN accounts a ON a.id=s.account_id
       WHERE s.status<>'ended' ORDER BY s.paid_through LIMIT 200`);
    const invoices = await this.db.query<InvoiceRow & { display_name: string; paystack_reference: string | null }>(
      `SELECT i.*,a.display_name,(SELECT p.reference FROM paystack_transactions p WHERE p.purpose='plan' AND p.target_id=i.id ORDER BY p.created_at DESC LIMIT 1) AS paystack_reference
       FROM billing_invoices i JOIN accounts a ON a.id=i.account_id
       ORDER BY (i.status='needs_review') DESC, i.created_at DESC LIMIT 100`);
    const business = await loadBusinessSettings(this.db);
    return {
      plans: settings.plans, billing: settings.billing, updated: settings.updated,
      business: business.settings, businessUpdated: business.updated, businessDefaults: DEFAULT_BUSINESS_SETTINGS,
      allowances: ALLOWANCES,
      server: {
        mode: billingMode(this.env), woocommerce: wooConfig(this.env)?.baseUrl ?? null, checkoutOpen: this.checkoutClosed(settings) === null, reason: this.checkoutClosed(settings),
        // M-119: which service takes new plan payments, and only whether keys are set (never the keys).
        provider: billingProvider(this.env),
        paystack: {
          secretKeySet: Boolean(this.env.PAYSTACK_SECRET_KEY?.trim()), publicKeySet: Boolean(this.env.PAYSTACK_PUBLIC_KEY?.trim()),
          ready: this.paystack() !== null, problem: this.env.PAYSTACK_SECRET_KEY?.trim() || billingProvider(this.env) === 'paystack' ? paystackKeyProblem(this.env) : null,
          webhookPath: PAYSTACK_WEBHOOK_PATH, callbackPath: PAYSTACK_CALLBACK_PATH,
        },
        // M-150: whether Medusa can take plan payments, never its address or the shared secret.
        medusa: {
          ready: this.medusa() !== null, problem: this.env.MATLAO_PLANS_SECRET?.trim() || billingProvider(this.env) === 'medusa' ? medusaPlansProblem(this.env) : null,
          webhookPath: MEDUSA_WEBHOOK_PATH, returnPath: MEDUSA_RETURN_PATH,
        },
      },
      subscriptions: subs.rows.map((row) => ({
        accountId: row.account_id, displayName: row.display_name, handle: row.handle, plan: row.plan, accountPlan: row.account_plan,
        interval: row.billing_interval, status: row.status, anchorAt: iso(row.anchor_at), paidThrough: iso(row.paid_through),
        scheduledPlan: row.scheduled_plan, cleanupDueAt: iso(row.cleanup_due_at),
      })),
      invoices: invoices.rows.map((row) => ({ ...this.invoiceView(row), accountId: row.account_id, displayName: row.display_name, wooOrderId: row.woo_order_id === null ? null : Number(row.woo_order_id), note: row.note,
        provider: row.provider ?? 'woocommerce', paystackReference: row.paystack_reference ?? row.payment_reference ?? null,
        medusaOrder: row.medusa_display_id == null ? null : Number(row.medusa_display_id) })),
    };
  }

  async updatePlans(account: ActingAccount, value: unknown) {
    await requireAdmin(this.db, account);
    return this.db.transaction(async (client) => {
      const settings = await loadSettings(client);
      const next = parsePlanSettings(value, settings.plans);
      await client.query(`INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('plans',$1::jsonb,$2,now())
        ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`, [JSON.stringify(next), account.identityId]);
      await audit(client, account.identityId, account.accountId, 'admin.plans_changed', { termsVersion: next.termsVersion, before: settings.plans.plans, after: next.plans });
      return { plans: next };
    });
  }

  async updateBilling(account: ActingAccount, value: unknown) {
    await requireAdmin(this.db, account);
    const next = parseBillingSettings(value);
    return this.db.transaction(async (client) => {
      const settings = await loadSettings(client);
      await client.query(`INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('billing',$1::jsonb,$2,now())
        ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`, [JSON.stringify(next), account.identityId]);
      await audit(client, account.identityId, account.accountId, 'admin.billing_changed', { before: settings.billing, after: next });
      return { billing: next };
    });
  }

  /** M-131: monthly Promote credit per plan and the extra-seat price ({...} or {reset: true}). */
  async updateBusiness(account: ActingAccount, value: unknown) {
    await requireAdmin(this.db, account);
    const reset = Boolean(value && typeof value === 'object' && (value as Record<string, unknown>).reset === true);
    const next = reset ? DEFAULT_BUSINESS_SETTINGS : parseBusinessSettings(value);
    return this.db.transaction(async (client) => {
      const before = (await loadBusinessSettings(client)).settings;
      await client.query(`INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('business',$1::jsonb,$2,now())
        ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`, [JSON.stringify(next), account.identityId]);
      await audit(client, account.identityId, account.accountId, 'admin.business_changed', { before, after: next });
      return { business: next };
    });
  }

  /** Staff note on an invoice that needs a person (late or mismatched money); refunds happen in WooCommerce. */
  async resolveInvoice(account: ActingAccount, idValue: unknown, value: unknown) {
    await requireAdmin(this.db, account);
    const id = uuid(idValue);
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '';
    if (!note) throw new BadRequestException('Say what was done, for example refunded in Medusa, WooCommerce or Paystack, or plan given by hand.');
    const found = await this.db.query("UPDATE billing_invoices SET status='void',note=$2,updated_at=now() WHERE id=$1 AND status='needs_review' RETURNING account_id", [id, `${RESOLVED}${note}`]);
    if (!found.rows[0]) throw new ConflictException('Only invoices that need review can be resolved here.');
    await audit(this.db, account.identityId, (found.rows[0] as { account_id: string }).account_id, 'admin.invoice_resolved', { invoice: id, note });
    return { resolved: true };
  }

  async checkInvoice(account: ActingAccount, idValue: unknown) {
    await requireAdmin(this.db, account);
    const found = await this.db.query<InvoiceRow>('SELECT * FROM billing_invoices WHERE id=$1', [uuid(idValue)]);
    if (!found.rows[0]) throw new NotFoundException('Invoice not found.');
    return { outcome: await this.reconcileInvoice(found.rows[0]) };
  }
}

const WALLET_METHOD = 'Matlao wallet';
/** A Medusa payment whose money has arrived but whose order is not finished (M-150). */
const CONFIRMING_SQL = "(status='awaiting_payment' AND provider='medusa' AND payment_url IS NULL) IS TRUE";
const CONFIRMING = 'Your payment has arrived and is being confirmed. Do not pay again. This usually takes a few minutes.';
/** Failures in a row after which a worker cycle stops asking Medusa. */
const MEDUSA_GIVE_UP = 3;

function choice(value: unknown): { plan: Plan; interval: Interval } {
  const body = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
  if (!isPlan(body.plan)) throw new BadRequestException('Choose a plan.');
  const interval = body.interval === undefined && body.plan === 'Free' ? 'monthly' : body.interval;
  if (!isInterval(interval)) throw new BadRequestException('Choose monthly, quarterly or annual billing.');
  return { plan: body.plan, interval };
}

function validDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function uuid(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new BadRequestException('Invoice must be a valid identifier.');
  return value.toLowerCase();
}

function day(value: number) {
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Accra' });
}

async function requireAdmin(client: Pick<SqlClient, 'query'>, account: ActingAccount) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}

async function audit(client: Pick<SqlClient, 'query'>, actor: string | null, accountId: string, action: string, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), actor, accountId, action, accountId, JSON.stringify(metadata)]);
}

async function notify(client: Pick<SqlClient, 'query'>, accountId: string, key: string, kind: string, title: string, body: string) {
  const done = await client.query('INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (event_key) DO NOTHING RETURNING id',
    [randomUUID(), accountId, key, kind, title, body]);
  return done.rows.length > 0;
}

/**
 * A plan staff set is not the plan the member pays for, so billing leaves it alone (M-040). It is
 * never "downgraded" by paying for a lower plan, which would charge the member to lose features,
 * and stopping a paid term would not end it. They keep it until staff change it. A higher plan,
 * or paying for the same one, is still bought normally.
 */
export function staffSetRefusal(row: Pick<SubscriptionRow, 'plan' | 'status' | 'scheduled_plan'> | null, current: Plan, chosen: Plan): string | null {
  const byStaff = !row || row.status === 'lapsed' ? current !== 'Free' : current !== row.plan && current !== row.scheduled_plan;
  if (!byStaff || PLANS.indexOf(chosen) >= PLANS.indexOf(current)) return null;
  return `Your ${current} plan was set by Matlao staff, so it has nothing to pay for. To move to ${chosen}, ask Matlao staff; there is no charge.`;
}
