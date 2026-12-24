import type { SqlClient } from '../database.js';

// What a Data & Intelligence report counts from Matlao's own activity (M-156). Every figure is a
// number of different people, never fewer than MINIMUM_GROUP and rounded down to ten, so no line
// points to a person. People are told apart by their sign-in: a signed-out visitor cannot be (one
// person can look like many), so signed-out activity is never counted, and neither is what an
// organisation does. Staff, curated and sample accounts are left out. Nothing here is estimated:
// a line that is too small is left out, and staff see how many were.

export const MINIMUM_GROUP = 50;
const ROUND_TO = 10;
/** The most lines in one figure: the biggest ones. */
export const TOP = 20;

/** id: the place, because its name can change between counts. */
export type FigureRow = { id?: string; name: string; people: number; low?: number; high?: number };
/** note: why there is no figure, when it is not that too few people took part. */
export type Figure = { key: string; title: string; about: string; note?: string; currency?: string; rows: FigureRow[]; tooSmall: number };

type Query = Pick<SqlClient, 'query'>;
type Found = { id?: string; name: string; region?: string | null; people: number; low?: number | null; high?: number | null };
/** Accounts whose activity is not the public's: curated and sample accounts, and staff. */
const NOT_COUNTED = (account: string) => `(${account}.managed OR ${account}.managed_import_key IS NOT NULL
  OR EXISTS (SELECT 1 FROM account_memberships xm JOIN staff_roles xs ON xs.identity_id=xm.identity_id WHERE xm.account_id=${account}.id))`;
/** A person's own account. Each person has one, so different accounts are different people. */
const PERSON = (account: string) => `${account}.kind='personal' AND NOT ${NOT_COUNTED(account)}`;

/** How staff leave one line out, the same in every count. */
export const lineKey = (figure: Figure, row: FigureRow) => `${figure.key}:${row.id ?? row.name}`;

const down = (people: number) => Math.floor(people / ROUND_TO) * ROUND_TO;

function figure(base: Omit<Figure, 'rows' | 'tooSmall'>, found: Found[]): Figure {
  const enough = found.filter((row) => Number(row.people) >= MINIMUM_GROUP);
  // Two places can have the same name: say the region then, and a number if even that is the same.
  const taken = new Set<string>();
  const name = (row: Found) => {
    const full = enough.filter((other) => other.name === row.name).length > 1 && row.region ? `${row.name}, ${row.region}` : row.name;
    let unique = full;
    for (let count = 2; taken.has(unique); count++) unique = `${full} (${count})`;
    taken.add(unique);
    return unique;
  };
  return { ...base, tooSmall: found.length - enough.length, rows: enough.map((row) => ({ ...(row.id ? { id: row.id } : {}), name: name(row), people: down(Number(row.people)), ...(row.low == null ? {} : { low: Number(row.low), high: Number(row.high) }) })).sort((a, b) => b.people - a.people || a.name.localeCompare(b.name)).slice(0, TOP) };
}

/** Searches by one property, by people who were signed in to their own account. */
const searched = (property: 'words' | 'area') => `
  SELECT lower(e.props->>'${property}') AS name,count(DISTINCT e.account_id)::int AS people FROM analytics_events e JOIN accounts a ON a.id=e.account_id
  WHERE e.name='search_performed' AND e.created_at>=$1 AND e.created_at<$2 AND coalesce(e.props->>'${property}','')<>'' AND ${PERSON('a')} GROUP BY 1`;

/** Counts one finished period. start and end are UTC days; end is the day after the last. */
export async function countFigures(client: Query, start: string, end: string): Promise<Figure[]> {
  const period = [`${start}T00:00:00Z`, `${end}T00:00:00Z`];
  const rows = async (sql: string, params: unknown[] = period) => (await client.query<Found>(sql, params)).rows;
  // Part of a month must not read as the whole: no search figure unless they were kept from the first day.
  const kept = (await client.query<{ whole: boolean }>("SELECT coalesce(min(created_at)<$1::timestamptz+interval '1 day',false) AS whole FROM analytics_events", [period[0]])).rows[0]?.whole === true;
  const searches = async (base: Omit<Figure, 'rows' | 'tooSmall'>, property: 'words' | 'area') => (kept ? figure(base, await rows(searched(property)))
    : figure({ ...base, note: 'Matlao did not keep searches for the whole period.' }, []));
  return [
    await searches({ key: 'searches', title: 'What people searched for', about: 'Signed-in members who searched these words on Matlao.' }, 'words'),
    await searches({ key: 'places', title: 'Where people looked', about: 'Signed-in members who searched in these places.' }, 'area'),
    figure({ key: 'saved', title: 'Styles people saved', about: 'Members who saved someone else’s public post in each style.' }, await rows(
      `SELECT p.style_category AS name,count(DISTINCT s.account_id)::int AS people FROM post_saves s JOIN posts p ON p.id=s.post_id JOIN accounts a ON a.id=s.account_id
       WHERE s.created_at>=$1 AND s.created_at<$2 AND p.style_category IS NOT NULL AND p.status='published' AND p.visibility='public' AND p.account_id<>s.account_id
         AND ${PERSON('a')} GROUP BY 1`)),
    figure({ key: 'posted', title: 'Styles people posted', about: 'Members who published a public post in each style from their own account.' }, await rows(
      `SELECT p.style_category AS name,count(DISTINCT p.account_id)::int AS people FROM posts p JOIN accounts a ON a.id=p.account_id
       WHERE p.published_at>=$1 AND p.published_at<$2 AND p.style_category IS NOT NULL AND p.status='published' AND p.visibility='public'
         AND ${PERSON('a')} GROUP BY 1`)),
    // Organisations sell too: a seller is the person who owns the account, so nobody counts twice.
    figure({ key: 'prices', title: 'Prices sellers ask for services', currency: 'GHS', about: 'The middle half of the “from” prices in cedis that sellers show for their services, by area, on the day this was counted. Each seller counts once in an area, with their middle price.' }, await rows(
      `WITH sellers AS (SELECT o.place_id,own.person,percentile_cont(0.5) WITHIN GROUP (ORDER BY o.price_minor) AS price
          FROM content_offerings o JOIN accounts a ON a.id=o.account_id
          CROSS JOIN LATERAL (SELECT min(m.identity_id::text) AS person FROM account_memberships m WHERE m.account_id=a.id AND m.role='owner') own
          WHERE o.kind='service' AND o.status='active' AND o.price_minor>0 AND o.price_currency='GHS' AND o.created_at<$1 AND own.person IS NOT NULL
            AND a.deactivated_at IS NULL AND a.accesslobby_suspended_at IS NULL AND matlao_service_shown(a.plan,o.id,o.account_id)
            AND NOT ${NOT_COUNTED('a')} GROUP BY o.place_id,own.person)
       SELECT l.id,l.name||coalesce(', '||l.parent_name,'') AS name,l.region_name AS region,count(*)::int AS people,
         round((percentile_cont(0.25) WITHIN GROUP (ORDER BY s.price)/100)::numeric)::float8 AS low,
         round((percentile_cont(0.75) WITHIN GROUP (ORDER BY s.price)/100)::numeric)::float8 AS high FROM sellers s JOIN places l ON l.id=s.place_id GROUP BY l.id ORDER BY l.id`, [period[1]])),
  ];
}
