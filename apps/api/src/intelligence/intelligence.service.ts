import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { enforceWriteLimit } from '../content/write-limits.js';
import { notSold, requireSold, type NotSold } from '../billing/sales-countries.js';
import { billingMode, type Fetcher } from '../billing/woocommerce.js';
import { changedSince, readAgreed, requireSame, stamp } from '../billing/agreed-change.js';
import type { Money, PlanReview } from '../billing/plan-review.js';
import { PaystackClient, PaystackUnavailable, isPaystackReference, paystackConfig, type PaystackTransaction } from '../billing/paystack.js';
import {
  INTEL_PLANS, INTEL_TERMS, TERM_KEY, intelRank, isIntelPlan, isIntelTerm, loadIntelligenceSettings, parseIntelligenceSettings,
  type IntelPlan, type IntelTerm, type IntelligenceSettings,
} from './intelligence-settings.js';

// Data & Intelligence plans (M-135). A separate, self-serve, prepaid range beside the
// member plans (M-052): one subscription per account in intel_subscriptions, one invoice
// per payment in intel_invoices, numbered for business buyers. Payment is Paystack's
// hosted checkout (card or Mobile Money, M-119). Nothing changes until Matlao has verified
// the transaction with Paystack itself; on staging, MATLAO_BILLING_MODE=simulate records a
// labelled simulated payment instead (M-056). Never touches accounts.plan.
// The report research and content are not part of this build (owner, 21 Dec 2026).

const DAY = 86_400_000;
const REMINDER_DAYS = [7, 1];
export const INTEL_CALLBACK_PATH = '/api/intelligence/paystack/callback';
const PAYSTACK_WAITING = new Set(['initialized', 'ongoing', 'pending', 'processing', 'queued', 'abandoned', 'failed', 'not_found']);

type SubscriptionRow = { account_id: string; plan: IntelPlan; started_at: Date | string; paid_through: Date | string; status: 'active' | 'lapsed'; version: number };
type BillTo = { name: string; organisation: string; address: string; taxId: string; email: string };
type InvoiceRow = {
  id: string; number: string; account_id: string; plan: IntelPlan; months: IntelTerm; amount: string | number; currency: string;
  period_start: Date | string; period_end: Date | string; term_version: number | null;
  status: 'open' | 'awaiting_payment' | 'paid' | 'void' | 'needs_review'; provider: 'paystack' | 'simulated'; simulated: boolean;
  bill_to: BillTo | string; issuer: IntelligenceSettings['issuer'] | string; reference: string | null; paystack_mode: 'test' | 'live' | null;
  paystack_status: string | null; payment_url: string | null; payment_method: string | null; note: string | null;
  created_at: Date | string; paid_at: Date | string | null;
};

const iso = (value: Date | string | number | null) => (value === null ? null : new Date(value).toISOString());
const ms = (value: Date | string) => new Date(value).getTime();
const json = <T>(value: T | string): T => (typeof value === 'string' ? JSON.parse(value) as T : value);
const REPLACED = 'A newer checkout replaced this one. Check Data & Intelligence for the current payment.';

/** Adds calendar months in UTC, keeping the day where the month has it (31 Jan + 1 = 28/29 Feb). */
export function addMonths(time: number, months: number): number {
  const date = new Date(time);
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1, date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds(), date.getUTCMilliseconds()));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), last));
  return target.getTime();
}

export type IntelQuote =
  | { action: 'pay'; kind: 'new' | 'renewal' | 'upgrade'; plan: IntelPlan; months: IntelTerm; amount: number; currency: string; periodStart: number; periodEnd: number; carriedDays: number }
  | { action: 'none'; message: string };

/**
 * What buying a plan costs and covers. Prepaid, never renewing by itself:
 * - nothing active: the term starts now;
 * - the same plan: the term is added after the current paid date (renewal);
 * - a higher plan: it starts now, and the days left on the current plan carry over at the
 *   two plans' monthly price ratio, so nothing already paid is lost;
 * - a lower plan: only once the current plan has ended.
 */
export function intelQuote(settings: IntelligenceSettings, current: SubscriptionRow | null, plan: IntelPlan, months: IntelTerm, now: number): IntelQuote {
  const amount = settings.plans[plan].prices[TERM_KEY[months]];
  const base = { action: 'pay' as const, plan, months, amount, currency: settings.currency };
  const active = current && current.status === 'active' && ms(current.paid_through) > now ? current : null;
  if (!active) return { ...base, kind: 'new', periodStart: now, periodEnd: addMonths(now, months), carriedDays: 0 };
  if (active.plan === plan) {
    const start = ms(active.paid_through);
    if (start - now > 400 * DAY) return { action: 'none', message: 'This plan is already paid more than a year ahead.' };
    return { ...base, kind: 'renewal', periodStart: start, periodEnd: addMonths(start, months), carriedDays: 0 };
  }
  if (intelRank(plan) < intelRank(active.plan)) {
    return { action: 'none', message: `${settings.plans[active.plan].name} is paid through ${day(ms(active.paid_through))}. You can choose ${settings.plans[plan].name} once it ends.` };
  }
  const left = ms(active.paid_through) - now;
  const ratio = settings.plans[active.plan].prices.monthly / settings.plans[plan].prices.monthly;
  const carried = Math.floor(left * ratio);
  return { ...base, kind: 'upgrade', periodStart: now, periodEnd: addMonths(now, months) + carried, carriedDays: Math.floor(carried / DAY) };
}

type Waiting = { plan: IntelPlan; amount: number } | null;

/** The same review member plans show before a change (M-190). These plans never renew and are never stepped down. */
export function intelReview(settings: IntelligenceSettings, current: SubscriptionRow | null, quote: Extract<IntelQuote, { action: 'pay' }>, waiting: Waiting): PlanReview {
  const held = quote.kind === 'new' ? null : current;
  const money = (amount: number): Money => ({ amount, shown: amount });
  const has = (plan: IntelPlan | undefined, line: string) => plan !== undefined && settings.plans[plan].features.includes(line);
  return {
    type: quote.kind === 'new' ? 'start' : quote.kind === 'renewal' ? 'renew' : 'upgrade',
    from: { plan: held ? settings.plans[held.plan].name : 'No plan', per: null, price: null },
    to: { plan: settings.plans[quote.plan].name, per: quote.months === 1 ? 'for 1 month' : `for ${quote.months} months`, price: money(quote.amount) },
    currency: quote.currency, shownCurrency: quote.currency,
    payNow: { ...money(quote.amount), kind: quote.kind, whole: null, daysLeft: 0, daysInPeriod: 0 },
    starts: 'payment', startsAt: null,
    covers: { from: new Date(quote.periodStart).toISOString(), to: new Date(quote.periodEnd).toISOString() },
    nextPayment: null, overYear: null, graceDays: 0, keepUntil: null,
    gains: settings.plans[quote.plan].features.filter((line) => !has(held?.plan, line)).map((line) => ({ key: line, label: line, kind: 'feature', from: false, to: true })),
    losses: [],
    replaces: { scheduled: null, payment: waiting ? { plan: settings.plans[waiting.plan].name, price: money(waiting.amount) } : null },
  };
}

export type IntelligenceOptions = { env?: NodeJS.ProcessEnv; fetcher?: Fetcher; now?: () => number };

@Injectable()
export class IntelligenceService {
  private readonly env: NodeJS.ProcessEnv;
  private readonly fetcher?: Fetcher;
  private readonly now: () => number;
  constructor(private readonly db: DatabaseService, options?: IntelligenceOptions) {
    this.env = options?.env ?? process.env;
    this.fetcher = options?.fetcher;
    this.now = options?.now ?? Date.now;
  }

  private paystack(): PaystackClient | null {
    const config = paystackConfig(this.env);
    return config ? new PaystackClient(config, this.fetcher) : null;
  }

  /** Why checkout is closed, or null when it is open. */
  private checkoutClosed(settings: IntelligenceSettings): string | null {
    const mode = billingMode(this.env);
    if (mode === 'off') return 'Payments are not switched on for this server yet.';
    if (mode !== 'simulate' && !this.paystack()) return 'The payment service is not connected yet.';
    // Real money needs the owner's confirmed prices: test prices are never charged live.
    if (mode === 'live' && settings.testPrices) return 'These plans open once their prices are confirmed.';
    if (!settings.checkoutEnabled) return 'Checkout is paused by an admin.';
    return null;
  }

  private origin() { try { return new URL(this.env.APP_ORIGIN ?? '').origin; } catch { return ''; } }
  private environment() { try { return new URL(this.env.APP_ORIGIN ?? '').host || 'unknown'; } catch { return 'unknown'; } }

  // ---------- Public and members ----------

  /** Data & Intelligence plans are sold where Matlao's plans are (M-235). */
  private catalogView(settings: IntelligenceSettings, elsewhere: NotSold | null) {
    const closed = elsewhere?.reason ?? this.checkoutClosed(settings);
    return {
      currency: settings.currency,
      testPrices: settings.testPrices,
      terms: INTEL_TERMS,
      plans: INTEL_PLANS.map((plan) => ({ plan, ...settings.plans[plan] })),
      checkout: { available: closed === null, reason: closed, soldHere: elsewhere === null, simulated: billingMode(this.env) === 'simulate', testPayments: billingMode(this.env) === 'test' },
      rules: {
        minimumGroup: 50,
        statement: 'Insights are aggregated. No figure covers fewer than 50 people, and no names, handles, contacts or individual activity are sold.',
      },
    };
  }

  /** The plans page for anyone, signed in or not. */
  async catalog(country: string | null = null) {
    const { settings } = await loadIntelligenceSettings(this.db);
    return this.catalogView(settings, await notSold(this.db, { seenIn: country }, 'plans'));
  }

  /** The plans page for a signed-in account: catalogue, current plan and invoices in one read (M-111). */
  async mine(account: ActingAccount) {
    const { settings } = await loadIntelligenceSettings(this.db);
    const [sub, invoices, owner, acc, identity] = await Promise.all([
      this.db.query<SubscriptionRow>('SELECT * FROM intel_subscriptions WHERE account_id=$1', [account.accountId]),
      this.db.query<InvoiceRow>('SELECT * FROM intel_invoices WHERE account_id=$1 ORDER BY created_at DESC LIMIT 20', [account.accountId]),
      this.isOwner(this.db, account),
      this.db.query<{ managed: boolean; display_name: string; kind: string; billing_name: string | null }>('SELECT managed,display_name,kind,billing_name FROM accounts WHERE id=$1', [account.accountId]),
      this.db.query<{ email: string | null }>('SELECT email FROM identities WHERE id=$1', [account.identityId]),
    ]);
    const row = sub.rows[0] ?? null;
    const managed = acc.rows[0]?.managed === true;
    const last = invoices.rows.find((invoice) => invoice.status === 'paid');
    const lastBillTo = last ? json<BillTo>(last.bill_to) : null;
    return {
      ...this.catalogView(settings, await notSold(this.db, account, 'plans')),
      subscription: row ? this.subscriptionView(row, settings) : null,
      canBuy: owner && !managed,
      buyReason: managed ? 'Curated accounts cannot buy plans.' : owner ? null : 'Only the account owner can buy for this account.',
      // Prefilled from the last paid invoice, else the account.
      billTo: lastBillTo ?? {
        name: acc.rows[0]?.billing_name ?? acc.rows[0]?.display_name ?? '',
        organisation: acc.rows[0]?.kind === 'organization' ? acc.rows[0]?.display_name ?? '' : '',
        address: '', taxId: '', email: identity.rows[0]?.email ?? '',
      },
      invoices: invoices.rows.map((invoice) => this.invoiceSummary(invoice, settings)),
    };
  }

  private subscriptionView(row: SubscriptionRow, settings: IntelligenceSettings) {
    const active = row.status === 'active' && ms(row.paid_through) > this.now();
    return { plan: row.plan, name: settings.plans[row.plan].name, status: active ? 'active' : 'lapsed', startedAt: iso(row.started_at), paidThrough: iso(row.paid_through) };
  }

  private invoiceSummary(row: InvoiceRow, settings?: IntelligenceSettings) {
    return {
      id: row.id, number: row.number, plan: row.plan, name: settings?.plans[row.plan]?.name ?? row.plan, months: Number(row.months),
      amount: Number(row.amount), currency: row.currency, periodStart: iso(row.period_start), periodEnd: iso(row.period_end),
      status: row.status, simulated: row.simulated === true, paymentUrl: row.status === 'awaiting_payment' ? row.payment_url : null,
      paymentMethod: row.payment_method, createdAt: iso(row.created_at), paidAt: iso(row.paid_at),
    };
  }

  private async isOwner(client: Pick<SqlClient, 'query'>, account: ActingAccount) {
    const role = await client.query("SELECT 1 FROM account_memberships WHERE identity_id=$1 AND account_id=$2 AND role='owner'", [account.identityId, account.accountId]);
    return role.rows.length > 0;
  }

  /** What a choice costs, without changing anything. */
  async quote(account: ActingAccount, value: unknown) {
    const { plan, months } = choice(value);
    const { settings } = await loadIntelligenceSettings(this.db);
    const sub = await this.db.query<SubscriptionRow>('SELECT * FROM intel_subscriptions WHERE account_id=$1', [account.accountId]);
    const now = this.now();
    const quote = intelQuote(settings, sub.rows[0] ?? null, plan, months, now);
    if (quote.action === 'none') return quote;
    const review = intelReview(settings, sub.rows[0] ?? null, quote, await this.waiting(this.db, account.accountId));
    const effects = quote.carriedDays > 0 ? [`The time left on ${review.from.plan} carries over and adds ${quote.carriedDays.toLocaleString('en-GB')} ${quote.carriedDays === 1 ? 'day' : 'days'}.`] : [];
    return { ...quoteView(quote), review, effects, agreed: stamp(review, now) };
  }

  private async waiting(client: Pick<SqlClient, 'query'>, accountId: string): Promise<Waiting> {
    const row = (await client.query<{ plan: IntelPlan; amount: string | number }>(
      "SELECT plan,amount FROM intel_invoices WHERE account_id=$1 AND status IN ('open','awaiting_payment') ORDER BY created_at DESC LIMIT 1", [accountId])).rows[0];
    return row ? { plan: row.plan, amount: Number(row.amount) } : null;
  }

  /** Makes the invoice and starts the payment: Paystack's hosted page, or a simulated step on staging. */
  async checkout(account: ActingAccount, value: unknown, mustAgree = false) {
    const { plan, months } = choice(value);
    const agreed = readAgreed(value, mustAgree, this.now());
    const now = agreed ? Date.parse(agreed.at) : this.now();
    const billTo = parseBillTo((value as { billTo?: unknown } | null)?.billTo);
    const { settings } = await loadIntelligenceSettings(this.db);
    const closed = this.checkoutClosed(settings);
    if (closed) throw new ServiceUnavailableException(closed);
    const prepared = await this.db.transaction(async (client) => {
      const acc = await client.query<{ managed: boolean }>('SELECT managed FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      if (!acc.rows[0]) throw new NotFoundException('Account not found.');
      if (acc.rows[0].managed) throw new ForbiddenException('Curated accounts cannot buy plans.');
      if (!await this.isOwner(client, account)) throw new ForbiddenException('Only the account owner can buy for this account.');
      // The same confirmation sent twice: answer with the first payment (M-190).
      const earlier = agreed ? (await client.query<InvoiceRow>('SELECT * FROM intel_invoices WHERE id=$1', [agreed.id])).rows[0] : undefined;
      if (earlier) {
        if (earlier.account_id !== account.accountId || earlier.plan !== plan || Number(earlier.months) !== months) throw new BadRequestException('Refresh this page, then try again.');
        if (earlier.status === 'open') throw new ConflictException({ message: 'Your payment is being prepared. Try again in a moment.', error: 'plan_payment_preparing' });
        if (earlier.status !== 'awaiting_payment' && earlier.status !== 'paid') throw changedSince();
        return { earlier };
      }
      await requireSold(client, account, 'plans');
      await enforceWriteLimit(client, account, 'checkout');
      const sub = (await client.query<SubscriptionRow>('SELECT * FROM intel_subscriptions WHERE account_id=$1 FOR UPDATE', [account.accountId])).rows[0] ?? null;
      const quote = intelQuote(settings, sub, plan, months, now);
      if (quote.action === 'none') throw new ConflictException(quote.message);
      if (agreed) {
        // The current plan ended between looking and confirming, so other rules apply now.
        if (sub && ms(sub.paid_through) > now && ms(sub.paid_through) <= this.now()) throw changedSince();
        requireSame(agreed, intelReview(settings, sub, quote, await this.waiting(client, account.accountId)));
      }
      await client.query("UPDATE intel_invoices SET status='void',note='Replaced by a newer checkout.',updated_at=now() WHERE account_id=$1 AND status IN ('open','awaiting_payment')", [account.accountId]);
      const id = agreed?.id ?? randomUUID();
      const seq = await client.query<{ n: string | number }>("SELECT nextval('intel_invoice_number_seq') AS n");
      const number = `MDI-${new Date(this.now()).getUTCFullYear()}-${String(seq.rows[0].n).padStart(6, '0')}`;
      await client.query(
        `INSERT INTO intel_invoices(id,number,account_id,created_by,plan,months,amount,currency,period_start,period_end,term_version,status,provider,bill_to,issuer)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'open','paystack',$12::jsonb,$13::jsonb)`,
        [id, number, account.accountId, account.identityId, plan, months, quote.amount, quote.currency, iso(quote.periodStart), iso(quote.periodEnd),
          sub ? Number(sub.version) : null, JSON.stringify(billTo), JSON.stringify(settings.issuer)]);
      await audit(client, account.identityId, account.accountId, 'intelligence.invoice_created', { invoice: id, number, plan, months, amount: quote.amount, kind: quote.kind });
      return { id, number, quote };
    });
    if (prepared.earlier) {
      const { earlier } = prepared;
      const answer = { invoice: earlier.id, number: earlier.number, amount: Number(earlier.amount), currency: earlier.currency };
      if (earlier.status === 'paid') return { action: 'paid' as const, ...answer };
      return { action: 'pay' as const, ...answer, paymentUrl: earlier.payment_url, simulated: earlier.simulated === true };
    }
    if (billingMode(this.env) === 'simulate') {
      const moved = await this.db.query("UPDATE intel_invoices SET status='awaiting_payment',simulated=true,provider='simulated',updated_at=now() WHERE id=$1 AND status='open' RETURNING id", [prepared.id]);
      if (!moved.rows[0]) throw new ConflictException(REPLACED);
      return { action: 'pay' as const, invoice: prepared.id, number: prepared.number, amount: prepared.quote.amount, currency: prepared.quote.currency, paymentUrl: null, simulated: true };
    }
    return this.startPaystack(account, prepared.id, prepared.number, prepared.quote, billTo.email);
  }

  private async startPaystack(account: ActingAccount, id: string, number: string, quote: Extract<IntelQuote, { action: 'pay' }>, email: string) {
    const paystack = this.paystack();
    const close = (note: string) => this.db.query("UPDATE intel_invoices SET status='void',note=$2,updated_at=now() WHERE id=$1 AND status='open'", [id, note]);
    if (!paystack) { await close('The payment service is not connected.'); throw new ServiceUnavailableException('The payment service is not connected yet.'); }
    const reference = `mtl-intel-${id}`;
    const amountMinor = Math.round(quote.amount * 100);
    await this.db.query('UPDATE intel_invoices SET reference=$2,paystack_mode=$3,paystack_status=$4,updated_at=now() WHERE id=$1', [id, reference, paystack.mode, 'initialized']);
    let started: { authorizationUrl: string };
    try {
      started = await paystack.initialize({
        reference, amountMinor, currency: quote.currency, email, callbackUrl: `${this.origin()}${INTEL_CALLBACK_PATH}`,
        metadata: { matlao_intel_invoice: id, matlao_invoice_number: number, matlao_account: account.accountId, matlao_environment: this.environment(), plan: quote.plan, months: String(quote.months) },
      });
    } catch {
      await this.db.query("UPDATE intel_invoices SET paystack_status='not_started' WHERE id=$1", [id]);
      await close('The payment service could not start the payment.');
      throw new ServiceUnavailableException('The payment service did not answer. Nothing was charged. Please try again shortly.');
    }
    const moved = await this.db.query("UPDATE intel_invoices SET status='awaiting_payment',payment_url=$2,updated_at=now() WHERE id=$1 AND status='open' RETURNING id", [id, started.authorizationUrl]);
    if (!moved.rows[0]) throw new ConflictException(REPLACED);
    return { action: 'pay' as const, invoice: id, number, amount: quote.amount, currency: quote.currency, paymentUrl: started.authorizationUrl, simulated: false };
  }

  /** One invoice, printable: for the account's members, or Matlao admins. Checks Paystack while it waits. */
  async invoice(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue);
    let row = (await this.db.query<InvoiceRow>('SELECT * FROM intel_invoices WHERE id=$1', [id])).rows[0];
    const allowed = row && (row.account_id === account.accountId || await isAdmin(this.db, account));
    if (!row || !allowed) throw new NotFoundException('Invoice not found.');
    if (row.status === 'awaiting_payment' && row.provider === 'paystack') {
      await this.reconcile(row).catch(() => undefined);
      row = (await this.db.query<InvoiceRow>('SELECT * FROM intel_invoices WHERE id=$1', [id])).rows[0];
    }
    const { settings } = await loadIntelligenceSettings(this.db);
    const entry = settings.plans[row.plan];
    return {
      ...this.invoiceSummary(row, settings),
      billTo: json<BillTo>(row.bill_to),
      issuer: json<IntelligenceSettings['issuer']>(row.issuer),
      lines: [{ description: `${entry?.name ?? row.plan}, ${row.months === 1 ? '1 month' : `${row.months} months`} prepaid (${day(ms(row.period_start))} to ${day(ms(row.period_end))})`, amount: Number(row.amount) }],
      total: Number(row.amount),
      taxNote: 'No VAT or levies are charged on this invoice.',
      reference: row.reference,
    };
  }

  async simulatePayment(account: ActingAccount, idValue: unknown) {
    if (billingMode(this.env) !== 'simulate') throw new ForbiddenException('Simulated payments are only available on staging.');
    const id = uuid(idValue);
    const found = await this.db.query<InvoiceRow>("SELECT * FROM intel_invoices WHERE id=$1 AND account_id=$2 AND simulated=true AND status='awaiting_payment'", [id, account.accountId]);
    if (!found.rows[0]) throw new ConflictException('This payment can no longer be simulated.');
    const outcome = await this.apply(id, 'Simulated payment (staging)');
    if (outcome !== 'paid') throw new ConflictException('Your plan changed meanwhile. Check the plan and try again.');
    return this.invoice(account, id);
  }

  async cancelInvoice(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue);
    const found = await this.db.query<InvoiceRow>("UPDATE intel_invoices SET status='void',note='Cancelled by the buyer.',updated_at=now() WHERE id=$1 AND account_id=$2 AND status IN ('open','awaiting_payment') RETURNING *", [id, account.accountId]);
    if (!found.rows[0]) throw new ConflictException('This invoice can no longer be cancelled.');
    return this.invoiceSummary(found.rows[0]);
  }

  // ---------- Paystack ----------

  /** Paystack's return to the callback address: verify the named reference, then send the buyer back. */
  async paystackReturn(referenceValue: unknown): Promise<string> {
    if (!isPaystackReference(referenceValue) || !referenceValue.startsWith('mtl-intel-')) return 'unknown';
    const row = (await this.db.query<InvoiceRow>('SELECT * FROM intel_invoices WHERE reference=$1', [referenceValue])).rows[0];
    if (!row) return 'unknown';
    if (row.status === 'paid') return 'paid';
    try { return await this.reconcile(row); } catch { return 'unavailable'; }
  }

  returnUrl(outcome: string) {
    const state = outcome === 'paid' || outcome === 'already_handled' ? 'paid' : outcome === 'needs_review' ? 'review' : outcome === 'unknown' ? 'unknown' : 'pending';
    return `${this.origin()}/intelligence/?payment=${state}`;
  }

  /**
   * A signed Paystack webhook that BillingService received for a reference it does not own.
   * Returns null when the reference is not a Data & Intelligence one.
   */
  async paystackReference(reference: string): Promise<string | null> {
    if (!reference.startsWith('mtl-intel-')) return null;
    const row = (await this.db.query<InvoiceRow>('SELECT * FROM intel_invoices WHERE reference=$1', [reference])).rows[0];
    if (!row) return 'not_matlao';
    return this.reconcile(row);
  }

  /** Verifies the invoice's transaction with Paystack and applies a matching payment once. */
  private async reconcile(row: InvoiceRow): Promise<string> {
    const paystack = this.paystack();
    if (!paystack || !row.reference) return 'not_connected';
    if (row.paystack_status === 'not_started') return 'not_started';
    let data: PaystackTransaction | null;
    try { data = await paystack.verify(row.reference); } catch (error) {
      if (error instanceof PaystackUnavailable) return 'unavailable';
      throw error;
    }
    if (!data) return 'not_found';
    await this.db.query("UPDATE intel_invoices SET paystack_status=$2,updated_at=now() WHERE id=$1 AND coalesce(paystack_status,'')<>'mismatch'", [row.id, data.status.slice(0, 40)]);
    if (data.reference !== row.reference) return this.flag(row.id, 'Paystack answered for a different reference.', false);
    if (data.status === 'reversed' && row.status === 'paid') return this.flag(row.id, 'The Paystack payment was reversed after the plan started. Review the plan.', false);
    if (data.status !== 'success') return data.status;
    const domainOk = !data.domain || data.domain === row.paystack_mode;
    if (!domainOk || data.currency !== row.currency || data.amount !== Math.round(Number(row.amount) * 100)) {
      await this.db.query("UPDATE intel_invoices SET paystack_status='mismatch' WHERE id=$1", [row.id]);
      if (row.status === 'paid' || row.status === 'needs_review') return 'already_handled';
      return this.flag(row.id, `Paystack payment ${data.currency} ${(Number(data.amount) / 100).toFixed(2)}${domainOk ? '' : ` (${data.domain} mode)`} does not match the invoice. Refund or settle it in Paystack.`, true);
    }
    const channel = data.channel === 'mobile_money' ? 'Mobile Money' : data.channel === 'card' ? 'card' : data.channel || 'Paystack';
    return this.apply(row.id, `Paystack (${channel})`);
  }

  private async flag(id: string, note: string, paid: boolean) {
    await this.db.query(`UPDATE intel_invoices SET status='needs_review',note=$2,${paid ? 'paid_at=coalesce(paid_at,now()),' : ''}updated_at=now() WHERE id=$1 AND status<>'needs_review'`, [id, note]);
    return 'needs_review';
  }

  /** Applies a verified payment: the plan and paid date come from the invoice, if the subscription has not changed since. */
  private async apply(id: string, method: string): Promise<string> {
    return this.db.transaction(async (client) => {
      const head = (await client.query<{ account_id: string }>('SELECT account_id FROM intel_invoices WHERE id=$1', [id])).rows[0];
      if (!head) return 'already_handled';
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [head.account_id]);
      const invoice = (await client.query<InvoiceRow>('SELECT * FROM intel_invoices WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!invoice || invoice.status === 'paid' || invoice.status === 'needs_review') return 'already_handled';
      if (invoice.status === 'void') {
        await client.query("UPDATE intel_invoices SET status='needs_review',payment_method=$2,paid_at=now(),note='Paid after it was replaced or cancelled. Credit or refund it.',updated_at=now() WHERE id=$1", [id, method]);
        return 'needs_review';
      }
      const sub = (await client.query<SubscriptionRow>('SELECT * FROM intel_subscriptions WHERE account_id=$1 FOR UPDATE', [invoice.account_id])).rows[0];
      const live = sub ? Number(sub.version) : null;
      const expected = invoice.term_version === null ? null : Number(invoice.term_version);
      if (live !== expected) {
        await client.query("UPDATE intel_invoices SET status='needs_review',payment_method=$2,paid_at=now(),note='The plan changed after this invoice was made. Apply or refund it by hand.',updated_at=now() WHERE id=$1", [id, method]);
        return 'needs_review';
      }
      const renewal = sub && sub.plan === invoice.plan && sub.status === 'active' && ms(invoice.period_start) >= ms(sub.paid_through) - 1000;
      await client.query(
        `INSERT INTO intel_subscriptions(account_id,plan,started_at,paid_through,status,version) VALUES($1,$2,$3,$4,'active',1)
         ON CONFLICT (account_id) DO UPDATE SET plan=excluded.plan,started_at=CASE WHEN $5::boolean THEN intel_subscriptions.started_at ELSE excluded.started_at END,
           paid_through=excluded.paid_through,status='active',version=intel_subscriptions.version+1,updated_at=now()`,
        [invoice.account_id, invoice.plan, iso(invoice.period_start), iso(invoice.period_end), renewal]);
      await client.query("UPDATE intel_invoices SET status='paid',paid_at=now(),payment_method=$2,updated_at=now() WHERE id=$1", [id, method]);
      const { settings } = await loadIntelligenceSettings(client);
      const name = settings.plans[invoice.plan].name;
      await audit(client, null, invoice.account_id, 'intelligence.paid', { invoice: id, number: invoice.number, plan: invoice.plan, months: Number(invoice.months), amount: Number(invoice.amount), paidThrough: iso(invoice.period_end), method, simulated: invoice.simulated });
      await notify(client, invoice.account_id, `intel:paid:${id}`, 'billing', `${name} is active`,
        `${invoice.simulated ? 'Simulated payment recorded (staging, no money moved)' : 'Payment received'}. ${name} runs through ${day(ms(invoice.period_end))}. Invoice ${invoice.number} is in Data & Intelligence.`);
      return 'paid';
    });
  }

  // ---------- Worker ----------

  /** Reminders before the paid date, the move to lapsed after it, and checks on waiting payments. */
  async tick() {
    const now = this.now();
    const result = { reminders: 0, lapsed: 0, reconciled: 0, voided: 0 };
    const { settings } = await loadIntelligenceSettings(this.db);
    const due = await this.db.query<SubscriptionRow>("SELECT * FROM intel_subscriptions WHERE status='active' AND paid_through <= $1", [iso(now + (Math.max(...REMINDER_DAYS) + 1) * DAY)]);
    for (const row of due.rows) {
      const end = ms(row.paid_through);
      const name = settings.plans[row.plan].name;
      if (end <= now) {
        const moved = await this.db.query("UPDATE intel_subscriptions SET status='lapsed',version=version+1,updated_at=now() WHERE account_id=$1 AND status='active' AND paid_through<=$2 RETURNING account_id", [row.account_id, iso(now)]);
        if (moved.rows[0]) {
          result.lapsed++;
          await notify(this.db, row.account_id, `intel:ended:${row.account_id}:${iso(row.paid_through)}`, 'billing', `${name} has ended`, `Your ${name} plan ended on ${day(end)}. Buy another term in Data & Intelligence whenever you need it.`);
        }
        continue;
      }
      // Only the nearest reminder window, so a late first look never sends an out-of-date "7 days".
      const days = [...REMINDER_DAYS].sort((a, b) => a - b).find((window) => end - now <= window * DAY);
      if (days !== undefined && await notify(this.db, row.account_id, `intel:remind:${row.account_id}:${iso(row.paid_through)}:${days}`, 'billing',
        `${name} ends ${days === 1 ? 'within a day' : `within ${days} days`}`, `Your ${name} plan is paid through ${day(end)}. It does not renew by itself: buy another term in Data & Intelligence to keep it.`)) result.reminders++;
    }
    if (this.paystack()) {
      const waiting = await this.db.query<InvoiceRow>("SELECT * FROM intel_invoices WHERE status='awaiting_payment' AND provider='paystack' AND updated_at < now() - interval '2 minutes' ORDER BY updated_at LIMIT 20");
      for (const invoice of waiting.rows) {
        const outcome = await this.reconcile(invoice).catch(() => 'error');
        if (outcome === 'paid') result.reconciled++;
        else if (PAYSTACK_WAITING.has(outcome) && now - ms(invoice.created_at) > 14 * DAY) {
          await this.db.query("UPDATE intel_invoices SET status='void',note='Not paid within 14 days.',updated_at=now() WHERE id=$1 AND status='awaiting_payment'", [invoice.id]);
          result.voided++;
        } else await this.db.query('UPDATE intel_invoices SET updated_at=now() WHERE id=$1', [invoice.id]);
      }
    }
    return result;
  }

  // ---------- Admin ----------

  async adminView(account: ActingAccount) {
    await requireAdmin(this.db, account);
    const loaded = await loadIntelligenceSettings(this.db);
    const [subs, invoices, totals] = await Promise.all([
      this.db.query<SubscriptionRow & { display_name: string; handle: string | null }>(
        'SELECT s.*,a.display_name,a.handle FROM intel_subscriptions s JOIN accounts a ON a.id=s.account_id ORDER BY (s.status=\'active\') DESC, s.paid_through DESC LIMIT 200'),
      this.db.query<InvoiceRow & { display_name: string }>(
        `SELECT i.*,a.display_name FROM intel_invoices i JOIN accounts a ON a.id=i.account_id ORDER BY (i.status='needs_review') DESC, i.created_at DESC LIMIT 100`),
      this.db.query<{ paid: string | number; simulated: string | number }>(
        "SELECT coalesce(sum(amount) FILTER (WHERE NOT simulated),0) AS paid, coalesce(sum(amount) FILTER (WHERE simulated),0) AS simulated FROM intel_invoices WHERE status='paid'"),
    ]);
    const closed = this.checkoutClosed(loaded.settings);
    return {
      settings: loaded.settings, updated: loaded.updated,
      server: { mode: billingMode(this.env), paystackReady: this.paystack() !== null, checkoutOpen: closed === null, reason: closed, callbackPath: INTEL_CALLBACK_PATH },
      totals: { paid: Number(totals.rows[0]?.paid ?? 0), simulated: Number(totals.rows[0]?.simulated ?? 0), currency: loaded.settings.currency },
      subscriptions: subs.rows.map((row) => ({ accountId: row.account_id, displayName: row.display_name, handle: row.handle, ...this.subscriptionView(row, loaded.settings) })),
      invoices: invoices.rows.map((row) => ({ ...this.invoiceSummary(row, loaded.settings), accountId: row.account_id, displayName: row.display_name, note: row.note, reference: row.reference, billTo: json<BillTo>(row.bill_to) })),
    };
  }

  async updateSettings(account: ActingAccount, value: unknown) {
    await requireAdmin(this.db, account);
    const next = parseIntelligenceSettings(value);
    return this.db.transaction(async (client) => {
      const before = await loadIntelligenceSettings(client);
      await client.query(`INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('intelligence',$1::jsonb,$2,now())
        ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`, [JSON.stringify(next), account.identityId]);
      await audit(client, account.identityId, account.accountId, 'admin.intelligence_changed', { before: before.settings, after: next });
      return { settings: next };
    });
  }

  async checkInvoice(account: ActingAccount, idValue: unknown) {
    await requireAdmin(this.db, account);
    const row = (await this.db.query<InvoiceRow>('SELECT * FROM intel_invoices WHERE id=$1', [uuid(idValue)])).rows[0];
    if (!row) throw new NotFoundException('Invoice not found.');
    if (row.provider !== 'paystack') return { outcome: row.status };
    return { outcome: await this.reconcile(row) };
  }

  async resolveInvoice(account: ActingAccount, idValue: unknown, value: unknown) {
    await requireAdmin(this.db, account);
    const id = uuid(idValue);
    const note = typeof (value as { note?: unknown } | null)?.note === 'string' ? ((value as { note: string }).note).trim().slice(0, 500) : '';
    if (!note) throw new BadRequestException('Say what was done, for example refunded in Paystack or plan given by hand.');
    const found = await this.db.query<{ account_id: string }>("UPDATE intel_invoices SET status='void',note=$2,updated_at=now() WHERE id=$1 AND status='needs_review' RETURNING account_id", [id, `Resolved: ${note}`]);
    if (!found.rows[0]) throw new ConflictException('Only invoices that need review can be resolved here.');
    await audit(this.db, account.identityId, found.rows[0].account_id, 'admin.intelligence_invoice_resolved', { invoice: id, note });
    return { resolved: true };
  }
}

function choice(value: unknown): { plan: IntelPlan; months: IntelTerm } {
  const body = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
  if (!isIntelPlan(body.plan)) throw new BadRequestException('Choose Insight Reports, Insight Pro or Insight Enterprise.');
  if (!isIntelTerm(body.months)) throw new BadRequestException('Choose 1, 3 or 12 months.');
  return { plan: body.plan, months: body.months };
}

function quoteView(quote: IntelQuote) {
  if (quote.action === 'none') return quote;
  return { ...quote, periodStart: iso(quote.periodStart), periodEnd: iso(quote.periodEnd) };
}

function field(value: unknown, label: string, max: number, required: boolean): string {
  const clean = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
  if (required && !clean) throw new BadRequestException(`${label} is required for the invoice.`);
  if (clean.length > max || /[<>]/.test(clean)) throw new BadRequestException(`${label} must be plain text of up to ${max} characters.`);
  return clean;
}

/** Who the invoice is made out to. Email is required: Paystack sends its receipt there. */
export function parseBillTo(value: unknown): BillTo {
  const body = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
  const email = field(body.email, 'Email', 200, true);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException('Enter an email address for the invoice and receipt.');
  return {
    name: field(body.name, 'Name', 120, true),
    organisation: field(body.organisation, 'Organisation', 160, false),
    address: field(body.address, 'Address', 300, false),
    taxId: field(body.taxId, 'Tax number', 60, false),
    email,
  };
}

function uuid(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value)) throw new BadRequestException('Invoice must be a valid identifier.');
  return value.toLowerCase();
}

function day(value: number) {
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Accra' });
}

async function isAdmin(client: Pick<SqlClient, 'query'>, account: ActingAccount) {
  return (await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId])).rows.length > 0;
}

async function requireAdmin(client: Pick<SqlClient, 'query'>, account: ActingAccount) {
  if (!await isAdmin(client, account)) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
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
