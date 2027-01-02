import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import { enforceWriteLimit } from '../content/write-limits.js';
import type { ActingAccount } from '../content/content.service.js';
import { SALES, notSoldTo } from '../billing/sales-countries.js';
import type { BillingService } from '../billing/billing.service.js';
import { MedusaPlansClient, MedusaPlansUnavailable, WALLET_PAYMENT, medusaPlansConfig, paymentModeFits, walletThroughMedusa, type PlanPayment } from '../billing/medusa-plans.js';
import { logEvent } from '../observability.js';
import { DEAD_STATUSES, PAID_STATUSES, WooClient, billingMode, metaValue, wooConfig, type Fetcher, type WooOrder } from '../billing/woocommerce.js';
import { PaystackClient, PaystackUnavailable, billingProvider, isPaystackCheckoutUrl, isPaystackReference, paystackConfig, type PaystackTransaction } from '../billing/paystack.js';
import { formatMinor, loadWalletSettings, parseWalletSettings, walletBalance, walletCredit, type WalletSettings } from './wallet-ledger.js';
import { requireDuty } from '../auth/staff-duties.js';
import { refuseOwnCase } from '../admin/admin.policy.js';

// Matlao wallet (M-100). Members top up through CETECH's Medusa when MATLAO_WALLET_TOPUPS is set
// (M-150), through WooCommerce, through Paystack's hosted page when MATLAO_BILLING_PROVIDER=paystack
// (M-119, M-142; test money also with medusa), or by a labelled simulated payment on staging (M-056), and spend the balance on plans, Promote and Matlao Ads. Nothing is withdrawn or
// refunded. A top-up becomes credit only after Matlao has read the WooCommerce order back as
// paid, or verified the Medusa payment or Paystack transaction itself with a matching amount and currency; a
// frontend success or an unverified webhook body is never proof of payment.

/** Paystack reference of a top-up: derived from its id, so no extra column is needed. */
export const WALLET_REFERENCE_PREFIX = 'mtl-wallet-';
export const WALLET_CALLBACK_PATH = '/api/wallet/paystack/callback';
/** A Paystack top-up nobody paid is closed after this long (Paystack pages expire well before). */
const PAYSTACK_ABANDON_MS = 24 * 60 * 60 * 1000;
/** After this many payments in a row without an answer, Medusa is down: leave the rest for later. */
const MEDUSA_GIVE_UP = 3;
const CONFIRMING = 'We are confirming your earlier top-up. Please do not pay again. Your balance updates within a few minutes.';
/** Paystack has the money, but the order is not finished: the payment page is gone, the top-up still waits. */
const isConfirming = (row: TopUpRow) => row.provider === 'medusa' && row.status === 'awaiting_payment' && !row.payment_url;

type TopUpRow = {
  id: string; account_id: string; amount_minor: string | number; currency: string; status: 'open' | 'awaiting_payment' | 'paid' | 'void' | 'needs_review';
  simulated: boolean; woo_order_id: string | number | null; payment_url: string | null; payment_method: string | null; note: string | null;
  paid_at: Date | string | null; created_at: Date | string;
  provider?: 'medusa' | null; payment_reference?: string | null; medusa_display_id?: string | number | null;
};
type EntryRow = { id: string; kind: string; amount_minor: string | number; currency: string; reference_type: string; reference_id: string; simulated: boolean; note: string | null; created_at: Date | string };

export type WalletOptions = { env?: NodeJS.ProcessEnv; fetcher?: Fetcher; now?: () => number };

const iso = (value: Date | string | null) => (value === null ? null : new Date(value).toISOString());
const uuid = (value: unknown, label: string) => {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new BadRequestException(`${label} not found.`);
  return value.toLowerCase();
};

const ENTRY_LABEL: Record<string, string> = {
  top_up: 'Top-up', plan: 'Plan payment', promotion: 'Promotion payment', campaign_credit: 'Campaign credit', adjustment: 'Adjustment by Matlao', forfeit: 'Removed', store_fee: 'Store fee', store_fee_refund: 'Store fee returned', extra_seats: 'Extra team seats',
};

const WALLET_RULES = [
  'Your wallet pays for Matlao plans and promotions.',
  'Money in your wallet cannot be withdrawn, sent to other members or spent in the shop, and it is not refunded.',
  'When Matlao owes you money for a promotion (for example a campaign staff decline), it is added to your wallet.',
  'An account with money in its wallet can’t be deleted until the balance is spent to zero. It can be deactivated instead: hidden from everyone, while you can still sign in, contact support and use the balance to promote your own or other members’ posts.',
];
/** The rules as they stand now: where a member may give up what is left (M-177), the last one says so. */
export const walletRules = (settings: Pick<WalletSettings, 'giveUpToDelete'>) => !settings.giveUpToDelete ? WALLET_RULES : [...WALLET_RULES.slice(0, -1),
  'To delete your account you spend the balance to zero, or give up what is left. Money you give up is not paid out. Or deactivate the account instead: it is hidden from everyone, while you can still sign in, contact support and use the balance.'];

/** Wallet money is never paid out, so none is taken where it could buy nothing (M-235). A connected store's owner still pays its fees from it. */
async function nothingSold(client: Pick<SqlClient, 'query'>, accountId: string, away: Awaited<ReturnType<typeof notSoldTo>>): Promise<string | null> {
  if (!SALES.every((sale) => away[sale])) return null;
  const store = await client.query('SELECT 1 FROM shop_store_terms WHERE owner_account_id=$1 LIMIT 1', [accountId]);
  if (store.rows.length) return null;
  const hint = SALES.map((sale) => away[sale]?.hint).find(Boolean);
  return hint ? `You can’t add money yet, because Matlao sells nothing in the country on your account. Everything free works as usual. ${hint}`
    : 'You can’t add money where you are yet, because Matlao sells nothing there. Everything free works as usual.';
}

/** Parses "20", "20.5" or 20 as major units into minor units. */
function amountMinor(value: unknown): number | null {
  const text = typeof value === 'number' ? (Number.isFinite(value) ? String(value) : '') : typeof value === 'string' ? value.trim() : '';
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

@Injectable()
export class WalletService {
  private readonly env: NodeJS.ProcessEnv;
  private readonly fetcher?: Fetcher;
  private readonly now: () => number;
  constructor(private readonly db: DatabaseService, billing: BillingService | null, options?: WalletOptions) {
    this.env = options?.env ?? process.env;
    this.fetcher = options?.fetcher;
    this.now = options?.now ?? Date.now;
    billing?.onOtherOrder((orderId) => this.reconcileWooOrder(orderId));
    billing?.onPaystackReference((reference) => this.paystackReference(reference));
    billing?.onMedusaPayment({ message: (id) => this.medusaMessage(id), returned: (reference) => this.medusaReturned(reference) });
  }

  private mode() { return billingMode(this.env); }
  private woo(): WooClient | null { const config = wooConfig(this.env); return config ? new WooClient(config, this.fetcher) : null; }
  private simulated() { return this.mode() === 'simulate' && !this.woo(); }
  /**
   * Paystack for new top-ups: when it is the chosen provider and its keys fit the mode. While plans go through
   * Medusa (M-150) it still takes test money, so Promote and Ads can be tried on staging. Real top-ups then
   * go through Medusa, never by this key.
   */
  private paystack(): PaystackClient | null {
    const provider = billingProvider(this.env);
    if (provider !== 'paystack' && !(provider === 'medusa' && this.mode() === 'test')) return null;
    const config = paystackConfig(this.env);
    return config ? new PaystackClient(config, this.fetcher) : null;
  }
  /** Paystack for checking top-ups already started, even after the provider is switched back. */
  private paystackVerifier(): PaystackClient | null {
    const config = paystackConfig(this.env);
    return config ? new PaystackClient(config, this.fetcher) : null;
  }
  /** Medusa, for new top-ups and for checking those already started. */
  private medusa(): MedusaPlansClient | null {
    const config = medusaPlansConfig(this.env);
    return config ? new MedusaPlansClient(config, this.fetcher) : null;
  }
  private origin() { try { return new URL(this.env.APP_ORIGIN ?? '').origin; } catch { return ''; } }
  private environment() { try { return new URL(this.env.APP_ORIGIN ?? '').host || 'unknown'; } catch { return 'unknown'; } }

  /** Why topping up is closed, or null. Spending never needs the payment service. */
  private topUpClosed(settings: WalletSettings): string | null {
    if (!settings.enabled) return 'The wallet is paused by an admin.';
    if (this.simulated()) return null;
    if (this.mode() === 'off') return 'Top-ups need payments, which are not switched on for this server yet.';
    const medusa = walletThroughMedusa(this.env);
    if (medusa !== 'off') return medusa === 'open' ? null : 'Top-ups are not open yet.';
    if (this.paystack()) return null;
    if (!this.woo()) return 'The payment service is not connected yet.';
    return null;
  }

  private async role(client: Pick<SqlClient, 'query'>, account: ActingAccount): Promise<string | null> {
    const found = await client.query<{ role: string }>('SELECT role FROM account_memberships WHERE identity_id=$1 AND account_id=$2', [account.identityId, account.accountId]);
    return found.rows[0]?.role ?? null;
  }

  // ---------- Members ----------

  async view(account: ActingAccount) {
    const { settings } = await loadWalletSettings(this.db);
    const role = await this.role(this.db, account);
    if (!role) throw new ForbiddenException('You are not a member of this account.');
    const managed = await this.db.query<{ managed: boolean }>('SELECT managed FROM accounts WHERE id=$1', [account.accountId]);
    const { balanceMinor, simulatedMinor } = await walletBalance(this.db, account.accountId);
    const entries = await this.db.query<EntryRow>('SELECT * FROM wallet_entries WHERE account_id=$1 ORDER BY created_at DESC, id DESC LIMIT 100', [account.accountId]);
    const topUps = await this.db.query<TopUpRow>("SELECT * FROM wallet_topups WHERE account_id=$1 AND status IN ('open','awaiting_payment','needs_review') ORDER BY created_at DESC LIMIT 5", [account.accountId]);
    const away = await notSoldTo(this.db, account);
    const closed = await nothingSold(this.db, account.accountId, away) ?? this.topUpClosed(settings);
    const canTopUp = role === 'owner' && !managed.rows[0]?.managed;
    return {
      enabled: settings.enabled, currency: settings.currency, balanceMinor, simulatedMinor,
      canTopUp, canSpend: role === 'owner' || role === 'editor',
      topUp: { available: closed === null && canTopUp, reason: !canTopUp ? (managed.rows[0]?.managed ? 'Curated accounts are topped up by their account manager.' : 'Only the account owner can top up.') : closed, simulated: this.simulated(),
        minimumMinor: settings.minimumTopUpMinor, maximumMinor: settings.maximumTopUpMinor, maximumBalanceMinor: settings.maximumBalanceMinor, presetsMinor: settings.presetsMinor },
      // Where plans, or promotions and sponsored pages, are not sold, the wallet pays for none either (M-235).
      payPlans: settings.enabled && settings.payPlans && !away.plans, payPromotions: settings.enabled && settings.payPromotions && !(away.promotions && away.ads),
      rules: walletRules(settings),
      entries: entries.rows.map((row) => ({ id: row.id, kind: row.kind, label: ENTRY_LABEL[row.kind] ?? row.kind, amountMinor: Number(row.amount_minor), currency: row.currency,
        reference: { type: row.reference_type, id: row.reference_id }, simulated: row.simulated, note: row.note, createdAt: iso(row.created_at) })),
      pending: topUps.rows.map((row) => this.topUpView(row)),
    };
  }

  private topUpView(row: TopUpRow) {
    return { id: row.id, amountMinor: Number(row.amount_minor), currency: row.currency, status: row.status, simulated: row.simulated,
      paymentUrl: row.status === 'awaiting_payment' ? row.payment_url : null, confirming: isConfirming(row), note: row.note, createdAt: iso(row.created_at), paidAt: iso(row.paid_at) };
  }

  /** Starts a top-up. The member must accept the wallet rules (no withdrawal, no refund). */
  async startTopUp(account: ActingAccount, value: unknown) {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    if (body.acceptRules !== true) throw new BadRequestException('Confirm that wallet money cannot be withdrawn or refunded.');
    const { settings } = await loadWalletSettings(this.db);
    const nothing = await nothingSold(this.db, account.accountId, await notSoldTo(this.db, account));
    if (nothing) throw new ForbiddenException({ message: `${nothing} Nothing was charged.`, error: 'not_sold_here' });
    const closed = this.topUpClosed(settings);
    if (closed) throw new ServiceUnavailableException(closed);
    const amount = amountMinor(body.amount);
    if (amount === null || amount < settings.minimumTopUpMinor || amount > settings.maximumTopUpMinor) {
      throw new BadRequestException(`Top up between ${settings.currency} ${formatMinor(settings.minimumTopUpMinor)} and ${settings.currency} ${formatMinor(settings.maximumTopUpMinor)}.`);
    }
    const simulated = this.simulated();
    if (await this.role(this.db, account) === 'owner') await this.settleMedusaFirst(account.accountId);
    const prepared = await this.db.transaction(async (client) => {
      const acc = await client.query<{ managed: boolean; display_name: string }>('SELECT managed,display_name FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      if (!acc.rows[0]) throw new NotFoundException('Account not found.');
      if (acc.rows[0].managed) throw new ForbiddenException('Curated accounts are topped up by their account manager.');
      if (await this.role(client, account) !== 'owner') throw new ForbiddenException('Only the account owner can top up.');
      const leaving = (await client.query<{ ok: boolean }>("SELECT to_regclass('account_deletions') IS NOT NULL AS ok")).rows[0]?.ok
        && (await client.query('SELECT 1 FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL', [account.accountId])).rows.length > 0;
      if (leaving) throw new ConflictException('This account is being deleted. Keep your account in Account and settings before topping up.');
      const { balanceMinor } = await walletBalance(client, account.accountId);
      if (balanceMinor + amount > settings.maximumBalanceMinor) {
        throw new ConflictException(`A wallet can hold up to ${settings.currency} ${formatMinor(settings.maximumBalanceMinor)}. You can add ${settings.currency} ${formatMinor(Math.max(0, settings.maximumBalanceMinor - balanceMinor))} more.`);
      }
      await enforceWriteLimit(client, account, 'checkout');
      const stale = await client.query<{ woo_order_id: string | null }>(
        "UPDATE wallet_topups SET status='void',note='Replaced by a newer top-up.',updated_at=now() WHERE account_id=$1 AND status IN ('open','awaiting_payment') RETURNING woo_order_id", [account.accountId]);
      const id = randomUUID();
      await client.query(`INSERT INTO wallet_topups(id,account_id,identity_id,amount_minor,currency,status,simulated,terms_accepted_at) VALUES($1,$2,$3,$4,$5,$6,$7,now())`,
        [id, account.accountId, account.identityId, amount, settings.currency, simulated ? 'awaiting_payment' : 'open', simulated]);
      await audit(client, account.identityId, account.accountId, 'wallet.top_up_started', id, { amountMinor: amount, currency: settings.currency, simulated });
      const email = await client.query<{ email: string | null }>('SELECT email FROM identities WHERE id=$1', [account.identityId]);
      return { id, stale: stale.rows, name: acc.rows[0].display_name, email: email.rows[0]?.email ?? null };
    });
    if (simulated) return this.topUpOf(account, prepared.id);
    if (walletThroughMedusa(this.env) === 'open') return this.startMedusa(account, prepared, amount, settings.currency);
    const paystack = this.paystack();
    if (paystack) return this.startPaystack(account, paystack, prepared, amount, settings.currency);
    const woo = this.woo()!;
    for (const old of prepared.stale) if (old.woo_order_id) await woo.cancelOrder(Number(old.woo_order_id)).catch(() => undefined);
    try {
      const order = await woo.createWalletOrder({ topUpId: prepared.id, accountId: account.accountId, environment: this.environment(), amount: formatMinor(amount), currency: settings.currency, email: prepared.email, name: prepared.name });
      const moved = await this.db.query("UPDATE wallet_topups SET status='awaiting_payment',woo_order_id=$2,payment_url=$3,updated_at=now() WHERE id=$1 AND status='open' RETURNING id", [prepared.id, order.id, woo.paymentUrl(order)]);
      if (!moved.rows[0]) { await woo.cancelOrder(order.id).catch(() => undefined); throw new ConflictException('A newer top-up replaced this one.'); }
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      await this.db.query("UPDATE wallet_topups SET status='void',note='The payment service could not create the order.',updated_at=now() WHERE id=$1 AND status='open'", [prepared.id]);
      throw new ServiceUnavailableException('The payment service did not answer. Nothing was charged. Please try again shortly.');
    }
    return this.topUpOf(account, prepared.id);
  }

  private async startPaystack(account: ActingAccount, paystack: PaystackClient, prepared: { id: string; stale: { woo_order_id: string | null }[]; email: string | null }, amount: number, currency: string) {
    const close = (note: string) => this.db.query("UPDATE wallet_topups SET status='void',note=$2,updated_at=now() WHERE id=$1 AND status='open'", [prepared.id, note]);
    if (!prepared.email) {
      await close('No email address for the payment receipt.');
      throw new ConflictException('Paystack needs an email address for your receipt. Add one to your AccessLobby account, then try again.');
    }
    const woo = this.woo();
    for (const old of prepared.stale) if (old.woo_order_id && woo) await woo.cancelOrder(Number(old.woo_order_id)).catch(() => undefined);
    let started: { authorizationUrl: string };
    try {
      started = await paystack.initialize({
        reference: `${WALLET_REFERENCE_PREFIX}${prepared.id}`, amountMinor: amount, currency, email: prepared.email, callbackUrl: `${this.origin()}${WALLET_CALLBACK_PATH}`,
        metadata: { matlao_wallet_topup: prepared.id, matlao_account: account.accountId, matlao_environment: this.environment() },
      });
    } catch {
      await close('The payment service could not start the payment.');
      throw new ServiceUnavailableException('The payment service did not answer. Nothing was charged. Please try again shortly.');
    }
    const moved = await this.db.query("UPDATE wallet_topups SET status='awaiting_payment',payment_url=$2,payment_method='paystack',updated_at=now() WHERE id=$1 AND status='open' RETURNING id", [prepared.id, started.authorizationUrl]);
    if (!moved.rows[0]) throw new ConflictException('A newer top-up replaced this one.');
    return this.topUpOf(account, prepared.id);
  }

  /** One top-up of the member's. Asks WooCommerce or Paystack when it is still waiting. */
  async topUpOf(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue, 'Top-up');
    const found = await this.db.query<TopUpRow>('SELECT * FROM wallet_topups WHERE id=$1 AND account_id=$2', [id, account.accountId]);
    if (!found.rows[0]) throw new NotFoundException('Top-up not found.');
    if (found.rows[0].status === 'awaiting_payment' && found.rows[0].woo_order_id) await this.reconcileWooOrder(Number(found.rows[0].woo_order_id)).catch(() => undefined);
    else if (found.rows[0].provider === 'medusa') { if (['awaiting_payment', 'void'].includes(found.rows[0].status)) await this.reconcileMedusa(found.rows[0]).catch(() => undefined); }
    else if (isPaystackTopUp(found.rows[0])) await this.reconcilePaystack(found.rows[0]).catch(() => undefined);
    const fresh = await this.db.query<TopUpRow>('SELECT * FROM wallet_topups WHERE id=$1', [id]);
    return this.topUpView(fresh.rows[0]);
  }

  /** Staging only: v10's labelled simulated payment, recorded on the server (M-056). */
  async simulateTopUp(account: ActingAccount, idValue: unknown) {
    if (this.mode() !== 'simulate') throw new ForbiddenException('Simulated payments are only available on staging.');
    const id = uuid(idValue, 'Top-up');
    await this.db.transaction(async (client) => {
      const found = await client.query<TopUpRow>("SELECT * FROM wallet_topups WHERE id=$1 AND account_id=$2 AND simulated=true AND status='awaiting_payment' FOR UPDATE", [id, account.accountId]);
      const row = found.rows[0];
      if (!row) throw new ConflictException('This top-up can no longer be simulated.');
      await this.applyTopUp(client, row, 'Simulated payment (staging)');
    });
    return this.topUpOf(account, id);
  }

  async cancelTopUp(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue, 'Top-up');
    await this.settleMedusaFirst(account.accountId, id);
    const found = await this.db.query<TopUpRow>("UPDATE wallet_topups SET status='void',note='Cancelled by the member.',updated_at=now() WHERE id=$1 AND account_id=$2 AND status IN ('open','awaiting_payment') RETURNING *", [id, account.accountId]);
    const row = found.rows[0];
    if (!row) throw new ConflictException('This top-up can no longer be cancelled.');
    if (row.woo_order_id) await this.woo()?.cancelOrder(Number(row.woo_order_id)).catch(() => undefined);
    return this.topUpView(row);
  }

  private async applyTopUp(client: Pick<SqlClient, 'query'>, row: TopUpRow, method: string | null) {
    const credited = await walletCredit(client, { accountId: row.account_id, kind: 'top_up', amountMinor: Number(row.amount_minor), currency: row.currency, referenceType: 'wallet_topup', referenceId: row.id, simulated: row.simulated });
    await client.query("UPDATE wallet_topups SET status='paid',paid_at=now(),payment_method=$2,updated_at=now() WHERE id=$1", [row.id, method]);
    if (credited) {
      await audit(client, null, row.account_id, 'wallet.topped_up', row.id, { amountMinor: Number(row.amount_minor), currency: row.currency, simulated: row.simulated, method });
      await notify(client, row.account_id, `wallet:topup:${row.id}`, 'Wallet topped up',
        `${row.currency} ${formatMinor(Number(row.amount_minor))} added to your wallet${row.simulated ? ' (simulated on staging, no money moved)' : ''}. Use it for plans and promotions.`);
    }
  }

  /** Order webhook or read-back: credits a verified payment once. Null when the order is not a top-up. */
  async reconcileWooOrder(orderId: number): Promise<string | null> {
    const found = await this.db.query<TopUpRow>('SELECT * FROM wallet_topups WHERE woo_order_id=$1', [orderId]);
    const row = found.rows[0];
    if (!row) return null;
    const woo = this.woo();
    if (!woo) return 'not_connected';
    let order: WooOrder;
    try { order = await woo.getOrder(orderId); } catch { return 'unavailable'; }
    if (metaValue(order, '_matlao_wallet_topup') !== row.id) return this.needsReview(row.id, 'The WooCommerce order does not carry this top-up.');
    if (DEAD_STATUSES.has(order.status)) {
      if (row.status === 'awaiting_payment') await this.db.query("UPDATE wallet_topups SET status='void',note=$2,updated_at=now() WHERE id=$1", [row.id, `WooCommerce order ${order.status}.`]);
      if (row.status === 'paid' && order.status === 'refunded') return this.needsReview(row.id, 'The WooCommerce order was refunded after the wallet was credited. Review the balance.');
      return order.status;
    }
    if (!PAID_STATUSES.has(order.status)) return order.status;
    if (order.currency !== row.currency || Math.round(Number(order.total) * 100) !== Number(row.amount_minor)) {
      return this.needsReview(row.id, `Paid ${order.currency} ${order.total} does not match the top-up.`);
    }
    return this.db.transaction(async (client) => {
      const locked = await client.query<TopUpRow>('SELECT * FROM wallet_topups WHERE id=$1 FOR UPDATE', [row.id]);
      const current = locked.rows[0];
      if (!current || current.status === 'paid' || current.status === 'needs_review') return 'already_handled';
      if (current.status === 'void') {
        await client.query("UPDATE wallet_topups SET status='needs_review',paid_at=now(),note='Paid after it was replaced or cancelled. Credit it by hand.',updated_at=now() WHERE id=$1", [row.id]);
        return 'needs_review';
      }
      await this.applyTopUp(client, current, order.payment_method_title || order.payment_method || null);
      return 'paid';
    });
  }

  // ---------- Paystack (M-142) ----------

  /** Paystack's return to the callback address: verify the named reference, then send the member back. */
  async paystackReturn(referenceValue: unknown): Promise<string> {
    const row = await this.paystackRow(referenceValue);
    if (!row) return 'unknown';
    if (row.status === 'paid') return 'paid';
    try { return await this.reconcilePaystack(row); } catch { return 'unavailable'; }
  }

  returnUrl(outcome: string) {
    const state = outcome === 'paid' || outcome === 'already_handled' ? 'paid' : outcome === 'needs_review' ? 'review' : outcome === 'unknown' ? 'unknown' : 'pending';
    return `${this.origin()}/wallet/?payment=${state}`;
  }

  /** A signed Paystack webhook passed on by billing. Null when the reference is not a top-up. */
  async paystackReference(reference: string): Promise<string | null> {
    if (!reference.startsWith(WALLET_REFERENCE_PREFIX)) return null;
    const row = await this.paystackRow(reference);
    if (!row) return 'not_matlao';
    return this.reconcilePaystack(row);
  }

  private async paystackRow(referenceValue: unknown): Promise<TopUpRow | null> {
    if (!isPaystackReference(referenceValue) || !referenceValue.startsWith(WALLET_REFERENCE_PREFIX)) return null;
    const id = referenceValue.slice(WALLET_REFERENCE_PREFIX.length).toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) return null;
    const found = await this.db.query<TopUpRow>("SELECT * FROM wallet_topups WHERE id=$1 AND payment_method IS NOT NULL", [id]);
    return found.rows[0] && isPaystackTopUp(found.rows[0]) ? found.rows[0] : null;
  }

  /** Verifies a top-up's transaction with Paystack and credits a matching payment once. */
  private async reconcilePaystack(row: TopUpRow): Promise<string> {
    const paystack = this.paystackVerifier();
    if (!paystack) return 'not_connected';
    const reference = `${WALLET_REFERENCE_PREFIX}${row.id}`;
    let data: PaystackTransaction | null;
    try { data = await paystack.verify(reference); } catch (error) {
      if (error instanceof PaystackUnavailable) return 'unavailable';
      throw error;
    }
    if (!data) return 'not_found';
    if (data.reference !== reference) return this.needsReview(row.id, 'Paystack answered for a different reference.');
    if (data.status === 'reversed' && row.status === 'paid') return this.needsReview(row.id, 'The Paystack payment was reversed after the wallet was credited. Review the balance.');
    if (data.status === 'failed' && row.status === 'awaiting_payment') {
      await this.db.query("UPDATE wallet_topups SET status='void',note='The Paystack payment failed. Nothing was charged.',updated_at=now() WHERE id=$1 AND status='awaiting_payment'", [row.id]);
      return 'failed';
    }
    if (data.status !== 'success') return data.status;
    const domainOk = !data.domain || data.domain === paystack.mode;
    if (!domainOk || data.currency !== row.currency || data.amount !== Number(row.amount_minor)) {
      if (row.status === 'paid' || row.status === 'needs_review') return 'already_handled';
      return this.needsReview(row.id, `Paystack payment ${data.currency} ${(Number(data.amount) / 100).toFixed(2)}${domainOk ? '' : ` (${data.domain} mode)`} does not match the top-up. Refund or settle it in Paystack.`);
    }
    const channel = data.channel === 'mobile_money' ? 'Mobile Money (Paystack)' : data.channel === 'card' ? 'Card (Paystack)' : 'Paystack';
    return this.db.transaction(async (client) => {
      const locked = await client.query<TopUpRow>('SELECT * FROM wallet_topups WHERE id=$1 FOR UPDATE', [row.id]);
      const current = locked.rows[0];
      if (!current || current.status === 'paid' || current.status === 'needs_review') return 'already_handled';
      if (current.status === 'void') {
        await client.query("UPDATE wallet_topups SET status='needs_review',paid_at=now(),note='Paid after it was replaced or cancelled. Credit it by hand.',updated_at=now() WHERE id=$1", [row.id]);
        return 'needs_review';
      }
      await this.applyTopUp(client, current, channel);
      return 'paid';
    });
  }

  // ---------- Medusa (M-150) ----------

  /** Asks Medusa to take the top-up's exact amount and returns Paystack's page for it. */
  private async startMedusa(account: ActingAccount, prepared: { id: string; name: string; stale: { woo_order_id: string | null }[]; email: string | null }, amount: number, currency: string) {
    const medusa = this.medusa()!;
    const close = (note: string) => this.db.query("UPDATE wallet_topups SET status='void',note=$2,updated_at=now() WHERE id=$1 AND status='open'", [prepared.id, note]);
    if (!prepared.email) {
      await close('No email address for the payment receipt.');
      throw new ConflictException('Paying by card or Mobile Money needs an email address for your receipt. Add one to your AccessLobby account, then try again.');
    }
    const woo = this.woo();
    for (const old of prepared.stale) if (old.woo_order_id && woo) await woo.cancelOrder(Number(old.woo_order_id)).catch(() => undefined);
    await this.db.query("UPDATE wallet_topups SET provider='medusa' WHERE id=$1", [prepared.id]);
    const ask = { invoiceId: prepared.id, ...WALLET_PAYMENT, amountMinor: amount, currency, email: prepared.email, name: prepared.name };
    let started: PlanPayment;
    try {
      // Asking twice for one top-up is safe: Medusa answers with the payment it already has.
      started = await medusa.start(ask).catch((error) => { if (error instanceof MedusaPlansUnavailable) return medusa.start(ask); throw error; });
      if (started.status !== 'awaiting_payment' || started.amountMinor !== amount || started.currency !== currency || !isPaystackReference(started.reference)) throw new Error('Medusa answered with another payment.');
      if (!paymentModeFits(started.paymentMode, medusa.mode)) throw new Error(`Medusa's payment is ${started.paymentMode ?? 'of unknown mode'}, but Matlao is in ${medusa.mode} mode.`);
      if (!isPaystackCheckoutUrl(started.paymentUrl)) throw new Error('Medusa sent an unexpected checkout address.');
    } catch (error) {
      // The member never saw a payment page, so nothing can have been charged.
      logEvent({ level: 'error', event: 'medusa_wallet_payment_not_started', topUp: prepared.id, reason: (error as Error).message });
      await close('The payment service could not start the payment.');
      throw new ServiceUnavailableException('The payment service did not answer. Nothing was charged. Please try again shortly.');
    }
    // Kept even when a second tap has replaced this top-up, so its payment can still be recognised.
    await this.db.query('UPDATE wallet_topups SET payment_reference=$2,payment_url=$3,updated_at=now() WHERE id=$1', [prepared.id, started.reference, started.paymentUrl]);
    const moved = await this.db.query("UPDATE wallet_topups SET status='awaiting_payment',updated_at=now() WHERE id=$1 AND status='open' RETURNING id", [prepared.id]);
    if (!moved.rows[0]) throw new ConflictException('A newer top-up replaced this one.');
    const fresh = await this.db.query<TopUpRow>('SELECT * FROM wallet_topups WHERE id=$1 AND account_id=$2', [prepared.id, account.accountId]);
    return this.topUpView(fresh.rows[0]);
  }

  /** Before a waiting top-up is cancelled or replaced, asks whether it was just paid, so nobody pays twice. */
  private async settleMedusaFirst(accountId: string, id: string | null = null) {
    const row = (await this.db.query<TopUpRow>("SELECT * FROM wallet_topups WHERE account_id=$1 AND ($2::uuid IS NULL OR id=$2::uuid) AND provider='medusa' AND status='awaiting_payment'", [accountId, id])).rows[0];
    if (!row) return;
    const outcome = await this.reconcileMedusa(row);
    const now = (await this.db.query<TopUpRow>('SELECT * FROM wallet_topups WHERE id=$1', [row.id])).rows[0];
    if (isConfirming(now)) throw new ConflictException(CONFIRMING);
    if (now.status === 'paid') throw new ConflictException('Your earlier top-up has arrived and is in your wallet. Refresh this page before adding more.');
    if (now.status === 'needs_review') throw new ConflictException('Your earlier top-up is being checked by Matlao staff. Please do not pay for it again.');
    // Not knowing is not the same as unpaid.
    if (outcome === 'unavailable' || outcome === 'not_connected') throw new ServiceUnavailableException('We cannot check your earlier top-up right now, so nothing was changed. If you have paid, please do not pay again. Try again in a few minutes.');
  }

  /** Reads a top-up back from Medusa and credits it once, only when the exact amount was paid. */
  private async reconcileMedusa(row: TopUpRow): Promise<string> {
    const outcome = await this.readMedusa(row);
    if (outcome === 'unavailable' || outcome === 'not_connected' || outcome === 'confirming') {
      // A closed one counts only when Paystack has its money: an outage says nothing about it.
      await this.db.query("UPDATE wallet_topups SET provider_unsettled_since=now() WHERE id=$1 AND (status='awaiting_payment' OR (status='void' AND $2)) AND provider_unsettled_since IS NULL", [row.id, outcome === 'confirming']);
    } else {
      await this.db.query("UPDATE wallet_topups SET provider_unsettled_since=NULL WHERE id=$1 AND status='awaiting_payment' AND payment_url IS NOT NULL AND provider_unsettled_since IS NOT NULL", [row.id]);
    }
    return outcome;
  }

  private async readMedusa(row: TopUpRow): Promise<string> {
    const medusa = this.medusa();
    if (!medusa) return 'not_connected';
    let payment: PlanPayment | null;
    try { payment = await medusa.check(row.id); } catch (error) {
      if (error instanceof MedusaPlansUnavailable) return 'unavailable';
      throw error;
    }
    if (!payment) return 'not_found';
    if (payment.order) await this.db.query('UPDATE wallet_topups SET medusa_order_id=$2,medusa_display_id=$3 WHERE id=$1 AND medusa_order_id IS DISTINCT FROM $2', [row.id, payment.order.id, payment.order.displayId]);
    const { status, refundedMinor, currency, capturedMinor, amountMinor: asked, paymentMode } = payment;
    return this.db.transaction(async (client) => {
      const current = (await client.query<TopUpRow>('SELECT * FROM wallet_topups WHERE id=$1 FOR UPDATE', [row.id])).rows[0];
      if (!current || current.status === 'needs_review') return 'already_handled';
      const credited = current.status === 'paid';
      const review = async (note: string) => {
        await client.query("UPDATE wallet_topups SET status='needs_review',paid_at=coalesce(paid_at,now()),note=$2,updated_at=now() WHERE id=$1", [row.id, note]);
        return 'needs_review';
      };
      switch (status) {
        case 'awaiting_payment': return status;
        case 'confirming':
          // Paystack has the money: take the payment link away so nobody pays again.
          await client.query("UPDATE wallet_topups SET payment_url=NULL WHERE id=$1 AND status='awaiting_payment'", [row.id]);
          return status;
        case 'refused': return review('Paystack charged another amount or currency than the top-up. Medusa made no order. Refund it in Paystack.');
        // Medusa says cancelled only when nothing was refunded, so the member's money may still be with Paystack.
        case 'cancelled': return review(credited ? 'The Medusa order was cancelled after the wallet was credited. Review the balance.'
          : 'The Medusa order was cancelled without a refund. Nothing was added to the wallet. Check in Paystack whether the money must go back.');
        case 'refunded': case 'partially_refunded': {
          const what = `Refunded in Medusa (${currency} ${formatMinor(refundedMinor)})`;
          if (credited) return review(`${what} after the wallet was credited. Review the balance.`);
          if (status === 'partially_refunded') return review(`${what} before the wallet was credited. Credit the rest by hand.`);
          // Never credited and the money is back: nothing is left to do.
          await client.query("UPDATE wallet_topups SET status='void',note=$2,updated_at=now() WHERE id=$1 AND status<>'void'", [row.id, `${what}. Nothing was added to the wallet.`]);
          return status;
        }
        case 'paid':
          // A credit already given is questioned only when it was clearly test money on a live server.
          if (credited) return medusa.mode === 'live' && paymentMode === 'test' ? review('This was a test payment, but the wallet was credited. Review the balance.') : 'already_handled';
          if (!paymentModeFits(paymentMode, medusa.mode)) {
            return review(paymentMode === 'test' ? 'This was a test payment, so no real money arrived. Nothing was added to the wallet.'
              : paymentMode === 'live' ? 'This was real money, but Matlao is in test mode. Refund it in Medusa.'
                : 'Medusa cannot say whether this was real money. Check it in Paystack before crediting or refunding it.');
          }
          if (asked !== Number(current.amount_minor) || capturedMinor !== Number(current.amount_minor) || currency !== current.currency) {
            return review(`Medusa took ${currency} ${formatMinor(capturedMinor)}, which does not match the top-up. Refund or settle it in Medusa.`);
          }
          if (current.status === 'void') return review('Paid after it was replaced or cancelled. Credit it by hand.');
          await this.applyTopUp(client, current, 'Paystack (Medusa)');
          return 'paid';
      }
    });
  }

  /** Medusa's signed message named this id. Null when it is not a top-up. */
  private async medusaMessage(id: string): Promise<string | null> {
    const row = (await this.db.query<TopUpRow>("SELECT * FROM wallet_topups WHERE id=$1 AND provider='medusa'", [id])).rows[0];
    return row ? this.reconcileMedusa(row) : null;
  }

  /** Paystack sent the member back after a Medusa top-up. Null when the reference is not a top-up's. */
  private async medusaReturned(reference: string): Promise<string | null> {
    const row = (await this.db.query<TopUpRow>("SELECT * FROM wallet_topups WHERE payment_reference=$1 AND provider='medusa'", [reference])).rows[0];
    if (!row) return null;
    if (row.status === 'awaiting_payment' || row.status === 'void') await this.reconcileMedusa(row).catch(() => 'unavailable');
    // The member is told what the top-up says now, not what this one check did.
    return this.returnUrl((await this.db.query<{ status: string }>('SELECT status FROM wallet_topups WHERE id=$1', [row.id])).rows[0].status);
  }

  /** Worker: reads back waiting top-ups, hands ones without a final answer for a day to staff, and rechecks closed and paid ones. */
  private async tickMedusa(limit: number) {
    const waiting = await this.db.query<TopUpRow>("SELECT * FROM wallet_topups WHERE provider='medusa' AND status='awaiting_payment' AND updated_at < now() - interval '2 minutes' ORDER BY updated_at LIMIT $1", [limit]);
    let reconciled = 0;
    let failures = 0;
    for (const row of waiting.rows) {
      if (failures >= MEDUSA_GIVE_UP) break;
      const outcome = await this.reconcileMedusa(row).catch(() => 'error');
      failures = outcome === 'unavailable' ? failures + 1 : 0;
      if (outcome === 'paid') { reconciled++; continue; }
      const flagged = await this.db.query(
        `UPDATE wallet_topups SET status='needs_review',updated_at=now(),
           note=CASE WHEN payment_url IS NULL THEN 'Paystack has the money, but Medusa has not finished the order for a day. Check it in Medusa and Paystack.'
             ELSE 'Medusa has not been able to say for a day whether this was paid. Check it in Paystack.' END
         WHERE id=$1 AND status='awaiting_payment' AND provider_unsettled_since < now() - interval '24 hours' RETURNING id`, [row.id]);
      if (flagged.rows[0]) continue;
      if ((outcome === 'awaiting_payment' || outcome === 'not_found') && this.now() - new Date(row.created_at).getTime() > PAYSTACK_ABANDON_MS) {
        // The page cannot be cancelled. If it is paid later, the recheck below finds it.
        await this.db.query("UPDATE wallet_topups SET status='void',note='Not paid within a day. Nothing was charged.',updated_at=now() WHERE id=$1 AND status='awaiting_payment' AND payment_url IS NOT NULL", [row.id]);
      } else await this.db.query('UPDATE wallet_topups SET updated_at=now() WHERE id=$1', [row.id]);
    }
    if (!this.medusa() || failures >= MEDUSA_GIVE_UP) return reconciled;
    // A lost message must not lose money: for 30 days, look for a late payment or a refund.
    const due = await this.db.query<TopUpRow>(
      `SELECT * FROM wallet_topups WHERE provider='medusa' AND status IN ('paid','void') AND payment_reference IS NOT NULL AND created_at > now() - interval '30 days'
         AND updated_at < now() - interval '10 minutes' AND (provider_checked_at IS NULL OR provider_checked_at < now() - interval '6 hours')
       ORDER BY provider_checked_at NULLS FIRST LIMIT $1`, [limit]);
    for (const row of due.rows) {
      const outcome = await this.reconcileMedusa(row).catch(() => 'error');
      failures = outcome === 'unavailable' ? failures + 1 : 0;
      await this.db.query('UPDATE wallet_topups SET provider_checked_at=now() WHERE id=$1', [row.id]);
      if (outcome === 'confirming') {
        await this.db.query(`UPDATE wallet_topups SET status='needs_review',paid_at=coalesce(paid_at,now()),updated_at=now(),
            note='Paid after it was closed, but Medusa has not finished the order for a day. Check it in Medusa and Paystack.'
          WHERE id=$1 AND status='void' AND provider_unsettled_since < now() - interval '24 hours'`, [row.id]);
      }
      if (failures >= MEDUSA_GIVE_UP) break;
    }
    return reconciled;
  }

  private async needsReview(id: string, note: string) {
    await this.db.query("UPDATE wallet_topups SET status='needs_review',note=$2,updated_at=now() WHERE id=$1 AND status<>'needs_review'", [id, note]);
    return 'needs_review';
  }

  /** Worker: reads back top-ups still waiting on Paystack, Medusa or WooCommerce. */
  async tick(limit = 20) {
    const others = await this.tickPaystack(limit) + await this.tickMedusa(limit);
    if (!this.woo()) return { reconciled: others };
    const waiting = await this.db.query<{ woo_order_id: string }>("SELECT woo_order_id FROM wallet_topups WHERE status='awaiting_payment' AND woo_order_id IS NOT NULL AND updated_at < now() - interval '2 minutes' ORDER BY updated_at LIMIT $1", [limit]);
    let reconciled = 0;
    for (const row of waiting.rows) {
      const outcome = await this.reconcileWooOrder(Number(row.woo_order_id)).catch(() => 'error');
      if (outcome === 'paid') reconciled++;
      else await this.db.query('UPDATE wallet_topups SET updated_at=now() WHERE woo_order_id=$1', [Number(row.woo_order_id)]);
    }
    return { reconciled: reconciled + others };
  }

  /** Worker: verifies Paystack top-ups still waiting, and closes ones nobody paid after a day. */
  private async tickPaystack(limit: number) {
    if (!this.paystackVerifier()) return 0;
    const waiting = await this.db.query<TopUpRow>("SELECT * FROM wallet_topups WHERE status='awaiting_payment' AND payment_method='paystack' AND woo_order_id IS NULL AND updated_at < now() - interval '2 minutes' ORDER BY updated_at LIMIT $1", [limit]);
    let reconciled = 0;
    for (const row of waiting.rows) {
      const outcome = await this.reconcilePaystack(row).catch(() => 'error');
      if (outcome === 'paid') { reconciled++; continue; }
      if (outcome !== 'unavailable' && outcome !== 'error' && this.now() - new Date(row.created_at).getTime() > PAYSTACK_ABANDON_MS) {
        await this.db.query("UPDATE wallet_topups SET status='void',note='Not paid within a day. Nothing was charged.',updated_at=now() WHERE id=$1 AND status='awaiting_payment'", [row.id]);
      } else await this.db.query('UPDATE wallet_topups SET updated_at=now() WHERE id=$1', [row.id]);
    }
    return reconciled;
  }

  // ---------- Staff ----------

  private async requireAdmin(account: ActingAccount) {
    const role = await this.db.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
  }

  async adminView(account: ActingAccount) {
    await requireDuty(this.db, account.identityId, 'wallet.view');
    const { settings, updated } = await loadWalletSettings(this.db);
    const totals = await this.db.query<{ currency: string; simulated: boolean; balance: string; topped_up: string; spent: string; credited: string; accounts: string }>(
      `SELECT currency, simulated,
         coalesce(sum(amount_minor),0)::text AS balance,
         coalesce(sum(amount_minor) FILTER (WHERE kind='top_up'),0)::text AS topped_up,
         coalesce(-sum(amount_minor) FILTER (WHERE kind IN ('plan','promotion','store_fee','store_fee_refund','extra_seats')),0)::text AS spent,
         coalesce(sum(amount_minor) FILTER (WHERE kind IN ('campaign_credit','adjustment','forfeit')),0)::text AS credited,
         count(DISTINCT account_id)::text AS accounts
       FROM wallet_entries GROUP BY currency, simulated ORDER BY simulated, currency`);
    const recent = await this.db.query<EntryRow & { account_id: string; display_name: string }>(
      'SELECT e.*,a.display_name FROM wallet_entries e JOIN accounts a ON a.id=e.account_id ORDER BY e.created_at DESC LIMIT 100');
    const review = await this.db.query<TopUpRow & { display_name: string }>(
      "SELECT t.*,a.display_name FROM wallet_topups t JOIN accounts a ON a.id=t.account_id WHERE t.status IN ('needs_review','awaiting_payment') ORDER BY t.status='needs_review' DESC, t.updated_at DESC LIMIT 50");
    return {
      settings, updated,
      topUp: { reason: this.topUpClosed(settings), simulated: this.simulated(), mode: this.mode() },
      totals: totals.rows.map((row) => ({ currency: row.currency, simulated: row.simulated, accounts: Number(row.accounts), balanceMinor: Number(row.balance), toppedUpMinor: Number(row.topped_up), spentMinor: Number(row.spent), otherMinor: Number(row.credited) })),
      recent: recent.rows.map((row) => ({ id: row.id, account: { id: row.account_id, displayName: row.display_name }, kind: row.kind, label: ENTRY_LABEL[row.kind] ?? row.kind, amountMinor: Number(row.amount_minor), currency: row.currency, simulated: row.simulated, note: row.note, createdAt: iso(row.created_at) })),
      review: review.rows.map((row) => ({ ...this.topUpView(row), account: { id: row.account_id, displayName: row.display_name }, wooOrderId: row.woo_order_id === null ? null : Number(row.woo_order_id), medusaOrder: row.medusa_display_id == null ? null : Number(row.medusa_display_id) })),
    };
  }

  async updateSettings(account: ActingAccount, value: unknown) {
    await this.requireAdmin(account);
    const settings = parseWalletSettings(value);
    await this.db.transaction(async (client) => {
      await client.query("INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('wallet',$1::jsonb,$2,now()) ON CONFLICT (key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()",
        [JSON.stringify(settings), account.identityId]);
      await audit(client, account.identityId, account.accountId, 'wallet.settings_updated', null, settings);
    });
    return this.adminView(account);
  }

  /**
   * An admin correction: adds or removes money from one member's wallet with a reason, for
   * example a top-up paid after it was replaced. It never sends money out of Matlao.
   */
  async adjust(account: ActingAccount, value: unknown) {
    await this.requireAdmin(account);
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const accountId = uuid(body.accountId, 'Account');
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (reason.length < 5 || reason.length > 300) throw new BadRequestException('Give a reason of 5–300 characters.');
    await refuseOwnCase(this.db, account.identityId, accountId);
    const raw = typeof body.amount === 'string' ? body.amount.trim() : typeof body.amount === 'number' ? String(body.amount) : '';
    const negative = raw.startsWith('-');
    const minor = amountMinor(negative ? raw.slice(1) : raw);
    if (!minor) throw new BadRequestException('Give an amount such as 20 or -5.50.');
    const { settings } = await loadWalletSettings(this.db);
    const reference = randomUUID();
    await this.db.transaction(async (client) => {
      const target = await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [accountId]);
      if (!target.rows[0]) throw new NotFoundException('Account not found.');
      const { balanceMinor } = await walletBalance(client, accountId);
      if (negative && minor > balanceMinor) throw new ConflictException(`That wallet holds ${settings.currency} ${formatMinor(balanceMinor)}.`);
      if (!negative && balanceMinor + minor > settings.maximumBalanceMinor) throw new ConflictException('That would take the wallet over its maximum balance.');
      await client.query(`INSERT INTO wallet_entries(id,account_id,kind,amount_minor,currency,reference_type,reference_id,simulated,note,created_by) VALUES($1,$2,'adjustment',$3,$4,'staff_adjustment',$5,$6,$7,$8)`,
        [randomUUID(), accountId, negative ? -minor : minor, settings.currency, reference, this.mode() === 'simulate', reason, account.identityId]);
      await audit(client, account.identityId, accountId, 'wallet.adjusted', reference, { amountMinor: negative ? -minor : minor, reason });
      await notify(client, accountId, `wallet:adjust:${reference}`, 'Wallet updated by Matlao', `${negative ? 'Removed' : 'Added'} ${settings.currency} ${formatMinor(minor)}. Reason: ${reason}`);
    });
    return this.adminView(account);
  }
}

/** A top-up paid through Paystack: started there (marked before payment) and not a WooCommerce order. */
function isPaystackTopUp(row: TopUpRow) { return row.provider !== 'medusa' && row.payment_method !== null && /paystack/i.test(row.payment_method) && row.woo_order_id === null && !row.simulated; }

async function audit(client: Pick<SqlClient, 'query'>, actor: string | null, accountId: string, action: string, resourceId: string | null, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), actor, accountId, action, resourceId, JSON.stringify(metadata)]);
}
async function notify(client: Pick<SqlClient, 'query'>, accountId: string, key: string, title: string, body: string) {
  await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'billing',$4,$5) ON CONFLICT (event_key) DO NOTHING",
    [randomUUID(), accountId, key, title, body]);
}
