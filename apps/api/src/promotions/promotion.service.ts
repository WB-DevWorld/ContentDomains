import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { requireDuty } from '../auth/staff-duties.js';
import { randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import { authorChoiceSql, providerAddedSql } from '../content/attachments.js';
import { COUNTED_STATUSES } from '../bookings/booking-fees.js';
import { sameServiceAreas } from '../content/content.attachment-policy.js';
import { OTHER_AREAS_ONLY } from '../content/content.policy.js';
import { enforceWriteLimit } from '../content/write-limits.js';
import type { ActingAccount, ContentService, CreatedEnquiry, SearchContext, SponsoredRef, SponsoredRequest } from '../content/content.service.js';
import { notSold, requireSold } from '../billing/sales-countries.js';
import type { BillingService } from '../billing/billing.service.js';
import { DEAD_STATUSES, PAID_STATUSES, WooClient, billingMode, metaValue, wooConfig, type Fetcher, type WooOrder } from '../billing/woocommerce.js';
import { planCredit, restorePlanCredit } from './plan-credit.js';
import { billingProvider } from '../billing/paystack.js';
import { loadWalletSettings, walletBalance, walletCredit, walletDebit } from '../wallet/wallet-ledger.js';
import { DEFAULT_PROMOTION_SETTINGS, loadPromotionSettings, parsePromotionSettings, type PromotionSettings } from './promotion-settings.js';
import { loadAdsSettings } from './ads-settings.js';
import { parseHours, parseInterests } from './ads-math.js';
import { CountBudget } from '../content/install.service.js';
import { agreedId, changedSince, readAgreed, requireSame, stamp, type AgreedWords } from '../billing/agreed-change.js';
import { addressGroup, trustCloudflareClientIp } from '../content/client-address.js';
import { recordTraffic, viewerInterests, viewerKeyFor, type Surface } from './ad-traffic.js';
import {
  MICROS_PER_MINOR, balance, canAdmit, formatMinor, guaranteedImpressions, issueToken, maxMultiple, parseMoneyMinor, readToken, settle,
  tokenSecret, upgradeCharge, viewerTag, type Outcome,
} from './promotion-math.js';

// Promote (M-058): paid post promotion as one campaign system, on the owner's rules (M-017,
// M-050). A member pays for a campaign on a post (their own or, with the creator's
// permission, anyone's). Staff review it; delivery runs for the set days from approval in up
// to three labelled "Sponsored" slots at the top of matching Explore searches, and in up to
// two "Sponsored" cards in the Feed's right-hand column on wide screens (M-107). Impressions,
// clicks and enquiries are charged from an append-only ledger under a hard prepaid cap,
// and settlement never refunds (owner, M-099): any unspent budget stays on the campaign and
// the payer is asked to extend it until the budget is used. A campaign staff decline before
// delivery is still refunded in full, because nothing was delivered.
// Payment is a WooCommerce order read back before anything changes; on staging,
// MATLAO_BILLING_MODE=simulate records a labelled simulated payment instead (M-056).

/** Several at once (M-108): at most this many posts, places and campaigns in one bundle. */
const BUNDLE_POSTS = 10;
const BUNDLE_TARGETS = 5;
const BUNDLE_MAX = 20;

export type CampaignStatus = 'draft' | 'awaiting_payment' | 'in_review' | 'active' | 'ended' | 'settled' | 'declined' | 'cancelled' | 'suspended' | 'needs_review';
type CampaignRow = {
  id: string; payer_account_id: string; payer_identity_id: string; post_id: string; creator_account_id: string;
  beneficiary_account_id: string | null; beneficiary_offering_id: string | null; country: string; place_id: string | null; currency: string;
  budget_minor: string | number; base_micros: string | number; click_multiplier: number; enquiry_multiplier: number; guaranteed_impressions: number;
  delivery_days: number; attribution_hours: number; extensions_allowed: number; extensions_used: number; audience_viewers: number | null; audience_measured: boolean;
  status: CampaignStatus; simulated: boolean; woo_order_id: string | number | null; payment_url: string | null; paid_at: Date | string | null;
  reviewed_by: string | null; reviewed_at: Date | string | null; decision_reason: string | null; starts_at: Date | string | null; ends_at: Date | string | null;
  ended_at: Date | string | null; settled_at: Date | string | null; spent_micros: string | number | null; delivered_impressions: number | null;
  refund_minor: string | number | null; refund_reason: string | null; refund_status: 'none' | 'due' | 'refunded' | 'simulated' | 'credited'; paid_from_wallet?: boolean; paid_from_plan_credit?: Date | string | null; refunded_at: Date | string | null;
  note: string | null; version: number; created_at: Date | string; updated_at: Date | string;
  interests?: string[]; hours?: number[]; frequency_cap?: number; placements?: Placement[];
};
export type Placement = 'search' | 'feed' | 'people';
const PLACEMENTS: Placement[] = ['search', 'feed', 'people'];
type Stats = { impressions: number; clicks: number; enquiries: number; spent: number; openImpressions: number; openCharged: number };
type Viewer = { accountId: string | null; context: SearchContext | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (value: unknown, label: string) => {
  if (typeof value !== 'string' || !UUID.test(value)) throw new BadRequestException(`${label} is not valid.`);
  return value.toLowerCase();
};
const iso = (value: Date | string | null) => (value === null ? null : new Date(value).toISOString());
const num = (value: string | number | null) => (value === null ? null : Number(value));
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A served token must be seen within this time; clicks use the impression's attribution window. */
export const TOKEN_TTL_MS = 30 * 60_000;
export const STATUS_LABEL: Record<CampaignStatus, string> = {
  draft: 'Draft', awaiting_payment: 'Awaiting payment', in_review: 'In review', active: 'Active', ended: 'Delivery ended',
  settled: 'Settled', declined: 'Declined', cancelled: 'Cancelled', suspended: 'Suspended', needs_review: 'Being checked by staff',
};

export type PromotionOptions = { env?: NodeJS.ProcessEnv; fetcher?: Fetcher; now?: () => number };

/** Signed-out views one connection can cost one campaign a day. Phone networks share addresses, so not too few. */
export const GUEST_VIEWS_PER_ADDRESS = 20;

/** Buying several at once happens only at the prices the buyer saw, and once however often it is asked (as M-211). */
const BUNDLE_WORDS: AgreedWords = {
  error: 'bundle_quote_changed',
  missing: 'Refresh this page and check the price again before you pay. Nothing was charged.',
  old: 'You looked at this a while ago, so nothing was charged. Check it again, then pay.',
  different: 'What your budget buys has changed since you looked. Nothing was charged. Check it again, then pay.',
};

@Injectable()
export class PromotionService {
  private readonly guestViews = new CountBudget(GUEST_VIEWS_PER_ADDRESS, 24 * HOUR);
  private readonly env: NodeJS.ProcessEnv;
  private readonly fetcher?: Fetcher;
  private readonly now: () => number;
  constructor(private readonly db: DatabaseService, billing: BillingService | null, content: ContentService | null, options?: PromotionOptions) {
    this.env = options?.env ?? process.env;
    this.fetcher = options?.fetcher;
    this.now = options?.now ?? Date.now;
    billing?.onOtherOrder((orderId) => this.reconcileWooOrder(orderId));
    content?.onSponsored((request) => this.sponsoredFor(request));
    content?.onEnquiry((enquiry) => this.attributeEnquiry(enquiry).then(() => undefined));
  }

  private mode() { return billingMode(this.env); }
  private woo(): WooClient | null { const config = wooConfig(this.env); return config ? new WooClient(config, this.fetcher) : null; }
  private environment() { try { return new URL(this.env.APP_ORIGIN ?? '').host || 'unknown'; } catch { return 'unknown'; } }
  /** Staging simulation, exactly as the shop decides it (M-056): refused on matlao.com by billingMode. */
  private simulated() { return this.mode() === 'simulate' && !this.woo(); }
  private secret() { return tokenSecret(this.env); }
  private nowDate() { return new Date(this.now()); }
  private day(at = this.now()) { return new Date(at).toISOString().slice(0, 10); }

  /** Why real (or simulated) checkout is closed, or null when a campaign can be paid for. */
  private checkoutClosed(settings: PromotionSettings): string | null {
    if (!settings.enabled) return 'Promotions are paused by an admin.';
    if (this.simulated()) return null;
    if (this.mode() === 'off') return 'Payments are not switched on for this server yet.';
    // With Paystack as the provider (M-142), campaigns are paid from the wallet, which is
    // topped up on Paystack's page; declined or unspent money comes back to the wallet.
    if (!this.woo() && billingProvider(this.env) === 'paystack') return 'Pay from your Matlao wallet. Top it up by card or Mobile Money on the Wallet page.';
    if (!this.woo()) return 'The payment service is not connected yet.';
    if (!settings.basePriceApproved) return 'Campaign prices are waiting for the owner’s approval. Nothing can be bought yet.';
    return null;
  }

  /** Why this member cannot pay now, if so; soldHere is false where promotions are not sold, whatever way of paying (M-235). */
  private async checkoutFor(account: ActingAccount, settings: PromotionSettings) {
    const closed = await notSold(this.db, account, 'promotions');
    // A pause is said first: it also stops a payment already open, which "not sold here" does not.
    return { reason: (settings.enabled ? closed?.reason : null) ?? this.checkoutClosed(settings), simulated: this.simulated(), soldHere: closed === null };
  }

  private publicTerms(settings: PromotionSettings) {
    const b = settings.baseImpressionMicros;
    return {
      currency: settings.currency, baseImpressionMicros: b, clickMultiplier: settings.clickMultiplier, enquiryMultiplier: settings.enquiryMultiplier,
      basePriceApproved: settings.basePriceApproved, minimumBudgetMinor: settings.minimumBudgetMinor, maximumBudgetMinor: settings.maximumBudgetMinor,
      deliveryDays: settings.deliveryDays, attributionHours: settings.attributionHours, settleWithinHours: settings.settleWithinHours,
      viewabilityPercent: settings.viewabilityPercent, viewabilityMs: settings.viewabilityMs, extensionsAllowed: settings.extensionsAllowed,
      maxSponsoredSlots: settings.maxSponsoredSlots, requireMeasuredAudience: settings.requireMeasuredAudience, minimumWeeklyViewers: settings.minimumWeeklyViewers,
      countries: settings.countries,
    };
  }

  // ---------- Viewers ----------

  /** A signed-out robot has no key (null). Shared with Matlao Ads (M-132). */
  private viewerKey(viewer: Viewer): string | null {
    return viewerKeyFor(this.secret(), viewer.accountId, viewer.context);
  }

  /** Staff and curated (managed) accounts never count as audience or impressions. */
  private async staffOrManaged(client: Pick<SqlClient, 'query'>, accountId: string | null): Promise<boolean> {
    if (!accountId) return false;
    const found = await client.query<{ excluded: boolean }>(
      `SELECT (coalesce(a.managed,false) OR EXISTS (SELECT 1 FROM account_memberships m JOIN staff_roles s ON s.identity_id=m.identity_id WHERE m.account_id=a.id)) AS excluded
       FROM accounts a WHERE a.id=$1`, [accountId]);
    return found.rows[0]?.excluded !== false;
  }

  private async viewerCountry(settings: PromotionSettings, context: SearchContext | undefined, area: string): Promise<string | null> {
    let country = context?.edgeCountry ?? null;
    if (!country && area) {
      const place = await this.db.query<{ country_code: string }>("SELECT country_code FROM places WHERE status='approved' AND lower(name)=lower($1) ORDER BY is_fine DESC LIMIT 1", [area]);
      country = place.rows[0]?.country_code.trim() ?? null;
    }
    country ??= settings.fallbackCountry || null;
    return country && settings.countries[country] ? country : null;
  }

  // ---------- Sponsored slots ----------

  /**
   * Up to maxSponsoredSlots campaigns whose post matches this very search and whose
   * targeting matches the viewer, each with a signed token for its viewability beacon.
   * Also records the measured audience (distinct searchers a day) used to accept campaigns.
   */
  async sponsoredFor(request: SponsoredRequest): Promise<SponsoredRef[]> {
    const { settings } = await loadPromotionSettings(this.db);
    if (!settings.enabled) return [];
    const viewer: Viewer = { accountId: request.viewerAccountId ?? null, context: request.context ?? null };
    const key = this.viewerKey(viewer);
    if (!key) return [];
    const country = await this.viewerCountry(settings, request.context, request.area);
    if (!country) return [];
    const placement: Placement = request.placement ?? 'search';
    const feed = placement === 'feed';
    const { settings: ads } = await loadAdsSettings(this.db);
    const slots = request.slots ?? (feed ? settings.feedRailSlots : placement === 'people' ? ads.peopleSlots : settings.maxSponsoredSlots);
    const staffish = await this.staffOrManaged(this.db, viewer.accountId);
    // M-132: every page that can carry an ad records real traffic, signed-out visitors included.
    if (!staffish) await recordTraffic(this.db, { surface: (placement === 'search' ? 'explore' : placement) as Surface,
      // Explore shows a paid result only to somebody who searches or filters, so those openings are told apart.
      scope: placement === 'search' && request.filtered ? 'filtered' : '', country, area: request.area, viewerKey: key, at: this.now() });
    // The audience check counts searchers, so only searches are recorded (M-099).
    if (placement === 'search' && !staffish) {
      await this.db.query(`INSERT INTO promotion_audience(day,country,area,viewer_key) VALUES($1,$2,'',$3)${request.area ? ",($1,$2,lower($4),$3)" : ''} ON CONFLICT DO NOTHING`,
        request.area ? [this.day(), country, key, request.area] : [this.day(), country, key]).catch(() => undefined);
    }
    if ((placement === 'search' && !request.filtered) || slots === 0) return [];
    const now = this.nowDate();
    const weekAgo = this.day(this.now() - 6 * DAY);
    const candidates = await this.db.query<CampaignRow & { payer_name: string }>(
      `SELECT c.*, payer.display_name AS payer_name FROM promotion_campaigns c
       JOIN posts p ON p.id=c.post_id JOIN accounts creator ON creator.id=p.account_id JOIN accounts payer ON payer.id=c.payer_account_id
       LEFT JOIN places tp ON tp.id=c.place_id
       WHERE c.status='active' AND c.starts_at<=$1 AND c.ends_at>$1 AND c.country=$2
         AND (c.place_id IS NULL OR lower(tp.name)=lower($3))
         AND p.status='published' AND p.visibility='public' AND p.flagged_at IS NULL AND creator.profile_status='visible'
         AND (c.payer_account_id=p.account_id OR creator.allow_promotion)
         AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_account_id=c.payer_account_id AND b.blocked_account_id=p.account_id) OR (b.blocker_account_id=p.account_id AND b.blocked_account_id=c.payer_account_id))
         AND ($4::uuid IS NULL OR NOT EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_account_id=$4 AND b.blocked_account_id IN (c.payer_account_id,p.account_id)) OR (b.blocked_account_id=$4 AND b.blocker_account_id IN (c.payer_account_id,p.account_id))))
         AND $5 = ANY(c.placements) AND ($5 <> 'people' OR c.payer_account_id=p.account_id)
         AND (cardinality(c.hours)=0 OR $6::smallint = ANY(c.hours))
         AND (SELECT count(*) FROM promotion_impressions i WHERE i.campaign_id=c.id AND i.viewer_key=$7 AND i.day >= $8::date) < c.frequency_cap
       ORDER BY random() LIMIT 40`,
      [now.toISOString(), country, request.area || '', viewer.accountId, placement, now.getUTCHours(), key, weekAgo]);
    if (!candidates.rows.length) return [];
    const interests = candidates.rows.some((row) => row.interests?.length) ? [...await viewerInterests(this.db, viewer.accountId, this.now()), ...(request.category ? [request.category] : [])] : [];
    const stats = await this.stats(this.db, candidates.rows.map((row) => row.id));
    const funded = candidates.rows.filter((row) => !row.interests?.length || row.interests.some((name) => interests.includes(name))).filter((row) => {
      const s = stats.get(row.id)!;
      const mult = maxMultiple(Boolean(row.beneficiary_offering_id), { clickMultiplier: row.click_multiplier, enquiryMultiplier: row.enquiry_multiplier });
      return canAdmit(balance(Number(row.budget_minor), s.spent, s.openImpressions, s.openCharged, Number(row.base_micros), mult), Number(row.base_micros), mult);
    });
    const relevant = new Set(await request.match(Array.from(new Set(funded.map((row) => row.post_id)))));
    // Pacing: the campaigns furthest behind their guarantee go first.
    const progress = (row: CampaignRow) => (stats.get(row.id)!.impressions) / Math.max(1, row.guaranteed_impressions);
    const ordered = funded.filter((row) => relevant.has(row.post_id)).sort((a, b) => progress(a) - progress(b));
    const chosen: (CampaignRow & { payer_name: string })[] = [];
    for (const row of ordered) {
      if (chosen.length >= slots) break;
      if (!chosen.some((c) => c.post_id === row.post_id)) chosen.push(row);
    }
    const tag = viewerTag(this.secret(), key);
    return chosen.map((row) => ({
      campaignId: row.id, postId: row.post_id, creatorId: row.creator_account_id,
      token: issueToken(this.secret(), { campaignId: row.id, serveId: randomUUID(), issuedAt: this.now(), viewer: tag }),
      promotedBy: row.payer_account_id === row.creator_account_id ? null : { id: row.payer_account_id, displayName: row.payer_name },
      viewability: { percent: settings.viewabilityPercent, ms: settings.viewabilityMs },
    }));
  }

  private async stats(client: Pick<SqlClient, 'query'>, ids: string[]): Promise<Map<string, Stats>> {
    const at = this.nowDate().toISOString();
    const rows = await client.query<{ id: string; impressions: string; clicks: string; enquiries: string; spent: string; open_impressions: string; open_charged: string }>(
      `SELECT c.id,
         (SELECT count(*) FROM promotion_impressions i WHERE i.campaign_id=c.id)::text AS impressions,
         (SELECT count(*) FROM promotion_ledger l WHERE l.campaign_id=c.id AND l.kind='click')::text AS clicks,
         (SELECT count(*) FROM promotion_ledger l WHERE l.campaign_id=c.id AND l.kind='enquiry')::text AS enquiries,
         (SELECT coalesce(sum(l.amount_micros),0) FROM promotion_ledger l WHERE l.campaign_id=c.id)::text AS spent,
         (SELECT count(*) FROM promotion_impressions i WHERE i.campaign_id=c.id AND i.window_ends_at>$2)::text AS open_impressions,
         (SELECT coalesce(sum(l.amount_micros),0) FROM promotion_ledger l JOIN promotion_impressions i ON i.id=l.impression_id WHERE l.campaign_id=c.id AND i.window_ends_at>$2)::text AS open_charged
       FROM promotion_campaigns c WHERE c.id = ANY($1::uuid[])`, [ids, at]);
    return new Map(rows.rows.map((row) => [row.id, {
      impressions: Number(row.impressions), clicks: Number(row.clicks), enquiries: Number(row.enquiries), spent: Number(row.spent),
      openImpressions: Number(row.open_impressions), openCharged: Number(row.open_charged),
    }]));
  }

  // ---------- Measurement ----------

  private async invalid(campaignId: string, reason: string) {
    await this.db.query(`INSERT INTO promotion_invalid_traffic(campaign_id,day,reason,count) VALUES($1,$2,$3,1)
      ON CONFLICT (campaign_id,day,reason) DO UPDATE SET count=promotion_invalid_traffic.count+1`, [campaignId, this.day(), reason]).catch(() => undefined);
  }

  /**
   * The viewability beacon: sent by the page after the slot was at least half visible for one
   * continuous second in a foreground tab. Counts one impression per viewer per campaign a day,
   * only for a validly signed, unused token served to this same viewer, and only when the
   * campaign can still fund the impression's highest possible outcome.
   */
  async recordImpression(viewer: Viewer, value: unknown): Promise<{ counted: boolean; reason?: string }> {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const token = readToken(this.secret(), body.token);
    if (!token) return { counted: false, reason: 'invalid_token' };
    const reject = async (reason: string) => { await this.invalid(token.campaignId, reason); return { counted: false, reason }; };
    const now = this.now();
    if (now - token.issuedAt > TOKEN_TTL_MS || token.issuedAt - now > 60_000) return reject('expired_token');
    const key = this.viewerKey(viewer);
    if (!key) return reject('no_user_agent');
    if (viewerTag(this.secret(), key) !== token.viewer) return reject('viewer_mismatch');
    if (body.visible !== true || body.prerendered === true) return reject('hidden_tab');
    const outcome = await this.db.transaction(async (client) => {
      const found = await client.query<CampaignRow>('SELECT * FROM promotion_campaigns WHERE id=$1 FOR UPDATE', [token.campaignId]);
      const row = found.rows[0];
      if (!row) return 'unknown_campaign';
      if (row.status !== 'active' || !row.starts_at || !row.ends_at || now < new Date(row.starts_at).getTime() || now >= new Date(row.ends_at).getTime()) return 'not_active';
      if (viewer.accountId && (viewer.accountId === row.payer_account_id || viewer.accountId === row.creator_account_id || await this.staffOrManaged(client, viewer.accountId))) return 'excluded_viewer';
      const replay = await client.query('SELECT 1 FROM promotion_impressions WHERE id=$1', [token.serveId]);
      if (replay.rows.length) return 'replayed_token';
      const day = this.day(now);
      const seen = await client.query('SELECT 1 FROM promotion_impressions WHERE campaign_id=$1 AND viewer_key=$2 AND day=$3', [row.id, key, day]);
      if (seen.rows.length) return 'duplicate_viewer_day';
      const base = Number(row.base_micros);
      const mult = maxMultiple(Boolean(row.beneficiary_offering_id), { clickMultiplier: row.click_multiplier, enquiryMultiplier: row.enquiry_multiplier });
      const s = (await this.stats(client, [row.id])).get(row.id)!;
      if (!canAdmit(balance(Number(row.budget_minor), s.spent, s.openImpressions, s.openCharged, base, mult), base, mult)) return 'budget_exhausted';
      // Signed-out viewers are told apart by their browser's name, which anyone can change, so one
      // connection pays for a few a day at most (M-193). Asked last: only counted ones use it up.
      if (!viewer.accountId && trustCloudflareClientIp() && !this.guestViews.allow(`${row.id}|${addressGroup(viewer.context?.address ?? '')}|${day}`, now)) return 'too_many_from_address';
      const at = new Date(now);
      await client.query('INSERT INTO promotion_impressions(id,campaign_id,viewer_key,viewer_account_id,day,at,window_ends_at) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [token.serveId, row.id, key, viewer.accountId, day, at.toISOString(), new Date(now + row.attribution_hours * HOUR).toISOString()]);
      await client.query("INSERT INTO promotion_ledger(id,campaign_id,impression_id,kind,amount_micros,idempotency_key,at) VALUES($1,$2,$3,'impression',$4,$5,$6)",
        [randomUUID(), row.id, token.serveId, base, 'i:' + token.serveId, at.toISOString()]);
      return 'counted';
    });
    return outcome === 'counted' ? { counted: true } : reject(outcome);
  }

  /** Current highest outcome of an impression, from its ledger rows. */
  private async highest(client: Pick<SqlClient, 'query'>, impressionId: string): Promise<Outcome | null> {
    const rows = await client.query<{ kind: Outcome }>('SELECT kind FROM promotion_ledger WHERE impression_id=$1', [impressionId]);
    const kinds = rows.rows.map((row) => row.kind);
    return kinds.includes('enquiry') ? 'enquiry' : kinds.includes('click') ? 'click' : kinds.includes('impression') ? 'impression' : null;
  }

  /** Opening the promoted post from its slot, within the impression's attribution window. */
  async recordClick(viewer: Viewer, value: unknown): Promise<{ counted: boolean; reason?: string }> {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const token = readToken(this.secret(), body.token);
    if (!token) return { counted: false, reason: 'invalid_token' };
    const key = this.viewerKey(viewer);
    if (!key || viewerTag(this.secret(), key) !== token.viewer) { await this.invalid(token.campaignId, 'click_viewer_mismatch'); return { counted: false, reason: 'viewer_mismatch' }; }
    const now = this.now();
    const outcome = await this.db.transaction(async (client) => {
      const found = await client.query<CampaignRow>('SELECT * FROM promotion_campaigns WHERE id=$1 FOR UPDATE', [token.campaignId]);
      const row = found.rows[0];
      if (!row || !['active', 'ended'].includes(row.status)) return 'not_active';
      const impression = await client.query<{ id: string; viewer_key: string; window_ends_at: Date | string }>('SELECT id,viewer_key,window_ends_at FROM promotion_impressions WHERE id=$1 AND campaign_id=$2', [token.serveId, row.id]);
      const imp = impression.rows[0];
      if (!imp) return 'no_qualifying_impression';
      if (imp.viewer_key !== key) return 'viewer_mismatch';
      if (now >= new Date(imp.window_ends_at).getTime()) return 'window_closed';
      const charge = upgradeCharge(await this.highest(client, imp.id), 'click', Number(row.base_micros), { clickMultiplier: row.click_multiplier, enquiryMultiplier: row.enquiry_multiplier });
      if (charge === null) return 'already_counted';
      const inserted = await client.query(`INSERT INTO promotion_ledger(id,campaign_id,impression_id,kind,amount_micros,idempotency_key,at) VALUES($1,$2,$3,'click',$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`,
        [randomUUID(), row.id, imp.id, charge, 'c:' + imp.id, new Date(now).toISOString()]);
      return inserted.rows.length ? 'counted' : 'already_counted';
    });
    return outcome === 'counted' ? { counted: true } : { counted: false, reason: outcome };
  }

  /**
   * An enquiry, sent by a viewer to the declared beneficiary's offering attached to the
   * promoted post within the attribution window of that viewer's qualifying impression,
   * upgrades that impression to an enquiry outcome. Once per enquiry and per impression.
   */
  async attributeEnquiry(enquiry: CreatedEnquiry): Promise<number> {
    const now = this.nowDate().toISOString();
    const matches = await this.db.query<{ impression_id: string; campaign_id: string; post_id: string; creator_account_id: string }>(
      `SELECT DISTINCT ON (c.id) i.id AS impression_id, c.id AS campaign_id, c.post_id, c.creator_account_id
       FROM promotion_impressions i JOIN promotion_campaigns c ON c.id=i.campaign_id
       WHERE i.viewer_account_id=$1 AND c.beneficiary_account_id=$2 AND c.beneficiary_offering_id=$3
         AND c.status IN ('active','ended') AND i.at<=$4 AND i.window_ends_at>$4
       ORDER BY c.id, i.at DESC`, [enquiry.senderAccountId, enquiry.recipientAccountId, enquiry.offeringId, now]);
    let charged = 0;
    for (const match of matches.rows) {
      // Not for a service that has left the post, for whatever reason: the payer no longer gets it shown.
      if (!(await this.beneficiaries(this.db, match.post_id, match.creator_account_id, enquiry.offeringId)).length) continue;
      const done = await this.db.transaction(async (client) => {
        const found = await client.query<CampaignRow>('SELECT * FROM promotion_campaigns WHERE id=$1 FOR UPDATE', [match.campaign_id]);
        const row = found.rows[0];
        if (!row || !['active', 'ended'].includes(row.status)) return false;
        const charge = upgradeCharge(await this.highest(client, match.impression_id), 'enquiry', Number(row.base_micros), { clickMultiplier: row.click_multiplier, enquiryMultiplier: row.enquiry_multiplier });
        if (charge === null) return false;
        const inserted = await client.query(`INSERT INTO promotion_ledger(id,campaign_id,impression_id,kind,amount_micros,enquiry_id,idempotency_key,at) VALUES($1,$2,$3,'enquiry',$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id`,
          [randomUUID(), row.id, match.impression_id, charge, enquiry.enquiryId, 'q:' + match.impression_id, now]);
        return inserted.rows.length > 0;
      }).catch(() => false);
      if (done) charged++;
    }
    return charged;
  }

  // ---------- Member ----------

  /** Anyone who can post for the account (owner or editor) can promote; viewers cannot spend its money. */
  private async isOwner(client: Pick<SqlClient, 'query'>, account: ActingAccount) {
    const role = await client.query("SELECT 1 FROM account_memberships WHERE identity_id=$1 AND account_id=$2 AND role IN ('owner','editor')", [account.identityId, account.accountId]);
    return role.rows.length > 0;
  }

  async mine(account: ActingAccount) {
    const { settings } = await loadPromotionSettings(this.db);
    const acc = await this.db.query<{ managed: boolean; allow_promotion: boolean }>('SELECT coalesce(managed,false) AS managed, allow_promotion FROM accounts WHERE id=$1', [account.accountId]);
    const owner = await this.isOwner(this.db, account);
    const managed = acc.rows[0]?.managed === true;
    const rows = await this.db.query<CampaignRow>('SELECT * FROM promotion_campaigns WHERE payer_account_id=$1 ORDER BY created_at DESC LIMIT 50', [account.accountId]);
    const posts = await this.db.query<{ id: string; caption: string; place_name: string }>(
      `SELECT p.id,p.caption,l.name AS place_name FROM posts p JOIN places l ON l.id=p.place_id
       WHERE p.account_id=$1 AND p.status='published' AND p.visibility='public' AND p.flagged_at IS NULL ORDER BY p.published_at DESC NULLS LAST LIMIT 50`, [account.accountId]);
    return {
      terms: this.publicTerms(settings),
      checkout: { ...await this.checkoutFor(account, settings), mode: this.mode() },
      // Owner rule (M-017): any member may promote their own or any public post, on any plan. Curated
      // accounts may too; their money is listed apart on Admin › Revenue and never counted (M-074).
      canBuy: owner, buyReason: owner ? null : 'Only people who can post for this account can promote with it.', curated: managed,
      allowOthers: acc.rows[0]?.allow_promotion === true,
      posts: posts.rows.map((row) => ({ id: row.id, title: title(row.caption), place: row.place_name })),
      campaigns: await this.views(rows.rows),
      // M-131: this month's Promote credit from a paid Pro, Max or Ultra plan.
      planCredit: owner ? await planCredit(this.db, account.accountId, this.nowDate()) : null,
    };
  }

  async setPermission(account: ActingAccount, value: unknown) {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    if (typeof body.allowOthers !== 'boolean') throw new BadRequestException('Say whether others may promote your posts.');
    if (!await this.isOwner(this.db, account)) throw new ForbiddenException('Only people who can post for this account can change this.');
    await this.db.query('UPDATE accounts SET allow_promotion=$2 WHERE id=$1', [account.accountId, body.allowOthers]);
    await audit(this.db, account.identityId, account.accountId, 'promotion.permission', account.accountId, { allowOthers: body.allowOthers });
    return { allowOthers: body.allowOthers };
  }

  /** Who may be promoted and with which enquiry beneficiaries, for the post chooser. */
  async postOptions(account: ActingAccount, postValue: unknown) {
    const postId = uuid(postValue, 'Post');
    const check = await this.eligibility(this.db, account.accountId, postId);
    const beneficiaries = check.post ? await this.beneficiaries(this.db, postId, check.post.account_id) : [];
    return {
      post: check.post ? { id: postId, title: title(check.post.caption), creator: { id: check.post.account_id, displayName: check.post.display_name }, place: check.post.place_name, own: check.post.account_id === account.accountId } : null,
      allowed: check.reason === null, reason: check.reason,
      beneficiaries, defaultBeneficiary: beneficiaries.find((b) => b.own)?.offeringId ?? null,
    };
  }

  /** Only public, live, unmoderated posts; others' posts need the creator's permission and no block either way. */
  private async payerLeaving(client: Pick<SqlClient, 'query'>, accountId: string): Promise<boolean> {
    const exists = await client.query<{ ok: boolean }>("SELECT to_regclass('account_deletions') IS NOT NULL AS ok");
    if (!exists.rows[0]?.ok) return false;
    const found = await client.query('SELECT 1 FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL', [accountId]);
    return found.rows.length > 0;
  }

  private async eligibility(client: Pick<SqlClient, 'query'>, payerId: string, postId: string) {
    const found = await client.query<{ account_id: string; caption: string; status: string; visibility: string; flagged_at: Date | string | null; profile_status: string; allow_promotion: boolean; display_name: string; place_name: string; blocked: boolean }>(
      `SELECT p.account_id,p.caption,p.status,p.visibility,p.flagged_at,a.profile_status,a.allow_promotion,a.display_name,l.name AS place_name,
         EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_account_id=$2 AND b.blocked_account_id=p.account_id) OR (b.blocker_account_id=p.account_id AND b.blocked_account_id=$2)) AS blocked
       FROM posts p JOIN accounts a ON a.id=p.account_id JOIN places l ON l.id=p.place_id WHERE p.id=$1`, [postId, payerId]);
    const post = found.rows[0];
    if (!post || post.status !== 'published' || post.visibility !== 'public' || post.flagged_at || post.profile_status !== 'visible') return { post: null, reason: 'Only public, published posts can be promoted.' };
    if (post.account_id !== payerId) {
      if (post.blocked) return { post: null, reason: 'This post cannot be promoted from your account.' };
      if (!post.allow_promotion) return { post, reason: 'The person who shared this post has not allowed others to promote their posts.' };
    }
    return { post, reason: null as string | null };
  }

  /** What the post shows now, by the same rules as the post itself (M-220): only that can bring an enquiry and be charged for. */
  private async beneficiaries(client: Pick<SqlClient, 'query'>, postId: string, creatorId: string, only: string | null = null) {
    const rows = await client.query<{ offering_id: string; provider_account_id: string; display_name: string; name: string; kind: string; shown_as: string; plan: string; place_id: string }>(
      `SELECT pa.kind AS shown_as,a.plan,p.place_id,pa.offering_id,pa.provider_account_id,a.display_name,o.name,o.kind FROM post_attachments pa
       JOIN content_offerings o ON o.id=pa.offering_id JOIN accounts a ON a.id=pa.provider_account_id
       JOIN posts p ON p.id=pa.post_id JOIN accounts creator ON creator.id=p.account_id
       WHERE pa.post_id=$1 AND pa.status='active' AND o.status='active' AND p.status='published' AND p.visibility='public' AND p.flagged_at IS NULL AND creator.profile_status='visible'
         AND ($3::uuid IS NULL OR pa.offering_id=$3) AND a.deactivated_at IS NULL AND (o.kind='product' OR matlao_service_shown(a.plan,o.id,o.account_id)) AND (${authorChoiceSql('p.account_id', 'a')} OR ${providerAddedSql('a')})
         AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_account_id=$2 AND b.blocked_account_id=pa.provider_account_id) OR (b.blocker_account_id=pa.provider_account_id AND b.blocked_account_id=$2))
       ORDER BY (pa.provider_account_id=$2) DESC, pa.created_at LIMIT 20`, [postId, creatorId, only]);
    const byPlan = rows.rows.filter((row) => row.shown_as === 'third_party_service' && OTHER_AREAS_ONLY.has(row.plan));
    const same = await sameServiceAreas(client, byPlan.map((row) => ({ offeringId: row.offering_id, placeId: row.place_id })));
    return rows.rows.filter((row) => !byPlan.includes(row) || !same.has(row.offering_id + ':' + row.place_id)).map((row) => ({ offeringId: row.offering_id, accountId: row.provider_account_id, displayName: row.display_name, offeringName: row.name, kind: row.kind, own: row.provider_account_id === creatorId }));
  }

  /** Measured audience: distinct searchers in the target over the last 7 days. */
  private async audience(client: Pick<SqlClient, 'query'>, country: string, placeName: string | null) {
    const since = this.day(this.now() - 7 * DAY);
    const found = await client.query<{ viewers: string }>(
      `SELECT count(DISTINCT viewer_key)::text AS viewers FROM promotion_audience
       WHERE country=$1 AND area=$2 AND day>$3`, [country, placeName ? placeName.toLowerCase() : '', since]);
    return { viewers: Number(found.rows[0]?.viewers ?? 0) };
  }

  private tooQuiet(country: string, place: { name: string } | null, viewers: number, settings: PromotionSettings) {
    return `Too few people explored ${place ? place.name : settings.countries[country]} on Matlao in the last 7 days (${viewers} of the ${settings.minimumWeeklyViewers} needed), so you can’t promote there yet. ${place ? 'Try the whole country or another place.' : 'Try again when more people have explored it.'}`;
  }

  /** The country and, if chosen, the town or area of a request. */
  private async whereShown(client: Pick<SqlClient, 'query'>, body: Record<string, unknown>, settings: PromotionSettings) {
    const country = typeof body.country === 'string' ? body.country.trim().toUpperCase() : '';
    if (!settings.countries[country]) throw new BadRequestException('Choose an audience country.');
    let place: { id: string; name: string } | null = null;
    if (body.placeId !== undefined && body.placeId !== null && body.placeId !== '') {
      const found = await client.query<{ id: string; name: string }>("SELECT id,name FROM places WHERE id=$1 AND status='approved' AND country_code=$2", [uuid(body.placeId, 'Place'), country]);
      if (!found.rows[0]) throw new BadRequestException('Choose a town or area in the audience country.');
      place = found.rows[0];
    }
    return { country, place };
  }

  /** The rest of who sees it. An area campaign shows only to people exploring that area, so it needs Explore. */
  private whoSees(body: Record<string, unknown>, place: { name: string } | null, ownPost: boolean) {
    // M-132 targeting: interests (style categories), hours of the day (Ghana time), a weekly
    // cap per viewer and where the campaign shows. Directories show the creator's own card,
    // so only a creator's own post can run there.
    let interests: string[], hours: number[];
    try { interests = parseInterests(body.interests); hours = parseHours(body.hours); }
    catch (error) { throw new BadRequestException(error instanceof Error ? error.message : 'Targeting is not valid.'); }
    const frequencyCap = body.frequencyCap === undefined || body.frequencyCap === null ? 7 : Number(body.frequencyCap);
    if (!Number.isInteger(frequencyCap) || frequencyCap < 1 || frequencyCap > 7) throw new BadRequestException('Show it to each person on 1 to 7 days a week.');
    const placements = body.placements === undefined || body.placements === null ? (['search', 'feed'] as Placement[])
      : Array.isArray(body.placements) && body.placements.length && body.placements.every((item) => PLACEMENTS.includes(item as Placement)) ? Array.from(new Set(body.placements as Placement[])) : null;
    if (!placements) throw new BadRequestException('Choose where it shows: Explore, Feed or people lists.');
    if (placements.includes('people') && !ownPost) throw new BadRequestException('People lists show the creator’s own card, so only your own posts can run there.');
    if (place && !placements.includes('search')) throw new BadRequestException('A promotion for one area shows in Explore results. Add Explore results, or choose the whole country.');
    return { interests, hours, frequencyCap, placements };
  }

  /** Validates a campaign request and prices it, without saving anything. */
  private async prepare(client: Pick<SqlClient, 'query'>, account: ActingAccount, value: unknown, settings: PromotionSettings) {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const postId = uuid(body.postId, 'Post');
    const { country, place } = await this.whereShown(client, body, settings);
    const budget = parseMoneyMinor(body.budget);
    if (budget === null) throw new BadRequestException(`Enter a budget in ${settings.currency} with at most two decimals.`);
    if (budget < settings.minimumBudgetMinor) throw new BadRequestException(`The minimum budget is ${settings.currency} ${formatMinor(settings.minimumBudgetMinor)}.`);
    if (budget > settings.maximumBudgetMinor) throw new BadRequestException(`The maximum budget is ${settings.currency} ${formatMinor(settings.maximumBudgetMinor)}.`);
    const check = await this.eligibility(client, account.accountId, postId);
    if (!check.post || check.reason) throw new ForbiddenException(check.reason ?? 'This post cannot be promoted.');
    let beneficiary: { offeringId: string; accountId: string; displayName: string; offeringName: string } | null = null;
    if (body.beneficiaryOfferingId !== undefined && body.beneficiaryOfferingId !== null && body.beneficiaryOfferingId !== '') {
      const offeringId = uuid(body.beneficiaryOfferingId, 'Beneficiary');
      const choice = (await this.beneficiaries(client, postId, check.post.account_id)).find((b) => b.offeringId === offeringId);
      if (!choice) throw new BadRequestException('The enquiry beneficiary must be the creator or a provider whose offering is attached to this post.');
      beneficiary = choice;
    }
    const { interests, hours, frequencyCap, placements } = this.whoSees(body, place, check.post.account_id === account.accountId);
    const multipliers = { clickMultiplier: settings.clickMultiplier, enquiryMultiplier: settings.enquiryMultiplier };
    const mult = maxMultiple(Boolean(beneficiary), multipliers);
    const guaranteed = guaranteedImpressions(budget, settings.baseImpressionMicros, mult);
    const measured = await this.audience(client, country, place?.name ?? null);
    let audienceProblem: string | null = null;
    // The owner's rule (M-226): what a budget buys comes from the prices alone, and the page says so
    // beside it, so a budget larger than last week's visits is no reason to refuse. A place that
    // almost nobody explores still is: nobody should pay to reach almost no one (M-099).
    if (settings.requireMeasuredAudience && measured.viewers < settings.minimumWeeklyViewers) {
      audienceProblem = this.tooQuiet(country, place, measured.viewers, settings);
    }
    return {
      postId, creatorId: check.post.account_id, country, place, budget, beneficiary, guaranteed, mult, multipliers, interests, hours, frequencyCap, placements,
      audience: { viewers: measured.viewers, measured: settings.requireMeasuredAudience, problem: audienceProblem },
    };
  }

  async quote(account: ActingAccount, value: unknown) {
    const { settings } = await loadPromotionSettings(this.db);
    const q = await this.prepare(this.db, account, value, settings);
    return {
      currency: settings.currency, budgetMinor: q.budget, baseImpressionMicros: settings.baseImpressionMicros, maxMultiple: q.mult, deliveryDays: settings.deliveryDays,
      guaranteedImpressions: q.guaranteed, audience: q.audience, beneficiary: q.beneficiary, targeting: { interests: q.interests, hours: q.hours, frequencyCap: q.frequencyCap, placements: q.placements }, checkout: await this.checkoutFor(account, settings),
    };
  }

  /** Saves a draft with the current terms. The review step then pays for it. */
  async create(account: ActingAccount, value: unknown) {
    const { settings } = await loadPromotionSettings(this.db);
    const id = await this.db.transaction(async (client) => {
      await client.query('SELECT 1 FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      if (!await this.isOwner(client, account)) throw new ForbiddenException('Only people who can post for this account can promote with it.');
      const q = await this.prepare(client, account, value, settings);
      if (q.audience.problem) throw new ConflictException(q.audience.problem);
      // What the summary on the screen said the budget buys. A draft with other terms is never made, so none can be paid unseen.
      const seen = (value as { seen?: Record<string, unknown> | null } | null)?.seen;
      if (seen && (seen.baseImpressionMicros !== settings.baseImpressionMicros || seen.maxMultiple !== q.mult || seen.deliveryDays !== settings.deliveryDays)) throw new ConflictException('Campaign terms or prices changed since you looked. Nothing was charged. Check them again, then pay.');
      const drafts = await client.query<{ n: string }>("SELECT count(*)::text AS n FROM promotion_campaigns WHERE payer_account_id=$1 AND status='draft'", [account.accountId]);
      if (Number(drafts.rows[0]?.n ?? 0) >= 10) throw new ConflictException('You have 10 unpaid drafts. Pay for or cancel one first.');
      const id = randomUUID();
      await client.query(`INSERT INTO promotion_campaigns(id,payer_account_id,payer_identity_id,post_id,creator_account_id,beneficiary_account_id,beneficiary_offering_id,country,place_id,currency,
          budget_minor,base_micros,click_multiplier,enquiry_multiplier,guaranteed_impressions,delivery_days,attribution_hours,extensions_allowed,audience_viewers,audience_measured,status,
          interests,hours,frequency_cap,placements)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,'draft',$21,$22,$23,$24)`,
        [id, account.accountId, account.identityId, q.postId, q.creatorId, q.beneficiary?.accountId ?? null, q.beneficiary?.offeringId ?? null, q.country, q.place?.id ?? null, settings.currency,
          q.budget, settings.baseImpressionMicros, settings.clickMultiplier, settings.enquiryMultiplier, q.guaranteed, settings.deliveryDays, settings.attributionHours, Math.min(settings.extensionsAllowed, 3),
          q.audience.viewers, q.audience.measured, q.interests, q.hours, q.frequencyCap, q.placements]);
      await audit(client, account.identityId, account.accountId, 'promotion.draft', id, { post: q.postId, budgetMinor: q.budget, country: q.country, place: q.place?.id ?? null, beneficiary: q.beneficiary?.offeringId ?? null });
      return id;
    });
    return this.campaign(account, id);
  }

  async campaign(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue, 'Campaign');
    const found = await this.db.query<CampaignRow>('SELECT * FROM promotion_campaigns WHERE id=$1 AND payer_account_id=$2', [id, account.accountId]);
    if (!found.rows[0]) throw new NotFoundException('Campaign not found.');
    return (await this.views(found.rows))[0];
  }

  /**
   * Pays for a draft: a labelled simulated payment on staging, otherwise a WooCommerce order.
   * The write limit is counted in the transaction that makes the payable order (M-065).
   */
  async checkout(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue, 'Campaign');
    const { settings } = await loadPromotionSettings(this.db);
    await requireSold(this.db, account, 'promotions');
    const closed = this.checkoutClosed(settings);
    if (closed) throw new ServiceUnavailableException(closed);
    const simulated = this.simulated();
    const prepared = await this.db.transaction(async (client) => {
      const found = await client.query<CampaignRow>('SELECT * FROM promotion_campaigns WHERE id=$1 AND payer_account_id=$2 FOR UPDATE', [id, account.accountId]);
      const row = found.rows[0];
      if (!row) throw new NotFoundException('Campaign not found.');
      if (row.status !== 'draft') throw new ConflictException('This campaign has already moved on.');
      if (!await this.isOwner(client, account)) throw new ForbiddenException('Only people who can post for this account can promote with it.');
      const check = await this.eligibility(client, account.accountId, row.post_id);
      if (check.reason) throw new ForbiddenException(check.reason);
      // Terms may have changed since the draft was priced: the member reviews them again.
      if (Number(row.base_micros) !== settings.baseImpressionMicros || row.click_multiplier !== settings.clickMultiplier || row.enquiry_multiplier !== settings.enquiryMultiplier || row.currency !== settings.currency || row.delivery_days !== settings.deliveryDays) {
        throw new ConflictException('Campaign terms or prices changed since this draft. Cancel it and start a new one.');
      }
      await enforceWriteLimit(client, account, 'checkout');
      await client.query("UPDATE promotion_campaigns SET status='awaiting_payment',simulated=$2,version=version+1,updated_at=now() WHERE id=$1", [id, simulated]);
      await audit(client, account.identityId, account.accountId, 'promotion.checkout', id, { budgetMinor: Number(row.budget_minor), currency: row.currency, simulated });
      const email = await client.query<{ email: string | null }>('SELECT email FROM identities WHERE id=$1', [account.identityId]);
      // M-109: receipts use the billing name the member gave, else the display name.
      const payer = await client.query<{ name: string }>('SELECT coalesce(billing_name,display_name) AS name FROM accounts WHERE id=$1', [account.accountId]);
      return { row, email: email.rows[0]?.email ?? null, name: payer.rows[0]?.name ?? account.displayName };
    });
    if (simulated) return this.campaign(account, id);
    const woo = this.woo()!;
    try {
      const order = await woo.createCampaignOrder({
        campaignId: id, accountId: account.accountId, environment: this.environment(), currency: prepared.row.currency,
        label: `Matlao promotion ${id.slice(0, 8)}`, amount: formatMinor(Number(prepared.row.budget_minor)), email: prepared.email, name: prepared.name,
      });
      await this.db.query('UPDATE promotion_campaigns SET woo_order_id=$2,payment_url=$3,updated_at=now() WHERE id=$1', [id, order.id, woo.paymentUrl(order)]);
    } catch {
      await this.db.query("UPDATE promotion_campaigns SET status='draft',updated_at=now() WHERE id=$1 AND status='awaiting_payment' AND woo_order_id IS NULL", [id]);
      throw new ServiceUnavailableException('The payment service did not answer. Nothing was charged; try again shortly.');
    }
    return this.campaign(account, id);
  }

  /**
   * Pays for a draft from the Matlao wallet (M-100). Needs no payment service, but real
   * money still needs the owner's approved price: only staging may spend at the placeholder.
   */
  async payFromWallet(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue, 'Campaign');
    const { settings } = await loadPromotionSettings(this.db);
    const { settings: wallet } = await loadWalletSettings(this.db);
    if (!settings.enabled) throw new ServiceUnavailableException('Promotions are paused by an admin.');
    if (!(wallet.enabled && wallet.payPromotions)) throw new ServiceUnavailableException('Paying for promotions from the wallet is paused by an admin.');
    if (!settings.basePriceApproved && this.mode() !== 'simulate') throw new ServiceUnavailableException('Campaign prices are waiting for the owner’s approval. Nothing can be bought yet.');
    if (wallet.currency !== settings.currency) throw new ConflictException('The wallet and campaign prices use different currencies.');
    await this.db.transaction(async (client) => {
      const row = await this.lockPayableDraft(client, account, id, settings);
      const paid = await walletDebit(client, { accountId: account.accountId, kind: 'promotion', amountMinor: Number(row.budget_minor), currency: row.currency, referenceType: 'promotion_campaign', referenceId: id, createdBy: account.identityId });
      await client.query("UPDATE promotion_campaigns SET status='in_review',paid_at=$2,simulated=$3,paid_from_wallet=true,version=version+1,updated_at=now() WHERE id=$1",
        [id, this.nowDate().toISOString(), paid.simulated]);
      await audit(client, account.identityId, account.accountId, 'promotion.paid', id, { wallet: true, simulated: paid.simulated, budgetMinor: Number(row.budget_minor) });
      await notify(client, account.accountId, `promotion:paid:${id}`, 'Campaign submitted for review', `Paid ${row.currency} ${formatMinor(Number(row.budget_minor))} from your wallet. Staff will review your campaign.`);
      return row.woo_order_id;
    }).then(async (orderId) => { if (orderId) await this.woo()?.cancelOrder(Number(orderId)).catch(() => undefined); });
    return this.campaign(account, id);
  }

  /** Locks a draft (or an unpaid checkout) of this payer and checks it can still be paid at today's prices. */
  private async lockPayableDraft(client: SqlClient, account: ActingAccount, id: string, settings: PromotionSettings): Promise<CampaignRow> {
    const found = await client.query<CampaignRow>('SELECT * FROM promotion_campaigns WHERE id=$1 AND payer_account_id=$2 FOR UPDATE', [id, account.accountId]);
    const row = found.rows[0];
    if (!row) throw new NotFoundException('Campaign not found.');
    if (row.status !== 'draft' && !(row.status === 'awaiting_payment' && !row.paid_at)) throw new ConflictException('This campaign has already moved on.');
    if (!await this.isOwner(client, account)) throw new ForbiddenException('Only people who can post for this account can promote with it.');
    const check = await this.eligibility(client, account.accountId, row.post_id);
    if (check.reason) throw new ForbiddenException(check.reason);
    if (Number(row.base_micros) !== settings.baseImpressionMicros || row.click_multiplier !== settings.clickMultiplier || row.enquiry_multiplier !== settings.enquiryMultiplier || row.currency !== settings.currency || row.delivery_days !== settings.deliveryDays) {
      throw new ConflictException('Campaign terms or prices changed since this draft. Cancel it and start a new one.');
    }
    await requireSold(client, account, 'promotions');
    if (row.status === 'draft') await enforceWriteLimit(client, account, 'checkout');
    return row;
  }

  // ---------- Monthly plan credit (M-131) ----------

  /**
   * Pays a draft in full from this month's plan credit. Not money: the credit only pays for
   * Promote and lapses at the month's end. The owner's approved price is still needed outside staging.
   */
  async payFromCredit(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue, 'Campaign');
    const { settings } = await loadPromotionSettings(this.db);
    if (!settings.enabled) throw new ServiceUnavailableException('Promotions are paused by an admin.');
    if (!settings.basePriceApproved && this.mode() !== 'simulate') throw new ServiceUnavailableException('Campaign prices are waiting for the owner’s approval. Nothing can be bought yet.');
    await this.db.transaction(async (client) => {
      const row = await this.lockPayableDraft(client, account, id, settings);
      const credit = await planCredit(client, account.accountId, this.nowDate(), true);
      if (credit.currency !== row.currency) throw new ConflictException('The plan credit and campaign prices use different currencies.');
      const budget = Number(row.budget_minor);
      if (credit.availableMinor < budget) {
        throw new ConflictException(credit.availableMinor > 0
          ? `This month’s Promote credit has ${credit.currency} ${formatMinor(credit.availableMinor)} left. Lower the budget to that, or pay another way.`
          : credit.reason ?? 'No Promote credit is left this month.');
      }
      await client.query('UPDATE promote_plan_credits SET used_minor=used_minor+$3,updated_at=now() WHERE account_id=$1 AND month=$2::date', [account.accountId, credit.month, budget]);
      await client.query("UPDATE promotion_campaigns SET status='in_review',paid_at=$2,simulated=false,paid_from_plan_credit=$3::date,version=version+1,updated_at=now() WHERE id=$1",
        [id, this.nowDate().toISOString(), credit.month]);
      await audit(client, account.identityId, account.accountId, 'promotion.paid', id, { planCredit: credit.month, budgetMinor: budget });
      await notify(client, account.accountId, `promotion:paid:${id}`, 'Campaign submitted for review', `Paid ${row.currency} ${formatMinor(budget)} from this month’s Promote credit. Staff will review your campaign.`);
      return row.woo_order_id;
    }).then(async (orderId) => { if (orderId) await this.woo()?.cancelOrder(Number(orderId)).catch(() => undefined); });
    return this.campaign(account, id);
  }

  // ---------- Several at once (M-108) ----------

  /** Several posts × several places, one campaign each with the same budget. */
  private bundleRequest(value: unknown) {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    if (!Array.isArray(body.postIds) || !body.postIds.length) throw new BadRequestException('Choose at least one post.');
    const postIds = Array.from(new Set(body.postIds.map((id) => uuid(id, 'Post'))));
    if (postIds.length > BUNDLE_POSTS) throw new BadRequestException(`Choose at most ${BUNDLE_POSTS} posts at once.`);
    if (!Array.isArray(body.targets) || !body.targets.length) throw new BadRequestException('Choose at least one place.');
    const seen = new Set<string>();
    const targets: { country: string; placeId: string | null }[] = [];
    for (const raw of body.targets) {
      const t = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
      const country = typeof t.country === 'string' ? t.country.trim().toUpperCase() : '';
      const placeId = t.placeId === undefined || t.placeId === null || t.placeId === '' ? null : uuid(t.placeId, 'Place');
      const key = country + '|' + (placeId ?? '');
      if (!seen.has(key)) { seen.add(key); targets.push({ country, placeId }); }
    }
    if (targets.length > BUNDLE_TARGETS) throw new BadRequestException(`Choose at most ${BUNDLE_TARGETS} places at once.`);
    if (postIds.length * targets.length > BUNDLE_MAX) throw new BadRequestException(`That makes ${postIds.length * targets.length} campaigns; the most at once is ${BUNDLE_MAX}.`);
    return { postIds, targets, budget: body.budget };
  }

  /** Everything the buyer of a bundle agrees to: each post and place, what it costs, and what that buys at which prices. */
  private bundleTerms(account: ActingAccount, prepared: { postId: string; country: string; place: { id: string } | null; budget: number; guaranteed: number }[], settings: PromotionSettings) {
    return {
      account: account.accountId, currency: settings.currency, baseMicros: settings.baseImpressionMicros, clickMultiplier: settings.clickMultiplier, days: settings.deliveryDays,
      campaigns: prepared.map((q) => ({ post: q.postId, country: q.country, place: q.place?.id ?? null, budget: q.budget, least: q.guaranteed })),
    };
  }

  /** What an earlier request with this confirmation bought, or null. The bundle's id is the confirmation's id. */
  private async boughtBefore(client: Pick<SqlClient, 'query'>, account: ActingAccount, id: string | null, value: unknown) {
    if (!id) return null;
    const row = (await client.query<{ payer_account_id: string; method: string; status: string; campaigns: number; total_minor: string; currency: string; simulated: boolean; payment_url: string | null }>(
      'SELECT payer_account_id,method,status,campaigns,total_minor::text,currency,simulated,payment_url FROM promotion_bundles WHERE id=$1', [id])).rows[0];
    if (!row) return null;
    if (row.payer_account_id !== account.accountId) throw changedSince(BUNDLE_WORDS.different, BUNDLE_WORDS.error);
    // One confirmation belongs to one purchase: other posts, places or budgets need their own.
    const asked = this.bundleRequest(value);
    const count = asked.postIds.length * asked.targets.length;
    const bought = await client.query<{ post_id: string; country: string; place_id: string | null }>('SELECT post_id,country,place_id FROM promotion_campaigns WHERE bundle_id=$1', [id]);
    const same = bought.rows.length === count && bought.rows.every((item) => asked.postIds.includes(item.post_id) && asked.targets.some((t) => t.country === item.country.trim() && t.placeId === item.place_id));
    if (!same || Number(row.total_minor) !== (parseMoneyMinor(asked.budget) ?? 0) * count) throw changedSince(BUNDLE_WORDS.different, BUNDLE_WORDS.error);
    if (row.status === 'cancelled') throw changedSince('That payment was cancelled. Nothing was charged. Check the price again, then pay.', BUNDLE_WORDS.error);
    return { bundleId: id, method: row.method, campaigns: row.campaigns, totalMinor: Number(row.total_minor), currency: row.currency, simulated: row.simulated, paymentUrl: row.payment_url, status: row.status };
  }

  /**
   * Prices every campaign of a bundle without saving anything, with the reason any one of
   * them can't run, so the member can drop it before paying.
   */
  async bundleQuote(account: ActingAccount, value: unknown) {
    const { settings } = await loadPromotionSettings(this.db);
    const request = this.bundleRequest(value);
    const items = [];
    const prepared = [];
    for (const postId of request.postIds) {
      for (const target of request.targets) {
        try {
          const q = await this.prepare(this.db, account, { postId, country: target.country, placeId: target.placeId, budget: request.budget }, settings);
          prepared.push(q);
          items.push({ postId, country: q.country, placeId: target.placeId, place: q.place, budgetMinor: q.budget, guaranteedImpressions: q.guaranteed, problem: q.audience.problem });
        } catch (error) {
          items.push({ postId, country: target.country, placeId: target.placeId, place: null, budgetMinor: 0, guaranteedImpressions: 0, problem: error instanceof Error ? error.message : 'This campaign cannot run.' });
        }
      }
    }
    const ok = items.filter((item) => !item.problem);
    const wallet = await walletBalance(this.db, account.accountId);
    return { currency: settings.currency, baseImpressionMicros: settings.baseImpressionMicros, clickMultiplier: settings.clickMultiplier, deliveryDays: settings.deliveryDays, items, campaigns: ok.length, totalMinor: ok.reduce((sum, item) => sum + item.budgetMinor, 0), walletMinor: wallet.balanceMinor,
      agreed: stamp(this.bundleTerms(account, prepared, settings), this.now()), checkout: await this.checkoutFor(account, settings) };
  }

  /**
   * Buys every campaign of a bundle in one payment (M-108), all or nothing. Everything is
   * prepaid (owner, 14 Dec): from the wallet the campaigns go straight to review; by card or
   * mobile money they wait, like a single campaign, until the one WooCommerce order is read
   * back as paid (or, on staging, a labelled simulated payment). Each is a normal campaign.
   * `value.agreed` is the stamp of the quote the buyer saw: everything is worked out again, and
   * any difference buys and charges nothing. A repeated request answers with the first purchase.
   */
  async buyBundle(account: ActingAccount, value: unknown, method: 'wallet' | 'checkout') {
    const first = await this.boughtBefore(this.db, account, agreedId(value), value);
    if (first) return { ...first, walletMinor: (await walletBalance(this.db, account.accountId)).balanceMinor };
    await requireSold(this.db, account, 'promotions');
    const { settings } = await loadPromotionSettings(this.db);
    if (method === 'wallet') {
      const { settings: wallet } = await loadWalletSettings(this.db);
      if (!settings.enabled) throw new ServiceUnavailableException('Promotions are paused by an admin.');
      if (!(wallet.enabled && wallet.payPromotions)) throw new ServiceUnavailableException('Paying for promotions from the wallet is paused by an admin.');
      if (!settings.basePriceApproved && this.mode() !== 'simulate') throw new ServiceUnavailableException('Campaign prices are waiting for the owner’s approval. Nothing can be bought yet.');
      if (wallet.currency !== settings.currency) throw new ConflictException('The wallet and campaign prices use different currencies.');
    } else {
      const closed = this.checkoutClosed(settings);
      if (closed) throw new ServiceUnavailableException(closed);
    }
    const request = this.bundleRequest(value);
    const agreed = readAgreed(value, true, this.now(), BUNDLE_WORDS)!;
    const simulatedCheckout = method === 'checkout' && this.simulated();
    const done = await this.db.transaction(async (client) => {
      await client.query('SELECT 1 FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      if (!await this.isOwner(client, account)) throw new ForbiddenException('Only people who can post for this account can promote with it.');
      const twice = await this.boughtBefore(client, account, agreed.id, value);
      if (twice) return { twice };
      const prepared = [];
      for (const postId of request.postIds) {
        for (const target of request.targets) {
          const q = await this.prepare(client, account, { postId, country: target.country, placeId: target.placeId, budget: request.budget }, settings);
          if (q.audience.problem) throw new ConflictException(`${target.placeId ? q.place?.name : settings.countries[q.country]}: ${q.audience.problem} Remove it and try again.`);
          prepared.push(q);
        }
      }
      requireSame(agreed, this.bundleTerms(account, prepared, settings), BUNDLE_WORDS);
      const total = prepared.reduce((sum, q) => sum + q.budget, 0);
      if (method === 'wallet') {
        const held = await walletBalance(client, account.accountId);
        if (held.balanceMinor < total) throw new ConflictException(`These ${prepared.length} campaigns cost ${settings.currency} ${formatMinor(total)}; your wallet has ${settings.currency} ${formatMinor(held.balanceMinor)}. Lower the budget or choose fewer.`);
      }
      await enforceWriteLimit(client, account, 'checkout');
      const bundleId = agreed.id;
      const at = this.nowDate().toISOString();
      await client.query(`INSERT INTO promotion_bundles(id,payer_account_id,currency,total_minor,campaigns,method,status,simulated)
        VALUES($1,$2,$3,$4,$5,$6,'awaiting_payment',$7)`, [bundleId, account.accountId, settings.currency, total, prepared.length, method, simulatedCheckout]);
      let simulated = simulatedCheckout;
      for (const q of prepared) {
        const id = randomUUID();
        await client.query(`INSERT INTO promotion_campaigns(id,payer_account_id,payer_identity_id,post_id,creator_account_id,beneficiary_account_id,beneficiary_offering_id,country,place_id,currency,
            budget_minor,base_micros,click_multiplier,enquiry_multiplier,guaranteed_impressions,delivery_days,attribution_hours,extensions_allowed,audience_viewers,audience_measured,status,note,bundle_id,simulated)
          VALUES($1,$2,$3,$4,$5,NULL,NULL,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
          [id, account.accountId, account.identityId, q.postId, q.creatorId, q.country, q.place?.id ?? null, settings.currency,
            q.budget, settings.baseImpressionMicros, settings.clickMultiplier, settings.enquiryMultiplier, q.guaranteed, settings.deliveryDays, settings.attributionHours, Math.min(settings.extensionsAllowed, 3),
            q.audience.viewers, q.audience.measured, method === 'wallet' ? 'draft' : 'awaiting_payment',
            `One of ${prepared.length} campaigns bought together (${bundleId.slice(0, 8)}).`, bundleId, simulatedCheckout]);
        if (method === 'wallet') {
          const paid = await walletDebit(client, { accountId: account.accountId, kind: 'promotion', amountMinor: q.budget, currency: settings.currency, referenceType: 'promotion_campaign', referenceId: id, createdBy: account.identityId });
          simulated ||= paid.simulated;
          await client.query("UPDATE promotion_campaigns SET status='in_review',paid_at=$2,simulated=$3,paid_from_wallet=true,version=version+1,updated_at=now() WHERE id=$1", [id, at, paid.simulated]);
          await audit(client, account.identityId, account.accountId, 'promotion.paid', id, { wallet: true, simulated: paid.simulated, budgetMinor: q.budget, bundle: bundleId });
        }
      }
      if (method === 'wallet') {
        await client.query("UPDATE promotion_bundles SET status='paid',paid_at=$2,simulated=$3,updated_at=now() WHERE id=$1", [bundleId, at, simulated]);
        await notify(client, account.accountId, `promotion:bundle:${bundleId}`, `${prepared.length} campaigns submitted for review`, `Paid ${settings.currency} ${formatMinor(total)} from your wallet for ${prepared.length} campaign${prepared.length === 1 ? '' : 's'}. Staff will review each one.`);
      } else {
        await audit(client, account.identityId, account.accountId, 'promotion.bundle_checkout', bundleId, { campaigns: prepared.length, totalMinor: total, simulated: simulatedCheckout });
      }
      const email = await client.query<{ email: string | null }>('SELECT email FROM identities WHERE id=$1', [account.identityId]);
      const payer = await client.query<{ name: string }>('SELECT coalesce(billing_name,display_name) AS name FROM accounts WHERE id=$1', [account.accountId]);
      return { bundleId, campaigns: prepared.length, totalMinor: total, currency: settings.currency, simulated, email: email.rows[0]?.email ?? null, name: payer.rows[0]?.name ?? account.displayName };
    });
    if ('twice' in done && done.twice) return { ...done.twice, walletMinor: (await walletBalance(this.db, account.accountId)).balanceMinor };
    let paymentUrl: string | null = null;
    if (method === 'checkout' && !simulatedCheckout) {
      const woo = this.woo()!;
      try {
        const order = await woo.createBundleOrder({
          bundleId: done.bundleId, accountId: account.accountId, environment: this.environment(), currency: done.currency,
          label: `Matlao promotions: ${done.campaigns} campaign${done.campaigns === 1 ? '' : 's'} (${done.bundleId.slice(0, 8)})`, amount: formatMinor(done.totalMinor), email: done.email, name: done.name,
        });
        paymentUrl = woo.paymentUrl(order);
        await this.db.query('UPDATE promotion_bundles SET woo_order_id=$2,payment_url=$3,updated_at=now() WHERE id=$1', [done.bundleId, order.id, paymentUrl]);
        await this.db.query('UPDATE promotion_campaigns SET payment_url=$2,updated_at=now() WHERE bundle_id=$1', [done.bundleId, paymentUrl]);
      } catch {
        await this.db.query("UPDATE promotion_bundles SET status='cancelled',note='The payment service did not answer.',updated_at=now() WHERE id=$1", [done.bundleId]);
        await this.db.query("UPDATE promotion_campaigns SET status='cancelled',updated_at=now() WHERE bundle_id=$1 AND status='awaiting_payment'", [done.bundleId]);
        throw new ServiceUnavailableException('The payment service did not answer. Nothing was charged; try again shortly.');
      }
    }
    const left = await walletBalance(this.db, account.accountId);
    return { bundleId: done.bundleId, method, campaigns: done.campaigns, totalMinor: done.totalMinor, currency: done.currency, simulated: done.simulated, paymentUrl, walletMinor: left.balanceMinor,
      status: method === 'wallet' ? 'paid' : 'awaiting_payment' };
  }

  /** Kept for callers of the wallet route. */
  payBundleFromWallet(account: ActingAccount, value: unknown) { return this.buyBundle(account, value, 'wallet'); }

  /** Staging only: the labelled simulated payment for a whole checkout bundle (M-056, M-108). */
  async simulateBundle(account: ActingAccount, idValue: unknown) {
    if (this.mode() !== 'simulate') throw new ForbiddenException('Simulated payments are only available on staging.');
    const id = uuid(idValue, 'Bundle');
    const at = this.nowDate().toISOString();
    const count = await this.db.transaction(async (client) => {
      const moved = await client.query("UPDATE promotion_bundles SET status='paid',paid_at=$3,updated_at=now() WHERE id=$1 AND payer_account_id=$2 AND simulated=true AND status='awaiting_payment' RETURNING campaigns",
        [id, account.accountId, at]);
      if (!moved.rows[0]) throw new ConflictException('This payment can no longer be simulated.');
      const campaigns = await client.query<{ id: string }>("UPDATE promotion_campaigns SET status='in_review',paid_at=$2,version=version+1,updated_at=now() WHERE bundle_id=$1 AND status='awaiting_payment' RETURNING id", [id, at]);
      for (const row of campaigns.rows) await audit(client, account.identityId, account.accountId, 'promotion.paid', row.id, { simulated: true, bundle: id });
      await notify(client, account.accountId, `promotion:bundle:${id}`, `${campaigns.rows.length} campaigns submitted for review`, 'Simulated payment recorded (staging, no money moved). Staff will review each campaign.');
      return campaigns.rows.length;
    });
    return { bundleId: id, status: 'paid', campaigns: count };
  }

  /** Reads back a checkout bundle's one WooCommerce order: paid moves every campaign to review together. */
  private async reconcileBundleOrder(orderId: number): Promise<string | null> {
    const found = await this.db.query<{ id: string; payer_account_id: string; currency: string; total_minor: string; campaigns: number; status: string; paid_at: Date | string | null }>(
      'SELECT id,payer_account_id,currency,total_minor::text,campaigns,status,paid_at FROM promotion_bundles WHERE woo_order_id=$1', [orderId]);
    const bundle = found.rows[0];
    if (!bundle) return null;
    const woo = this.woo();
    if (!woo) return 'not_connected';
    let order: WooOrder;
    try { order = await woo.getOrder(orderId); } catch { return 'unavailable'; }
    const review = async (note: string) => {
      await this.db.query("UPDATE promotion_bundles SET status='needs_review',note=$2,updated_at=now() WHERE id=$1 AND status IN ('awaiting_payment','cancelled')", [bundle.id, note]);
      await this.db.query("UPDATE promotion_campaigns SET status='needs_review',note=$2,updated_at=now() WHERE bundle_id=$1 AND status IN ('awaiting_payment','cancelled')", [bundle.id, note]);
      return 'needs_review';
    };
    if (metaValue(order, '_matlao_promotion_bundle') !== bundle.id) return review('The WooCommerce order does not carry this bundle.');
    if (bundle.status === 'awaiting_payment') {
      if (DEAD_STATUSES.has(order.status)) {
        await this.db.query("UPDATE promotion_bundles SET status='cancelled',note=$2,updated_at=now() WHERE id=$1 AND status='awaiting_payment'", [bundle.id, `WooCommerce order ${order.status}.`]);
        await this.db.query("UPDATE promotion_campaigns SET status='cancelled',note=$2,updated_at=now() WHERE bundle_id=$1 AND status='awaiting_payment'", [bundle.id, `WooCommerce order ${order.status}.`]);
        return order.status;
      }
      if (!PAID_STATUSES.has(order.status)) return order.status;
      const total = Math.round(Number(order.total) * 100);
      if (order.currency !== bundle.currency || total !== Number(bundle.total_minor)) return review(`Paid ${order.currency} ${order.total} does not match the ${bundle.campaigns} campaigns' total ${bundle.currency} ${formatMinor(Number(bundle.total_minor))}. Refund it in WooCommerce.`);
      const moved = await this.db.transaction(async (client) => {
        const paid = await client.query("UPDATE promotion_bundles SET status='paid',paid_at=now(),updated_at=now() WHERE id=$1 AND status='awaiting_payment' RETURNING id", [bundle.id]);
        if (!paid.rows[0]) return 0;
        const rows = await client.query<{ id: string }>("UPDATE promotion_campaigns SET status='in_review',paid_at=now(),version=version+1,updated_at=now() WHERE bundle_id=$1 AND status='awaiting_payment' RETURNING id", [bundle.id]);
        for (const row of rows.rows) await audit(client, null, bundle.payer_account_id, 'promotion.paid', row.id, { order: orderId, bundle: bundle.id, method: order.payment_method_title ?? null });
        await notify(client, bundle.payer_account_id, `promotion:bundle:${bundle.id}`, `${rows.rows.length} campaigns submitted for review`, 'Payment received. Staff will review each campaign; delivery starts when it is approved.');
        return rows.rows.length;
      });
      return moved ? 'paid' : 'already_handled';
    }
    if (PAID_STATUSES.has(order.status) && !bundle.paid_at && bundle.status === 'cancelled') return review('Paid after the campaigns were cancelled. Refund it in WooCommerce.');
    return 'already_handled';
  }

  /** Staging only: v10's labelled simulated payment, recorded on the server (M-056). */
  async simulatePayment(account: ActingAccount, idValue: unknown) {
    if (this.mode() !== 'simulate') throw new ForbiddenException('Simulated payments are only available on staging.');
    const id = uuid(idValue, 'Campaign');
    const bundled = await this.db.query<{ bundle_id: string | null }>('SELECT bundle_id FROM promotion_campaigns WHERE id=$1 AND payer_account_id=$2', [id, account.accountId]);
    if (bundled.rows[0]?.bundle_id) { await this.simulateBundle(account, bundled.rows[0].bundle_id); return this.campaign(account, id); }
    const moved = await this.db.query("UPDATE promotion_campaigns SET status='in_review',paid_at=$3,version=version+1,updated_at=now() WHERE id=$1 AND payer_account_id=$2 AND simulated=true AND status='awaiting_payment' RETURNING id",
      [id, account.accountId, this.nowDate().toISOString()]);
    if (!moved.rows[0]) throw new ConflictException('This payment can no longer be simulated.');
    await audit(this.db, account.identityId, account.accountId, 'promotion.paid', id, { simulated: true });
    await notify(this.db, account.accountId, `promotion:paid:${id}`, 'Campaign submitted for review', 'Simulated payment recorded (staging, no money moved). Staff will review your campaign.');
    return this.campaign(account, id);
  }

  async cancel(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue, 'Campaign');
    // Campaigns bought together share one payment: cancelling one unpaid campaign cancels them all (M-108).
    const bundled = await this.db.query<{ bundle_id: string | null; status: string }>('SELECT bundle_id,status FROM promotion_campaigns WHERE id=$1 AND payer_account_id=$2', [id, account.accountId]);
    if (bundled.rows[0]?.bundle_id && bundled.rows[0].status === 'awaiting_payment') {
      const bundleId = bundled.rows[0].bundle_id;
      const order = await this.db.query<{ woo_order_id: string | null }>("UPDATE promotion_bundles SET status='cancelled',updated_at=now() WHERE id=$1 AND status='awaiting_payment' RETURNING woo_order_id", [bundleId]);
      await this.db.query("UPDATE promotion_campaigns SET status='cancelled',version=version+1,updated_at=now() WHERE bundle_id=$1 AND status='awaiting_payment'", [bundleId]);
      await audit(this.db, account.identityId, account.accountId, 'promotion.bundle_cancelled', bundleId, { from: id });
      if (order.rows[0]?.woo_order_id) await this.woo()?.cancelOrder(Number(order.rows[0].woo_order_id)).catch(() => undefined);
      return this.campaign(account, id);
    }
    const moved = await this.db.query<{ woo_order_id: string | null }>("UPDATE promotion_campaigns SET status='cancelled',version=version+1,updated_at=now() WHERE id=$1 AND payer_account_id=$2 AND status IN ('draft','awaiting_payment') RETURNING woo_order_id", [id, account.accountId]);
    if (!moved.rows[0]) throw new ConflictException('Only unpaid campaigns can be cancelled. A paid campaign runs until its budget is used; extend it if delivery ends with budget left.');
    await audit(this.db, account.identityId, account.accountId, 'promotion.cancelled', id, {});
    if (moved.rows[0].woo_order_id) await this.woo()?.cancelOrder(Number(moved.rows[0].woo_order_id)).catch(() => undefined);
    return this.campaign(account, id);
  }

  /**
   * Extension, instead of a refund (owner, M-099): when delivery ends with budget left, the
   * payer runs the campaign for another set of days at the same budget, until it is used.
   * The cap is the current admin setting (the per-campaign column predates M-099 and stops at 3).
   */
  async extend(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue, 'Campaign');
    const now = this.now();
    const { settings } = await loadPromotionSettings(this.db);
    await this.db.transaction(async (client) => {
      const found = await client.query<CampaignRow>('SELECT * FROM promotion_campaigns WHERE id=$1 AND payer_account_id=$2 FOR UPDATE', [id, account.accountId]);
      const row = found.rows[0];
      if (!row) throw new NotFoundException('Campaign not found.');
      if (!['ended', 'settled'].includes(row.status) || row.refund_reason === 'suspended' || row.refund_status === 'credited') throw new ConflictException('Only a campaign whose delivery has ended can be extended.');
      if (row.extensions_used >= Math.max(settings.extensionsAllowed, row.extensions_allowed)) throw new ConflictException('This campaign has used all its extensions. Contact Matlao support about the rest of the budget.');
      const s = (await this.stats(client, [id])).get(id)!;
      const mult = maxMultiple(Boolean(row.beneficiary_offering_id), { clickMultiplier: row.click_multiplier, enquiryMultiplier: row.enquiry_multiplier });
      if (!canAdmit(balance(Number(row.budget_minor), s.spent, s.openImpressions, s.openCharged, Number(row.base_micros), mult), Number(row.base_micros), mult)) throw new ConflictException('The whole budget has been used, so there is nothing left to extend.');
      const check = await this.eligibility(client, row.payer_account_id, row.post_id);
      if (check.reason) throw new ForbiddenException(check.reason);
      await client.query(`UPDATE promotion_campaigns SET status='active',ends_at=$2,ended_at=NULL,settled_at=NULL,refund_minor=NULL,refund_reason=NULL,refund_status='none',
          extensions_used=extensions_used+1,version=version+1,updated_at=now() WHERE id=$1`,
        [id, new Date(now + row.delivery_days * DAY).toISOString()]);
      await audit(client, account.identityId, account.accountId, 'promotion.extended', id, { days: row.delivery_days, unspentMicros: Number(row.budget_minor) * MICROS_PER_MINOR - s.spent });
    });
    return this.campaign(account, id);
  }

  /**
   * "Change who sees it" (owner, M-226): the payer moves a running promotion, or one with budget
   * left, to another audience. The post, the budget, the prices and everything already counted
   * and charged stay as they are, so nothing is paid and staff need not check the post again.
   */
  async changeAudience(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuid(idValue, 'Campaign');
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const { settings } = await loadPromotionSettings(this.db);
    await this.db.transaction(async (client) => {
      const found = await client.query<CampaignRow>('SELECT * FROM promotion_campaigns WHERE id=$1 AND payer_account_id=$2 FOR UPDATE', [id, account.accountId]);
      const row = found.rows[0];
      if (!row) throw new NotFoundException('Campaign not found.');
      if (!await this.isOwner(client, account)) throw new ForbiddenException('Only people who can post for this account can change its promotions.');
      const s = (await this.stats(client, [id])).get(id)!;
      if (row.status !== 'active' && !this.extendable(row, s, settings.extensionsAllowed)) throw new ConflictException('Only a promotion that is running, or has budget left to use, can be shown to other people.');
      const { country, place } = await this.whereShown(client, body, settings);
      const next = this.whoSees(body, place, row.creator_account_id === row.payer_account_id);
      const before = { country: row.country, place: row.place_id, interests: row.interests ?? [], hours: row.hours ?? [], frequencyCap: row.frequency_cap ?? 7, placements: row.placements ?? ['search', 'feed'] };
      const after = { country, place: place?.id ?? null, ...next };
      const same = (a: typeof after) => JSON.stringify([a.country, a.place, [...a.interests].sort(), [...a.hours].sort((x, y) => x - y), a.frequencyCap, [...a.placements].sort()]);
      if (same(before) === same(after)) return;
      const measured = await this.audience(client, country, place?.name ?? null);
      // The same check as before paying, for a new place. Going from an area to its own country is never narrower.
      const moved = country !== row.country || after.place !== row.place_id;
      const wider = country === row.country && !place;
      if (moved && !wider && settings.requireMeasuredAudience && measured.viewers < settings.minimumWeeklyViewers) throw new ConflictException(this.tooQuiet(country, place, measured.viewers, settings));
      await enforceWriteLimit(client, account, 'draft');
      await client.query(`UPDATE promotion_campaigns SET country=$2,place_id=$3,interests=$4,hours=$5,frequency_cap=$6,placements=$7,audience_viewers=$8,version=version+1,updated_at=now() WHERE id=$1`,
        [id, country, after.place, next.interests, next.hours, next.frequencyCap, next.placements, measured.viewers]);
      await audit(client, account.identityId, account.accountId, 'promotion.audience_changed', id, { before, after, impressions: s.impressions });
    });
    return this.campaign(account, id);
  }

  /** Budget is left and the payer may still run it (M-099). */
  private extendable(row: CampaignRow, s: Stats, cap: number): boolean {
    const mult = maxMultiple(Boolean(row.beneficiary_offering_id), { clickMultiplier: row.click_multiplier, enquiryMultiplier: row.enquiry_multiplier });
    const base = Number(row.base_micros);
    return (row.status === 'ended' || row.status === 'settled') && row.refund_reason !== 'suspended' && row.refund_status !== 'credited' && row.extensions_used < Math.max(cap, row.extensions_allowed)
      && canAdmit(balance(Number(row.budget_minor), s.spent, s.openImpressions, s.openCharged, base, mult), base, mult);
  }

  /** Fewer views than the fewest its budget buys, for the share of its days that has passed. Said after the first full day. */
  private slow(row: CampaignRow, s: Stats): boolean {
    const total = row.delivery_days * (1 + row.extensions_used) * DAY;
    const passed = row.status === 'active' && row.ends_at ? total - Math.max(0, new Date(row.ends_at).getTime() - this.now()) : total;
    return passed >= DAY && s.impressions < row.guaranteed_impressions * Math.min(1, passed / total);
  }

  /**
   * How many visits in the last weeks could have shown this campaign to each of these audiences, a
   * person once a day. Only openings that can carry it count: an Explore opening without a search or
   * filter shows nothing paid, and the payer's and creator's own visits never count as views. One
   * query for all of them.
   */
  private async countedFor(row: CampaignRow, days: number, asked: { audience: { interests: string[]; hours: number[]; placements: Placement[] }; area: string | null }[]): Promise<number[]> {
    const list = asked.map(({ audience, area }, i) => ({ i, surfaces: audience.placements.map((item) => (item === 'search' ? 'explore' : item)), area: (area ?? '').toLowerCase(), hours: audience.hours, narrow: audience.interests.length > 0 }));
    const rows = await this.db.query<{ i: number; n: number }>(
      `WITH fans AS (
         SELECT 'a:'||x.account_id AS key FROM (
           SELECT e.account_id, e.subject_id AS post_id FROM analytics_events e WHERE cardinality($5::text[])>0 AND e.account_id IS NOT NULL AND e.name='post_viewed' AND e.created_at>$6
           UNION SELECT s.account_id, s.post_id FROM post_saves s WHERE cardinality($5::text[])>0 AND s.created_at>$7) x
         JOIN posts p ON p.id=x.post_id WHERE p.style_category = ANY($5::text[]))
       SELECT k.i, count(DISTINCT (t.day,t.viewer_key))::int AS n
       FROM jsonb_to_recordset($1::jsonb) AS k(i int, surfaces jsonb, area text, hours jsonb, narrow boolean)
       JOIN ad_traffic t ON t.day>=$2 AND t.country=$3 AND k.surfaces ? t.surface AND (k.area='' OR t.area=k.area)
         AND (jsonb_array_length(k.hours)=0 OR k.hours @> to_jsonb(t.hour::int)) AND (t.surface<>'explore' OR t.scope='filtered')
         AND NOT t.viewer_key = ANY($4::text[]) AND (NOT k.narrow OR t.viewer_key IN (SELECT key FROM fans))
       GROUP BY k.i`,
      [JSON.stringify(list), this.day(this.now() - days * DAY), row.country, [`a:${row.payer_account_id}`, `a:${row.creator_account_id}`], row.interests ?? [],
        new Date(this.now() - 30 * DAY).toISOString(), new Date(this.now() - 90 * DAY).toISOString()]);
    const counted = new Map(rows.rows.map((item) => [item.i, item.n]));
    return list.map(({ i }) => counted.get(i) ?? 0);
  }

  /**
   * Ways to reach more people for each slow promotion of this payer (owner, M-226). A change is
   * named only when Matlao's own counts of the last weeks show more views for it than for the
   * audience chosen now; each answer holds the whole audience to send to changeAudience.
   */
  async audienceIdeas(account: ActingAccount) {
    const { settings } = await loadPromotionSettings(this.db);
    if (!await this.isOwner(this.db, account)) return { campaigns: [] };
    const found = await this.db.query<CampaignRow & { place_name: string | null }>(
      `SELECT c.*,p.name AS place_name FROM promotion_campaigns c LEFT JOIN places p ON p.id=c.place_id
       WHERE c.payer_account_id=$1 AND c.status IN ('active','ended','settled') ORDER BY (c.status='active') DESC, c.created_at DESC LIMIT 20`, [account.accountId]);
    if (!found.rows.length) return { campaigns: [] };
    const stats = await this.stats(this.db, found.rows.map((row) => row.id));
    const slow = found.rows.filter((row) => this.slow(row, stats.get(row.id)!) && (row.status === 'active' || this.extendable(row, stats.get(row.id)!, settings.extensionsAllowed))).slice(0, 5);
    if (!slow.length) return { campaigns: [] };
    const { settings: ads } = await loadAdsSettings(this.db);
    const campaigns = [];
    for (const row of slow) {
      type Audience = { country: string; placeId: string | null; interests: string[]; hours: number[]; frequencyCap: number; placements: Placement[] };
      const now: Audience = { country: row.country, placeId: row.place_id, interests: row.interests ?? [], hours: row.hours ?? [], frequencyCap: row.frequency_cap ?? 7, placements: row.placements ?? ['search', 'feed'] };
      const tries: { kind: 'country' | 'place' | 'interests' | 'hours' | 'placements' | 'widest'; name: string | null; added?: Placement[]; audience: Audience; area: string | null }[] = [];
      const area = row.place_name;
      // Only Explore knows which area somebody looks at, so an area promotion can show nowhere else.
      const inExplore = Array.from(new Set<Placement>([...now.placements, 'search']));
      if (now.placeId) {
        tries.push({ kind: 'country', name: settings.countries[now.country] ?? now.country, audience: { ...now, placeId: null, placements: inExplore }, area: null });
        const busier = await this.db.query<{ id: string; name: string }>(
          `SELECT p.id,p.name FROM (SELECT area,count(DISTINCT viewer_key) AS n FROM promotion_audience WHERE country=$1 AND area<>'' AND area<>lower($2) AND day>$3 GROUP BY area HAVING count(DISTINCT viewer_key)>=$4) a
           JOIN places p ON lower(p.name)=a.area AND p.country_code=$1 AND p.status='approved' ORDER BY a.n DESC,p.is_fine DESC,p.id LIMIT 1`,
          [now.country, area ?? '', this.day(this.now() - 7 * DAY), Math.max(1, settings.minimumWeeklyViewers)]);
        const place = busier.rows[0];
        if (place) tries.push({ kind: 'place', name: place.name, audience: { ...now, placeId: place.id, placements: inExplore }, area: place.name });
      }
      const kept: Audience = now.placeId ? { ...now, placements: inExplore } : now;
      if (now.interests.length) tries.push({ kind: 'interests', name: null, audience: { ...kept, interests: [] }, area });
      if (now.hours.length) tries.push({ kind: 'hours', name: null, audience: { ...kept, hours: [] }, area });
      const added = PLACEMENTS.filter((item) => !now.placements.includes(item) && (!now.placeId || item === 'search') && (item !== 'people' || row.creator_account_id === row.payer_account_id));
      if (added.length) tries.push({ kind: 'placements', name: null, added, audience: { ...now, placements: [...now.placements, ...added] }, area });
      if (tries.length > 1 || now.placeId) tries.push({ kind: 'widest', name: settings.countries[now.country] ?? now.country, area: null, audience: { country: now.country, placeId: null, interests: [], hours: [], frequencyCap: now.frequencyCap,
        placements: PLACEMENTS.filter((item) => item !== 'people' || row.creator_account_id === row.payer_account_id) } });
      const [today, ...views] = tries.length ? await this.countedFor(row, ads.trafficDays, [{ audience: now, area }, ...tries]) : [0];
      // A clear difference only: a handful of visits is chance, not a better place.
      const better = tries.filter((_, index) => views[index] >= today + 5 && views[index] >= today * 1.25);
      // Two narrow choices can each hide the people the other would let in; then all of them are widened at once.
      const single = better.filter((idea) => idea.kind !== 'widest');
      const ideas = (single.length ? single : better).map(({ area: _area, ...idea }) => idea);
      campaigns.push({ campaignId: row.id, ideas });
    }
    return { campaigns };
  }

  /**
   * Bookings a promotion led to (the owner, 31 Dec 2026): a member who saw it booked one of the payer's own services within
   * the promotion's window (`attributionHours`) and paid the booking fee. Only counted, never charged, and read from the
   * bookings themselves, so one that is refunded later leaves the count. Null when the payer promotes somebody else's
   * post or service, because another seller's bookings are that seller's business, and when they take no bookings.
   */
  private async bookingsFrom(ids: string[]): Promise<Map<string, number>> {
    const rows = await this.db.query<{ id: string; bookable: boolean; n: string }>(
      `SELECT c.id,EXISTS (SELECT 1 FROM content_offerings o JOIN offering_booking_fees f ON f.offering_id=o.id AND f.enabled WHERE o.account_id=c.payer_account_id AND o.kind='service' AND o.status='active') AS bookable,
         (SELECT count(*) FROM bookings b WHERE b.seller_account_id=c.payer_account_id AND b.paid_at IS NOT NULL AND b.status = ANY($2::text[])
            AND b.created_at>=c.starts_at AND b.created_at<c.ends_at+make_interval(hours => c.attribution_hours)
            AND EXISTS (SELECT 1 FROM promotion_impressions i WHERE i.campaign_id=c.id AND i.viewer_account_id=b.client_account_id AND i.at<=b.created_at AND i.window_ends_at>b.created_at))::text AS n
       FROM promotion_campaigns c
       WHERE c.id = ANY($1::uuid[]) AND c.payer_account_id IN (c.creator_account_id,c.beneficiary_account_id)`,
      // A payment that did not match the fee is with staff, so it is no paid booking yet.
      [ids, COUNTED_STATUSES.filter((status) => status !== 'needs_review')]);
    return new Map(rows.rows.filter((row) => row.bookable || Number(row.n) > 0).map((row) => [row.id, Number(row.n)]));
  }

  private async views(rows: CampaignRow[]) {
    if (!rows.length) return [];
    const booked = await this.bookingsFrom(rows.map((row) => row.id));
    const stats = await this.stats(this.db, rows.map((row) => row.id));
    const extra = await this.db.query<{ id: string; caption: string; creator_name: string; place_name: string | null; beneficiary_name: string | null; offering_name: string | null }>(
      `SELECT c.id,p.caption,creator.display_name AS creator_name,tp.name AS place_name,b.display_name AS beneficiary_name,o.name AS offering_name
       FROM promotion_campaigns c JOIN posts p ON p.id=c.post_id JOIN accounts creator ON creator.id=c.creator_account_id
       LEFT JOIN places tp ON tp.id=c.place_id LEFT JOIN accounts b ON b.id=c.beneficiary_account_id LEFT JOIN content_offerings o ON o.id=c.beneficiary_offering_id
       WHERE c.id = ANY($1::uuid[])`, [rows.map((row) => row.id)]);
    const names = new Map(extra.rows.map((row) => [row.id, row]));
    const extensionCap = (await loadPromotionSettings(this.db)).settings.extensionsAllowed;
    return rows.map((row) => {
      const s = stats.get(row.id)!;
      const n = names.get(row.id);
      const base = Number(row.base_micros);
      const mult = maxMultiple(Boolean(row.beneficiary_offering_id), { clickMultiplier: row.click_multiplier, enquiryMultiplier: row.enquiry_multiplier });
      const b = balance(Number(row.budget_minor), s.spent, s.openImpressions, s.openCharged, base, mult);
      const endsAt = row.ends_at ? new Date(row.ends_at).getTime() : null;
      const canExtend = this.extendable(row, s, extensionCap);
      return {
        id: row.id, status: row.status, statusLabel: STATUS_LABEL[row.status], simulated: row.simulated,
        post: { id: row.post_id, title: title(n?.caption ?? ''), creator: { id: row.creator_account_id, displayName: n?.creator_name ?? '' } },
        country: row.country, place: row.place_id ? { id: row.place_id, name: n?.place_name ?? '' } : null,
        beneficiary: row.beneficiary_offering_id ? { accountId: row.beneficiary_account_id, displayName: n?.beneficiary_name ?? '', offeringId: row.beneficiary_offering_id, offeringName: n?.offering_name ?? '' } : null,
        currency: row.currency, budgetMinor: Number(row.budget_minor), baseImpressionMicros: base, clickMultiplier: row.click_multiplier, enquiryMultiplier: row.enquiry_multiplier,
        maxMultiple: mult, guaranteedImpressions: row.guaranteed_impressions, audienceViewers: row.audience_viewers, audienceMeasured: row.audience_measured,
        deliveryDays: row.delivery_days, attributionHours: row.attribution_hours,
        targeting: { interests: row.interests ?? [], hours: row.hours ?? [], frequencyCap: row.frequency_cap ?? 7, placements: row.placements ?? ['search', 'feed'] },
        paymentUrl: row.status === 'awaiting_payment' ? row.payment_url : null, paidAt: iso(row.paid_at), startsAt: iso(row.starts_at), endsAt: iso(row.ends_at),
        settlesAt: endsAt === null ? null : new Date(endsAt + row.attribution_hours * HOUR).toISOString(),
        canExtend, canChangeAudience: row.status === 'active' || canExtend,
        unspentMinor: Math.max(0, Number(row.budget_minor) - Math.floor(s.spent / MICROS_PER_MINOR)),
        extensionsUsed: row.extensions_used,
        decisionReason: row.decision_reason, note: row.note,
        delivery: { impressions: s.impressions, clicks: s.clicks, enquiries: s.enquiries, spentMicros: s.spent, reservedMicros: b.reserved, availableMicros: Math.max(0, b.available), bookings: booked.get(row.id) ?? null },
        settlement: row.settled_at || row.refund_status !== 'none' ? {
          settledAt: iso(row.settled_at), refundMinor: num(row.refund_minor), refundReason: row.refund_reason, refundStatus: row.refund_status, refundedAt: iso(row.refunded_at),
          deliveredImpressions: row.delivered_impressions, spentMicros: num(row.spent_micros),
        } : null,
        createdAt: iso(row.created_at), wooOrderId: num(row.woo_order_id), paidFromWallet: row.paid_from_wallet === true, paidFromPlanCredit: Boolean(row.paid_from_plan_credit),
      };
    });
  }

  // ---------- WooCommerce ----------

  /** The shared, signature-checked webhook calls this for orders that are not plan invoices. */
  async reconcileWooOrder(orderId: number): Promise<string | null> {
    const found = await this.db.query<CampaignRow>('SELECT * FROM promotion_campaigns WHERE woo_order_id=$1', [orderId]);
    const row = found.rows[0];
    if (!row) return this.reconcileBundleOrder(orderId);
    const woo = this.woo();
    if (!woo) return 'not_connected';
    let order: WooOrder;
    try { order = await woo.getOrder(orderId); } catch { return 'unavailable'; }
    if (metaValue(order, '_matlao_campaign') !== row.id) return this.needsReview(row, 'The WooCommerce order does not carry this campaign.');
    if (row.refund_status === 'due') {
      const refunded = (order.refunds ?? []).reduce((sum, r) => sum + Math.round(Math.abs(Number(r.total)) * 100), 0);
      if (order.status === 'refunded' || (row.refund_minor !== null && refunded >= Number(row.refund_minor))) {
        await this.db.query("UPDATE promotion_campaigns SET refund_status='refunded',refunded_at=now(),updated_at=now() WHERE id=$1 AND refund_status='due'", [row.id]);
        await audit(this.db, null, row.payer_account_id, 'promotion.refunded', row.id, { order: orderId, refundMinor: num(row.refund_minor) });
        await notify(this.db, row.payer_account_id, `promotion:refunded:${row.id}`, 'Campaign refund sent', `Your refund of ${row.currency} ${formatMinor(Number(row.refund_minor ?? 0))} has been made.`);
        return 'refunded';
      }
      return 'refund_pending';
    }
    if (row.status === 'awaiting_payment') {
      if (DEAD_STATUSES.has(order.status)) {
        await this.db.query("UPDATE promotion_campaigns SET status='cancelled',note=$2,updated_at=now() WHERE id=$1 AND status='awaiting_payment'", [row.id, `WooCommerce order ${order.status}.`]);
        return order.status;
      }
      if (!PAID_STATUSES.has(order.status)) return order.status;
      const total = Math.round(Number(order.total) * 100);
      if (order.currency !== row.currency || total !== Number(row.budget_minor)) return this.needsReview(row, `Paid ${order.currency} ${order.total} does not match the campaign budget ${row.currency} ${formatMinor(Number(row.budget_minor))}. Refund it in WooCommerce.`);
      const moved = await this.db.query("UPDATE promotion_campaigns SET status='in_review',paid_at=now(),version=version+1,updated_at=now() WHERE id=$1 AND status='awaiting_payment' RETURNING id", [row.id]);
      if (moved.rows[0]) {
        await audit(this.db, null, row.payer_account_id, 'promotion.paid', row.id, { order: orderId, amount: order.total, currency: order.currency, method: order.payment_method_title ?? null });
        await notify(this.db, row.payer_account_id, `promotion:paid:${row.id}`, 'Campaign submitted for review', 'Payment received. Staff will review your campaign; delivery starts when it is approved.');
      }
      return 'paid';
    }
    if (PAID_STATUSES.has(order.status) && !row.paid_at && row.status === 'cancelled') return this.needsReview(row, 'Paid after the campaign was cancelled. Refund it in WooCommerce.');
    return 'already_handled';
  }

  private async needsReview(row: CampaignRow, note: string) {
    await this.db.query("UPDATE promotion_campaigns SET status='needs_review',note=$2,updated_at=now() WHERE id=$1 AND status IN ('awaiting_payment','cancelled')", [row.id, note]);
    return 'needs_review';
  }

  /**
   * Worker, every few minutes: ends delivery at its deadline, settles once the last
   * attribution window has closed, reads back waiting payments and refunds, and prunes
   * the audience table.
   */
  async tick(limit = 20) {
    const now = this.nowDate().toISOString();
    await this.db.query("UPDATE promotion_campaigns SET status='ended',ended_at=ends_at,version=version+1,updated_at=now() WHERE status='active' AND ends_at<=$1", [now]);
    const due = await this.db.query<{ id: string }>("SELECT id FROM promotion_campaigns WHERE status='ended' AND ends_at + make_interval(hours => attribution_hours) <= $1 LIMIT $2", [now, limit]);
    let settled = 0;
    for (const row of due.rows) { if (await this.settleCampaign(row.id, null, 'automatic').catch(() => false)) settled++; }
    if (this.woo()) {
      const waiting = await this.db.query<{ woo_order_id: string }>(
        `SELECT woo_order_id FROM promotion_campaigns WHERE woo_order_id IS NOT NULL AND (status='awaiting_payment' OR refund_status='due') AND updated_at < $1::timestamptz - interval '2 minutes' LIMIT $2`, [now, limit]);
      for (const row of waiting.rows) {
        const outcome = await this.reconcileWooOrder(Number(row.woo_order_id)).catch(() => 'error');
        if (outcome !== 'paid' && outcome !== 'refunded') await this.db.query('UPDATE promotion_campaigns SET updated_at=now() WHERE woo_order_id=$1', [Number(row.woo_order_id)]);
      }
    }
    if (this.woo()) {
      const bundles = await this.db.query<{ woo_order_id: string }>(
        `SELECT woo_order_id FROM promotion_bundles WHERE woo_order_id IS NOT NULL AND status='awaiting_payment' AND updated_at < $1::timestamptz - interval '2 minutes' LIMIT $2`, [now, limit]);
      for (const row of bundles.rows) {
        const outcome = await this.reconcileBundleOrder(Number(row.woo_order_id)).catch(() => 'error');
        if (outcome !== 'paid') await this.db.query('UPDATE promotion_bundles SET updated_at=now() WHERE woo_order_id=$1', [Number(row.woo_order_id)]);
      }
    }
    await this.db.query('DELETE FROM promotion_audience WHERE day < $1', [this.day(this.now() - 14 * DAY)]);
    return { settled };
  }

  /**
   * Settlement: records what was delivered and charged. Nothing is refunded (owner, M-099);
   * budget left over stays on the campaign and the payer is asked to extend it. A campaign
   * staff suspended is settled without that offer.
   */
  private async settleCampaign(id: string, actor: ActingAccount | null, source: string): Promise<boolean> {
    return this.db.transaction(async (client) => {
      const found = await client.query<CampaignRow>('SELECT * FROM promotion_campaigns WHERE id=$1 FOR UPDATE', [id]);
      const row = found.rows[0];
      if (!row || !['ended', 'suspended'].includes(row.status)) return false;
      const s = (await this.stats(client, [id])).get(id)!;
      const result = settle(Number(row.budget_minor), s.spent);
      const reason = row.status === 'suspended' ? 'suspended' : result.reason;
      await client.query(`UPDATE promotion_campaigns SET status='settled',settled_at=now(),ended_at=coalesce(ended_at,now()),spent_micros=$2,delivered_impressions=$3,refund_minor=0,refund_reason=$4,refund_status='none',
          refunded_at=NULL,version=version+1,updated_at=now() WHERE id=$1`,
        [id, s.spent, s.impressions, reason]);
      await audit(client, actor?.identityId ?? null, row.payer_account_id, 'promotion.settled', id, { source, delivered: s.impressions, expected: row.guaranteed_impressions, spentMicros: s.spent, unspentMinor: result.unspentMinor, reason, simulated: row.simulated });
      const delivered = `${s.impressions.toLocaleString('en-GB')} impressions delivered.`;
      const left = `${row.currency} ${formatMinor(result.unspentMinor)}`;
      // M-100: budget the payer can no longer use (the post was removed, its creator left or
      // stopped allowing promotion) goes to the payer's wallet. Not after a staff suspension,
      // and not when the payer's own account is being deleted.
      if (result.unspentMinor > 0 && reason !== 'suspended' && (await this.eligibility(client, row.payer_account_id, row.post_id)).reason && !await this.payerLeaving(client, row.payer_account_id)) {
        if (row.paid_from_plan_credit) {
          // M-131: plan credit goes back to the month it came from, never to the wallet.
          await restorePlanCredit(client, id, result.unspentMinor);
          await client.query("UPDATE promotion_campaigns SET refund_minor=$2,refund_reason='credited',refund_status='credited',refunded_at=now() WHERE id=$1", [id, result.unspentMinor]);
          await notify(client, row.payer_account_id, `promotion:settled:${id}:${row.extensions_used}`, 'Campaign finished',
            `${delivered} The post can no longer be promoted, so the unspent ${left} goes back to that month’s Promote credit.`);
          return true;
        }
        await walletCredit(client, { accountId: row.payer_account_id, kind: 'campaign_credit', amountMinor: result.unspentMinor, currency: row.currency, referenceType: 'promotion_campaign', referenceId: id, simulated: row.simulated, note: 'Unspent budget of a campaign that could not continue' });
        await client.query("UPDATE promotion_campaigns SET refund_minor=$2,refund_reason='credited',refund_status='credited',refunded_at=now() WHERE id=$1", [id, result.unspentMinor]);
        await notify(client, row.payer_account_id, `promotion:settled:${id}:${row.extensions_used}`, 'Campaign finished',
          `${delivered} The post can no longer be promoted, so the unspent ${left} is added to your Matlao wallet${row.simulated ? ' (simulated money on staging)' : ''}.`);
        return true;
      }
      await notify(client, row.payer_account_id, `promotion:settled:${id}:${row.extensions_used}`, result.unspentMinor > 0 && reason !== 'suspended' ? 'Extend your campaign' : 'Campaign finished',
        reason === 'suspended' ? `${delivered} Staff stopped this campaign.`
          : result.unspentMinor > 0 ? `${delivered} ${left} of your budget is still unspent. Open Promotions and extend the campaign for another ${row.delivery_days} days to use it.`
          : `${delivered} The whole budget was used.`);
      return true;
    });
  }

  // ---------- Staff ----------

  private async requireAdmin(account: ActingAccount) {
    const role = await this.db.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
  }

  async adminView(account: ActingAccount) {
    await requireDuty(this.db, account.identityId, 'promotions.view');
    const { settings, updated } = await loadPromotionSettings(this.db);
    const rows = await this.db.query<CampaignRow & { payer_name: string }>(
      `SELECT c.*,a.display_name AS payer_name FROM promotion_campaigns c JOIN accounts a ON a.id=c.payer_account_id
       WHERE c.status<>'draft' ORDER BY (c.status IN ('in_review','needs_review') OR c.refund_status='due') DESC, c.updated_at DESC LIMIT 200`);
    const views = await this.views(rows.rows);
    const invalid = await this.db.query<{ campaign_id: string; reason: string; n: string }>(
      'SELECT campaign_id,reason,sum(count)::text AS n FROM promotion_invalid_traffic WHERE campaign_id = ANY($1::uuid[]) GROUP BY campaign_id,reason', [rows.rows.map((r) => r.id)]);
    const revenue = await this.db.query<{ currency: string; simulated: boolean; paid: string; refunded: string; refund_due: string; campaigns: string }>(
      `SELECT currency,simulated,coalesce(sum(budget_minor) FILTER (WHERE paid_at IS NOT NULL),0)::text AS paid,
         coalesce(sum(refund_minor) FILTER (WHERE refund_status IN ('refunded','simulated','credited')),0)::text AS refunded,
         coalesce(sum(refund_minor) FILTER (WHERE refund_status='due'),0)::text AS refund_due,
         count(*) FILTER (WHERE paid_at IS NOT NULL)::text AS campaigns
       FROM promotion_campaigns GROUP BY currency,simulated ORDER BY simulated,currency`);
    return {
      settings, updated, defaults: DEFAULT_PROMOTION_SETTINGS,
      payments: { mode: this.mode(), simulated: this.simulated(), woocommerce: wooConfig(this.env)?.baseUrl ?? null, checkoutClosed: this.checkoutClosed(settings), tokenSecretConfigured: Boolean(this.env.PROMOTION_TOKEN_SECRET && this.env.PROMOTION_TOKEN_SECRET.length >= 32) },
      campaigns: views.map((view, index) => ({
        ...view, payer: { id: rows.rows[index].payer_account_id, displayName: rows.rows[index].payer_name },
        invalidTraffic: Object.fromEntries(invalid.rows.filter((r) => r.campaign_id === view.id).map((r) => [r.reason, Number(r.n)])),
      })),
      revenue: revenue.rows.map((row) => ({
        currency: row.currency, simulated: row.simulated, campaigns: Number(row.campaigns), paidMinor: Number(row.paid), refundedMinor: Number(row.refunded),
        refundDueMinor: Number(row.refund_due), netMinor: Number(row.paid) - Number(row.refunded),
      })),
    };
  }

  async ledger(account: ActingAccount, idValue: unknown) {
    await requireDuty(this.db, account.identityId, 'promotions.view');
    const id = uuid(idValue, 'Campaign');
    const rows = await this.db.query<{ id: string; kind: string; amount_micros: string; impression_id: string; enquiry_id: string | null; at: Date | string }>(
      'SELECT id,kind,amount_micros::text,impression_id,enquiry_id,at FROM promotion_ledger WHERE campaign_id=$1 ORDER BY at DESC,id LIMIT 500', [id]);
    const invalid = await this.db.query<{ day: string; reason: string; count: number }>("SELECT to_char(day,'YYYY-MM-DD') AS day,reason,count FROM promotion_invalid_traffic WHERE campaign_id=$1 ORDER BY day DESC,reason", [id]);
    return {
      entries: rows.rows.map((row) => ({ id: row.id, kind: row.kind, amountMicros: Number(row.amount_micros), impressionId: row.impression_id, enquiryId: row.enquiry_id, at: iso(row.at) })),
      invalidTraffic: invalid.rows,
    };
  }

  async updateSettings(account: ActingAccount, value: unknown) {
    await this.requireAdmin(account);
    const next = parsePromotionSettings(value);
    const { settings } = await loadPromotionSettings(this.db);
    await this.db.query(`INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('promotion',$1::jsonb,$2,now())
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`, [JSON.stringify(next), account.identityId]);
    await audit(this.db, account.identityId, account.accountId, 'admin.promotion_settings_changed', null, { before: settings, after: next });
    return { settings: next };
  }

  /** Staff steps: approve, decline (full refund), suspend, settle, check a refund. */
  async staffAct(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuid(idValue, 'Campaign');
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
    const now = this.now();
    await requireDuty(this.db, account.identityId, action === 'settle' || action === 'check-refund' ? 'promotions.settle' : 'promotions.review');
    if (action === 'settle') {
      if (!await this.settleCampaign(id, account, 'staff')) throw new ConflictException('Only ended or suspended campaigns can be settled.');
      return this.staffCampaign(id);
    }
    if (action === 'check-refund') {
      const row = (await this.db.query<CampaignRow>('SELECT * FROM promotion_campaigns WHERE id=$1', [id])).rows[0];
      if (!row || row.refund_status !== 'due' || !row.woo_order_id) throw new ConflictException('No WooCommerce refund is waiting for this campaign.');
      const outcome = await this.reconcileWooOrder(Number(row.woo_order_id));
      if (outcome === 'unavailable') throw new ServiceUnavailableException('WooCommerce could not be reached. Try again shortly.');
      return this.staffCampaign(id);
    }
    await this.db.transaction(async (client) => {
      const found = await client.query<CampaignRow>('SELECT * FROM promotion_campaigns WHERE id=$1 FOR UPDATE', [id]);
      const row = found.rows[0];
      if (!row) throw new NotFoundException('Campaign not found.');
      const record = async (to: CampaignStatus) => audit(client, account.identityId, row.payer_account_id, 'promotion.staff_' + action, id, { from: row.status, to, reason });
      switch (action) {
        case 'approve': {
          if (row.status !== 'in_review') throw new ConflictException('Only campaigns in review can be approved.');
          const check = await this.eligibility(client, row.payer_account_id, row.post_id);
          if (check.reason) throw new ConflictException(`${check.reason} Decline it instead, which refunds the payment.`);
          const starts = new Date(now);
          await client.query("UPDATE promotion_campaigns SET status='active',starts_at=$2,ends_at=$3,reviewed_by=$4,reviewed_at=$2,decision_reason=$5,version=version+1,updated_at=now() WHERE id=$1",
            [id, starts.toISOString(), new Date(now + row.delivery_days * DAY).toISOString(), account.identityId, reason || null]);
          await record('active');
          await notify(client, row.payer_account_id, `promotion:approved:${id}`, 'Campaign approved', `Your campaign is live for ${row.delivery_days} days.`);
          break;
        }
        case 'decline': {
          if (!['in_review', 'needs_review'].includes(row.status)) throw new ConflictException('Only campaigns in review can be declined.');
          if (reason.length < 3) throw new BadRequestException('Give the reason the member will see.');
          // M-100: a paid campaign staff decline is credited in full to the payer's wallet,
          // not refunded as cash. A payment Matlao could not match stays with staff.
          const paid = Boolean(row.paid_at);
          const refundStatus = paid ? 'credited' : row.woo_order_id && row.status === 'needs_review' ? 'due' : 'none';
          await client.query(`UPDATE promotion_campaigns SET status='declined',reviewed_by=$2,reviewed_at=now(),decision_reason=$3,refund_minor=$4,refund_reason='declined',refund_status=$5,
              refunded_at=CASE WHEN $5='credited' THEN now() ELSE NULL END,version=version+1,updated_at=now() WHERE id=$1`,
            [id, account.identityId, reason, paid ? Number(row.budget_minor) : null, refundStatus]);
          const fromCredit = paid && Boolean(row.paid_from_plan_credit);
          if (fromCredit) await restorePlanCredit(client, id, Number(row.budget_minor));
          else if (paid) await walletCredit(client, { accountId: row.payer_account_id, kind: 'campaign_credit', amountMinor: Number(row.budget_minor), currency: row.currency, referenceType: 'promotion_campaign', referenceId: id, simulated: row.simulated, note: 'Declined by staff', createdBy: account.identityId });
          await record('declined');
          await notify(client, row.payer_account_id, `promotion:declined:${id}`, 'Campaign declined', `Reason: ${reason}. ${fromCredit ? `The full ${row.currency} ${formatMinor(Number(row.budget_minor))} goes back to that month’s Promote credit.` : paid ? `Your full payment of ${row.currency} ${formatMinor(Number(row.budget_minor))} is added to your Matlao wallet${row.simulated ? ' (simulated money on staging)' : ''}, for plans and promotions.` : 'Nothing was charged.'}`);
          break;
        }
        case 'suspend': {
          if (row.status !== 'active') throw new ConflictException('Only active campaigns can be suspended.');
          if (reason.length < 3) throw new BadRequestException('Give a reason for the suspension.');
          await client.query("UPDATE promotion_campaigns SET status='suspended',decision_reason=$2,version=version+1,updated_at=now() WHERE id=$1", [id, reason]);
          await record('suspended');
          await notify(client, row.payer_account_id, `promotion:suspended:${id}`, 'Campaign paused by staff', `Reason: ${reason}. It has stopped showing and will be settled with what it delivered.`);
          break;
        }
        default: throw new BadRequestException('Choose a campaign step.');
      }
    });
    return this.staffCampaign(id);
  }

  private async staffCampaign(id: string) {
    const rows = await this.db.query<CampaignRow>('SELECT * FROM promotion_campaigns WHERE id=$1', [id]);
    return (await this.views(rows.rows))[0];
  }
}

function title(caption: string) {
  const first = caption.split('\n')[0].trim();
  return (first || 'Post').slice(0, 120);
}
async function audit(client: Pick<SqlClient, 'query'>, actor: string | null, accountId: string, action: string, resourceId: string | null, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), actor, accountId, action, resourceId, JSON.stringify(metadata)]);
}
async function notify(client: Pick<SqlClient, 'query'>, accountId: string, key: string, title: string, body: string) {
  await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'promotion',$4,$5) ON CONFLICT (event_key) DO NOTHING",
    [randomUUID(), accountId, key, title, body]);
}
export { MICROS_PER_MINOR };
