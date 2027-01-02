import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import type { ActingAccount, SearchContext } from '../content/content.service.js';
import { enforceWriteLimit } from '../content/write-limits.js';
import { notSold, requireSold, type Buyer } from '../billing/sales-countries.js';
import { billingMode } from '../billing/woocommerce.js';
import { agreedId, changedSince, readAgreed, requireSame, stamp, type AgreedWords } from '../billing/agreed-change.js';
import { loadWalletSettings, walletCredit, walletDebit } from '../wallet/wallet-ledger.js';
import { loadPromotionSettings } from './promotion-settings.js';
import { formatMinor, MICROS_PER_MINOR, parseMoneyMinor, tokenSecret, viewerTag } from './promotion-math.js';
import { DEFAULT_ADS_SETTINGS, loadAdsSettings, parseAdsSettings, type AdsSettings } from './ads-settings.js';
import {
  INTERESTS, capacityProblem, dayRate, daysBetween, dayState, interestKey, issueSponsorToken, modePercent, parseDays, parseHours, parseInterests,
  readSponsorToken, seasonFor, secondPrices, type Booked, type Mode, type Pricing, type Tab,
} from './ads-math.js';
import { measuredReach, recordTraffic, staffOrManaged, trafficSummary, viewerInterests, viewerKeyFor, type Surface } from './ad-traffic.js';
import { requireDuty } from '../auth/staff-duties.js';

// Matlao Ads: sponsor spots (M-132). Promote (M-058) grows into Matlao Ads (M-125). A sponsor
// books a "Presented by" band on the Rankings page, a hub or a category page for chosen days:
// exclusive, as one of up to three named co-sponsors, or a share of the views. It can target
// an area, the Rankings Women/Men tab, interests (style categories) and hours of the day, with
// a cap on views per person a day. Guaranteed bookings buy forecast views at a fixed price
// (floor × season × sell-through × mode); where staff switch bidding on, best-effort bookings
// bid per view and pay a second price. Everything is prepaid from the Matlao wallet and staff
// review it before it shows. Integrity (Rankings rules, owner 21 December 2026): a sponsor sits
// beside a list, never in it, and no payment changes any order, score or inclusion.

type Row = {
  id: string; spot_key: string; payer_account_id: string; payer_identity_id: string; sponsor_name: string; headline: string; link_post_id: string | null;
  country: string; place_id: string | null; audience_tab: Tab; interests: string[]; hours: number[]; days: (string | Date)[]; mode: Mode; share_percent: number;
  frequency_cap: number; pricing: Pricing; rate_micros: string | number; forecast_views: number; price_minor: string | number; currency: string; quote: unknown;
  status: Status; simulated: boolean; paid_at: Date | string | null; reviewed_at: Date | string | null; decision_reason: string | null; extensions_used: number;
  delivered_views: number | null; spent_micros: string | number | null; credited_minor: string | number | null; settled_at: Date | string | null; note: string | null;
  created_at: Date | string; updated_at: Date | string;
};
type Status = 'draft' | 'in_review' | 'active' | 'ended' | 'settled' | 'declined' | 'cancelled' | 'suspended';
type Spot = { key: string; page: 'rankings' | 'hub' | 'category'; label: string; max_sponsors: number; floor_micros: string | number; bidding_enabled: boolean; active: boolean; fallback_daily_views: number };
type Viewer = { accountId: string | null; context: SearchContext | null };

const STATUS_LABEL: Record<Status, string> = {
  draft: 'Draft', in_review: 'In review', active: 'Booked', ended: 'Delivery ended', settled: 'Finished', declined: 'Declined', cancelled: 'Cancelled', suspended: 'Stopped by staff',
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (value: unknown, label: string) => {
  if (typeof value !== 'string' || !UUID.test(value)) throw new BadRequestException(`${label} is not valid.`);
  return value.toLowerCase();
};
const iso = (value: Date | string | null) => (value === null ? null : new Date(value).toISOString());
const dayText = (value: string | Date) => (typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10));
const DAY = 86_400_000;
const TOKEN_TTL_MS = 30 * 60_000;
/** What a refused booking says (M-211). The page shows the price again on any 409. */
const QUOTE_WORDS: AgreedWords = {
  error: 'sponsor_quote_changed',
  missing: 'Refresh this page and check the price again before you book. Nothing was charged.',
  old: 'You looked at this price a while ago, so nothing was charged. Check it again, then book.',
  different: 'The price or the views have changed since you looked. Nothing was charged. Check it again, then book.',
};
const RESERVING: Status[] = ['in_review', 'active'];
const plain = (value: unknown, label: string, max: number, required: boolean) => {
  const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (required && !text) throw new BadRequestException(`${label} is required.`);
  if (text.length > max || /[<>]/.test(text)) throw new BadRequestException(`${label} must be plain text of at most ${max} characters.`);
  return text;
};
const bad = (fn: () => unknown) => { try { return fn(); } catch (error) { throw new BadRequestException(error instanceof Error ? error.message : 'Not valid.'); } };

/** The spot a page carries: the Rankings page, a domain hub or a style category. */
export function spotKeyFor(page: string, scope: string): string | null {
  if (page === 'rankings') return 'rankings';
  if (page === 'hub' && /^[a-z0-9-]{1,40}$/.test(scope)) return 'hub:' + scope;
  if (page === 'category') {
    const found = INTERESTS.find((name) => interestKey(name) === interestKey(scope));
    return found ? 'category:' + interestKey(found) : null;
  }
  return null;
}

export type AdsOptions = { env?: NodeJS.ProcessEnv; now?: () => number };

@Injectable()
export class AdsService {
  private readonly env: NodeJS.ProcessEnv;
  private readonly now: () => number;
  constructor(private readonly db: DatabaseService, options?: AdsOptions) {
    this.env = options?.env ?? process.env;
    this.now = options?.now ?? Date.now;
  }

  private secret() { return tokenSecret(this.env); }
  private today(at = this.now()) { return new Date(at).toISOString().slice(0, 10); }
  private simulateMode() { return billingMode(this.env) === 'simulate'; }

  private async country(context: SearchContext | null, area: string): Promise<string | null> {
    const { settings } = await loadPromotionSettings(this.db);
    let country = context?.edgeCountry ?? null;
    if (!country && area) {
      const place = await this.db.query<{ country_code: string }>("SELECT country_code FROM places WHERE status='approved' AND lower(name)=lower($1) ORDER BY is_fine DESC LIMIT 1", [area]);
      country = place.rows[0]?.country_code.trim() ?? null;
    }
    return country ?? (settings.fallbackCountry || null);
  }

  private async spotRow(client: Pick<SqlClient, 'query'>, key: string): Promise<Spot | null> {
    return (await client.query<Spot>('SELECT * FROM ad_spots WHERE key=$1', [key])).rows[0] ?? null;
  }

  private surfaceOf(spot: Pick<Spot, 'key' | 'page'>): { surface: Surface; scope: string } {
    return { surface: spot.page, scope: spot.page === 'rankings' ? '' : spot.key.split(':')[1] ?? '' };
  }

  // ---------- Serving ----------

  /**
   * The sponsors to show on one page for this viewer now. Records the page opening as real
   * traffic first (signed-out visitors too), so estimates follow what people really open.
   */
  async spot(viewer: Viewer, query: Record<string, unknown>) {
    const page = typeof query.page === 'string' ? query.page : '';
    const scope = typeof query.scope === 'string' ? query.scope.trim().toLowerCase().slice(0, 40) : '';
    const tab: Tab = query.tab === 'female' || query.tab === 'male' ? query.tab : 'everyone';
    const area = typeof query.area === 'string' ? query.area.trim().slice(0, 120) : '';
    const key = spotKeyFor(page, scope);
    const empty = { spot: null, sponsors: [] as unknown[], rulesPath: '/help/rankings/' };
    if (!key) return empty;
    const { settings } = await loadAdsSettings(this.db);
    const viewerKey = viewerKeyFor(this.secret(), viewer.accountId, viewer.context);
    if (!viewerKey) return empty;
    const now = this.now();
    const country = await this.country(viewer.context, area);
    const surface = page === 'rankings' ? { surface: 'rankings' as const, scope: '' } : { surface: page as Surface, scope: key.split(':')[1] };
    if (!await staffOrManaged(this.db, viewer.accountId)) await recordTraffic(this.db, { ...surface, country, area, tab, viewerKey, at: now });
    const spot = await this.spotRow(this.db, key);
    if (!spot || !spot.active || !settings.enabled || !country) return { ...empty, spot: spot ? { key: spot.key, label: spot.label, page: spot.page } : null };
    const today = this.today(now);
    const hour = new Date(now).getUTCHours();
    const found = await this.db.query<Row & { seen_today: string; spent: string }>(
      `SELECT s.*, s.days::text[] AS days, (SELECT count(*) FROM ad_sponsor_views v WHERE v.sponsorship_id=s.id AND v.viewer_key=$7 AND v.day=$2)::text AS seen_today,
         (SELECT coalesce(sum(charge_micros),0) FROM ad_sponsor_views v WHERE v.sponsorship_id=s.id)::text AS spent
       FROM ad_sponsorships s LEFT JOIN places tp ON tp.id=s.place_id
       WHERE s.spot_key=$1 AND s.status='active' AND $2::date = ANY(s.days) AND s.country=$3
         AND (s.place_id IS NULL OR lower(tp.name)=lower($4)) AND (s.audience_tab='everyone' OR s.audience_tab=$5)
         AND (cardinality(s.hours)=0 OR $6::smallint = ANY(s.hours))
       LIMIT 60`, [key, today, country, area, tab, hour, viewerKey]);
    const mine = viewer.accountId ? await viewerInterests(this.db, viewer.accountId, now) : [];
    const pageInterest = spot.page === 'category' ? spot.label : null;
    const fits = found.rows.filter((row) => Number(row.seen_today) < row.frequency_cap
      && (!row.interests.length || row.interests.some((name) => name === pageInterest || mine.includes(name))));
    const floor = dayRate(Number(spot.floor_micros), [seasonFor(today, settings.seasons)?.percent ?? 100]);
    const guaranteed = fits.filter((row) => row.pricing === 'guaranteed');
    const chosen: { row: Row; charge: number }[] = [];
    const exclusive = guaranteed.find((row) => row.mode === 'exclusive');
    let room = spot.max_sponsors;
    if (exclusive) { chosen.push({ row: exclusive, charge: Number(exclusive.rate_micros) }); room = 0; }
    else {
      for (const row of guaranteed.filter((r) => r.mode === 'co').slice(0, room)) chosen.push({ row, charge: Number(row.rate_micros) });
      room -= chosen.length;
      const sov = guaranteed.filter((row) => row.mode === 'sov');
      if (sov.length && !chosen.length) {
        // Share of voice: each sponsor shows to its share of viewers; the rest goes to bids.
        let pick = Math.random() * 100;
        for (const row of sov) { if (pick < row.share_percent) { chosen.push({ row, charge: Number(row.rate_micros) }); break; } pick -= row.share_percent; }
        room = chosen.length ? 0 : room;
      }
    }
    if (room > 0 && spot.bidding_enabled) {
      const bidders = fits.filter((row) => row.pricing === 'best_effort' && Number(row.rate_micros) >= floor
        && Number(row.price_minor) * MICROS_PER_MINOR - Number(row.spent) >= Number(row.rate_micros))
        .sort((a, b) => Number(b.rate_micros) - Number(a.rate_micros) || a.created_at.toString().localeCompare(b.created_at.toString()));
      const prices = secondPrices(bidders.map((row) => Number(row.rate_micros)), room, floor);
      prices.forEach((charge, index) => chosen.push({ row: bidders[index], charge }));
    }
    const { settings: promo } = await loadPromotionSettings(this.db);
    const tag = viewerTag(this.secret(), viewerKey);
    return {
      spot: { key: spot.key, label: spot.label, page: spot.page },
      rulesPath: '/help/rankings/',
      sponsors: chosen.map(({ row, charge }) => ({
        id: row.id, name: row.sponsor_name, headline: row.headline, linkPostId: row.link_post_id, payerAccountId: row.payer_account_id,
        token: issueSponsorToken(this.secret(), { sponsorshipId: row.id, serveId: randomUUID(), issuedAt: now, viewer: tag, chargeMicros: charge }),
        viewability: { percent: promo.viewabilityPercent, ms: promo.viewabilityMs },
      })),
    };
  }

  /** The viewability beacon for a sponsor band: one counted view per serve, within the viewer's daily cap. */
  async recordView(viewer: Viewer, value: unknown): Promise<{ counted: boolean; reason?: string }> {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const token = readSponsorToken(this.secret(), body.token);
    if (!token) return { counted: false, reason: 'invalid_token' };
    const now = this.now();
    if (now - token.issuedAt > TOKEN_TTL_MS || token.issuedAt - now > 60_000) return { counted: false, reason: 'expired_token' };
    const key = viewerKeyFor(this.secret(), viewer.accountId, viewer.context);
    if (!key || viewerTag(this.secret(), key) !== token.viewer) return { counted: false, reason: 'viewer_mismatch' };
    if (body.visible !== true || body.prerendered === true) return { counted: false, reason: 'hidden_tab' };
    const outcome = await this.db.transaction(async (client) => {
      const row = (await client.query<Row>('SELECT *, days::text[] AS days FROM ad_sponsorships WHERE id=$1 FOR UPDATE', [token.sponsorshipId])).rows[0];
      if (!row || row.status !== 'active') return 'not_active';
      const day = this.today(now);
      if (!row.days.map(dayText).includes(day)) return 'not_booked_today';
      if (viewer.accountId && (viewer.accountId === row.payer_account_id || await staffOrManaged(client, viewer.accountId))) return 'excluded_viewer';
      if ((await client.query('SELECT 1 FROM ad_sponsor_views WHERE id=$1', [token.serveId])).rows.length) return 'replayed_token';
      const seen = await client.query<{ n: string }>('SELECT count(*)::text AS n FROM ad_sponsor_views WHERE sponsorship_id=$1 AND viewer_key=$2 AND day=$3', [row.id, key, day]);
      if (Number(seen.rows[0]?.n ?? 0) >= row.frequency_cap) return 'frequency_cap';
      if (row.pricing === 'best_effort') {
        const spent = await client.query<{ s: string }>('SELECT coalesce(sum(charge_micros),0)::text AS s FROM ad_sponsor_views WHERE sponsorship_id=$1', [row.id]);
        if (Number(spent.rows[0]?.s ?? 0) + token.chargeMicros > Number(row.price_minor) * MICROS_PER_MINOR) return 'budget_exhausted';
      }
      await client.query('INSERT INTO ad_sponsor_views(id,sponsorship_id,viewer_key,viewer_account_id,day,at,charge_micros) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [token.serveId, row.id, key, viewer.accountId, day, new Date(now).toISOString(), token.chargeMicros]);
      return 'counted';
    });
    return outcome === 'counted' ? { counted: true } : { counted: false, reason: outcome };
  }

  async recordClick(viewer: Viewer, value: unknown): Promise<{ counted: boolean }> {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const token = readSponsorToken(this.secret(), body.token);
    const key = viewerKeyFor(this.secret(), viewer.accountId, viewer.context);
    if (!token || !key) return { counted: false };
    const done = await this.db.query('UPDATE ad_sponsor_views SET clicked_at=$3 WHERE id=$1 AND viewer_key=$2 AND clicked_at IS NULL RETURNING id', [token.serveId, key, new Date(this.now()).toISOString()]);
    return { counted: done.rows.length > 0 };
  }

  // ---------- Buying ----------

  /** Why a sponsorship cannot be paid for now, or null. Real money needs the owner's approved price. */
  private async checkoutClosed(settings: AdsSettings): Promise<string | null> {
    if (!settings.enabled) return 'Sponsorships are paused by an admin.';
    const { settings: wallet } = await loadWalletSettings(this.db);
    if (!(wallet.enabled && wallet.payPromotions)) return 'Paying for ads from the wallet is paused by an admin.';
    const { settings: promo } = await loadPromotionSettings(this.db);
    if (!promo.basePriceApproved && !this.simulateMode()) return 'Ad prices are waiting for the owner’s approval. Nothing can be bought yet.';
    return null;
  }

  /** Why this person cannot pay now, if so; soldHere is false where sponsored pages are not sold (M-235). */
  private async checkoutFor(buyer: Buyer, settings: AdsSettings) {
    const closed = await notSold(this.db, buyer, 'ads');
    return { reason: closed?.reason ?? await this.checkoutClosed(settings), simulated: this.simulateMode(), soldHere: closed === null };
  }

  async catalogue(buyer: Buyer = {}) {
    const { settings } = await loadAdsSettings(this.db);
    const { settings: promo } = await loadPromotionSettings(this.db);
    const spots = await this.db.query<Spot>('SELECT * FROM ad_spots WHERE active ORDER BY page, label');
    return {
      enabled: settings.enabled, currency: promo.currency, countries: promo.countries, interests: INTERESTS,
      spots: spots.rows.map((spot) => ({ key: spot.key, page: spot.page, label: spot.label, maxSponsors: spot.max_sponsors, floorMicros: Number(spot.floor_micros), biddingEnabled: spot.bidding_enabled })),
      seasons: settings.seasons, exclusivePercent: settings.exclusivePercent, coSponsorPercent: settings.coSponsorPercent,
      sellThroughAtPercent: settings.sellThroughAtPercent, sellThroughPercent: settings.sellThroughPercent,
      minDays: settings.minDays, maxDays: settings.maxDays, defaultFrequencyCap: settings.defaultFrequencyCap, minimumBudgetMinor: promo.minimumBudgetMinor,
      checkout: await this.checkoutFor(buyer, settings),
    };
  }

  /** Validates a booking request and prices every day of it, without saving anything. */
  private async prepare(client: Pick<SqlClient, 'query'>, account: ActingAccount, value: unknown, settings: AdsSettings, lock = false) {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const { settings: promo } = await loadPromotionSettings(client);
    const spot = await this.spotRow(client, typeof body.spotKey === 'string' ? body.spotKey : '');
    if (!spot || !spot.active) throw new BadRequestException('Choose a page to sponsor.');
    const today = this.today();
    const days = bad(() => Array.isArray(body.days) ? parseDays(body.days, today, settings.minDays, settings.maxDays)
      : parseDays(daysBetween(String(body.start ?? ''), String(body.end ?? body.start ?? ''), Array.isArray(body.weekdays) ? body.weekdays.filter((d): d is number => typeof d === 'number') : []), today, settings.minDays, settings.maxDays)) as string[];
    const mode: Mode = body.mode === 'exclusive' || body.mode === 'sov' ? body.mode : 'co';
    const pricing: Pricing = body.pricing === 'best_effort' ? 'best_effort' : 'guaranteed';
    if (pricing === 'best_effort' && !spot.bidding_enabled) throw new BadRequestException('Bidding is not open on this page yet. Book it at the fixed price.');
    if (pricing === 'best_effort' && mode !== 'co') throw new BadRequestException('Bids buy a place beside the other sponsors. Exclusive and share-of-voice bookings are fixed-price.');
    const sharePercent = mode === 'sov' ? Number(body.sharePercent) : 100;
    if (mode === 'sov' && (!Number.isInteger(sharePercent) || sharePercent < 10 || sharePercent > 90)) throw new BadRequestException('Choose a share of views from 10% to 90%.');
    const tab: Tab = body.tab === 'female' || body.tab === 'male' ? body.tab : 'everyone';
    if (tab !== 'everyone' && spot.page !== 'rankings') throw new BadRequestException('Only the Rankings page has Women and Men tabs.');
    const interests = bad(() => parseInterests(body.interests)) as string[];
    const hours = bad(() => parseHours(body.hours)) as number[];
    const cap = body.frequencyCap === undefined ? settings.defaultFrequencyCap : Number(body.frequencyCap);
    if (!Number.isInteger(cap) || cap < 1 || cap > 20) throw new BadRequestException('Show it at most 1 to 20 times a person a day.');
    const country = typeof body.country === 'string' ? body.country.trim().toUpperCase() : '';
    if (!promo.countries[country]) throw new BadRequestException('Choose an audience country.');
    let place: { id: string; name: string } | null = null;
    if (body.placeId) {
      const found = await client.query<{ id: string; name: string }>("SELECT id,name FROM places WHERE id=$1 AND status='approved' AND country_code=$2", [uuid(body.placeId, 'Place'), country]);
      if (!found.rows[0]) throw new BadRequestException('Choose a town or area in the audience country.');
      place = found.rows[0];
    }
    const payer = await client.query<{ display_name: string }>('SELECT display_name FROM accounts WHERE id=$1', [account.accountId]);
    const sponsorName = plain(body.sponsorName ?? payer.rows[0]?.display_name, 'The sponsor name', 60, true);
    const headline = plain(body.headline, 'The line under the name', 90, false);
    let linkPostId: string | null = null;
    if (body.linkPostId) {
      linkPostId = uuid(body.linkPostId, 'Post');
      const own = await client.query("SELECT 1 FROM posts WHERE id=$1 AND account_id=$2 AND status='published' AND visibility='public' AND flagged_at IS NULL", [linkPostId, account.accountId]);
      if (!own.rows.length) throw new BadRequestException('Link to one of your own public posts, or leave it empty to link to your profile.');
    }

    const surface = this.surfaceOf(spot);
    const reach = await measuredReach(client, {
      surfaces: [surface.surface], scopes: surface.scope ? [surface.scope] : null, country, area: place?.name ?? null, tab, hours, interests,
      contextMatches: spot.page === 'category' && interests.includes(spot.label), capPerDay: cap, trafficDays: settings.trafficDays, now: this.now(),
    });
    const estimated = reach.basis !== 'measured' || reach.viewsPerDay === 0;
    const baseDaily = estimated ? Math.floor((spot.fallback_daily_views * (interests.length && !(spot.page === 'category' && interests.includes(spot.label)) ? 25 : 100)) / 100) : reach.matchedViewsPerDay;
    const dailyViews = Math.floor((baseDaily * sharePercent) / 100);

    const booked = await client.query<{ day: string; mode: Mode; share_percent: number; audience_tab: Tab }>(
      `SELECT to_char(d,'YYYY-MM-DD') AS day, s.mode, s.share_percent, s.audience_tab FROM ad_sponsorships s, unnest(s.days) d
       WHERE s.spot_key=$1 AND s.country=$2 AND s.pricing='guaranteed' AND s.status = ANY($3::text[]) AND d = ANY($4::date[])${lock ? ' FOR UPDATE OF s' : ''}`,
      [spot.key, country, RESERVING, days]);
    const byDay = new Map<string, Booked[]>();
    for (const row of booked.rows) { const list = byDay.get(row.day) ?? []; list.push({ mode: row.mode, sharePercent: row.share_percent, tab: row.audience_tab }); byDay.set(row.day, list); }
    const floorMicros = Number(spot.floor_micros);
    let bid = 0;
    if (pricing === 'best_effort') {
      const perThousand = parseMoneyMinor(body.bidPerThousand);
      if (perThousand === null) throw new BadRequestException(`Enter your bid in ${promo.currency} per 1,000 views.`);
      bid = Math.floor((perThousand * MICROS_PER_MINOR) / 1000);
    }
    const lines = days.map((day) => {
      const state = dayState(byDay.get(day) ?? [], tab, spot.max_sponsors);
      const season = seasonFor(day, settings.seasons);
      const percents = [season?.percent ?? 100];
      if (state.soldPercent >= settings.sellThroughAtPercent) percents.push(settings.sellThroughPercent);
      const floorToday = dayRate(floorMicros, [season?.percent ?? 100]);
      const rate = pricing === 'guaranteed' ? dayRate(floorMicros, [...percents, modePercent(mode, settings)]) : bid;
      const problem = pricing === 'guaranteed' ? capacityProblem(state, mode, sharePercent, spot.max_sponsors)
        : bid < floorToday ? `the lowest bid that day is ${promo.currency} ${formatMinor(Math.ceil((floorToday * 1000) / MICROS_PER_MINOR))} per 1,000 views` : null;
      const views = dailyViews;
      return { day, season: season?.name ?? null, soldPercent: state.soldPercent, rateMicros: rate, forecastViews: views, priceMinor: pricing === 'guaranteed' ? Math.ceil((views * rate) / MICROS_PER_MINOR) : 0, problem };
    });
    const forecastViews = lines.reduce((sum, line) => sum + line.forecastViews, 0);
    let priceMinor: number;
    let rateMicros: number;
    if (pricing === 'guaranteed') {
      priceMinor = Math.max(promo.minimumBudgetMinor, lines.reduce((sum, line) => sum + line.priceMinor, 0));
      rateMicros = forecastViews ? Math.ceil((priceMinor * MICROS_PER_MINOR) / forecastViews) : lines[0].rateMicros;
    } else {
      const budget = parseMoneyMinor(body.budget);
      if (budget === null) throw new BadRequestException(`Enter a budget in ${promo.currency}.`);
      if (budget < promo.minimumBudgetMinor) throw new BadRequestException(`The minimum budget is ${promo.currency} ${formatMinor(promo.minimumBudgetMinor)}.`);
      if (budget > promo.maximumBudgetMinor) throw new BadRequestException(`The maximum budget is ${promo.currency} ${formatMinor(promo.maximumBudgetMinor)}.`);
      priceMinor = budget;
      rateMicros = bid;
    }
    const problems = lines.filter((line) => line.problem).map((line) => `${line.day}: ${line.problem}`);
    return {
      spot, days, mode, pricing, sharePercent, tab, interests, hours, cap, country, place, sponsorName, headline, linkPostId,
      currency: promo.currency, lines, forecastViews: pricing === 'guaranteed' ? forecastViews : Math.min(forecastViews, Math.floor((priceMinor * MICROS_PER_MINOR) / Math.max(1, bid))),
      priceMinor, rateMicros, problems,
      reach: { ...reach, estimated, fallbackDailyViews: estimated ? spot.fallback_daily_views : null, dailyViews },
    };
  }

  private quoteView(q: Awaited<ReturnType<AdsService['prepare']>>) {
    return {
      spot: { key: q.spot.key, label: q.spot.label, page: q.spot.page, maxSponsors: q.spot.max_sponsors, biddingEnabled: q.spot.bidding_enabled },
      days: q.lines, mode: q.mode, pricing: q.pricing, sharePercent: q.sharePercent, tab: q.tab, interests: q.interests, hours: q.hours, frequencyCap: q.cap,
      country: q.country, place: q.place, currency: q.currency, forecastViews: q.forecastViews, priceMinor: q.priceMinor, rateMicros: q.rateMicros,
      perThousandMinor: Math.ceil((q.rateMicros * 1000) / MICROS_PER_MINOR), problems: q.problems, reach: q.reach,
    };
  }

  /** Everything the buyer agrees to: what is booked, how it shows, the views and the price. */
  private terms(account: ActingAccount, q: Awaited<ReturnType<AdsService['prepare']>>) {
    return {
      account: account.accountId, spot: q.spot.key, days: q.days, mode: q.mode, pricing: q.pricing, sharePercent: q.sharePercent, tab: q.tab, interests: q.interests, hours: q.hours,
      frequencyCap: q.cap, country: q.country, place: q.place?.id ?? null, sponsorName: q.sponsorName, headline: q.headline, linkPostId: q.linkPostId,
      forecastViews: q.forecastViews, rateMicros: q.rateMicros, priceMinor: q.priceMinor, currency: q.currency,
    };
  }

  async quote(account: ActingAccount, value: unknown) {
    const { settings } = await loadAdsSettings(this.db);
    const q = await this.prepare(this.db, account, value, settings);
    return { ...this.quoteView(q), agreed: stamp(this.terms(account, q), this.now()), checkout: await this.checkoutFor(account, settings) };
  }

  /** The booking an earlier request with this confirmation made, or null. Its id is the confirmation's id. */
  private async bookedBefore(client: Pick<SqlClient, 'query'>, account: ActingAccount, id: string | null, value: unknown): Promise<string | null> {
    if (!id) return null;
    const row = (await client.query<{ payer_account_id: string; status: string; digest: string | null }>(
      "SELECT payer_account_id,status,quote->>'agreed' AS digest FROM ad_sponsorships WHERE id=$1", [id])).rows[0];
    if (!row) return null;
    const digest = (value as { agreed: { digest?: unknown } }).agreed.digest;
    if (row.payer_account_id !== account.accountId || row.digest !== digest) throw changedSince(QUOTE_WORDS.different, QUOTE_WORDS.error);
    if (row.status === 'cancelled') throw changedSince('You cancelled this booking. Nothing was charged. Check the price again to make a new one.', QUOTE_WORDS.error);
    return id;
  }

  /**
   * Books and pays in one step from the wallet, so a day cannot be sold twice. Staff then review it.
   * `value.agreed` is the stamp of the quote the buyer saw (M-211): the price is worked out again
   * under the locks, and any difference books and charges nothing. The stamp's id is the booking's
   * id, so a repeated request answers with the first booking and never pays twice.
   */
  async book(account: ActingAccount, value: unknown) {
    const first = await this.bookedBefore(this.db, account, agreedId(value), value);
    if (first) return this.sponsorship(account, first);
    const { settings } = await loadAdsSettings(this.db);
    await requireSold(this.db, account, 'ads');
    const closed = await this.checkoutClosed(settings);
    if (closed) throw new ConflictException({ message: `${closed} Nothing was charged.`, error: 'sponsor_closed' });
    const agreed = readAgreed(value, true, this.now(), QUOTE_WORDS)!;
    const id = agreed.id;
    await this.db.transaction(async (client) => {
      await client.query('SELECT 1 FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      // One booking at a time per spot, so two buyers cannot both take the last place.
      const spotKey = typeof (value as Record<string, unknown>)?.spotKey === 'string' ? (value as Record<string, unknown>).spotKey : '';
      await client.query('SELECT 1 FROM ad_spots WHERE key=$1 FOR UPDATE', [spotKey]);
      const role = await client.query("SELECT 1 FROM account_memberships WHERE identity_id=$1 AND account_id=$2 AND role IN ('owner','editor')", [account.identityId, account.accountId]);
      if (!role.rows.length) throw new ForbiddenException('Only people who can post for this account can buy ads with it.');
      if (await this.bookedBefore(client, account, id, value)) return;
      const q = await this.prepare(client, account, value, settings);
      if (q.problems.length) throw new ConflictException(`Some days are not available: ${q.problems.slice(0, 3).join('; ')}${q.problems.length > 3 ? '…' : ''}. Remove them and try again.`);
      requireSame(agreed, this.terms(account, q), QUOTE_WORDS);
      await enforceWriteLimit(client, account, 'checkout');
      await client.query(`INSERT INTO ad_sponsorships(id,spot_key,payer_account_id,payer_identity_id,sponsor_name,headline,link_post_id,country,place_id,audience_tab,interests,hours,days,mode,share_percent,
          frequency_cap,pricing,rate_micros,forecast_views,price_minor,currency,quote,status)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::date[],$14,$15,$16,$17,$18,$19,$20,$21,$22::jsonb,'draft')`,
        [id, q.spot.key, account.accountId, account.identityId, q.sponsorName, q.headline, q.linkPostId, q.country, q.place?.id ?? null, q.tab, q.interests, q.hours, q.days, q.mode, q.sharePercent,
          q.cap, q.pricing, q.rateMicros, q.forecastViews, q.priceMinor, q.currency, JSON.stringify({ lines: q.lines, reach: q.reach, agreed: agreed.digest })]);
      const paid = await walletDebit(client, { accountId: account.accountId, kind: 'promotion', amountMinor: q.priceMinor, currency: q.currency, referenceType: 'ad_sponsorship', referenceId: id, createdBy: account.identityId });
      await client.query("UPDATE ad_sponsorships SET status='in_review',paid_at=$2,simulated=$3,updated_at=now() WHERE id=$1", [id, new Date(this.now()).toISOString(), paid.simulated]);
      await audit(client, account.identityId, account.accountId, 'ads.sponsorship_paid', id, { spot: q.spot.key, days: q.days.length, mode: q.mode, pricing: q.pricing, priceMinor: q.priceMinor, simulated: paid.simulated });
      await notify(client, account.accountId, `ads:paid:${id}`, 'Sponsorship submitted for review', `Paid ${q.currency} ${formatMinor(q.priceMinor)} from your wallet for ${q.spot.label}. Staff will review it before it shows.`);
    });
    return this.sponsorship(account, id);
  }

  async mine(account: ActingAccount) {
    const rows = await this.db.query<Row>('SELECT *, days::text[] AS days FROM ad_sponsorships WHERE payer_account_id=$1 ORDER BY created_at DESC LIMIT 50', [account.accountId]);
    return { sponsorships: await this.views(rows.rows) };
  }

  async sponsorship(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue, 'Sponsorship');
    const rows = await this.db.query<Row>('SELECT *, days::text[] AS days FROM ad_sponsorships WHERE id=$1 AND payer_account_id=$2', [id, account.accountId]);
    if (!rows.rows[0]) throw new NotFoundException('Sponsorship not found.');
    return (await this.views(rows.rows))[0];
  }

  /** Before staff approve it, a payer may cancel; the whole payment goes back to the wallet. */
  async cancel(account: ActingAccount, idValue: unknown) {
    const id = uuid(idValue, 'Sponsorship');
    await this.db.transaction(async (client) => {
      const row = (await client.query<Row>('SELECT *, days::text[] AS days FROM ad_sponsorships WHERE id=$1 AND payer_account_id=$2 FOR UPDATE', [id, account.accountId])).rows[0];
      if (!row) throw new NotFoundException('Sponsorship not found.');
      if (row.status !== 'in_review') throw new ConflictException('Only a sponsorship still in review can be cancelled.');
      await client.query("UPDATE ad_sponsorships SET status='cancelled',credited_minor=price_minor,version=version+1,updated_at=now() WHERE id=$1", [id]);
      await walletCredit(client, { accountId: row.payer_account_id, kind: 'campaign_credit', amountMinor: Number(row.price_minor), currency: row.currency, referenceType: 'ad_sponsorship', referenceId: id, simulated: row.simulated, note: 'Sponsorship cancelled before review.' });
      await audit(client, account.identityId, account.accountId, 'ads.sponsorship_cancelled', id, {});
    });
    return this.sponsorship(account, id);
  }

  private async views(rows: Row[]) {
    if (!rows.length) return [];
    const stats = await this.db.query<{ id: string; views: string; clicks: string; spent: string; reach: string }>(
      `SELECT s.id, count(v.id)::text AS views, count(v.clicked_at)::text AS clicks, coalesce(sum(v.charge_micros),0)::text AS spent, count(DISTINCT v.viewer_key)::text AS reach
       FROM ad_sponsorships s LEFT JOIN ad_sponsor_views v ON v.sponsorship_id=s.id WHERE s.id = ANY($1::uuid[]) GROUP BY s.id`, [rows.map((row) => row.id)]);
    const spots = await this.db.query<{ key: string; label: string; page: string }>('SELECT key,label,page FROM ad_spots WHERE key = ANY($1::text[])', [Array.from(new Set(rows.map((row) => row.spot_key)))]);
    const byId = new Map(stats.rows.map((row) => [row.id, row]));
    const spotBy = new Map(spots.rows.map((row) => [row.key, row]));
    return rows.map((row) => {
      const s = byId.get(row.id);
      const days = row.days.map(dayText).sort();
      return {
        id: row.id, status: row.status, statusLabel: STATUS_LABEL[row.status], simulated: row.simulated,
        spot: { key: row.spot_key, label: spotBy.get(row.spot_key)?.label ?? row.spot_key, page: spotBy.get(row.spot_key)?.page ?? '' },
        sponsorName: row.sponsor_name, headline: row.headline, linkPostId: row.link_post_id, country: row.country, placeId: row.place_id,
        tab: row.audience_tab, interests: row.interests, hours: row.hours, days, firstDay: days[0], lastDay: days[days.length - 1],
        mode: row.mode, sharePercent: row.share_percent, frequencyCap: row.frequency_cap, pricing: row.pricing, rateMicros: Number(row.rate_micros),
        forecastViews: row.forecast_views, priceMinor: Number(row.price_minor), currency: row.currency, paidAt: iso(row.paid_at), decisionReason: row.decision_reason,
        extensionsUsed: row.extensions_used, creditedMinor: row.credited_minor === null ? null : Number(row.credited_minor), settledAt: iso(row.settled_at), note: row.note,
        delivery: { views: Number(s?.views ?? 0), clicks: Number(s?.clicks ?? 0), people: Number(s?.reach ?? 0), spentMicros: Number(s?.spent ?? 0) },
        createdAt: iso(row.created_at), payerAccountId: row.payer_account_id,
      };
    });
  }

  // ---------- Worker ----------

  /**
   * Every few minutes: a run whose last day is over is finished. A guaranteed run that
   * delivered less than its share of the forecast gets more days, up to maxExtensions times
   * (no refunds: the no-refund, extend rule). A best-effort run's unspent budget goes back to
   * the wallet. Traffic older than 35 days is deleted.
   */
  async tick(limit = 20) {
    const { settings } = await loadAdsSettings(this.db);
    const today = this.today();
    const due = await this.db.query<{ id: string }>(
      `SELECT id FROM ad_sponsorships WHERE status IN ('active','suspended') AND (SELECT max(d) FROM unnest(days) d) < $1::date ORDER BY updated_at LIMIT $2`, [today, limit]);
    let finished = 0, extended = 0;
    for (const { id } of due.rows) {
      const outcome = await this.db.transaction(async (client) => {
        const row = (await client.query<Row>('SELECT *, days::text[] AS days FROM ad_sponsorships WHERE id=$1 FOR UPDATE', [id])).rows[0];
        if (!row || !['active', 'suspended'].includes(row.status)) return null;
        const stat = (await client.query<{ views: string; spent: string }>('SELECT count(*)::text AS views, coalesce(sum(charge_micros),0)::text AS spent FROM ad_sponsor_views WHERE sponsorship_id=$1', [id])).rows[0];
        const views = Number(stat?.views ?? 0), spent = Number(stat?.spent ?? 0);
        const days = row.days.map(dayText).sort();
        if (row.status === 'active' && row.pricing === 'guaranteed' && views * 100 < row.forecast_views * settings.deliveryShortfallPercent && row.extensions_used < settings.maxExtensions) {
          const perDay = Math.max(1, Math.floor(views / days.length));
          const more = Math.min(14, Math.max(1, Math.ceil((row.forecast_views - views) / perDay)));
          const extra = daysBetween(today, new Date(Date.parse(today) + (more - 1) * DAY).toISOString().slice(0, 10));
          await client.query('UPDATE ad_sponsorships SET days=days || $2::date[],extensions_used=extensions_used+1,version=version+1,updated_at=now() WHERE id=$1', [id, extra]);
          await notify(client, row.payer_account_id, `ads:extended:${id}:${row.extensions_used}`, 'Sponsorship extended',
            `${views.toLocaleString('en-GB')} of ${row.forecast_views.toLocaleString('en-GB')} forecast views were delivered, so it runs ${more} more ${more === 1 ? 'day' : 'days'} at no cost.`);
          return 'extended';
        }
        const credit = row.pricing === 'best_effort' && row.status === 'active' ? Math.max(0, Number(row.price_minor) - Math.ceil(spent / MICROS_PER_MINOR)) : 0;
        await client.query("UPDATE ad_sponsorships SET status='settled',settled_at=now(),delivered_views=$2,spent_micros=$3,credited_minor=$4,version=version+1,updated_at=now() WHERE id=$1",
          [id, views, spent, credit]);
        if (credit > 0) await walletCredit(client, { accountId: row.payer_account_id, kind: 'campaign_credit', amountMinor: credit, currency: row.currency, referenceType: 'ad_sponsorship', referenceId: id, simulated: row.simulated, note: 'Unspent sponsorship budget.' });
        await audit(client, null, row.payer_account_id, 'ads.sponsorship_settled', id, { views, spentMicros: spent, creditMinor: credit });
        await notify(client, row.payer_account_id, `ads:settled:${id}`, 'Sponsorship finished',
          `${views.toLocaleString('en-GB')} views delivered.${credit > 0 ? ` The unspent ${row.currency} ${formatMinor(credit)} is back in your Matlao wallet${row.simulated ? ' (simulated money on staging)' : ''}.` : ''}`);
        return 'settled';
      }).catch(() => null);
      if (outcome === 'settled') finished++;
      if (outcome === 'extended') extended++;
    }
    await this.db.query('DELETE FROM ad_traffic WHERE day < $1', [this.today(this.now() - 35 * DAY)]);
    return { finished, extended };
  }

  // ---------- Staff ----------

  private async requireAdmin(account: ActingAccount) {
    const role = await this.db.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
  }

  async adminView(account: ActingAccount) {
    await requireDuty(this.db, account.identityId, 'ads.review');
    const { settings, updated } = await loadAdsSettings(this.db);
    const spots = await this.db.query<Spot & { updated_by: string | null; updated_at: Date | string }>('SELECT * FROM ad_spots ORDER BY page, label');
    const rows = await this.db.query<Row & { payer_name: string }>(
      `SELECT s.*, s.days::text[] AS days, a.display_name AS payer_name FROM ad_sponsorships s JOIN accounts a ON a.id=s.payer_account_id WHERE s.status<>'draft'
       ORDER BY (s.status='in_review') DESC, s.updated_at DESC LIMIT 200`);
    const views = await this.views(rows.rows);
    return {
      settings, updated, defaults: DEFAULT_ADS_SETTINGS,
      spots: spots.rows.map((spot) => ({ key: spot.key, page: spot.page, label: spot.label, maxSponsors: spot.max_sponsors, floorMicros: Number(spot.floor_micros), biddingEnabled: spot.bidding_enabled,
        active: spot.active, fallbackDailyViews: spot.fallback_daily_views, updatedAt: iso(spot.updated_at) })),
      sponsorships: views.map((view, index) => ({ ...view, payer: { id: rows.rows[index].payer_account_id, displayName: rows.rows[index].payer_name } })),
      traffic: await trafficSummary(this.db, settings.trafficDays, this.now()),
    };
  }

  async updateSettings(account: ActingAccount, value: unknown) {
    await this.requireAdmin(account);
    const next = parseAdsSettings(value);
    const { settings } = await loadAdsSettings(this.db);
    await this.db.query(`INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('ads',$1::jsonb,$2,now())
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`, [JSON.stringify(next), account.identityId]);
    await audit(this.db, account.identityId, account.accountId, 'admin.ads_settings_changed', null, { before: settings, after: next });
    return { settings: next };
  }

  /** Adds or changes a spot: its label, floor price, room for sponsors, bidding and whether it is sold. */
  async saveSpot(account: ActingAccount, keyValue: unknown, value: unknown) {
    await this.requireAdmin(account);
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const key = typeof keyValue === 'string' ? keyValue : '';
    const page = key === 'rankings' ? 'rankings' : key.startsWith('hub:') ? 'hub' : key.startsWith('category:') ? 'category' : '';
    if (!page || !/^[a-z]+(:[a-z0-9-]{1,40})?$/.test(key)) throw new BadRequestException('A spot is rankings, hub:<domain> or category:<style>.');
    const label = plain(body.label, 'The label', 80, true);
    const int = (name: string, min: number, max: number) => {
      const n = body[name];
      if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < min || n > max) throw new BadRequestException(`${name} must be a whole number from ${min} to ${max}.`);
      return n;
    };
    const maxSponsors = int('maxSponsors', 1, 3), floorMicros = int('floorMicros', 1, 100_000_000), fallback = int('fallbackDailyViews', 0, 10_000_000);
    if (typeof body.biddingEnabled !== 'boolean' || typeof body.active !== 'boolean') throw new BadRequestException('Say whether bidding is on and whether the spot is sold.');
    const before = await this.spotRow(this.db, key);
    await this.db.query(`INSERT INTO ad_spots(key,page,label,max_sponsors,floor_micros,bidding_enabled,active,fallback_daily_views,updated_by,updated_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now())
      ON CONFLICT (key) DO UPDATE SET label=excluded.label,max_sponsors=excluded.max_sponsors,floor_micros=excluded.floor_micros,bidding_enabled=excluded.bidding_enabled,
        active=excluded.active,fallback_daily_views=excluded.fallback_daily_views,updated_by=excluded.updated_by,updated_at=now()`,
      [key, page, label, maxSponsors, floorMicros, body.biddingEnabled, body.active, fallback, account.identityId]);
    await audit(this.db, account.identityId, account.accountId, 'admin.ad_spot_saved', null, { key, before, after: { label, maxSponsors, floorMicros, biddingEnabled: body.biddingEnabled, active: body.active, fallback } });
    return this.adminView(account);
  }

  /** Staff steps: approve, decline (full credit to the wallet), stop. */
  async staffAct(account: ActingAccount, idValue: unknown, value: unknown) {
    await requireDuty(this.db, account.identityId, 'ads.review');
    const id = uuid(idValue, 'Sponsorship');
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : '';
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
    await this.db.transaction(async (client) => {
      const row = (await client.query<Row>('SELECT *, days::text[] AS days FROM ad_sponsorships WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!row) throw new NotFoundException('Sponsorship not found.');
      if (action === 'approve') {
        if (row.status !== 'in_review') throw new ConflictException('Only sponsorships in review can be approved.');
        await client.query("UPDATE ad_sponsorships SET status='active',reviewed_by=$2,reviewed_at=now(),decision_reason=$3,version=version+1,updated_at=now() WHERE id=$1", [id, account.identityId, reason || null]);
        await notify(client, row.payer_account_id, `ads:approved:${id}`, 'Sponsorship approved', 'Your sponsorship is approved and shows on the days you chose.');
      } else if (action === 'decline') {
        if (row.status !== 'in_review') throw new ConflictException('Only sponsorships in review can be declined.');
        if (reason.length < 3) throw new BadRequestException('Give the reason the member will see.');
        await client.query("UPDATE ad_sponsorships SET status='declined',reviewed_by=$2,reviewed_at=now(),decision_reason=$3,credited_minor=price_minor,version=version+1,updated_at=now() WHERE id=$1", [id, account.identityId, reason]);
        await walletCredit(client, { accountId: row.payer_account_id, kind: 'campaign_credit', amountMinor: Number(row.price_minor), currency: row.currency, referenceType: 'ad_sponsorship', referenceId: id, simulated: row.simulated, note: 'Declined sponsorship, credited in full.' });
        await notify(client, row.payer_account_id, `ads:declined:${id}`, 'Sponsorship declined', `Reason: ${reason}. Your full payment of ${row.currency} ${formatMinor(Number(row.price_minor))} is back in your Matlao wallet.`);
      } else if (action === 'suspend') {
        if (row.status !== 'active') throw new ConflictException('Only booked sponsorships can be stopped.');
        if (reason.length < 3) throw new BadRequestException('Give a reason for stopping it.');
        await client.query("UPDATE ad_sponsorships SET status='suspended',decision_reason=$2,version=version+1,updated_at=now() WHERE id=$1", [id, reason]);
        await notify(client, row.payer_account_id, `ads:suspended:${id}`, 'Sponsorship stopped by staff', `Reason: ${reason}. It no longer shows.`);
      } else throw new BadRequestException('Choose a sponsorship step.');
      await audit(client, account.identityId, row.payer_account_id, 'ads.staff_' + action, id, { from: row.status, reason });
    });
    const rows = await this.db.query<Row>('SELECT *, days::text[] AS days FROM ad_sponsorships WHERE id=$1', [id]);
    return (await this.views(rows.rows))[0];
  }
}

async function audit(client: Pick<SqlClient, 'query'>, actor: string | null, accountId: string, action: string, resourceId: string | null, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), actor, accountId, action, resourceId, JSON.stringify(metadata)]);
}
async function notify(client: Pick<SqlClient, 'query'>, accountId: string, key: string, title: string, body: string) {
  await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'promotion',$4,$5) ON CONFLICT (event_key) DO NOTHING",
    [randomUUID(), accountId, key, title, body]);
}
