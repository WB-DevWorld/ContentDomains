import { randomUUID } from 'node:crypto';
import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { DatabaseService, type SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';

// Insights (M-125): totals and counts read from Matlao's own tables. A member sees only
// their own content's numbers and never who viewed them. Staff see totals for the whole of
// Matlao; search words appear only once at least MIN_PEOPLE different people searched them,
// and nothing names a member.
//
// Insights are a paid feature (owner, 21 December 2026): Free has none, and each higher
// plan sees more. The tiers below are the defaults; an admin may replace them with
// commercial_settings key 'insights' ({tiers: {<plan>: {periods, parts}}}), checked by
// parseInsightTiers, so the plans page and the API always agree (M-050, M-095).

export const PLANS = ['Free', 'Basic', 'Plus', 'Pro', 'Max', 'Ultra'] as const;
export type Plan = typeof PLANS[number];
/** Periods a member may choose, in days. 1,918 days is the full 5 years and 3 months kept. */
export const PERIODS = [7, 28, 90, 365, 1918] as const;
/** What a plan's Insights page shows beyond the plain totals. */
export const PARTS = ['totals', 'change', 'daily', 'viewers', 'enquiries', 'topPosts', 'surfaces'] as const;
export type Part = typeof PARTS[number];
export type Tier = { periods: number[]; parts: Part[] };
export const DEFAULT_TIERS: Record<Plan, Tier> = {
  Free: { periods: [], parts: [] },
  Basic: { periods: [7], parts: ['totals'] },
  Plus: { periods: [7, 28], parts: ['totals', 'change', 'daily'] },
  Pro: { periods: [7, 28, 90], parts: ['totals', 'change', 'daily', 'viewers', 'enquiries', 'topPosts'] },
  Max: { periods: [7, 28, 90, 365], parts: [...PARTS] },
  Ultra: { periods: [...PERIODS], parts: [...PARTS] },
};
export const PART_LABELS: Record<Part, string> = {
  totals: 'Views, profile visits, likes, saves, comments and new followers',
  change: 'Change on the period before',
  daily: 'Views day by day',
  viewers: 'How many different people viewed',
  enquiries: 'Enquiries received',
  topPosts: 'Your best posts',
  surfaces: 'Where people saw your posts',
};
/** The smallest group of people Matlao reports on its own (the same floor Promote uses). */
export const MIN_PEOPLE = 3;
const DAY_MS = 86400000;

/** Why a tier table cannot be used, or the table itself. Every plan must keep at least what the plan below it has. */
export function checkInsightTiers(value: unknown): { tiers: Record<Plan, Tier> } | { problem: string } {
  const tiers = value && typeof value === 'object' ? (value as { tiers?: unknown }).tiers : undefined;
  if (!tiers || typeof tiers !== 'object') return { problem: 'Send tiers for every plan.' };
  const out = {} as Record<Plan, Tier>;
  let below: Tier = { periods: [], parts: [] };
  let belowPlan = '';
  for (const plan of PLANS) {
    const raw = (tiers as Record<string, unknown>)[plan] as { periods?: unknown; parts?: unknown } | undefined;
    if (!raw || !Array.isArray(raw.periods) || !Array.isArray(raw.parts)) return { problem: `${plan} needs a list of periods and a list of parts.` };
    if (raw.periods.some(d => !(PERIODS as readonly unknown[]).includes(d))) return { problem: `${plan}: periods can only be ${PERIODS.join(', ')} days.` };
    if (raw.parts.some(p => !(PARTS as readonly unknown[]).includes(p))) return { problem: `${plan}: unknown part.` };
    const periods = [...new Set(raw.periods as number[])].sort((a, b) => a - b);
    const parts = PARTS.filter(part => (raw.parts as unknown[]).includes(part));
    if (periods.length && !parts.includes('totals')) return { problem: `${plan}: a plan with Insights always shows the totals.` };
    if (!periods.length && parts.length) return { problem: `${plan}: choose at least one period, or no parts.` };
    if (!below.periods.every(d => periods.includes(d)) || !below.parts.every(p => parts.includes(p))) return { problem: `${plan} must keep everything ${belowPlan} has.` };
    out[plan] = below = { periods, parts };
    belowPlan = plan;
  }
  return { tiers: out };
}

/** A stored tier table, or the defaults when nothing valid is stored. */
export function parseInsightTiers(value: unknown): Record<Plan, Tier> {
  const checked = checkInsightTiers(value);
  return 'tiers' in checked ? checked.tiers : DEFAULT_TIERS;
}

export function tierOf(tiers: Record<Plan, Tier>, plan: string): Tier {
  return tiers[(PLANS as readonly string[]).includes(plan) ? plan as Plan : 'Free'];
}

/** The first plan that has Insights at all. */
export function firstInsightPlan(tiers: Record<Plan, Tier>): Plan | null {
  return PLANS.find(plan => tiers[plan].periods.length > 0) ?? null;
}

export function parsePeriod(value: unknown, allowed: readonly number[] = PERIODS): number {
  const fallback = allowed.includes(28) ? 28 : allowed.at(-1) ?? 28;
  if (value === undefined || value === '') return fallback;
  const days = Number(value);
  if (!allowed.includes(days)) throw new BadRequestException(`Choose ${allowed.join(', ').replace(/, (\d+)$/, ' or $1')} days.`);
  return days;
}

/** The current window and the one before it, both ending at the start of the next UTC day. */
export function windows(days: number, now = new Date()) {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + DAY_MS);
  const start = new Date(end.getTime() - days * DAY_MS);
  const before = new Date(start.getTime() - days * DAY_MS);
  return { start: start.toISOString(), end: end.toISOString(), before: before.toISOString(), from: start.toISOString().slice(0, 10), to: new Date(end.getTime() - DAY_MS).toISOString().slice(0, 10) };
}

/** Staff (the personal account of an identity with any staff role) or curated (managed) accounts. */
export const EXCLUDED = (column: string) => `(EXISTS (SELECT 1 FROM accounts xa WHERE xa.id=${column} AND xa.managed) OR EXISTS (SELECT 1 FROM identities xi JOIN staff_roles xs ON xs.identity_id=xi.id WHERE xi.account_id=${column}))`;

type Pair = { now: number; before: number };
const n = (value: unknown) => Number(value ?? 0);

@Injectable()
export class InsightsService {
  constructor(private readonly db: DatabaseService, private readonly clock: () => Date = () => new Date()) {}

  async tiers(): Promise<Record<Plan, Tier>> {
    const row = (await this.db.query<{ value: unknown }>("SELECT value FROM commercial_settings WHERE key='insights'")).rows[0];
    return parseInsightTiers(row?.value);
  }

  /** What every plan unlocks, for the Insights page and the plans page. */
  static ladder(tiers: Record<Plan, Tier>) {
    return PLANS.map(plan => ({ plan, periods: tiers[plan].periods, parts: tiers[plan].parts.map(part => ({ part, label: PART_LABELS[part] })) }));
  }

  /** GET /api/insights: the acting account's own posts and profile, as much as its plan allows. */
  async member(account: ActingAccount, period: unknown) {
    const tiers = await this.tiers();
    const tier = tierOf(tiers, account.plan);
    const access = { plan: account.plan, periods: tier.periods, parts: tier.parts, firstPlan: firstInsightPlan(tiers), ladder: InsightsService.ladder(tiers) };
    if (!tier.periods.length) return { locked: true as const, access };
    const days = parsePeriod(period, tier.periods);
    const has = (part: Part) => tier.parts.includes(part);
    const w = windows(days, this.clock());
    const id = account.accountId;
    // Long periods are shown month by month; up to 90 days, day by day.
    const bucket = days > 90 ? 'month' : 'day';
    // The first CTE names every parameter's type, so a query may leave some of them unused.
    const q = <T>(sql: string) => this.db.query<T>(`WITH typed AS (SELECT $1::uuid, $2::timestamptz, $3::timestamptz, $4::timestamptz) ${sql}`, [id, w.before, w.start, w.end]).then(r => r.rows);
    // Each measure for the current window ("now") and the one before it ("before").
    const [totals] = await q<Record<string, string>>(`SELECT
        count(*) FILTER (WHERE e.name='post_viewed' AND e.created_at >= $3) AS views_now,
        count(*) FILTER (WHERE e.name='post_viewed' AND e.created_at < $3) AS views_before,
        count(DISTINCT coalesce(e.account_id::text, e.visitor_hash)) FILTER (WHERE e.name='post_viewed' AND e.created_at >= $3) AS viewers_now,
        count(DISTINCT coalesce(e.account_id::text, e.visitor_hash)) FILTER (WHERE e.name='post_viewed' AND e.created_at < $3) AS viewers_before,
        count(*) FILTER (WHERE e.name='profile_viewed' AND e.created_at >= $3) AS profile_now,
        count(*) FILTER (WHERE e.name='profile_viewed' AND e.created_at < $3) AS profile_before
      FROM analytics_events e WHERE e.owner_account_id=$1 AND e.created_at >= $2 AND e.created_at < $4`);
    const [social] = await q<Record<string, string>>(`SELECT
        (SELECT count(*) FROM post_likes l JOIN posts p ON p.id=l.post_id WHERE p.account_id=$1 AND l.account_id<>$1 AND l.created_at >= $3 AND l.created_at < $4) AS likes_now,
        (SELECT count(*) FROM post_likes l JOIN posts p ON p.id=l.post_id WHERE p.account_id=$1 AND l.account_id<>$1 AND l.created_at >= $2 AND l.created_at < $3) AS likes_before,
        (SELECT count(*) FROM post_saves s JOIN posts p ON p.id=s.post_id WHERE p.account_id=$1 AND s.account_id<>$1 AND s.created_at >= $3 AND s.created_at < $4) AS saves_now,
        (SELECT count(*) FROM post_saves s JOIN posts p ON p.id=s.post_id WHERE p.account_id=$1 AND s.account_id<>$1 AND s.created_at >= $2 AND s.created_at < $3) AS saves_before,
        (SELECT count(*) FROM post_comments c JOIN posts p ON p.id=c.post_id WHERE p.account_id=$1 AND c.account_id<>$1 AND c.status='visible' AND c.created_at >= $3 AND c.created_at < $4) AS comments_now,
        (SELECT count(*) FROM post_comments c JOIN posts p ON p.id=c.post_id WHERE p.account_id=$1 AND c.account_id<>$1 AND c.status='visible' AND c.created_at >= $2 AND c.created_at < $3) AS comments_before,
        (SELECT count(*) FROM account_follows f WHERE f.followee_account_id=$1 AND f.created_at >= $3 AND f.created_at < $4) AS follows_now,
        (SELECT count(*) FROM account_follows f WHERE f.followee_account_id=$1 AND f.created_at >= $2 AND f.created_at < $3) AS follows_before,
        (SELECT count(*) FROM enquiries x WHERE x.recipient_account_id=$1 AND x.created_at >= $3 AND x.created_at < $4) AS enquiries_now,
        (SELECT count(*) FROM enquiries x WHERE x.recipient_account_id=$1 AND x.created_at >= $2 AND x.created_at < $3) AS enquiries_before,
        (SELECT count(*) FROM account_follows f WHERE f.followee_account_id=$1) AS followers`);
    // Without "change", the period before is not shown: only the current number.
    const pair = (row: Record<string, string> | undefined, key: string): Pair | number => has('change') ? { now: n(row?.[key + '_now']), before: n(row?.[key + '_before']) } : n(row?.[key + '_now']);
    const byPeriod = has('daily') ? (await q<{ day: string; views: string; profile: string }>(`SELECT to_char(d.day,'YYYY-MM-DD') AS day,
        count(e.id) FILTER (WHERE e.name='post_viewed') AS views, count(e.id) FILTER (WHERE e.name='profile_viewed') AS profile
      FROM generate_series(date_trunc('${bucket}', $3::timestamptz), $4::timestamptz - interval '1 day', interval '1 ${bucket}') AS d(day)
      LEFT JOIN analytics_events e ON e.owner_account_id=$1 AND e.created_at >= greatest(d.day, $3) AND e.created_at < least(d.day + interval '1 ${bucket}', $4)
      GROUP BY d.day ORDER BY d.day`)).map(r => ({ day: r.day, postViews: n(r.views), profileVisits: n(r.profile) })) : undefined;
    const topPosts = has('topPosts') ? (await q<{ id: string; caption: string; published_at: Date | null; views: string; likes: string; saves: string }>(`SELECT p.id, left(p.caption, 120) AS caption, p.published_at,
        (SELECT count(*) FROM analytics_events e WHERE e.subject_id=p.id AND e.name='post_viewed' AND e.created_at >= $3 AND e.created_at < $4) AS views,
        (SELECT count(*) FROM post_likes l WHERE l.post_id=p.id AND l.account_id<>$1 AND l.created_at >= $3 AND l.created_at < $4) AS likes,
        (SELECT count(*) FROM post_saves s WHERE s.post_id=p.id AND s.account_id<>$1 AND s.created_at >= $3 AND s.created_at < $4) AS saves
      FROM posts p WHERE p.account_id=$1 AND p.status='published' AND p.visibility='public'
      ORDER BY views DESC, p.published_at DESC NULLS LAST LIMIT 5`))
      .filter(p => n(p.views) + n(p.likes) + n(p.saves) > 0).map(p => ({ id: p.id, caption: p.caption, publishedAt: p.published_at, views: n(p.views), likes: n(p.likes), saves: n(p.saves) })) : undefined;
    const surfaces = has('surfaces') ? (await q<{ surface: string; views: string }>(`SELECT coalesce(e.surface,'post') AS surface, count(*) AS views FROM analytics_events e
      WHERE e.owner_account_id=$1 AND e.name='post_viewed' AND e.created_at >= $3 AND e.created_at < $4 GROUP BY 1 ORDER BY 2 DESC`)).map(s => ({ surface: s.surface, views: n(s.views) })) : undefined;
    return {
      locked: false as const,
      access,
      period: { days, from: w.from, to: w.to, timezone: 'UTC', bucket },
      totals: {
        postViews: pair(totals, 'views'), profileVisits: pair(totals, 'profile'),
        likes: pair(social, 'likes'), saves: pair(social, 'saves'), comments: pair(social, 'comments'),
        newFollowers: pair(social, 'follows'), followers: n(social?.followers),
        ...(has('viewers') ? { viewers: pair(totals, 'viewers') } : {}),
        ...(has('enquiries') ? { enquiries: pair(social, 'enquiries') } : {}),
      },
      byDay: byPeriod, topPosts, surfaces,
      notes: [
        'Views count once per person per post in 30 minutes. Your own views are not counted.',
        ...(has('viewers') ? ['Viewers who are not signed in are counted per day, so the people count can be a little high.'] : []),
        'Likes, saves and comments are from other members. Who viewed your posts is never shown.',
      ],
    };
  }

  /** GET /api/admin/insights/tiers: what each plan's Insights show, with the choices and the defaults. */
  async adminTiers(account: ActingAccount) {
    await requireAdmin(this.db, account);
    const row = (await this.db.query<{ value: unknown; updated_at: Date }>("SELECT value, updated_at FROM commercial_settings WHERE key='insights'")).rows[0];
    const stored = row ? checkInsightTiers(row.value) : null;
    return {
      tiers: InsightsService.ladder(parseInsightTiers(row?.value)),
      custom: !!stored && 'tiers' in stored,
      updatedAt: row?.updated_at ?? null,
      periods: [...PERIODS],
      parts: PARTS.map(part => ({ part, label: PART_LABELS[part] })),
      defaults: InsightsService.ladder(DEFAULT_TIERS),
    };
  }

  /** PUT /api/admin/insights/tiers: admins change the tiers ({tiers} or {reset: true}). The previous table is kept in the audit record. */
  async updateTiers(account: ActingAccount, value: unknown) {
    return this.db.transaction(async client => {
      await requireAdmin(client, account);
      const reset = !!value && typeof value === 'object' && (value as { reset?: unknown }).reset === true;
      const checked = reset ? { tiers: DEFAULT_TIERS } : checkInsightTiers(value);
      if ('problem' in checked) throw new BadRequestException(checked.problem);
      const before = parseInsightTiers((await client.query<{ value: unknown }>("SELECT value FROM commercial_settings WHERE key='insights'")).rows[0]?.value);
      if (reset) await client.query("DELETE FROM commercial_settings WHERE key='insights'");
      else await client.query(`INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('insights',$1::jsonb,$2,now())
        ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=now()`, [JSON.stringify({ tiers: checked.tiers }), account.identityId]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'admin.insight_tiers', null, JSON.stringify({ before, after: checked.tiers, reset })]);
      return { tiers: InsightsService.ladder(checked.tiers), custom: !reset };
    });
  }

  /** GET /api/admin/insights: Matlao as a whole, for admins. */
  async admin(account: ActingAccount, period: unknown) {
    await requireAdmin(this.db, account);
    const days = parsePeriod(period, [7, 28, 90, 365]);
    const w = windows(days, this.clock());
    const q = <T>(sql: string, extra: unknown[] = []) => this.db.query<T>(`WITH typed AS (SELECT $1::timestamptz, $2::timestamptz, $3::timestamptz) ${sql}`, [w.before, w.start, w.end, ...extra]).then(r => r.rows);
    const [members] = await q<Record<string, string>>(`SELECT
        (SELECT count(*) FROM accounts a WHERE a.kind='personal' AND NOT ${EXCLUDED('a.id')}) AS members,
        (SELECT count(*) FROM accounts a WHERE a.kind='personal' AND a.created_at >= $2 AND a.created_at < $3 AND NOT ${EXCLUDED('a.id')}) AS joined_now,
        (SELECT count(*) FROM accounts a WHERE a.kind='personal' AND a.created_at >= $1 AND a.created_at < $2 AND NOT ${EXCLUDED('a.id')}) AS joined_before,
        (SELECT count(*) FROM posts p WHERE p.status='published' AND p.published_at >= $2 AND p.published_at < $3) AS posts_now,
        (SELECT count(*) FROM posts p WHERE p.status='published' AND p.published_at >= $1 AND p.published_at < $2) AS posts_before,
        (SELECT count(*) FROM enquiries x WHERE x.created_at >= $2 AND x.created_at < $3) AS enquiries_now,
        (SELECT count(*) FROM enquiries x WHERE x.created_at >= $1 AND x.created_at < $2) AS enquiries_before,
        (SELECT count(*) FROM account_follows f WHERE f.created_at >= $2 AND f.created_at < $3) AS follows_now,
        (SELECT count(*) FROM account_follows f WHERE f.created_at >= $1 AND f.created_at < $2) AS follows_before`);
    // Active: a member who viewed, searched, posted, liked, saved, commented, followed or sent an enquiry.
    const active = (from: string, to: string) => `SELECT count(DISTINCT who) FROM (
        SELECT e.account_id AS who FROM analytics_events e WHERE e.account_id IS NOT NULL AND e.created_at >= ${from} AND e.created_at < ${to}
        UNION ALL SELECT p.account_id FROM posts p WHERE p.created_at >= ${from} AND p.created_at < ${to}
        UNION ALL SELECT l.account_id FROM post_likes l WHERE l.created_at >= ${from} AND l.created_at < ${to}
        UNION ALL SELECT s.account_id FROM post_saves s WHERE s.created_at >= ${from} AND s.created_at < ${to}
        UNION ALL SELECT c.account_id FROM post_comments c WHERE c.created_at >= ${from} AND c.created_at < ${to}
        UNION ALL SELECT f.follower_account_id FROM account_follows f WHERE f.created_at >= ${from} AND f.created_at < ${to}
        UNION ALL SELECT x.sender_account_id FROM enquiries x WHERE x.created_at >= ${from} AND x.created_at < ${to}
      ) acted WHERE NOT ${EXCLUDED('acted.who')}`;
    const [activity] = await q<Record<string, string>>(`SELECT (${active('$2', '$3')}) AS active_now, (${active('$1', '$2')}) AS active_before,
        count(*) FILTER (WHERE e.name='post_viewed' AND e.created_at >= $2) AS views_now,
        count(*) FILTER (WHERE e.name='post_viewed' AND e.created_at < $2) AS views_before,
        count(*) FILTER (WHERE e.name='profile_viewed' AND e.created_at >= $2) AS profile_now,
        count(*) FILTER (WHERE e.name='profile_viewed' AND e.created_at < $2) AS profile_before,
        count(*) FILTER (WHERE e.name='search_performed' AND e.created_at >= $2) AS searches_now,
        count(*) FILTER (WHERE e.name='search_performed' AND e.created_at < $2) AS searches_before,
        count(*) FILTER (WHERE e.name='search_performed' AND e.created_at >= $2 AND (e.props->>'results')::int = 0) AS empty_now,
        count(*) FILTER (WHERE e.name='search_performed' AND e.created_at < $2 AND (e.props->>'results')::int = 0) AS empty_before
      FROM analytics_events e WHERE e.created_at >= $1 AND e.created_at < $3`);
    const pair = (row: Record<string, string> | undefined, key: string): Pair => ({ now: n(row?.[key + '_now']), before: n(row?.[key + '_before']) });
    const byDay = await q<Record<string, string>>(`SELECT to_char(d.day,'YYYY-MM-DD') AS day,
        (SELECT count(*) FROM accounts a WHERE a.kind='personal' AND a.created_at >= d.day AND a.created_at < d.day + interval '1 day' AND NOT ${EXCLUDED('a.id')}) AS joined,
        (SELECT count(*) FROM posts p WHERE p.status='published' AND p.published_at >= d.day AND p.published_at < d.day + interval '1 day') AS posts,
        (SELECT count(*) FROM analytics_events e WHERE e.name='post_viewed' AND e.created_at >= d.day AND e.created_at < d.day + interval '1 day') AS views,
        (SELECT count(*) FROM analytics_events e WHERE e.name='search_performed' AND e.created_at >= d.day AND e.created_at < d.day + interval '1 day') AS searches,
        (SELECT count(*) FROM enquiries x WHERE x.created_at >= d.day AND x.created_at < d.day + interval '1 day') AS enquiries
      FROM generate_series($2::timestamptz, $3::timestamptz - interval '1 day', interval '1 day') AS d(day) ORDER BY d.day`);
    // Where members came from, and how many of them have paid for anything since (plans, shop, Promote).
    const sources = await q<Record<string, string | null>>(`SELECT s.via, s.utm_source AS source, s.utm_campaign AS campaign, count(*) AS joined,
        count(*) FILTER (WHERE EXISTS (SELECT 1 FROM billing_invoices i WHERE i.account_id=s.account_id AND i.status='paid' AND NOT i.simulated)
          OR EXISTS (SELECT 1 FROM shop_orders o WHERE o.account_id=s.account_id AND o.goods_paid_at IS NOT NULL AND NOT o.simulated)
          OR EXISTS (SELECT 1 FROM promotion_campaigns c WHERE c.payer_account_id=s.account_id AND c.paid_at IS NOT NULL AND NOT c.simulated)) AS paying
      FROM signup_sources s WHERE s.created_at >= $2 AND s.created_at < $3 AND (s.account_id IS NULL OR NOT ${EXCLUDED('s.account_id')})
      GROUP BY 1,2,3 ORDER BY joined DESC LIMIT 20`);
    const people = `count(DISTINCT coalesce(e.account_id::text, e.visitor_hash))`;
    const searches = await q<{ words: string; searches: string; people: string; empty: string }>(`SELECT e.props->>'words' AS words, count(*) AS searches, ${people} AS people,
        count(*) FILTER (WHERE (e.props->>'results')::int = 0) AS empty
      FROM analytics_events e WHERE e.name='search_performed' AND e.created_at >= $2 AND e.created_at < $3 AND coalesce(e.props->>'words','') <> ''
      GROUP BY 1 HAVING ${people} >= $4::int ORDER BY searches DESC LIMIT 20`, [MIN_PEOPLE]);
    const emptySearches = await q<{ words: string; searches: string; people: string }>(`SELECT e.props->>'words' AS words, count(*) AS searches, ${people} AS people
      FROM analytics_events e WHERE e.name='search_performed' AND e.created_at >= $2 AND e.created_at < $3 AND coalesce(e.props->>'words','') <> '' AND (e.props->>'results')::int = 0
      GROUP BY 1 HAVING ${people} >= $4::int ORDER BY searches DESC LIMIT 20`, [MIN_PEOPLE]);
    const places = await q<{ area: string; searches: string; people: string }>(`SELECT e.props->>'area' AS area, count(*) AS searches, ${people} AS people
      FROM analytics_events e WHERE e.name='search_performed' AND e.created_at >= $2 AND e.created_at < $3 AND coalesce(e.props->>'area','') <> ''
      GROUP BY 1 HAVING ${people} >= $4::int ORDER BY searches DESC LIMIT 10`, [MIN_PEOPLE]);
    return {
      period: { days, from: w.from, to: w.to, timezone: 'UTC' },
      totals: {
        members: n(members?.members), joined: pair(members, 'joined'), active: pair(activity, 'active'),
        posts: pair(members, 'posts'), enquiries: pair(members, 'enquiries'), follows: pair(members, 'follows'),
        postViews: pair(activity, 'views'), profileVisits: pair(activity, 'profile'),
        searches: pair(activity, 'searches'), emptySearches: pair(activity, 'empty'),
      },
      byDay: byDay.map(r => ({ day: r.day, joined: n(r.joined), posts: n(r.posts), postViews: n(r.views), searches: n(r.searches), enquiries: n(r.enquiries) })),
      sources: sources.map(s => ({ via: s.via, source: s.source, campaign: s.campaign, joined: n(s.joined), paying: n(s.paying) })),
      topSearches: searches.map(s => ({ words: s.words, searches: n(s.searches), people: n(s.people), empty: n(s.empty) })),
      emptySearches: emptySearches.map(s => ({ words: s.words, searches: n(s.searches), people: n(s.people) })),
      topPlaces: places.map(s => ({ area: s.area, searches: n(s.searches), people: n(s.people) })),
      notes: [
        'Staff and curated accounts are left out of members, sign-ups, active members and sources.',
        'Active means the member viewed, searched, posted, liked, saved, commented, followed or sent an enquiry.',
        `Search words and places show only when at least ${MIN_PEOPLE} different people searched them.`,
        'Paying means a verified plan payment, a paid shop order or a paid Promote campaign since joining (simulated payments are left out).',
        'Days are UTC (Accra time).',
      ],
    };
  }
}

export async function requireAdmin(client: Pick<SqlClient, 'query'>, account: ActingAccount) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}
