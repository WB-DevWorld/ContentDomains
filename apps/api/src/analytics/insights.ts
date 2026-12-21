import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { DatabaseService, type SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';

// Insights (M-125): totals and daily counts read from Matlao's own tables. A member sees
// only their own content's numbers and never who viewed it. Staff see totals for the
// whole of Matlao; search words appear only once at least MIN_PEOPLE different people
// searched them, and nothing names a member.

export const PERIODS = [7, 28, 90] as const;
/** The smallest group of people Matlao reports on its own (the same floor Promote uses). */
export const MIN_PEOPLE = 3;
const DAY_MS = 86400000;

export function parsePeriod(value: unknown): number {
  if (value === undefined || value === '') return 28;
  const days = Number(value);
  if (!(PERIODS as readonly number[]).includes(days)) throw new BadRequestException('Choose 7, 28 or 90 days.');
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
const EXCLUDED = (column: string) => `(EXISTS (SELECT 1 FROM accounts xa WHERE xa.id=${column} AND xa.managed) OR EXISTS (SELECT 1 FROM identities xi JOIN staff_roles xs ON xs.identity_id=xi.id WHERE xi.account_id=${column}))`;

type Pair = { now: number; before: number };
const n = (value: unknown) => Number(value ?? 0);

@Injectable()
export class InsightsService {
  constructor(private readonly db: DatabaseService, private readonly clock: () => Date = () => new Date()) {}

  /** GET /api/insights: the acting account's own posts and profile. */
  async member(account: ActingAccount, period: unknown) {
    const days = parsePeriod(period);
    const w = windows(days, this.clock());
    const id = account.accountId;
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
    const pair = (row: Record<string, string> | undefined, key: string): Pair => ({ now: n(row?.[key + '_now']), before: n(row?.[key + '_before']) });
    const byDay = await q<{ day: string; views: string; profile: string }>(`SELECT to_char(d.day,'YYYY-MM-DD') AS day,
        count(e.id) FILTER (WHERE e.name='post_viewed') AS views, count(e.id) FILTER (WHERE e.name='profile_viewed') AS profile
      FROM generate_series($3::timestamptz, $4::timestamptz - interval '1 day', interval '1 day') AS d(day)
      LEFT JOIN analytics_events e ON e.owner_account_id=$1 AND e.created_at >= d.day AND e.created_at < d.day + interval '1 day'
      GROUP BY d.day ORDER BY d.day`);
    const topPosts = await q<{ id: string; caption: string; published_at: Date | null; views: string; likes: string; saves: string }>(`SELECT p.id, left(p.caption, 120) AS caption, p.published_at,
        (SELECT count(*) FROM analytics_events e WHERE e.subject_id=p.id AND e.name='post_viewed' AND e.created_at >= $3 AND e.created_at < $4) AS views,
        (SELECT count(*) FROM post_likes l WHERE l.post_id=p.id AND l.account_id<>$1 AND l.created_at >= $3 AND l.created_at < $4) AS likes,
        (SELECT count(*) FROM post_saves s WHERE s.post_id=p.id AND s.account_id<>$1 AND s.created_at >= $3 AND s.created_at < $4) AS saves
      FROM posts p WHERE p.account_id=$1 AND p.status='published' AND p.visibility='public'
      ORDER BY views DESC, p.published_at DESC NULLS LAST LIMIT 5`);
    const surfaces = await q<{ surface: string; views: string }>(`SELECT coalesce(e.surface,'post') AS surface, count(*) AS views FROM analytics_events e
      WHERE e.owner_account_id=$1 AND e.name='post_viewed' AND e.created_at >= $3 AND e.created_at < $4 GROUP BY 1 ORDER BY 2 DESC`);
    return {
      period: { days, from: w.from, to: w.to, timezone: 'UTC' },
      totals: {
        postViews: pair(totals, 'views'), viewers: pair(totals, 'viewers'), profileVisits: pair(totals, 'profile'),
        likes: pair(social, 'likes'), saves: pair(social, 'saves'), comments: pair(social, 'comments'),
        newFollowers: pair(social, 'follows'), enquiries: pair(social, 'enquiries'), followers: n(social?.followers),
      },
      byDay: byDay.map(r => ({ day: r.day, postViews: n(r.views), profileVisits: n(r.profile) })),
      topPosts: topPosts.filter(p => n(p.views) + n(p.likes) + n(p.saves) > 0).map(p => ({ id: p.id, caption: p.caption, publishedAt: p.published_at, views: n(p.views), likes: n(p.likes), saves: n(p.saves) })),
      surfaces: surfaces.map(s => ({ surface: s.surface, views: n(s.views) })),
      notes: [
        'Views count once per person per post in 30 minutes. Your own views are not counted.',
        'Viewers who are not signed in are counted per day, so the people count can be a little high.',
        'Likes, saves and comments are from other members. Who viewed your posts is never shown.',
      ],
    };
  }

  /** GET /api/admin/insights: Matlao as a whole, for admins. */
  async admin(account: ActingAccount, period: unknown) {
    await requireAdmin(this.db, account);
    const days = parsePeriod(period);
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

async function requireAdmin(client: Pick<SqlClient, 'query'>, account: ActingAccount) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}
