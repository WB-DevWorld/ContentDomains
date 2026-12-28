import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database.js';
import { billingMode } from '../billing/woocommerce.js';
import type { ActingAccount } from '../content/content.service.js';
import { EXCLUDED, requireAdmin } from './insights.js';

// Admin > Search to visit (M-176): the path from a search to a completed visit, week by week,
// counted from records Matlao already keeps. Counts only; nothing names a member.

const DAY_MS = 86400000;
const WEEK_MS = 7 * DAY_MS;
/** Full weeks shown before the one in progress. */
export const FULL_WEEKS = 8;
/** A search was useful when the same person opened something within this time. */
export const USEFUL_MINUTES = 30;
/** A client returned when an earlier visit was at most this long ago. */
export const RETURN_DAYS = 60;

/** The Monday, 00:00 UTC, of the week holding `now`. */
export function monday(now: Date): Date {
  const day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return new Date(day - ((now.getUTCDay() + 6) % 7) * DAY_MS);
}

const COUNTS = ['searches', 'usefulSearches', 'looksOpened', 'enquiries', 'lookEnquiries', 'enquiriesDue', 'answeredInADay', 'bookingsPaid', 'visits', 'visitsReviewed', 'makersWithNewClient', 'returningClients'] as const;
type Count = typeof COUNTS[number];
export type PathWeek = { from: string; to: string; inProgress: boolean } & Record<Count, number>;
const dateOf = (at: number) => new Date(at).toISOString().slice(0, 10);

@Injectable()
export class SearchToVisitService {
  constructor(private readonly db: DatabaseService, private readonly clock: () => Date = () => new Date(), private readonly env: NodeJS.ProcessEnv = process.env) {}

  /** GET /api/admin/search-to-visit: eight full weeks and the one in progress, oldest first. */
  async report(account: ActingAccount) {
    await requireAdmin(this.db, account);
    const now = this.clock();
    const start = monday(now).getTime() - FULL_WEEKS * WEEK_MS;
    const params = [new Date(start).toISOString(), now.toISOString()];
    // Simulated payments exist only on a practice server, where they are the only bookings there are.
    const practice = billingMode(this.env) === 'simulate';
    const real = (alias: string) => practice ? 'true' : `NOT ${alias}.simulated`;
    const members = (alias: string) => `${real(alias)} AND NOT ${EXCLUDED(alias + '.client_account_id')} AND NOT ${EXCLUDED(alias + '.seller_account_id')}`;
    const week = (column: string) => `floor(extract(epoch FROM (${column} - $1::timestamptz)) / 604800)::int`;
    const rows = async (sql: string, extra: unknown[] = []) => (await this.db.query<Record<string, string | number>>(sql, [...params, ...extra])).rows;

    const [activity, enquiries, paid, visits, [comeback], [sharing]] = await Promise.all([
      // One pass over the period: for each person, newest first, the nearest thing they opened
      // after each search. Looking it up search by search took longer than the database allows.
      rows(`WITH acts AS (
          SELECT e.name, e.created_at AS at, coalesce(e.account_id::text, e.visitor_hash) AS who, coalesce((e.props->>'results')::int, 0) AS results
          FROM analytics_events e
          WHERE e.name IN ('search_performed','post_viewed','profile_viewed') AND e.created_at >= $1 AND e.created_at < $2
            AND NOT ${EXCLUDED('e.account_id')} AND NOT ${EXCLUDED('e.owner_account_id')}
          UNION ALL SELECT 'booking', b.created_at, b.client_account_id::text, 0 FROM bookings b WHERE b.created_at >= $1 AND b.created_at < $2 AND ${members('b')}
        ), followed AS (
          SELECT name, at, results, min(CASE WHEN name <> 'search_performed' THEN at END) OVER (PARTITION BY who ORDER BY at DESC) AS opened_at FROM acts)
        SELECT ${week('at')} AS week,
          count(*) FILTER (WHERE name='search_performed') AS "searches",
          count(*) FILTER (WHERE name='search_performed' AND results > 0 AND opened_at < at + make_interval(mins => $3::int)) AS "usefulSearches",
          count(*) FILTER (WHERE name='post_viewed') AS "looksOpened"
        FROM followed GROUP BY 1`, [USEFUL_MINUTES]),
      rows(`SELECT ${week('x.created_at')} AS week, count(*) AS "enquiries", count(x.post_id) AS "lookEnquiries",
          count(*) FILTER (WHERE x.created_at <= $2::timestamptz - interval '1 day') AS "enquiriesDue",
          count(*) FILTER (WHERE x.created_at <= $2::timestamptz - interval '1 day' AND EXISTS (SELECT 1 FROM enquiry_messages m
            WHERE m.enquiry_id = x.id AND m.account_id = x.recipient_account_id AND m.created_at <= x.created_at + interval '1 day')) AS "answeredInADay"
        FROM enquiries x WHERE x.created_at >= $1 AND x.created_at < $2 AND NOT ${EXCLUDED('x.sender_account_id')} AND NOT ${EXCLUDED('x.recipient_account_id')}
        GROUP BY 1`),
      // A payment of the wrong amount, or for a time someone else has, is never a booking.
      rows(`SELECT ${week('b.paid_at')} AS week, count(*) AS "bookingsPaid"
        FROM bookings b WHERE b.paid_at >= $1 AND b.paid_at < $2 AND b.payment_status = 'success' AND ${members('b')}
        GROUP BY 1`),
      // Earlier visits are compared by day, so two services on one afternoon are not a return.
      rows(`SELECT ${week('b.starts_at')} AS week, count(*) AS "visits",
          count(*) FILTER (WHERE EXISTS (SELECT 1 FROM offering_reviews r WHERE r.offering_id = b.offering_id AND r.reviewer_account_id = b.client_account_id AND r.basis = 'visit')) AS "visitsReviewed",
          count(DISTINCT b.seller_account_id) FILTER (WHERE NOT EXISTS (SELECT 1 FROM bookings p
            WHERE p.seller_account_id = b.seller_account_id AND p.client_account_id = b.client_account_id AND p.status = 'completed' AND ${real('p')} AND p.starts_at < b.starts_at)) AS "makersWithNewClient",
          count(DISTINCT b.client_account_id) FILTER (WHERE EXISTS (SELECT 1 FROM bookings p
            WHERE p.client_account_id = b.client_account_id AND p.status = 'completed' AND ${members('p')}
              AND p.starts_at < date_trunc('day', b.starts_at, 'UTC') AND p.starts_at >= b.starts_at - make_interval(days => $3::int))) AS "returningClients"
        FROM bookings b WHERE b.status = 'completed' AND b.starts_at >= $1 AND b.starts_at < $2 AND ${members('b')}
        GROUP BY 1`, [RETURN_DAYS]),
      // Of the clients whose first visit is long enough ago to tell, how many came back in time.
      (async () => (await this.db.query<Record<string, string>>(`WITH firsts AS (
          SELECT b.client_account_id AS client, min(b.starts_at) AS at FROM bookings b
          WHERE b.status = 'completed' AND ${members('b')} GROUP BY 1)
        SELECT count(*) AS clients, count(*) FILTER (WHERE EXISTS (SELECT 1 FROM bookings l WHERE l.client_account_id = f.client AND l.status = 'completed' AND ${members('l')}
          AND l.starts_at >= date_trunc('day', f.at, 'UTC') + interval '1 day' AND l.starts_at <= f.at + make_interval(days => $2::int))) AS "cameBack"
        FROM firsts f WHERE f.at < $1::timestamptz - make_interval(days => $2::int)`, [params[1], RETURN_DAYS])).rows)(),
      // Makers whose page can be opened and has a service on it, and how many of them ever shared it (M-202).
      (async () => (await this.db.query<Record<string, string>>(`SELECT count(*) AS makers,
          count(*) FILTER (WHERE EXISTS (SELECT 1 FROM analytics_events e WHERE e.owner_account_id = a.id AND e.name = 'profile_shared' AND e.account_id = a.id)) AS shared
        FROM accounts a WHERE a.deactivated_at IS NULL AND NOT ${EXCLUDED('a.id')}
          AND EXISTS (SELECT 1 FROM content_offerings o WHERE o.account_id = a.id AND o.kind = 'service' AND o.status = 'active')
          AND EXISTS (SELECT 1 FROM posts p WHERE p.account_id = a.id AND p.status = 'published' AND p.visibility = 'public')`)).rows)(),
    ]);

    const weeks = Array.from({ length: FULL_WEEKS + 1 }, (_, index): PathWeek => {
      const found = Object.assign({}, ...[activity, enquiries, paid, visits].map(list => list.find(row => Number(row.week) === index) ?? {})) as Record<string, unknown>;
      const from = start + index * WEEK_MS;
      return { from: dateOf(from), to: dateOf(from + WEEK_MS - DAY_MS), inProgress: index === FULL_WEEKS, ...Object.fromEntries(COUNTS.map(key => [key, Number(found[key] ?? 0)])) as Record<Count, number> };
    });
    return {
      practice,
      weeks,
      comeback: { days: RETURN_DAYS, clients: Number(comeback?.clients ?? 0), cameBack: Number(comeback?.cameBack ?? 0) },
      sharing: { makers: Number(sharing?.makers ?? 0), shared: Number(sharing?.shared ?? 0) },
      notes: [
        'Staff and curated accounts are left out on both sides: what they search, open, ask or book, and what others open, ask or book from them.',
        `A useful search found something, and the same person opened a look or a profile, or started a booking, within ${USEFUL_MINUTES} minutes.`,
        'The steps are counts of what happened in the week, not the same people followed from step to step.',
        'When someone deletes their account, their searches and views, and the views of their looks, leave these numbers too.',
        'Answered within a day: the maker replied in Matlao within 24 hours. Enquiries less than a day old are not counted yet. Replies outside Matlao cannot be seen.',
        'A visit counts in the week it took place, once the maker or Matlao marked it completed, so last week can still grow.',
        'A visit has a review when that client has reviewed that service as a client (M-201). A second visit for the same service counts with the review already there.',
        'A new client is one who completed a first visit with that maker. A returning client had another completed visit, on an earlier day, at most 60 days before, with any maker.',
        'A maker shared their page when they pressed Share or Copy link on their own profile. Whether the link was then sent cannot be seen.',
        'Weeks start on Monday. Times are UTC, which is Accra time.',
      ],
    };
  }
}
