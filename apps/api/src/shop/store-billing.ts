import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import type { SqlClient } from '../database.js';
import { walletBalance, walletCredit, walletDebit } from '../wallet/wallet-ledger.js';

// M-117 addendum (owner, 14 Dec 2026 20:51 and 21:00 UTC): what a connected store pays Matlao.
// - A monthly connection fee, prepaid from the store owner's Matlao wallet. An unpaid month
//   means the store is not listed.
// - "Sell here" stores: commission on each paid sale.
// - "Send out" stores choose pay per click, sales tracking, or both, each with its own rate.
// Every rate is a percentage (basis points, 100 = 1%) or a fixed amount (minor units).
// Charges come out of the owner's wallet; what it cannot cover is owed, and a store that owes
// anything is not listed until it is settled (prepaid rule, owner 14 Dec 00:15).

export type RateKind = 'percent' | 'fixed';
export type Rate = { kind: RateKind; value: number };
export type OutModel = 'none' | 'click' | 'tracked' | 'both';
export type ChargeKind = 'monthly' | 'click' | 'tracked_sale' | 'tracked_refund' | 'sale_commission' | 'sale_refund';
type Query = Pick<SqlClient, 'query'>;
type Db = Query & { transaction<T>(fn: (client: SqlClient) => Promise<T>): Promise<T> };
type Acting = { identityId: string; accountId: string };

export type TermsRow = {
  store_key: string; owner_account_id: string | null; currency: string; monthly_fee_minor: string | number; paid_until: Date | string | null;
  sale_rate_kind: RateKind; sale_rate_value: string | number; out_model: OutModel;
  click_rate_kind: RateKind; click_rate_value: string | number; tracked_rate_kind: RateKind; tracked_rate_value: string | number;
  tracking_token_hash: string | null; renewal_notified_until: Date | string | null; updated_at: Date | string;
};

export type Terms = {
  storeKey: string; ownerAccountId: string | null; currency: string; monthlyFeeMinor: number; paidUntil: string | null;
  saleRate: Rate; outModel: OutModel; clickRate: Rate; trackedRate: Rate; hasTrackingToken: boolean;
};

export const ATTRIBUTION_DAYS = 30;
const CLICK_DEDUPE_MINUTES = 30;
const STORE_KEY = /^[a-z0-9]{1,16}$/;

/** A rate applied to a base amount, rounded to the nearest minor unit. */
export function rateAmount(rate: Rate, baseMinor: number): number {
  if (rate.value <= 0) return 0;
  return rate.kind === 'fixed' ? rate.value : Math.round(Math.max(0, baseMinor) * rate.value / 10000);
}

export function termsFrom(row: TermsRow): Terms {
  return {
    storeKey: row.store_key, ownerAccountId: row.owner_account_id, currency: row.currency, monthlyFeeMinor: Number(row.monthly_fee_minor),
    paidUntil: row.paid_until ? new Date(row.paid_until).toISOString() : null,
    saleRate: { kind: row.sale_rate_kind, value: Number(row.sale_rate_value) }, outModel: row.out_model,
    clickRate: { kind: row.click_rate_kind, value: Number(row.click_rate_value) },
    trackedRate: { kind: row.tracked_rate_kind, value: Number(row.tracked_rate_value) },
    hasTrackingToken: Boolean(row.tracking_token_hash),
  };
}

function parseRate(value: unknown, name: string): Rate {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException(`Give the ${name} as a percentage or a fixed amount.`);
  const body = value as Record<string, unknown>;
  if (body.kind !== 'percent' && body.kind !== 'fixed') throw new BadRequestException(`Choose whether the ${name} is a percentage or a fixed amount.`);
  const raw = body.value;
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw < 0) throw new BadRequestException(`The ${name} must be zero or more.`);
  if (body.kind === 'percent' && raw > 10000) throw new BadRequestException(`The ${name} cannot be more than 100%.`);
  if (body.kind === 'fixed' && raw > 100_000_000) throw new BadRequestException(`The ${name} is too large.`);
  return { kind: body.kind, value: raw };
}

export type TermsInput = { ownerAccountId: string | null; monthlyFeeMinor: number; saleRate: Rate; outModel: OutModel; clickRate: Rate; trackedRate: Rate };

/** The admin form: owner, monthly fee, sell-here rate, send-out model and its two rates. */
export function parseTerms(value: unknown): TermsInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Store terms must be an object.');
  const body = value as Record<string, unknown>;
  const owner = body.ownerAccountId;
  if (owner !== null && owner !== undefined && (typeof owner !== 'string' || !/^[0-9a-f-]{36}$/i.test(owner))) throw new BadRequestException('Choose the account that owns this store.');
  const fee = body.monthlyFeeMinor;
  if (typeof fee !== 'number' || !Number.isSafeInteger(fee) || fee < 0 || fee > 100_000_000) throw new BadRequestException('The monthly fee must be zero or more.');
  const outModel = body.outModel;
  if (outModel !== 'none' && outModel !== 'click' && outModel !== 'tracked' && outModel !== 'both') throw new BadRequestException('Choose how a send-out store pays: none, per click, tracked sales or both.');
  return {
    ownerAccountId: typeof owner === 'string' ? owner.toLowerCase() : null, monthlyFeeMinor: fee,
    saleRate: parseRate(body.saleRate, 'sale commission'), outModel,
    clickRate: parseRate(body.clickRate, 'click fee'), trackedRate: parseRate(body.trackedRate, 'tracked sale commission'),
  };
}

function hashToken(token: string) { return createHash('sha256').update(token).digest('hex'); }

/** Whether a store may be listed, and why not. Free stores (no terms) are always listed. */
export type Standing = { listed: boolean; reason: string | null; owedMinor: number; balanceMinor: number };

export class StoreBilling {
  private cache: { at: number; standing: Map<string, Standing> } | null = null;
  constructor(private readonly db: Db, private readonly now: () => number = Date.now) {}

  forget() { this.cache = null; }

  async termsRow(client: Query, key: string): Promise<TermsRow | null> {
    const found = await client.query<TermsRow>('SELECT * FROM shop_store_terms WHERE store_key=$1', [key]);
    return found.rows[0] ?? null;
  }

  /** Standing of every store with terms, cached for 30 seconds (the catalogue asks often). */
  async standings(): Promise<Map<string, Standing>> {
    if (this.cache && this.now() - this.cache.at < 30_000) return this.cache.standing;
    const rows = await this.db.query<TermsRow & { owed: string }>(
      `SELECT t.*, coalesce((SELECT sum(amount_minor) FROM shop_store_charges c WHERE c.store_key=t.store_key AND c.status='owed'),0)::text AS owed FROM shop_store_terms t`).catch(() => ({ rows: [] as (TermsRow & { owed: string })[] }));
    const standing = new Map<string, Standing>();
    for (const row of rows.rows) standing.set(row.store_key, await this.standingOf(row, Number(row.owed)));
    this.cache = { at: this.now(), standing };
    return standing;
  }

  async standing(key: string): Promise<Standing> {
    return (await this.standings()).get(key) ?? { listed: true, reason: null, owedMinor: 0, balanceMinor: 0 };
  }

  private async standingOf(row: TermsRow, owedMinor: number): Promise<Standing> {
    const terms = termsFrom(row);
    const charges = terms.monthlyFeeMinor > 0 || terms.saleRate.value > 0 || (terms.outModel !== 'none' && (terms.clickRate.value > 0 || terms.trackedRate.value > 0));
    const balanceMinor = terms.ownerAccountId ? (await walletBalance(this.db, terms.ownerAccountId)).balanceMinor : 0;
    const no = (reason: string): Standing => ({ listed: false, reason, owedMinor, balanceMinor });
    if (!charges) return { listed: true, reason: null, owedMinor, balanceMinor };
    if (!terms.ownerAccountId) return no('No owner account is set for this store, so its fees cannot be paid.');
    if (owedMinor > 0) return no('The store owes Matlao fees its wallet could not cover.');
    if (terms.monthlyFeeMinor > 0 && !(terms.paidUntil && Date.parse(terms.paidUntil) > this.now())) return no('This month’s connection fee is not paid.');
    if ((terms.outModel === 'click' || terms.outModel === 'both') && terms.clickRate.value > 0) {
      const least = terms.clickRate.kind === 'fixed' ? terms.clickRate.value : 1;
      if (balanceMinor < least) return no('The owner’s wallet cannot pay for the next click.');
    }
    return { listed: true, reason: null, owedMinor, balanceMinor };
  }

  /**
   * Records one charge and takes it from the owner's wallet when it can. Idempotent per store,
   * kind and reference. Returns the stored status, or null when nothing was due.
   */
  private async charge(client: Query, row: TermsRow, kind: ChargeKind, reference: string, baseMinor: number | null, amountMinor: number, note: string): Promise<'paid' | 'owed' | null> {
    if (amountMinor <= 0) return null;
    const id = randomUUID();
    const owner = row.owner_account_id;
    // The wallet's own lock first: the row below refers to the account, and taking the lock after it can deadlock.
    if (owner) await client.query('SELECT 1 FROM accounts WHERE id=$1 FOR UPDATE', [owner]);
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO shop_store_charges(id,store_key,kind,reference,base_minor,amount_minor,currency,status,account_id,note)
       VALUES($1,$2,$3,$4,$5,$6,$7,'owed',$8,$9) ON CONFLICT (store_key,kind,reference) DO NOTHING RETURNING id`,
      [id, row.store_key, kind, reference, baseMinor, amountMinor, row.currency, owner, note]);
    if (!inserted.rows.length) {
      const existing = await client.query<{ status: string }>('SELECT status FROM shop_store_charges WHERE store_key=$1 AND kind=$2 AND reference=$3', [row.store_key, kind, reference]);
      return existing.rows[0]?.status === 'paid' ? 'paid' : 'owed';
    }
    if (owner && await this.payFromWallet(client, owner, id, amountMinor, row.currency, `${row.store_key}: ${note}`)) return 'paid';
    return 'owed';
  }

  /** Takes a recorded charge from the wallet; false when the balance is short. */
  private async payFromWallet(client: Query, owner: string, chargeId: string, amountMinor: number, currency: string, note: string): Promise<boolean> {
    const { balanceMinor } = await walletBalance(client, owner);
    if (balanceMinor < amountMinor) return false;
    try {
      const { simulated } = await walletDebit(client, { accountId: owner, kind: 'store_fee', amountMinor, currency, referenceType: 'shop_store_charge', referenceId: chargeId, note });
      await client.query("UPDATE shop_store_charges SET status='paid',simulated=$2,settled_at=now() WHERE id=$1", [chargeId, simulated]);
      return true;
    } catch (error) {
      if (error instanceof ConflictException) return false;
      throw error;
    }
  }

  /** Pays what a store owes, oldest first, while the wallet covers it. */
  async settle(key: string): Promise<{ paid: number; owedMinor: number }> {
    const result = await this.db.transaction(async (client) => {
      const row = await this.termsRow(client, key);
      if (!row?.owner_account_id) return { paid: 0 };
      const owed = await client.query<{ id: string; amount_minor: string; currency: string; kind: string; reference: string }>(
        "SELECT id,amount_minor::text,currency,kind,reference FROM shop_store_charges WHERE store_key=$1 AND status='owed' ORDER BY created_at FOR UPDATE", [key]);
      let paid = 0;
      for (const charge of owed.rows) {
        if (!await this.payFromWallet(client, row.owner_account_id, charge.id, Number(charge.amount_minor), charge.currency, `${key}: ${charge.kind} ${charge.reference}`)) break;
        paid++;
      }
      return { paid };
    });
    this.forget();
    return { ...result, owedMinor: (await this.standing(key)).owedMinor };
  }

  /**
   * Worker and admin: prepays the next month for every store whose paid month has ended, from
   * its owner's wallet. A short wallet leaves the store unlisted and tells the owner once.
   */
  async renewDue(onlyKey?: string): Promise<number> {
    const due = await this.db.query<{ store_key: string }>(
      `SELECT store_key FROM shop_store_terms WHERE monthly_fee_minor > 0 AND owner_account_id IS NOT NULL
         AND (paid_until IS NULL OR paid_until <= $1) ${onlyKey ? 'AND store_key=$2' : ''} LIMIT 200`,
      onlyKey ? [new Date(this.now()), onlyKey] : [new Date(this.now())]).catch(() => ({ rows: [] as { store_key: string }[] }));
    let renewed = 0;
    for (const { store_key } of due.rows) {
      const outcome = await this.db.transaction(async (client) => {
        const found = await client.query<TermsRow>('SELECT * FROM shop_store_terms WHERE store_key=$1 FOR UPDATE', [store_key]);
        const row = found.rows[0];
        if (!row || !row.owner_account_id || Number(row.monthly_fee_minor) <= 0) return false;
        const now = new Date(this.now());
        if (row.paid_until && new Date(row.paid_until) > now) return false;
        const start = row.paid_until && new Date(row.paid_until) > new Date(this.now() - 3 * 86400_000) ? new Date(row.paid_until) : now;
        const reference = `period:${start.toISOString().slice(0, 10)}`;
        const fee = Number(row.monthly_fee_minor);
        const id = randomUUID();
        const { balanceMinor } = await walletBalance(client, row.owner_account_id);
        if (balanceMinor < fee) {
          if (!row.renewal_notified_until || new Date(row.renewal_notified_until).getTime() !== start.getTime()) {
            await client.query('UPDATE shop_store_terms SET renewal_notified_until=$2 WHERE store_key=$1', [store_key, start]);
            await notify(client, row.owner_account_id, `shop-store:fee:${store_key}:${reference}`, 'Store fee due',
              `Top up your Matlao wallet with ${row.currency} ${(fee / 100).toFixed(2)} to keep your store listed on Matlao this month.`);
          }
          return false;
        }
        await client.query(`INSERT INTO shop_store_charges(id,store_key,kind,reference,base_minor,amount_minor,currency,status,account_id,note)
          VALUES($1,$2,'monthly',$3,NULL,$4,$5,'owed',$6,'Monthly connection fee') ON CONFLICT (store_key,kind,reference) DO NOTHING`, [id, store_key, reference, fee, row.currency, row.owner_account_id]);
        const charge = await client.query<{ id: string; status: string }>("SELECT id,status FROM shop_store_charges WHERE store_key=$1 AND kind='monthly' AND reference=$2", [store_key, reference]);
        if (charge.rows[0]?.status !== 'paid' && !await this.payFromWallet(client, row.owner_account_id, charge.rows[0].id, fee, row.currency, `${store_key}: monthly connection fee`)) return false;
        const until = new Date(start); until.setUTCMonth(until.getUTCMonth() + 1);
        await client.query('UPDATE shop_store_terms SET paid_until=$2 WHERE store_key=$1', [store_key, until]);
        return true;
      });
      if (outcome) renewed++;
    }
    if (due.rows.length) this.forget();
    return renewed;
  }

  /**
   * GET /api/out/store/:id: records the click and charges it when the store pays per click.
   * The same visitor and product within 30 minutes is one click, charged once. chargeable is asked
   * just before a charge: past what one connection can cost a store, the click is kept free. Returns the
   * click id to pass on when the store tracks sales.
   */
  async click(input: { storeKey: string; productId: string; priceMinor: number | null; accountId: string | null; visitorHash: string | null; chargeable?: () => boolean }): Promise<{ clickId: string; tracked: boolean }> {
    const result = await this.db.transaction(async (client) => {
      // One click of a store at a time, so two at once cannot both be the first.
      await client.query('SELECT 1 FROM shop_store_terms WHERE store_key=$1 FOR UPDATE', [input.storeKey]);
      const row = await this.termsRow(client, input.storeKey);
      const tracked = row ? row.out_model === 'tracked' || row.out_model === 'both' : false;
      if (input.visitorHash) {
        const recent = await client.query<{ id: string }>(
          `SELECT id FROM shop_store_clicks WHERE store_key=$1 AND product_id=$2 AND visitor_hash=$3 AND created_at > $4 ORDER BY created_at DESC LIMIT 1`,
          [input.storeKey, input.productId, input.visitorHash, new Date(this.now() - CLICK_DEDUPE_MINUTES * 60_000)]);
        if (recent.rows[0]) return { clickId: recent.rows[0].id, tracked, charged: false };
      }
      const clickId = randomUUID();
      await client.query('INSERT INTO shop_store_clicks(id,store_key,product_id,account_id,visitor_hash,price_minor,created_at) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [clickId, input.storeKey, input.productId, input.accountId, input.visitorHash, input.priceMinor, new Date(this.now())]);
      let charged = false;
      if (row && (row.out_model === 'click' || row.out_model === 'both') && (input.chargeable?.() ?? true)) {
        const terms = termsFrom(row);
        const amount = rateAmount(terms.clickRate, input.priceMinor ?? 0);
        const status = await this.charge(client, row, 'click', clickId, input.priceMinor, amount, `Buyer sent to the store (${input.productId})`);
        if (status) { charged = true; await client.query('UPDATE shop_store_clicks SET charged=true WHERE id=$1', [clickId]); }
      }
      return { clickId, tracked, charged };
    });
    if (result.charged) this.forget();
    return { clickId: result.clickId, tracked: result.tracked };
  }

  /** M-117: commission on a paid sale through a "sell here" store. */
  async saleCommission(storeKey: string, orderId: string, goodsMinor: number): Promise<'paid' | 'owed' | null> {
    const status = await this.db.transaction(async (client) => {
      const row = await this.termsRow(client, storeKey);
      if (!row) return null;
      return this.charge(client, row, 'sale_commission', `order:${orderId}`, goodsMinor, rateAmount(termsFrom(row).saleRate, goodsMinor), `Commission on Matlao order ${orderId.slice(0, 8).toUpperCase()}`);
    });
    if (status) this.forget();
    return status;
  }

  /**
   * M-143: gives back the commission on a refunded order, in proportion to the goods refunded so
   * far (all of it once the goods are fully refunded). Safe to repeat: only what an earlier call
   * has not yet returned is returned now. A paid commission goes back to the owner's wallet; one
   * still owed is reduced. Returns the amount given back by this call.
   */
  async returnSaleCommission(storeKey: string, orderId: string, goodsMinor: number, refundedMinor: number): Promise<number> {
    if (goodsMinor <= 0 || refundedMinor <= 0) return 0;
    const returned = await this.db.transaction(async (client) => {
      const reference = `order:${orderId}`;
      const found = await client.query<{ id: string; status: string; amount_minor: string; currency: string; account_id: string | null; simulated: boolean }>(
        "SELECT id,status,amount_minor::text,currency,account_id,simulated FROM shop_store_charges WHERE store_key=$1 AND kind='sale_commission' AND reference=$2 FOR UPDATE", [storeKey, reference]);
      const charge = found.rows[0];
      if (!charge) return 0;
      const back = await client.query<{ credited: string; waived: string }>(
        `SELECT coalesce(-sum(amount_minor) FILTER (WHERE status='credited'),0)::text AS credited, coalesce(-sum(amount_minor) FILTER (WHERE status='waived'),0)::text AS waived
           FROM shop_store_charges WHERE store_key=$1 AND kind='sale_refund' AND reference LIKE $2`, [storeKey, `${reference}:%`]);
      const credited = Number(back.rows[0].credited); const waived = Number(back.rows[0].waived);
      // Reducing an owed commission lowers the charge itself, so add that back to find the original.
      const original = Number(charge.amount_minor) + waived;
      const due = Math.round(original * Math.min(1, refundedMinor / goodsMinor)) - credited - waived;
      if (due <= 0) return 0;
      const wasPaid = charge.status === 'paid';
      if (wasPaid && !charge.account_id) return 0;
      const note = `Commission returned: Matlao order ${orderId.slice(0, 8).toUpperCase()} refunded`;
      const id = randomUUID();
      await client.query(`INSERT INTO shop_store_charges(id,store_key,kind,reference,base_minor,amount_minor,currency,status,account_id,simulated,note,settled_at)
        VALUES($1,$2,'sale_refund',$3,$4,$5,$6,$7,$8,$9,$10,now())`,
        [id, storeKey, `${reference}:${refundedMinor}`, Math.min(goodsMinor, refundedMinor), -due, charge.currency, wasPaid ? 'credited' : 'waived', charge.account_id, charge.simulated, note]);
      if (wasPaid) await walletCredit(client, { accountId: charge.account_id!, kind: 'store_fee_refund', amountMinor: due, currency: charge.currency, referenceType: 'shop_store_charge', referenceId: id, simulated: charge.simulated, note: `${storeKey}: ${note}` });
      else await client.query("UPDATE shop_store_charges SET amount_minor=amount_minor-$2,status=CASE WHEN amount_minor-$2<=0 THEN 'waived' ELSE status END,settled_at=CASE WHEN amount_minor-$2<=0 THEN now() ELSE settled_at END WHERE id=$1", [charge.id, due]);
      return due;
    });
    if (returned) this.forget();
    return returned;
  }

  /**
   * POST /api/shop/stores/:key/conversions: a store reports a sale (or its refund) that came
   * from a Matlao click. Authenticated by the store's own tracking token.
   */
  async conversion(storeKey: string, authorization: string | undefined, value: unknown) {
    if (!STORE_KEY.test(storeKey)) throw new NotFoundException('Store not found.');
    const token = typeof authorization === 'string' && authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
    const row = await this.termsRow(this.db, storeKey);
    if (!row?.tracking_token_hash || !token) throw new UnauthorizedException('Send the store’s Matlao tracking token.');
    const given = Buffer.from(hashToken(token), 'hex'); const stored = Buffer.from(row.tracking_token_hash, 'hex');
    if (given.length !== stored.length || !timingSafeEqual(given, stored)) throw new UnauthorizedException('This tracking token is not valid for this store.');
    if (row.out_model !== 'tracked' && row.out_model !== 'both') throw new ForbiddenException('This store does not use sales tracking.');
    const body = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const orderId = typeof body.orderId === 'string' || typeof body.orderId === 'number' ? String(body.orderId).trim() : '';
    if (!/^[A-Za-z0-9._:-]{1,64}$/.test(orderId)) throw new BadRequestException('orderId must be the store’s order number.');
    const clickId = typeof body.clickId === 'string' ? body.clickId.trim().toLowerCase() : '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(clickId)) throw new BadRequestException('clickId must be the matlao_click value the buyer arrived with.');
    const status = body.status === 'refunded' ? 'refunded' : body.status === 'paid' ? 'paid' : null;
    if (!status) throw new BadRequestException('status must be paid or refunded.');
    const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : '';
    if (currency !== row.currency) throw new BadRequestException(`Report the order in ${row.currency}.`);
    const totalMinor = body.totalMinor;
    if (typeof totalMinor !== 'number' || !Number.isSafeInteger(totalMinor) || totalMinor < 0 || totalMinor > 10_000_000_000) throw new BadRequestException('totalMinor must be the order total in minor units (pesewas).');

    const outcome = await this.db.transaction(async (client) => {
      const click = await client.query<{ id: string; created_at: Date | string }>('SELECT id,created_at FROM shop_store_clicks WHERE id=$1 AND store_key=$2', [clickId, storeKey]);
      if (!click.rows[0]) throw new NotFoundException('That click did not come from Matlao to this store.');
      if (this.now() - new Date(click.rows[0].created_at).getTime() > ATTRIBUTION_DAYS * 86400_000) return { recorded: false, reason: `The click is older than ${ATTRIBUTION_DAYS} days.`, commissionMinor: 0, status };
      const existing = await client.query<{ id: string; status: string; commission_minor: string }>('SELECT id,status,commission_minor::text FROM shop_store_conversions WHERE store_key=$1 AND external_order=$2 FOR UPDATE', [storeKey, orderId]);
      const terms = termsFrom(row);
      if (status === 'paid') {
        if (existing.rows[0]) return { recorded: false, reason: 'This order was already reported.', commissionMinor: Number(existing.rows[0].commission_minor), status: existing.rows[0].status };
        const commission = rateAmount(terms.trackedRate, totalMinor);
        await client.query('INSERT INTO shop_store_conversions(id,store_key,external_order,click_id,total_minor,currency,commission_minor,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
          [randomUUID(), storeKey, orderId, clickId, totalMinor, currency, commission, 'paid']);
        const charged = await this.charge(client, row, 'tracked_sale', `order:${orderId}`, totalMinor, commission, `Commission on store order ${orderId}`);
        return { recorded: true, reason: null, commissionMinor: commission, status: 'paid', charge: charged };
      }
      if (!existing.rows[0]) return { recorded: false, reason: 'This order was never reported as paid.', commissionMinor: 0, status };
      if (existing.rows[0].status === 'refunded') return { recorded: false, reason: 'This refund was already reported.', commissionMinor: 0, status };
      await client.query("UPDATE shop_store_conversions SET status='refunded',updated_at=now() WHERE id=$1", [existing.rows[0].id]);
      const original = await client.query<{ id: string; status: string; amount_minor: string }>("SELECT id,status,amount_minor::text FROM shop_store_charges WHERE store_key=$1 AND kind='tracked_sale' AND reference=$2 FOR UPDATE", [storeKey, `order:${orderId}`]);
      const charge = original.rows[0];
      if (charge?.status === 'owed') {
        await client.query("UPDATE shop_store_charges SET status='waived',settled_at=now(),note=coalesce(note,'')||' (refunded)' WHERE id=$1", [charge.id]);
      } else if (charge?.status === 'paid' && row.owner_account_id) {
        const refundId = randomUUID();
        await client.query(`INSERT INTO shop_store_charges(id,store_key,kind,reference,base_minor,amount_minor,currency,status,account_id,note,settled_at)
          VALUES($1,$2,'tracked_refund',$3,$4,$5,$6,'credited',$7,$8,now()) ON CONFLICT DO NOTHING`, [refundId, storeKey, `order:${orderId}`, totalMinor, -Number(charge.amount_minor), row.currency, row.owner_account_id, `Commission returned: store order ${orderId} refunded`]);
        await walletCredit(client, { accountId: row.owner_account_id, kind: 'store_fee_refund', amountMinor: Number(charge.amount_minor), currency: row.currency, referenceType: 'shop_store_charge', referenceId: charge.id, simulated: false, note: `${storeKey}: store order ${orderId} refunded` });
      }
      return { recorded: true, reason: null, commissionMinor: -Number(charge?.amount_minor ?? 0), status: 'refunded' };
    });
    this.forget();
    return outcome;
  }

  // ---------- Admin ----------

  async adminList(stores: { key: string; kind: string; mode: string; label: string }[]) {
    const terms = await this.db.query<TermsRow & { owner_name: string | null }>('SELECT t.*,a.display_name AS owner_name FROM shop_store_terms t LEFT JOIN accounts a ON a.id=t.owner_account_id');
    const byKey = new Map(terms.rows.map((r) => [r.store_key, r]));
    this.forget();
    const standing = await this.standings();
    const charges = await this.db.query<{ id: string; store_key: string; kind: string; reference: string; base_minor: string | null; amount_minor: string; currency: string; status: string; simulated: boolean; note: string | null; created_at: Date | string }>(
      'SELECT * FROM shop_store_charges ORDER BY created_at DESC LIMIT 200');
    const totals = await this.db.query<{ store_key: string; paid: string; owed: string; clicks: string; sales: string }>(
      `SELECT k.store_key,
         coalesce((SELECT sum(amount_minor) FROM shop_store_charges c WHERE c.store_key=k.store_key AND c.status IN ('paid','credited')),0)::text AS paid,
         coalesce((SELECT sum(amount_minor) FROM shop_store_charges c WHERE c.store_key=k.store_key AND c.status='owed'),0)::text AS owed,
         (SELECT count(*) FROM shop_store_clicks s WHERE s.store_key=k.store_key AND s.created_at > now() - interval '30 days')::text AS clicks,
         (SELECT count(*) FROM shop_store_conversions v WHERE v.store_key=k.store_key AND v.status='paid' AND v.created_at > now() - interval '30 days')::text AS sales
       FROM (SELECT unnest($1::text[]) AS store_key) k`, [stores.map((s) => s.key)]);
    const totalBy = new Map(totals.rows.map((r) => [r.store_key, r]));
    return stores.map((store) => {
      const row = byKey.get(store.key);
      const t = totalBy.get(store.key);
      return {
        ...store,
        terms: row ? { ...termsFrom(row), ownerName: row.owner_name } : null,
        standing: standing.get(store.key) ?? { listed: true, reason: null, owedMinor: 0, balanceMinor: 0 },
        last30Days: { clicks: Number(t?.clicks ?? 0), trackedSales: Number(t?.sales ?? 0) },
        collectedMinor: Number(t?.paid ?? 0), owedMinor: Number(t?.owed ?? 0),
        charges: charges.rows.filter((c) => c.store_key === store.key).slice(0, 30).map((c) => ({
          id: c.id, kind: c.kind, reference: c.reference, baseMinor: c.base_minor === null ? null : Number(c.base_minor), amountMinor: Number(c.amount_minor),
          currency: c.currency, status: c.status, simulated: c.simulated, note: c.note, createdAt: new Date(c.created_at).toISOString(),
        })),
      };
    });
  }

  async saveTerms(account: Acting, storeKey: string, value: unknown) {
    if (!STORE_KEY.test(storeKey)) throw new NotFoundException('Store not found.');
    const input = parseTerms(value);
    if (input.ownerAccountId) {
      const owner = await this.db.query('SELECT 1 FROM accounts WHERE id=$1', [input.ownerAccountId]);
      if (!owner.rows.length) throw new BadRequestException('That owner account does not exist.');
    }
    const before = await this.termsRow(this.db, storeKey);
    await this.db.query(`INSERT INTO shop_store_terms(store_key,owner_account_id,monthly_fee_minor,sale_rate_kind,sale_rate_value,out_model,click_rate_kind,click_rate_value,tracked_rate_kind,tracked_rate_value,updated_by,updated_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now())
      ON CONFLICT(store_key) DO UPDATE SET owner_account_id=excluded.owner_account_id,monthly_fee_minor=excluded.monthly_fee_minor,sale_rate_kind=excluded.sale_rate_kind,
        sale_rate_value=excluded.sale_rate_value,out_model=excluded.out_model,click_rate_kind=excluded.click_rate_kind,click_rate_value=excluded.click_rate_value,
        tracked_rate_kind=excluded.tracked_rate_kind,tracked_rate_value=excluded.tracked_rate_value,updated_by=excluded.updated_by,updated_at=now()`,
      [storeKey, input.ownerAccountId, input.monthlyFeeMinor, input.saleRate.kind, input.saleRate.value, input.outModel, input.clickRate.kind, input.clickRate.value, input.trackedRate.kind, input.trackedRate.value, account.identityId]);
    await audit(this.db, account, 'admin.shop_store_terms', { store: storeKey, before: before ? termsFrom(before) : null, after: input });
    this.forget();
    await this.renewDue(storeKey);
    const row = await this.termsRow(this.db, storeKey);
    return { terms: termsFrom(row!), standing: await this.standing(storeKey) };
  }

  /** A new tracking token, shown once. The old one stops working at once. */
  async newToken(account: Acting, storeKey: string): Promise<{ token: string }> {
    const row = await this.termsRow(this.db, storeKey);
    if (!row) throw new ConflictException('Save this store’s terms first.');
    const token = `mts_${randomBytes(24).toString('base64url')}`;
    await this.db.query('UPDATE shop_store_terms SET tracking_token_hash=$2,updated_at=now() WHERE store_key=$1', [storeKey, hashToken(token)]);
    await audit(this.db, account, 'admin.shop_store_token', { store: storeKey });
    return { token };
  }
}

async function audit(client: Query, account: Acting, action: string, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), account.identityId, account.accountId, action, account.accountId, JSON.stringify(metadata)]);
}
async function notify(client: Query, accountId: string, key: string, title: string, body: string) {
  await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'shop',$4,$5) ON CONFLICT (event_key) DO NOTHING",
    [randomUUID(), accountId, key, title, body]);
}
