import { createHmac } from 'node:crypto';
import type { SqlClient } from '../database.js';
import type { SearchContext } from '../content/content.service.js';
import { knownRobot } from '../content/known-robots.js';

// Real page traffic for Matlao Ads (M-132). The owner asked (21 December 2026) that buyers
// see realistic numbers from the site's real traffic, not account totals. Every page that
// can carry an ad records who opened it, signed in or not, and estimates read it back.

type Query = Pick<SqlClient, 'query'>;
export type Surface = 'feed' | 'explore' | 'rankings' | 'hub' | 'category' | 'people';

/**
 * The same viewer key Promote has used since M-058: the account for members, otherwise a
 * keyed hash of address and browser. Null for a signed-out robot (known-robots.ts).
 */
export function viewerKeyFor(secret: string, accountId: string | null, context: SearchContext | null): string | null {
  if (accountId) return 'a:' + accountId.toLowerCase();
  const agent = context?.userAgent;
  if (knownRobot(agent)) return null;
  return 'g:' + createHmac('sha256', secret).update(`${context?.address ?? ''}|${agent}`).digest('base64url').slice(0, 32);
}

/** Staff and curated (managed) accounts never count as audience, impressions or traffic. */
export async function staffOrManaged(client: Query, accountId: string | null): Promise<boolean> {
  if (!accountId) return false;
  const found = await client.query<{ excluded: boolean }>(
    `SELECT (coalesce(a.managed,false) OR EXISTS (SELECT 1 FROM account_memberships m JOIN staff_roles s ON s.identity_id=m.identity_id WHERE m.account_id=a.id)) AS excluded
     FROM accounts a WHERE a.id=$1`, [accountId]);
  return found.rows[0]?.excluded !== false;
}

export type TrafficHit = { surface: Surface; scope?: string; country: string | null; area?: string; tab?: string; viewerKey: string; at: number };
/** One more opening of a page by a viewer in this hour. Never throws: measuring never breaks a page. */
export async function recordTraffic(client: Query, hit: TrafficHit): Promise<void> {
  const at = new Date(hit.at);
  await client.query(
    `INSERT INTO ad_traffic(day,hour,surface,scope,country,area,tab,viewer_key,signed_in,views) VALUES($1,$2,$3,$4,$5,lower($6),$7,$8,$9,1)
     ON CONFLICT (day,surface,scope,country,area,tab,hour,viewer_key) DO UPDATE SET views=ad_traffic.views+1`,
    [at.toISOString().slice(0, 10), at.getUTCHours(), hit.surface, hit.scope ?? '', hit.country ?? '', (hit.area ?? '').slice(0, 120), hit.tab ?? 'everyone', hit.viewerKey, hit.viewerKey.startsWith('a:')],
  ).catch(() => undefined);
}

const interestCache = new Map<string, { at: number; interests: string[] }>();
/**
 * A member's interests: the style categories of posts they opened in the last 30 days or
 * saved in the last 90. Read from Matlao's own tables only; cached for ten minutes.
 * Signed-out visitors have none, so they match interest targeting only by the page itself.
 */
export async function viewerInterests(client: Query, accountId: string | null, now: number): Promise<string[]> {
  if (!accountId) return [];
  const cached = interestCache.get(accountId);
  if (cached && now >= cached.at && now - cached.at < 600_000) return cached.interests;
  const since30 = new Date(now - 30 * 86_400_000).toISOString();
  const since90 = new Date(now - 90 * 86_400_000).toISOString();
  const rows = await client.query<{ style_category: string }>(
    `SELECT DISTINCT p.style_category FROM (
       SELECT e.subject_id AS post_id FROM analytics_events e WHERE e.account_id=$1 AND e.name='post_viewed' AND e.created_at>$2
       UNION SELECT s.post_id FROM post_saves s WHERE s.account_id=$1 AND s.created_at>$3) x
     JOIN posts p ON p.id=x.post_id WHERE p.style_category IS NOT NULL LIMIT 20`, [accountId, since30, since90]).catch(() => ({ rows: [] as { style_category: string }[] }));
  const interests = rows.rows.map((row) => row.style_category);
  if (interestCache.size > 5000) interestCache.clear();
  interestCache.set(accountId, { at: now, interests });
  return interests;
}

export type ReachQuery = {
  surfaces: Surface[];
  /** Only these page scopes (a hub's domain, a category key); null for any. */
  scopes?: string[] | null;
  country: string | null;
  area?: string | null;
  tab?: 'everyone' | 'female' | 'male';
  hours?: number[];
  interests?: string[];
  /** The page itself is about one of the interests (a category page): everyone matches. */
  contextMatches?: boolean;
  /** At most this many views a viewer a day count. */
  capPerDay: number;
  trafficDays: number;
  now: number;
};

export type Reach = {
  basis: 'measured' | 'none';
  measuredDays: number;
  /** Different people (signed in or not) who opened these pages on an average day. */
  visitorsPerDay: number;
  signedOutPercent: number;
  /** Openings a day, each viewer counted at most capPerDay times. */
  viewsPerDay: number;
  /** Of those, the views that match the targeting. */
  matchedViewsPerDay: number;
  /** Share of viewers matching interest targeting (100 without it). */
  interestMatchPercent: number;
};

/**
 * Average daily reach over the last full days of real traffic (today is left out because it
 * is not over). With less history than trafficDays, the days since traffic was first
 * recorded are used, so a new page is not diluted by days before it was measured.
 */
export async function measuredReach(client: Query, q: ReachQuery): Promise<Reach> {
  const today = new Date(q.now).toISOString().slice(0, 10);
  const since = new Date(q.now - q.trafficDays * 86_400_000).toISOString().slice(0, 10);
  const first = await client.query<{ first: string | null }>("SELECT to_char(min(day),'YYYY-MM-DD') AS first FROM ad_traffic WHERE surface = ANY($1::text[])", [q.surfaces]);
  const firstDay = first.rows[0]?.first ?? null;
  const span = firstDay ? Math.round((Date.parse(today) - Date.parse(firstDay > since ? firstDay : since)) / 86_400_000) : 0;
  const empty: Reach = { basis: 'none', measuredDays: 0, visitorsPerDay: 0, signedOutPercent: 0, viewsPerDay: 0, matchedViewsPerDay: 0, interestMatchPercent: q.interests?.length ? 0 : 100 };
  if (span < 1) return empty;
  const tab = q.tab ?? 'everyone';
  const params: unknown[] = [q.surfaces, since, today, q.scopes ?? null, q.country ?? '', (q.area ?? '').toLowerCase(), tab, q.hours?.length ? q.hours : null, q.capPerDay];
  const rows = await client.query<{ day_visitors: string; signed_out: string; visitors: string; views: string; viewer_keys: string[] | null }>(
    `WITH hits AS (
       SELECT day, viewer_key, signed_in, sum(views) AS views FROM ad_traffic
       WHERE surface = ANY($1::text[]) AND day >= $2 AND day < $3
         AND ($4::text[] IS NULL OR scope = ANY($4::text[]))
         AND ($5 = '' OR country = $5)
         AND ($6 = '' OR area = $6)
         AND ($7 = 'everyone' OR tab = $7)
         AND ($8::smallint[] IS NULL OR hour = ANY($8::smallint[]))
       GROUP BY day, viewer_key, signed_in)
     SELECT count(*)::text AS day_visitors,
            count(DISTINCT viewer_key) FILTER (WHERE NOT signed_in)::text AS signed_out,
            count(DISTINCT viewer_key)::text AS visitors,
            coalesce(sum(least(views, $9)),0)::text AS views,
            (SELECT array_agg(DISTINCT viewer_key) FROM (SELECT viewer_key FROM hits WHERE signed_in LIMIT 5000) k) AS viewer_keys
     FROM hits`, params);
  const row = rows.rows[0];
  const visitors = Number(row?.visitors ?? 0);
  if (!visitors) return { ...empty, basis: 'measured', measuredDays: span };
  const viewsPerDay = Math.round(Number(row.views) / span);
  let interestMatchPercent = 100;
  if (q.interests?.length && !q.contextMatches) {
    const members = (row.viewer_keys ?? []).map((key) => key.slice(2));
    const since30 = new Date(q.now - 30 * 86_400_000).toISOString();
    const since90 = new Date(q.now - 90 * 86_400_000).toISOString();
    const matched = members.length ? await client.query<{ n: string }>(
      `SELECT count(DISTINCT x.account_id)::text AS n FROM (
         SELECT e.account_id, e.subject_id AS post_id FROM analytics_events e WHERE e.account_id = ANY($1::uuid[]) AND e.name='post_viewed' AND e.created_at>$3
         UNION SELECT s.account_id, s.post_id FROM post_saves s WHERE s.account_id = ANY($1::uuid[]) AND s.created_at>$4) x
       JOIN posts p ON p.id=x.post_id WHERE p.style_category = ANY($2::text[])`, [members, q.interests, since30, since90]).catch(() => ({ rows: [{ n: '0' }] })) : { rows: [{ n: '0' }] };
    interestMatchPercent = Math.min(100, Math.round((Number(matched.rows[0]?.n ?? 0) / visitors) * 100));
  }
  return {
    basis: 'measured', measuredDays: span,
    visitorsPerDay: Math.round(Number(row.day_visitors) / span),
    signedOutPercent: Math.round((Number(row.signed_out) / visitors) * 100),
    viewsPerDay,
    matchedViewsPerDay: Math.floor((viewsPerDay * interestMatchPercent) / 100),
    interestMatchPercent,
  };
}

/** Admin summary: visitors a day per page over the estimate window. */
export async function trafficSummary(client: Query, trafficDays: number, now: number) {
  const today = new Date(now).toISOString().slice(0, 10);
  const since = new Date(now - trafficDays * 86_400_000).toISOString().slice(0, 10);
  const rows = await client.query<{ surface: string; scope: string; days: string; day_visitors: string; visitors: string; signed_out: string; views: string }>(
    `WITH v AS (SELECT surface, scope, day, viewer_key, bool_or(signed_in) AS signed_in, sum(views) AS views FROM ad_traffic WHERE day >= $1 AND day < $2 GROUP BY 1,2,3,4)
     SELECT surface, scope, count(DISTINCT day)::text AS days, count(*)::text AS day_visitors, count(DISTINCT viewer_key)::text AS visitors,
       count(DISTINCT viewer_key) FILTER (WHERE NOT signed_in)::text AS signed_out, sum(views)::text AS views
     FROM v GROUP BY surface, scope ORDER BY surface, scope LIMIT 100`, [since, today]);
  return rows.rows.map((row) => {
    const days = Math.max(1, Number(row.days));
    return { surface: row.surface, scope: row.scope, measuredDays: Number(row.days), visitorsPerDay: Math.round(Number(row.day_visitors) / days), viewsPerDay: Math.round(Number(row.views) / days),
      visitors: Number(row.visitors), signedOutPercent: Number(row.visitors) ? Math.round((Number(row.signed_out) / Number(row.visitors)) * 100) : 0 };
  });
}
