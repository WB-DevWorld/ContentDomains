import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseService, SqlClient } from '../database.js';
import type { Fetcher } from '../billing/woocommerce.js';
import type { Demand, ProductRequests, Wish } from './product-requests.js';

// M-184: what members ask the shop for (M-182), sent to purchasing in ERPNext through the Commerce
// Bridge's door for customer requests (its docs/CUSTOMER_REQUESTS.md). Equal wishes go as one line:
// the product, how many and how many people, never who. Matlao tells its members itself. The door
// calls nobody, so Matlao asks where its lines stand. Off until both settings are filled in.

const METHOD = '/api/method/cetech_commerce_bridge.customer_requests.';
const MOST = 100_000;
const AT_ONCE = 100;
/** Shorter than the hour of failed rounds that staff are not told about, so that one passing refusal stays quiet. */
const RETRY_MS = 3_300_000;
/** One round never holds the worker for longer than about this. */
const ROUND_MS = 45_000;
/** The goods are there. */
const HERE = ['in_stock', 'arrived'];
/** Nothing more will come of it. */
const OVER = ['told', 'closed'];
/** It was never seen there. again: more than one number was sent, so nobody can tell which one it is when it shows up. */
const UNSEEN = ['new', 'again'];
/** Purchasing does not have it: it never arrived, or somebody deleted it there. */
const ABSENT = [...UNSEEN, 'unknown'];
/** So many lines in a row that the door stumbles over mean that it is the door. */
const STUMBLES = 3;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Row = { ref: string; topic_hash: string; sku: string | null;
  /** While customers is 0: how many of it people have taken who could buy theirs since. */ quantity: number;
  /** 0 while it is not certain which numbers stand there: the answer to a change was lost, or not clear. */ customers: number; pending_quantity: number | null; pending_customers: number | null; needed_by: string | null;
  /** Null while it is not certain which numbers purchasing has: then today's are always said again. */ buying: string | null;
  settled: boolean; status: string; expected_by: string | null; retry_at: Date | string | null };
type Share = { ref: string; request_id: string; quantity: number; status: string };
/** What a line covers: for people who wait (by request), and for people whose account is closed for now. */
type Held = { waiting: Map<string, number>; away: number };
type Numbers = { quantity: number; customers: number; neededBy: string | null; buying: string };
type Done = { sent: number; finished: number; refused: number; stumbled: number };
/**
 * What staff read about a thing, from all its lines: the one that needs them most. reference finds it in ERPNext.
 * unsure: it is ordered, only ERPNext knows how many, and somebody has to say so. missing: how many of what people
 * wait for were on lines that purchasing closed or deleted. stuck: how many came more than a day ago, while those they
 * were for still lack them: sold to somebody else, or not in the shop yet. Only a person can tell which.
 */
export type PurchasingState = { reference: string; status: string; expectedBy: string | null; refused: boolean; unsure: boolean; missing: number; stuck: number };
/** The door refused this one line, whatever it does with others. */
class Refused extends Error {}
/** An answer that does not say whether it was taken. */
class Unclear extends Refused {}
/** The door failed on this one line; the next may do better. */
class Stumbled extends Refused {}
/** The door cannot be used at all just now: closed, a wrong login or no answer. */
export class PurchasingDown extends Error { override name = 'PurchasingDown'; }

/** Something that will not come right by itself. Its name is what the alert says. */
function trouble(name: 'PurchasingSettingsUnreadable' | 'LineNobodyWantsNotTakenBack', message: string) {
  const error = new Error(message); error.name = name; return error;
}

/** Ordered in a number that Matlao cannot tell. Purchasing's answer "ordered" names none, so a person reads it there. */
const unsure = (row: Row) => row.settled && row.customers === 0 && ![...OVER, ...ABSENT].includes(row.status);
/** The goods came a day ago or longer (updated_at is when purchasing last said something new), and nothing about the line is uncertain. */
const STUCK_SQL = "(l.status IN ('in_stock','arrived','told') AND l.customers>0 AND l.pending_quantity IS NULL AND l.updated_at < now() - interval '1 day')";
/** People who still wait for goods of such lines, and how much of it no other line has for them: what asking again orders. $1: topics. */
const STUCK_PEOPLE_SQL = `SELECT t.topic_hash,r.id,t.elsewhere::int AS elsewhere,least(t.held,greatest(0,r.quantity-t.elsewhere)) AS lacks FROM (
    SELECT l.topic_hash,s.request_id,sum(s.quantity) FILTER (WHERE ${STUCK_SQL}) AS held,coalesce(sum(coalesce(s.pending,s.quantity)) FILTER (WHERE NOT ${STUCK_SQL}),0) AS elsewhere
      FROM shop_purchasing_shares s JOIN shop_purchasing_lines l ON l.ref=s.ref WHERE l.topic_hash=ANY($1::text[]) GROUP BY l.topic_hash,s.request_id) t
  JOIN shop_requests r ON r.id=t.request_id JOIN accounts a ON a.id=r.account_id WHERE t.held>0 AND r.status IN ('open','sourcing') AND a.deactivated_at IS NULL`;
/** Purchasing closed or deleted it: what it was for does not come. */
const DEAD = ['closed', 'unknown'];
const dead = (row: Row) => DEAD.includes(row.status);
/** The part of a request that is really on its way or here, beside the line $1. */
const ELSEWHERE_SQL = "(SELECT coalesce(sum(o.quantity),0) FROM shop_purchasing_shares o JOIN shop_purchasing_lines l ON l.ref=o.ref AND l.settled AND l.status NOT IN ('closed','unknown') WHERE o.request_id=r.id AND o.ref<>$1)";

/** The same with lines that purchasing closed or deleted, as ask_up_to counts. */
const ANYWHERE_SQL = '(SELECT coalesce(sum(o.quantity),0) FROM shop_purchasing_shares o JOIN shop_purchasing_lines l ON l.ref=o.ref AND l.settled WHERE o.request_id=r.id AND o.ref<>$1)';

export const topicHash = (topic: string) => createHash('sha256').update(topic).digest('hex');
/** From now on nobody knows its number, and nobody has taken any of it. */
const UNCERTAIN = 'customers=0,quantity=0';
const COLUMNS = 'ref,topic_hash,sku,quantity,customers,pending_quantity,pending_customers,needed_by::text AS needed_by,buying,settled,status,expected_by::text AS expected_by,retry_at';

/** The door's address and login, or null while it is not set. Plain http only on this machine, outside production. */
export function purchasingDoor(env: NodeJS.ProcessEnv = process.env): { url: string; login: string } | null {
  const login = env.MATLAO_PURCHASING_LOGIN?.trim() ?? '';
  let url: URL;
  try { url = new URL(env.MATLAO_PURCHASING_URL?.trim() ?? ''); } catch { return null; }
  const local = env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !local) || url.username || url.password || !/^[A-Za-z0-9]{8,64}:[A-Za-z0-9]{8,64}$/.test(login)) return null;
  return { url: url.origin + url.pathname.replace(/\/+$/, ''), login };
}

/** Where the things in `topics` stand at purchasing, for staff. */
export async function purchasingStates(client: Pick<SqlClient, 'query'>, topics: string[]): Promise<Map<string, PurchasingState>> {
  const names = new Map(topics.map((topic) => [topicHash(topic), topic])); const states = new Map<string, PurchasingState>();
  if (!names.size) return states;
  const { rows } = await client.query<Row & { waiting: number }>(`SELECT ${COLUMNS},(SELECT coalesce(sum(s.quantity),0)::int FROM shop_purchasing_shares s JOIN shop_requests r ON r.id=s.request_id JOIN accounts a ON a.id=r.account_id
      WHERE s.ref=l.ref AND r.status IN ('open','sourcing') AND a.deactivated_at IS NULL) AS waiting FROM shop_purchasing_lines l WHERE topic_hash=ANY($1::text[]) ORDER BY created_at DESC,ref`, [[...names.keys()]]);
  const stuck = new Map((await client.query<{ topic_hash: string; n: number }>(`SELECT topic_hash,sum(lacks)::int AS n FROM (${STUCK_PEOPLE_SQL}) p GROUP BY topic_hash`, [[...names.keys()]])).rows.map((row) => [row.topic_hash, Number(row.n)]));
  const gone = (row: Row & { waiting: number }) => dead(row) && row.waiting > 0;
  // What needs somebody most comes first, then the newest.
  const order = [unsure, gone, (row: Row) => row.retry_at !== null, (row: Row & { waiting: number }) => [...HERE, 'told'].includes(row.status) && row.waiting > 0, (row: Row) => !dead(row), () => true];
  for (const [hash, topic] of names) {
    const lines = rows.filter((row) => row.topic_hash === hash);
    const row = order.map((which) => lines.find(which)).find(Boolean);
    if (row) states.set(topic, { reference: row.ref, status: UNSEEN.includes(row.status) ? 'new' : row.status, expectedBy: row.expected_by, refused: row.retry_at !== null, unsure: unsure(row), missing: lines.filter(gone).reduce((total, line) => total + line.waiting, 0), stuck: stuck.get(hash) ?? 0 });
  }
  return states;
}

export class Purchasing {
  constructor(private readonly db: DatabaseService, private readonly requests: Pick<ProductRequests, 'wanted'>, private readonly fetcher: Fetcher = fetch as Fetcher,
    private readonly env: NodeJS.ProcessEnv = process.env, private readonly now: () => number = Date.now) {}

  /** Worker: brings purchasing's lines in step with what members wait for. Throws when the door cannot be used. */
  async tick(): Promise<Done> {
    const done: Done = { sent: 0, finished: 0, refused: 0, stumbled: 0 };
    if (!purchasingDoor(this.env)) {
      // Empty is off. Filled in but unreadable must not look the same.
      if (this.env.MATLAO_PURCHASING_URL?.trim() || this.env.MATLAO_PURCHASING_LOGIN?.trim()) throw trouble('PurchasingSettingsUnreadable', 'MATLAO_PURCHASING_URL or MATLAO_PURCHASING_LOGIN is missing or cannot be read.');
      return done;
    }
    const until = this.now() + ROUND_MS;
    await this.readStatuses();
    await this.useUp();
    const rows = await this.db.query<Row>(`SELECT ${COLUMNS} FROM shop_purchasing_lines ORDER BY created_at,ref`);
    const shares = await this.db.query<Share>('SELECT s.ref,s.request_id,s.quantity,r.status FROM shop_purchasing_shares s JOIN shop_requests r ON r.id=s.request_id');
    const topics = new Map((await this.requests.wanted()).map((demand) => [topicHash(demand.key), demand]));
    const lines = new Map<string, Row[]>();
    for (const row of rows.rows) lines.set(row.topic_hash, [...(lines.get(row.topic_hash) ?? []), row]);
    const waiting = new Set([...topics.values()].flatMap((topic) => topic.wishes.map((wish) => wish.id)));
    // Somebody who only may have been on a line has nothing of it any more once it is closed or deleted.
    const over = new Set(rows.rows.filter((row) => row.settled && !unsure(row)).map((row) => row.ref));
    const held = new Map<string, Held>(rows.rows.map((row) => [row.ref, { waiting: new Map(), away: 0 }]));
    for (const share of shares.rows) {
      const line = held.get(share.ref);
      if (!share.quantity && over.has(share.ref)) continue;
      if (waiting.has(share.request_id)) line?.waiting.set(share.request_id, Number(share.quantity));
      // Refused by staff: what was on order for them is free again. Anyone else may come back.
      else if (line && share.status !== 'declined') line.away += Number(share.quantity);
    }
    for (const hash of new Set([...lines.keys(), ...topics.keys()])) {
      if (this.now() > until) break;
      await this.settle(hash, topics.get(hash) ?? null, lines.get(hash) ?? [], held, done);
    }
    // Staff see a refusal beside the people who wait. A line without them shows nowhere, so its failing is told.
    const unseen = await this.db.query<{ ref: string; topic_hash: string }>('SELECT ref,topic_hash FROM shop_purchasing_lines WHERE retry_at IS NOT NULL');
    if (unseen.rows.some((row) => !topics.has(row.topic_hash))) throw trouble('LineNobodyWantsNotTakenBack', 'Purchasing refuses to take back a line that nobody waits for.');
    return done;
  }

  /** Staff read in ERPNext how many are ordered. Whom they are for is worked out again: first those it was for. False when nobody needs to know any more. */
  async ordered(client: Pick<SqlClient, 'query'>, topic: string, ref: string, quantity: number): Promise<boolean> {
    const { rows: [row] } = await client.query<Row>(`SELECT ${COLUMNS} FROM shop_purchasing_lines WHERE ref=$1 AND topic_hash=$2 FOR UPDATE`, [ref, topicHash(topic)]);
    if (!row || !unsure(row)) return false;
    await this.useUp(client);
    const { rows: [line] } = await client.query<{ taken: number }>('SELECT quantity AS taken FROM shop_purchasing_lines WHERE ref=$1', [ref]);
    const people = await client.query<{ id: string; wants: number; first: number }>(`SELECT r.id,greatest(0,r.quantity-${ELSEWHERE_SQL})::int AS wants,
        greatest(0,CASE WHEN r.ask_up_to>0 THEN least(r.quantity-${ELSEWHERE_SQL},r.ask_up_to-${ANYWHERE_SQL}) ELSE r.quantity-${ELSEWHERE_SQL} END)::int AS first
      FROM shop_requests r JOIN accounts a ON a.id=r.account_id LEFT JOIN shop_purchasing_shares s ON s.request_id=r.id AND s.ref=$1
      WHERE r.topic=$2 AND r.status IN ('open','sourcing') AND (a.deactivated_at IS NULL OR s.ref IS NOT NULL) ORDER BY s.ref IS NULL,r.created_at,r.id`, [ref, topic]);
    await client.query('DELETE FROM shop_purchasing_shares WHERE ref=$1', [ref]);
    const left = Math.max(0, quantity - Number(line!.taken)); let spare = left; let covered = 0;
    // Everybody has what was asked for them before anybody has more.
    const shares = people.rows.map((person) => { const share = Math.min(spare, Number(person.first)); spare -= share; return { ...person, share }; });
    for (const person of shares) { const more = Math.min(spare, Number(person.wants) - person.share); spare -= more; person.share += more; }
    for (const { id, share } of shares) {
      if (share <= 0) continue;
      covered += 1;
      await client.query('INSERT INTO shop_purchasing_shares(ref,request_id,quantity) VALUES($1,$2,$3)', [ref, id, share]);
    }
    await client.query('UPDATE shop_purchasing_lines SET quantity=$2,customers=$3 WHERE ref=$1', [ref, left, Math.max(1, covered)]);
    return true;
  }

  /**
   * Staff say that what came was sold to others: those it was for have nothing of it any more, so the next round asks
   * for it again. quantity is what staff were shown; false when it is another number by now.
   */
  async again(client: Pick<SqlClient, 'query'>, topic: string, quantity: number): Promise<boolean> {
    const lines = await client.query<{ ref: string }>(`SELECT l.ref FROM shop_purchasing_lines l WHERE l.topic_hash=$1 AND ${STUCK_SQL} ORDER BY l.ref FOR UPDATE`, [topicHash(topic)]);
    const refs = lines.rows.map((row) => row.ref);
    const people = (await client.query<{ id: string; elsewhere: number; lacks: number }>(STUCK_PEOPLE_SQL, [[topicHash(topic)]])).rows;
    if (people.reduce((total, row) => total + Number(row.lacks), 0) !== quantity) return false;
    const ids = people.map((row) => row.id);
    await client.query('DELETE FROM shop_purchasing_shares WHERE ref=ANY($1::text[]) AND request_id=ANY($2::uuid[])', [refs, ids]);
    // Its number stands for goods that came, so what is asked for now gets a line of its own.
    await client.query('UPDATE shop_purchasing_lines SET settled=true WHERE ref=ANY($1::text[])', [refs]);
    // Purchasing hears of this many for these people, and of nothing else, whatever the shop's list says by now.
    for (const row of people) await client.query('UPDATE shop_requests SET ask_up_to=$2 WHERE id=$1', [row.id, Number(row.elsewhere) + Number(row.lacks)]);
    return true;
  }

  /**
   * Members who could buy it have used up their part of what was ordered, so nobody else is given it: never more than
   * they wanted, first from lines whose number is known, then from one whose number is not. There it is added up until
   * staff say the number. What a line that can still change had for them beyond that is free.
   */
  private async useUp(client: Pick<SqlClient, 'query'> = this.db) {
    await client.query(`WITH served AS (DELETE FROM shop_purchasing_shares s USING shop_requests r, shop_purchasing_lines l
        WHERE r.id=s.request_id AND l.ref=s.ref AND l.settled AND r.status='available'
        RETURNING s.ref,s.request_id,s.quantity,r.quantity AS wanted,CASE WHEN l.status IN ('closed','unknown') THEN 'gone' WHEN l.customers>0 THEN 'known' ELSE 'unsure' END AS kind),
      parts AS (SELECT ref,kind,quantity,row_number() OVER (PARTITION BY request_id,kind ORDER BY ref) AS place,
          greatest(0,wanted-coalesce(sum(quantity) FILTER (WHERE kind='known') OVER (PARTITION BY request_id ORDER BY kind='known' DESC,ref ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0)) AS rest FROM served),
      used AS (SELECT ref,sum(CASE WHEN kind='known' THEN -least(quantity,rest) WHEN kind='unsure' AND place=1 THEN rest ELSE 0 END)::int AS change FROM parts GROUP BY ref),
      later AS (UPDATE shop_purchasing_shares s SET quantity=least(s.quantity,t.rest),pending=CASE WHEN s.pending IS NOT NULL THEN least(s.pending,t.rest) END
        FROM (SELECT request_id,greatest(0,max(wanted)-coalesce(sum(quantity) FILTER (WHERE kind='known'),0))::int AS rest FROM served GROUP BY request_id) t, shop_purchasing_lines l
        WHERE s.request_id=t.request_id AND l.ref=s.ref AND NOT l.settled)
      UPDATE shop_purchasing_lines l SET quantity=greatest(0,l.quantity+u.change) FROM used u WHERE l.ref=u.ref`);
  }

  private async readStatuses() {
    const rows = await this.db.query<Row>(`SELECT ${COLUMNS} FROM shop_purchasing_lines WHERE status NOT IN ('told','closed') ORDER BY created_at,ref`);
    for (let at = 0; at < rows.rows.length; at += AT_ONCE) {
      const part = rows.rows.slice(at, at + AT_ONCE);
      const answer = await this.call('GET', 'statuses', { request_ids: JSON.stringify(part.map((row) => row.ref)) });
      for (const row of part) {
        const found = answer[row.ref] as { status?: unknown; expected_by?: unknown } | undefined;
        // Left out: purchasing does not have it. Either it never arrived, or somebody deleted it there.
        if (!found && UNSEEN.includes(row.status) && !row.settled) continue;
        const status = found ? found.status : 'unknown';
        if (typeof status !== 'string' || !/^[a-z_]{1,30}$/.test(status)) continue;
        const expected = typeof found?.expected_by === 'string' && DAY.test(found.expected_by) ? found.expected_by : null;
        if (status === row.status && expected === row.expected_by) continue;
        // It was never there and now it is: the one number that was sent has arrived and only its answer was lost. Nothing has to be repeated.
        const arrived = !row.settled && ABSENT.includes(row.status) && !ABSENT.includes(status);
        const first = arrived && row.status === 'new' && row.pending_quantity !== null;
        // More than one number was sent, or somebody deleted it and put it back. What was sent last is repeated; without that nobody knows its number.
        const doubt = arrived && row.pending_quantity === null;
        await this.db.transaction(async (client) => {
          if (first) await this.take(client, row.ref);
          // Matlao took it back for these people itself, and only that answer was lost. It is not purchasing's no to them.
          if (OVER.includes(status) && !row.settled) await client.query('DELETE FROM shop_purchasing_shares WHERE ref=$1 AND pending=0', [row.ref]);
          // Finished or deleted there: an earlier refusal no longer matters.
          await client.query(`UPDATE shop_purchasing_lines SET status=$2,expected_by=$3::date,settled=settled OR $4,retry_at=CASE WHEN $5 THEN NULL ELSE retry_at END${doubt ? `,${UNCERTAIN},buying=NULL` : ''},updated_at=now() WHERE ref=$1`,
            [row.ref, status, expected, OVER.includes(status), arrived || status === 'unknown' || OVER.includes(status)]);
        });
      }
    }
  }

  /** What was sent last is what purchasing has. */
  private async take(client: Pick<SqlClient, 'query'>, ref: string) {
    await client.query('UPDATE shop_purchasing_shares SET quantity=pending WHERE ref=$1 AND pending IS NOT NULL', [ref]);
    await this.drop(client, ref);
    await client.query('UPDATE shop_purchasing_lines SET quantity=pending_quantity,customers=pending_customers,pending_quantity=NULL,pending_customers=NULL WHERE ref=$1', [ref]);
  }

  /** Forgets whom the last number was for, once it is taken or cannot be any more. While it may be taken, they are remembered with 0. */
  private async drop(client: Pick<SqlClient, 'query'>, ref: string, maybe = false) {
    await client.query(`DELETE FROM shop_purchasing_shares WHERE ref=$1 AND quantity=0${maybe ? ' AND pending=0' : ''}`, [ref]);
    await client.query('UPDATE shop_purchasing_shares SET pending=NULL WHERE ref=$1', [ref]);
  }

  private async settle(hash: string, topic: Demand | null, rows: Row[], held: Map<string, Held>, done: Done) {
    const wishes = topic?.wishes ?? [];
    const open = rows.find((row) => !row.settled);
    // An answer that was lost: exactly the same is said again, so both sides know what stands.
    if (open && open.pending_quantity !== null && wishes.length) {
      await this.each(open, done, () => this.send(open, topic!.title, done, true));
      // What it covers now is read afresh in the next round.
      return;
    }
    const settled = rows.filter((row) => row.settled); const lost = settled.filter(dead);
    const of = (row: Row, id: string) => held.get(row.ref)!.waiting.get(id) ?? 0;
    const sum = (some: Row[], id: string) => some.reduce((total, row) => total + of(row, id), 0);
    /** What a wish still lacks when only goods count that are here or may come. Less than nothing: it has too many. */
    const lacks = (wish: Wish) => wish.quantity - sum(settled.filter((row) => !dead(row)), wish.id);
    const give = async (row: Row, id: string, quantity: number) => {
      const shares = held.get(row.ref)!.waiting;
      if (quantity) shares.set(id, quantity); else shares.delete(id);
      if (quantity) await this.db.query('INSERT INTO shop_purchasing_shares(ref,request_id,quantity) SELECT $1,id,$3 FROM shop_requests WHERE id=$2 ON CONFLICT (ref,request_id) DO UPDATE SET quantity=$3', [row.ref, id, quantity]);
      else await this.db.query('DELETE FROM shop_purchasing_shares WHERE ref=$1 AND request_id=$2', [row.ref, id]);
    };
    /** Somebody wants less of it. Wanting more again later is a new question for staff. */
    const giveUp = async (row: Row, wish: Wish, less: number) => {
      await give(row, wish.id, of(row, wish.id) - less);
      if (!wish.upTo) return;
      wish.upTo = Math.max(1, wish.upTo - less);
      await this.db.query('UPDATE shop_requests SET ask_up_to=greatest(1,ask_up_to-$2) WHERE id=$1 AND ask_up_to>0', [wish.id, less]);
    };
    const coming = settled.filter((row) => !unsure(row) && ![...HERE, ...OVER, ...ABSENT].includes(row.status));
    // Nobody holds more of what is on the way than they still want.
    for (const wish of wishes) for (const row of coming) {
      const less = Math.min(of(row, wish.id), -lacks(wish));
      if (less > 0) await giveUp(row, wish, less);
    }
    // What somebody gave up while it is still on the way goes to whoever waits without cover.
    for (const row of coming) {
      const { waiting: shares, away } = held.get(row.ref)!;
      let spare = row.quantity - away - [...shares.values()].reduce((total, quantity) => total + quantity, 0);
      for (const wish of wishes) {
        const share = Math.min(spare, lacks(wish));
        if (share <= 0 || !wish.fresh) continue;
        spare -= share;
        await give(row, wish.id, of(row, wish.id) + share);
      }
    }
    // Of a line that purchasing closed or deleted only what people still lack stays, for staff to answer. It is not asked for again.
    for (const wish of wishes) for (const row of lost) {
      const less = Math.min(of(row, wish.id), sum(lost, wish.id) - Math.max(0, lacks(wish) - (open && !ABSENT.includes(open.status) ? of(open, wish.id) : 0)));
      if (less > 0) await giveUp(row, wish, less);
    }
    // Everybody a line was for has been told or has given up.
    for (const row of settled.filter((line) => !held.get(line.ref)!.waiting.size)) await this.each(row, done, () => this.finish(row, done));
    // Nothing more is asked for until staff have said how many are ordered: it could be bought twice.
    if (wishes.length && rows.some(unsure)) return;

    const needs = wishes.filter((wish) => wish.fresh || wish.upTo > 0 || (open && held.get(open.ref)!.waiting.has(wish.id))).map((wish) => {
      const lacking = wish.quantity - sum(settled, wish.id);
      // Asked again by staff for so many: what the member wants beyond that waits for an answer.
      const cap = wish.fresh || !wish.upTo ? lacking : Math.max(wish.upTo - sum(settled, wish.id), open ? of(open, wish.id) : 0);
      return { wish, quantity: Math.min(lacking, cap) };
    }).filter((need) => need.quantity > 0);
    if (!needs.length) {
      // A changed number whose answer was lost is cleared up before the line is taken back.
      if (open) await this.each(open, done, async () => {
        if (open.pending_quantity !== null && !ABSENT.includes(open.status)) return this.send(open, topic?.title ?? '', done, true);
        // It is for nobody from now on. If the answer is lost, "closed" then reads as taken back, not as purchasing's no.
        if (open.pending_quantity === null) await this.db.transaction(async (client) => {
          await client.query('UPDATE shop_purchasing_shares SET pending=0 WHERE ref=$1', [open.ref]);
          await client.query('UPDATE shop_purchasing_lines SET buying=NULL WHERE ref=$1', [open.ref]);
        });
        return this.finish(open, done);
      });
      return;
    }
    const wanted: Numbers = { quantity: Math.min(MOST, needs.reduce((total, need) => total + need.quantity, 0)), customers: needs.length,
      neededBy: needs.map(({ wish }) => wish.neededBy).filter((day) => day !== null).sort()[0] ?? null, buying: buying(needs.map((need) => need.wish)) };
    const known = held.get(open?.ref ?? '')?.waiting;
    const shared = needs.every((need) => known?.get(need.wish.id) === need.quantity) && known?.size === needs.length;
    if (open && shared && open.quantity === wanted.quantity && open.customers === wanted.customers && open.needed_by === wanted.neededBy && open.buying === wanted.buying) {
      if (open.retry_at) await this.db.query('UPDATE shop_purchasing_lines SET retry_at=NULL WHERE ref=$1', [open.ref]);
      return;
    }
    if (open && !this.due(open)) return;
    // Written down before it is sent, so a send whose answer is lost is repeated under the same reference.
    const line = await this.db.transaction(async (client) => {
      const ref = open?.ref ?? `m_${randomBytes(10).toString('hex')}`;
      if (!open && !(await client.query('INSERT INTO shop_purchasing_lines(ref,topic_hash,sku) VALUES($1,$2,$3) ON CONFLICT (topic_hash) WHERE NOT settled DO NOTHING RETURNING ref', [ref, hash, topic!.sku])).rows[0]) return null;
      await client.query('UPDATE shop_purchasing_shares SET pending=0 WHERE ref=$1', [ref]);
      for (const need of needs) await client.query('INSERT INTO shop_purchasing_shares(ref,request_id,pending) SELECT $1,id,$3 FROM shop_requests WHERE id=$2 ON CONFLICT (ref,request_id) DO UPDATE SET pending=$3', [ref, need.wish.id, need.quantity]);
      return (await client.query<Row>(`UPDATE shop_purchasing_lines SET pending_quantity=$2,pending_customers=$3,needed_by=$4::date,buying=$5 WHERE ref=$1 RETURNING ${COLUMNS}`,
        [ref, wanted.quantity, wanted.customers, wanted.neededBy, wanted.buying])).rows[0] ?? null;
    });
    if (line) await this.each(line, done, () => this.send(line, topic!.title, done));
  }

  /** Says what is written down as pending, and records which of its numbers purchasing now has. repeated: it may have arrived before. */
  private async send(row: Row, title: string, done: Done, repeated = false) {
    let answer: Record<string, unknown>;
    try { answer = await this.call('POST', 'receive', { request_id: row.ref, ...(row.sku ? { sku: row.sku, missing: 'sold_out' } : { asked_for: title.slice(0, 1000) || NOT_WANTED, missing: 'unknown' }),
      quantity: row.pending_quantity, customers: row.pending_customers, needed_by: row.needed_by ?? '', buying_as: row.buying!.split(',') });
      if (answer.received !== true) throw new Unclear('not received');
    } catch (error) {
      // Refused in so many words: these numbers are not repeated, and today's are said after the wait. If they may
      // have arrived the time before, when the answer was lost, nobody knows which numbers stand until then.
      const doubt = (repeated || error instanceof Unclear) && !ABSENT.includes(row.status);
      if (error instanceof Refused && !(error instanceof Stumbled)) await this.db.transaction(async (client: SqlClient) => {
        await client.query('UPDATE shop_purchasing_shares SET pending=NULL WHERE ref=$1', [row.ref]);
        await client.query(`UPDATE shop_purchasing_lines SET pending_quantity=NULL,pending_customers=NULL,buying=NULL${doubt ? `,${UNCERTAIN}` : ''}${row.status === 'new' ? ",status='again'" : ''} WHERE ref=$1`, [row.ref]);
      });
      throw error;
    }
    const settled = answer.changed === false;
    // Ordered or finished: it keeps the numbers it had, and a new line asks for the rest. If it was not there a
    // moment ago, what was sent arrived. If this was a repeat, the change may have been taken before the order.
    const accepted = !settled || ABSENT.includes(row.status);
    await this.db.transaction(async (client: SqlClient) => {
      if (accepted) await this.take(client, row.ref); else await this.drop(client, row.ref, repeated || row.customers === 0);
      await client.query(`UPDATE shop_purchasing_lines SET pending_quantity=NULL,pending_customers=NULL,settled=$2,status=CASE WHEN status IN ('new','again','unknown') THEN 'waiting' ELSE status END,retry_at=NULL${!accepted && repeated ? `,${UNCERTAIN}` : ''} WHERE ref=$1`, [row.ref, settled]);
    });
    if (accepted) done.sent += 1;
  }

  /** Nobody waits for this line any more: they were told, or no longer want it. */
  private async finish(row: Row, done: Done) {
    if (HERE.includes(row.status)) {
      if ((await this.call('POST', 'told', { request_id: row.ref })).status !== 'told') throw new Refused('not told');
    } else if (!OVER.includes(row.status)) {
      if (row.settled) {
        // Goods that are ordered still come. Said once they are here, so that they are free to sell.
        if (row.status !== 'unknown') return;
      } else {
        let answer: Record<string, unknown>;
        try { answer = await this.call('POST', 'receive', { request_id: row.ref, quantity: 0 }); } catch (error) {
          // Purchasing does not have it: the first send did not arrive, or somebody deleted it there.
          if (!(error instanceof Refused) || error instanceof Stumbled || !ABSENT.includes(row.status)) throw error;
          answer = { received: true, changed: true };
        }
        if (answer.received !== true) throw new Refused('not received');
        if (answer.changed === false && answer.why !== 'finished') {
          await this.db.transaction(async (client) => {
            if (row.pending_quantity !== null) await this.take(client, row.ref); else await this.drop(client, row.ref, row.customers === 0);
            await client.query("UPDATE shop_purchasing_lines SET settled=true,status=CASE WHEN status IN ('new','again','unknown') THEN 'waiting' ELSE status END,retry_at=NULL WHERE ref=$1", [row.ref]);
          });
          return;
        }
      }
    }
    await this.db.query('DELETE FROM shop_purchasing_lines WHERE ref=$1', [row.ref]);
    done.finished += 1;
  }

  private due(row: Row) { return !row.retry_at || new Date(row.retry_at).getTime() <= this.now(); }

  /** One refused line waits an hour and never stops the others. */
  private async each(row: Row, done: Done, work: () => Promise<void>) {
    if (!this.due(row)) return;
    try {
      await work(); done.stumbled = 0;
      // It went well, or there is nothing left to do: an old refusal no longer counts.
      if (row.retry_at) await this.db.query('UPDATE shop_purchasing_lines SET retry_at=NULL WHERE ref=$1', [row.ref]);
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      done.refused += 1;
      await this.db.query('UPDATE shop_purchasing_lines SET retry_at=$2 WHERE ref=$1', [row.ref, new Date(this.now() + RETRY_MS).toISOString()]);
      done.stumbled = error instanceof Stumbled ? done.stumbled + 1 : 0;
      if (done.stumbled >= STUMBLES) throw new PurchasingDown('answered 500 to several lines in a row');
    }
  }

  private async call(method: 'GET' | 'POST', name: string, values: Record<string, unknown>): Promise<Record<string, unknown>> {
    const door = purchasingDoor(this.env);
    if (!door) throw new PurchasingDown('not set');
    const query = method === 'GET' ? '?' + new URLSearchParams(values as Record<string, string>).toString() : '';
    let response: Awaited<ReturnType<Fetcher>>;
    let body: unknown;
    try {
      response = await this.fetcher(door.url + METHOD + name + query, { method, redirect: 'error', signal: AbortSignal.timeout(15_000),
        headers: { Accept: 'application/json', Authorization: `token ${door.login}`, ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}) }, ...(method === 'POST' ? { body: JSON.stringify(values) } : {}) });
      body = await response.json().catch(() => null);
    } catch { throw new PurchasingDown('no answer'); }
    if (response.status === 417 || response.status === 404) throw new Refused(String(response.status));
    if (response.status === 500 && method === 'POST') throw new Stumbled('500');
    const message = (body as { message?: unknown } | null)?.message;
    if (!response.ok || !message || typeof message !== 'object') throw new PurchasingDown(`answered ${response.status}`);
    return message as Record<string, unknown>;
  }
}

/** Purchasing refuses a line without words. Said for a line it already has, just before the line is taken back. */
const NOT_WANTED = 'No longer asked for';

const buying = (wishes: Wish[]) => [...(wishes.some((wish) => !wish.business) ? ['retail'] : []), ...(wishes.some((wish) => wish.business) ? ['business'] : [])].join(',');
