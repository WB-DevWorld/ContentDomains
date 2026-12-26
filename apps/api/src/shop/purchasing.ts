import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseService } from '../database.js';
import type { Fetcher } from '../billing/woocommerce.js';
import type { Demand, ProductRequests } from './product-requests.js';

// M-184: what members ask the shop for (M-182), sent to purchasing in ERPNext through the Commerce
// Bridge's door for customer requests (its docs/CUSTOMER_REQUESTS.md). Equal wishes go as one line:
// the product, how many and how many people, never who. Matlao tells its members itself. The door
// calls nobody, so Matlao asks where its lines stand. Off until both settings are filled in.

const METHOD = '/api/method/cetech_commerce_bridge.customer_requests.';
const MOST = 100_000;
const AT_ONCE = 100;
const RETRY_MS = 3_600_000;
/** One round never holds the worker for longer than about this. */
const ROUND_MS = 45_000;
/** The goods are there, or nothing more will come. */
const OVER = ['in_stock', 'arrived', 'told', 'closed'];
const HERE = ['in_stock', 'arrived'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

type Row = { ref: string; topic_hash: string; sku: string | null; quantity: number; customers: number; needed_by: string | null; buying: string | null; settled: boolean; status: string; expected_by: string | null; retry_at: Date | string | null };
export type PurchasingState = { status: string; expectedBy: string | null; refused: boolean };
/** The door refused this one line, whatever it does with others. */
class Refused extends Error {}
/** The door cannot be used at all just now: closed, a wrong login or no answer. */
export class PurchasingDown extends Error { override name = 'PurchasingDown'; }

export const topicHash = (topic: string) => createHash('sha256').update(topic).digest('hex');
const COLUMNS = 'ref,topic_hash,sku,quantity,customers,needed_by::text AS needed_by,buying,settled,status,expected_by::text AS expected_by,retry_at';

/** The door's address and login, or null while it is not set. Plain http only on this machine, outside production. */
export function purchasingDoor(env: NodeJS.ProcessEnv = process.env): { url: string; login: string } | null {
  const login = env.MATLAO_PURCHASING_LOGIN?.trim() ?? '';
  let url: URL;
  try { url = new URL(env.MATLAO_PURCHASING_URL?.trim() ?? ''); } catch { return null; }
  const local = env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !local) || url.username || url.password || !/^[A-Za-z0-9]{8,64}:[A-Za-z0-9]{8,64}$/.test(login)) return null;
  return { url: url.origin + url.pathname.replace(/\/+$/, ''), login };
}

export class Purchasing {
  constructor(private readonly db: DatabaseService, private readonly requests: Pick<ProductRequests, 'wanted'>, private readonly fetcher: Fetcher = fetch as Fetcher,
    private readonly env: NodeJS.ProcessEnv = process.env, private readonly now: () => number = Date.now) {}

  /** Worker: brings purchasing's lines in step with what members wait for. Throws when the door cannot be used. */
  async tick(): Promise<{ sent: number; finished: number; refused: number }> {
    const done = { sent: 0, finished: 0, refused: 0 };
    if (!purchasingDoor(this.env)) return done;
    const until = this.now() + ROUND_MS;
    await this.readStatuses();
    const [rows, wanted] = await Promise.all([this.db.query<Row>(`SELECT ${COLUMNS} FROM shop_purchasing_lines ORDER BY created_at,ref`), this.requests.wanted()]);
    const topics = new Map(wanted.map((demand) => [topicHash(demand.key), demand]));
    const lines = new Map<string, Row[]>();
    for (const row of rows.rows) lines.set(row.topic_hash, [...(lines.get(row.topic_hash) ?? []), row]);
    for (const hash of new Set([...lines.keys(), ...topics.keys()])) {
      if (this.now() > until) break;
      await this.settle(hash, topics.get(hash) ?? null, lines.get(hash) ?? [], done);
    }
    return done;
  }

  /** Where each topic's newest line stands, for staff. */
  async states(topics: string[]): Promise<Map<string, PurchasingState>> {
    const names = new Map(topics.map((topic) => [topicHash(topic), topic]));
    const rows = names.size ? await this.db.query<Row>(`SELECT DISTINCT ON (topic_hash) ${COLUMNS} FROM shop_purchasing_lines WHERE topic_hash=ANY($1::text[]) ORDER BY topic_hash,created_at DESC,ref`, [[...names.keys()]]) : { rows: [] };
    return new Map(rows.rows.map((row) => [names.get(row.topic_hash)!, { status: row.status, expectedBy: row.expected_by, refused: row.retry_at !== null }]));
  }

  private async readStatuses() {
    const rows = await this.db.query<Row>(`SELECT ${COLUMNS} FROM shop_purchasing_lines WHERE quantity>0 AND status NOT IN ('told','closed') ORDER BY created_at,ref`);
    for (let at = 0; at < rows.rows.length; at += AT_ONCE) {
      const part = rows.rows.slice(at, at + AT_ONCE);
      const answer = await this.call('GET', 'statuses', { request_ids: JSON.stringify(part.map((row) => row.ref)) });
      for (const row of part) {
        const found = answer[row.ref] as { status?: unknown; expected_by?: unknown } | undefined;
        if (typeof found?.status !== 'string' || !/^[a-z_]{1,30}$/.test(found.status)) continue;
        const expected = typeof found.expected_by === 'string' && DAY.test(found.expected_by) ? found.expected_by : null;
        if (found.status === row.status && expected === row.expected_by) continue;
        await this.db.query("UPDATE shop_purchasing_lines SET status=$2,expected_by=$3::date,settled=settled OR $2 IN ('told','closed'),updated_at=now() WHERE ref=$1", [row.ref, found.status, expected]);
      }
    }
  }

  private async settle(hash: string, topic: Demand | null, rows: Row[], done: { sent: number; finished: number; refused: number }) {
    if (!topic) {
      for (const row of rows) await this.each(row, done, () => this.finish(row, done));
      return;
    }
    const settled = rows.filter((row) => row.settled);
    // Where the goods are here or will not come, whoever has left the list was told or gave up: the
    // line covers no more than who still waits, so that people who ask later are asked for again.
    let over = { quantity: sum(settled, 'quantity') - topic.quantity, customers: sum(settled, 'customers') - topic.people };
    for (const row of settled.filter((line) => OVER.includes(line.status))) {
      const less = { quantity: Math.min(row.quantity, Math.max(0, over.quantity)), customers: Math.min(row.customers, Math.max(0, over.customers)) };
      if (!less.quantity && !less.customers) continue;
      row.quantity -= less.quantity; row.customers -= less.customers;
      over = { quantity: over.quantity - less.quantity, customers: over.customers - less.customers };
      await this.db.query('UPDATE shop_purchasing_lines SET quantity=$2,customers=$3,updated_at=now() WHERE ref=$1', [row.ref, row.quantity, row.customers]);
    }
    const quantity = Math.min(MOST, topic.quantity - sum(settled, 'quantity'));
    const wanted = { quantity, customers: Math.max(1, topic.people - sum(settled, 'customers')), neededBy: topic.neededBy, buying: buying(topic) };
    let open = rows.find((row) => !row.settled);
    if (open && quantity <= 0) { const row = open; await this.each(row, done, () => this.finish(row, done)); return; }
    if (quantity <= 0) return;
    if (!open) {
      // Written down first, so a send whose answer is lost is repeated under the same reference.
      const made = await this.db.query<Row>(`INSERT INTO shop_purchasing_lines(ref,topic_hash,sku) VALUES($1,$2,$3) ON CONFLICT (topic_hash) WHERE NOT settled DO NOTHING RETURNING ${COLUMNS}`,
        [`m_${randomBytes(10).toString('hex')}`, hash, topic.sku]);
      open = made.rows[0];
      if (!open) return;
    }
    const line = open;
    if (line.quantity === wanted.quantity && line.customers === wanted.customers && line.needed_by === wanted.neededBy && line.buying === wanted.buying.join(',')) return;
    await this.each(line, done, async () => {
      const answer = await this.call('POST', 'receive', { request_id: line.ref, ...(line.sku ? { sku: line.sku, missing: 'sold_out' } : { asked_for: topic.title.slice(0, 1000), missing: 'unknown' }),
        quantity: wanted.quantity, customers: wanted.customers, needed_by: wanted.neededBy ?? '', buying_as: wanted.buying });
      if (answer.received !== true) throw new Refused('not received');
      if (answer.changed === false) {
        // Ordered or finished: it keeps the numbers it had, and the next round asks for the rest.
        await this.db.query('UPDATE shop_purchasing_lines SET settled=true,retry_at=NULL,updated_at=now() WHERE ref=$1', [line.ref]);
        return;
      }
      await this.db.query("UPDATE shop_purchasing_lines SET quantity=$2,customers=$3,needed_by=$4::date,buying=$5,status=CASE WHEN status='new' THEN 'waiting' ELSE status END,retry_at=NULL,updated_at=now() WHERE ref=$1",
        [line.ref, wanted.quantity, wanted.customers, wanted.neededBy, wanted.buying.join(',')]);
      done.sent += 1;
    });
  }

  /** Nobody waits for this line any more: they were told, or no longer want it. */
  private async finish(row: Row, done: { finished: number }) {
    if (HERE.includes(row.status)) await this.call('POST', 'told', { request_id: row.ref });
    else if (row.status !== 'told' && row.status !== 'closed') {
      // Goods that are ordered still come. Said once more when they are here, so that they are free to sell.
      if (row.settled) return;
      let answer: Record<string, unknown>;
      try { answer = await this.call('POST', 'receive', { request_id: row.ref, quantity: 0 }); } catch (error) {
        // Never answered before and unknown there: the first send did not arrive.
        if (!(error instanceof Refused) || row.quantity > 0) throw error;
        answer = { changed: true };
      }
      if (answer.changed === false && answer.why !== 'finished') {
        await this.db.query('UPDATE shop_purchasing_lines SET settled=true,retry_at=NULL,updated_at=now() WHERE ref=$1', [row.ref]);
        return;
      }
    }
    await this.db.query('DELETE FROM shop_purchasing_lines WHERE ref=$1', [row.ref]);
    done.finished += 1;
  }

  /** One refused line waits an hour and never stops the others. */
  private async each(row: Row, done: { refused: number }, work: () => Promise<void>) {
    if (row.retry_at && new Date(row.retry_at).getTime() > this.now()) return;
    try { await work(); } catch (error) {
      if (!(error instanceof Refused)) throw error;
      done.refused += 1;
      await this.db.query('UPDATE shop_purchasing_lines SET retry_at=$2,updated_at=now() WHERE ref=$1', [row.ref, new Date(this.now() + RETRY_MS).toISOString()]);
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
    const message = (body as { message?: unknown } | null)?.message;
    if (!response.ok || !message || typeof message !== 'object') throw new PurchasingDown(`answered ${response.status}`);
    return message as Record<string, unknown>;
  }
}

const sum = (rows: Row[], field: 'quantity' | 'customers') => rows.reduce((total, row) => total + Number(row[field]), 0);
const buying = (topic: Demand) => [...(topic.people > topic.businessPeople ? ['retail'] : []), ...(topic.businessPeople ? ['business'] : [])];
