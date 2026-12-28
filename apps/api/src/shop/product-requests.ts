import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { requestsToAnswer } from './shop-work.js';
import { requireDuty } from '../auth/staff-duties.js';
import type { ActingAccount } from '../content/content.service.js';
import type { DatabaseService, SqlClient } from '../database.js';
import { loadShopSettings } from './shop-settings.js';
import { medusaIds, requirePartnerToken } from './shop-hides.js';
import { isProductId, storeOf } from './saves.js';
import { Purchasing, purchasingStates } from './purchasing.js';
import { buyableStock, findPurchasable, type Product, type ShopService } from './shop.service.js';

// Asking the shop for something it does not have, or not enough of (M-182). Equal requests are
// added up by topic, so staff and the purchasing team see demand, not a pile of messages. The
// member hears when it can be bought, or why it cannot. Purchasing itself happens in ERPNext.

export const MAX_WAITING = 20;
export const MAX_QUANTITY = 100_000;
/** The most of one thing that a bag takes. */
const MAX_LINE = 99;
/** Requests of an account that is being deleted count for nobody. */
const STANDING = 'EXISTS (SELECT 1 FROM accounts s WHERE s.id=account_id AND s.deactivated_at IS NULL)';
const KEEP_MONTHS = 12;
const WAITING = "('open','sourcing')";
const ANSWERS = ['sourcing', 'available', 'declined'] as const;
type Answer = (typeof ANSWERS)[number];
type Status = Answer | 'open';
type Row = {
  id: string; account_id: string; topic: string; product_id: string | null; title: string; details: string | null; quantity: number; for_business: boolean;
  area: string | null; needed_by: Date | string | null; status: Status; answer: string | null; ask_up_to: number; created_at: Date | string; updated_at: Date | string;
};
type Item = { title: string; stock: number; sku: string | null; options: string; /** Bought on another shop's own site, whose codes purchasing does not know. */ elsewhere: boolean; askFirst: boolean };

const line = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/[\s\u0000]+/g, ' ').trim().slice(0, max) : '');
const iso = (value: Date | string) => new Date(value).toISOString();
/** A date column as YYYY-MM-DD, whichever way the driver returns it. */
const day = (value: Date | string | null) => (value === null ? null : typeof value === 'string' ? value.slice(0, 10) : new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 10));
/** "Satin bonnet, large!" and "satin  bonnet large" are one topic. */
export const wordsTopic = (title: string) => 'w:' + title.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}.]+/gu, ' ').trim().slice(0, 200);

/** The thing behind an id: one product, one version of it, or a product whose version was not chosen. */
function itemOf(products: Product[], id: string): Item | null {
  const one = findPurchasable(products, id);
  const about = (product: Product) => ({ elsewhere: product.store?.mode === 'redirect', askFirst: product.askFirst === true });
  if (one) return { title: one.title, stock: buyableStock(one), sku: one.variation?.sku ?? one.product.sku, options: one.options, ...about(one.product) };
  const whole = products.find((p) => p.id === id);
  // No version was chosen: the number has to be there in one version, not spread over all.
  return whole ? { title: whole.title, stock: whole.askFirst ? 0 : Math.max(0, ...(whole.variations ?? []).map((v) => v.stock)), sku: whole.sku, options: '', ...about(whole) } : null;
}

const view = (row: Row) => ({
  id: row.id, productId: row.product_id, title: row.title, details: row.details, quantity: Number(row.quantity), forBusiness: row.for_business, area: row.area,
  neededBy: day(row.needed_by), status: row.status, answer: row.answer, askedAt: iso(row.created_at), updatedAt: iso(row.updated_at),
});

/** One wish that still waits. fresh: purchasing may hear of it now; otherwise only a line that already covers it goes on. */
export type Wish = { id: string; quantity: number; business: boolean; neededBy: string | null; fresh: boolean; /** Staff asked again for it: so many may be on order in all, also when it is not fresh. */ upTo: number };
/** What people wait for, of one thing. sku is null for something the shop has no code for. */
export type Demand = { key: string; title: string; sku: string | null; wishes: Wish[] };

const AWAY = 'This product’s shop can’t be reached just now. Please try again.';

export class ProductRequests {
  constructor(private readonly db: DatabaseService, private readonly shop: Pick<ShopService, 'products'>, private readonly now: () => number = Date.now) {}

  /** GET /api/shop/requests: the member's own, newest first. */
  async mine(account: ActingAccount) {
    const rows = await this.db.query<Row>('SELECT * FROM shop_requests WHERE account_id=$1 ORDER BY updated_at DESC, id LIMIT 50', [account.accountId]);
    return { requests: rows.rows.map(view) };
  }

  /** POST /api/shop/requests. Asking again for the same thing changes the waiting request, so a repeated tap adds nothing. */
  async ask(account: ActingAccount, value: unknown) {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const { quantity } = body;
    if (typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) throw new BadRequestException(`Say how many you want, from 1 to ${MAX_QUANTITY.toLocaleString('en-GB')}.`);
    const neededBy = this.date(body.neededBy);
    let productId: string | null = null;
    let title = line(body.title, 200);
    let short = false;
    if (body.productId !== undefined && body.productId !== null) {
      if (!isProductId(body.productId)) throw new BadRequestException('Choose a product.');
      const { products, down } = await this.shop.products('brief');
      const item = itemOf(products, body.productId);
      if (!item && down.includes(storeOf(body.productId))) throw new ServiceUnavailableException(AWAY);
      if (!item) throw new NotFoundException('This product is no longer in the shop. Describe it in words instead.');
      // More than one bag line can hold is always for staff to answer.
      const buyable = item.stock >= quantity && (await loadShopSettings(this.db)).settings.officialEnabled;
      short = !buyable && quantity <= MAX_LINE;
      // A business may ask for a price; anyone else can simply buy it.
      if (buyable && quantity <= MAX_LINE && body.forBusiness !== true) {
        // Its last list may be old, so nobody is sent away with "you can buy it" on that.
        if (down.includes(storeOf(body.productId))) throw new ServiceUnavailableException(AWAY);
        throw new ConflictException(`The shop has ${item.stock} now, so you can buy ${quantity === 1 ? 'it' : 'them'} without asking. Ask for more than that, or say that it’s for a business.`);
      }
      productId = body.productId;
      title = item.options ? `${item.title} (${item.options})` : item.title;
    }
    const topic = productId ? 'p:' + productId : wordsTopic(title);
    if (title.length < 2 || topic.length < 4) throw new BadRequestException('Say what you are looking for.');
    const row = await this.db.transaction(async (client) => {
      // One at a time for each member, so two requests at once cannot pass the limit. Not a full lock:
      // a notice being written for this account needs its key, and the two would wait for each other.
      await client.query('SELECT 1 FROM accounts WHERE id=$1 FOR NO KEY UPDATE', [account.accountId]);
      const waiting = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM shop_requests WHERE account_id=$1 AND topic<>$2 AND status IN ${WAITING}`, [account.accountId, topic]);
      if (Number(waiting.rows[0]?.n ?? 0) >= MAX_WAITING) throw new ConflictException(`You can have ${MAX_WAITING} requests waiting. Withdraw one to ask for something else.`);
      const saved = await client.query<Row>(
        `INSERT INTO shop_requests(id,account_id,topic,product_id,title,details,quantity,for_business,area,needed_by,short) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (account_id,topic) WHERE status IN ${WAITING} DO UPDATE SET title=excluded.title,details=excluded.details,quantity=excluded.quantity,
           for_business=excluded.for_business,area=excluded.area,needed_by=excluded.needed_by,short=excluded.short,updated_at=now() RETURNING *`,
        [randomUUID(), account.accountId, topic, productId, title.slice(0, 300), line(body.details, 1000) || null, quantity, body.forBusiness === true, line(body.area, 80) || null, neededBy, short]);
      return saved.rows[0];
    });
    return { request: view(row) };
  }

  /** DELETE /api/shop/requests/:id: erased for good, whether it still waits or is finished. */
  async withdraw(account: ActingAccount, id: unknown) {
    const gone = isUuid(id) && await this.db.transaction(async (client) => {
      const row = await client.query('DELETE FROM shop_requests WHERE id=$1 AND account_id=$2 RETURNING id', [id, account.accountId]);
      // Its notices repeat what the member wrote.
      if (row.rows[0]) await client.query("DELETE FROM notifications WHERE account_id=$1 AND event_key LIKE 'shop:request:%' AND split_part(event_key,':',4)=$2", [account.accountId, String(id).toLowerCase()]);
      return Boolean(row.rows[0]);
    });
    if (!gone) throw new NotFoundException('This request is no longer in your list.');
    return this.mine(account);
  }

  /** GET /api/admin/shop/requests: what people wait for, most people first, with who asked. */
  async demand(account: ActingAccount) {
    await requireDuty(this.db, account.identityId, 'shop.orders');
    const topics = await this.topics();
    const people = topics.length ? await this.db.query<Row & { display_name: string }>(
      `SELECT r.*,a.display_name FROM shop_requests r JOIN accounts a ON a.id=r.account_id WHERE a.deactivated_at IS NULL AND r.status IN ${WAITING} AND r.topic=ANY($1::text[]) ORDER BY r.created_at LIMIT 1000`, [topics.map((t) => t.key)]) : { rows: [] };
    const purchasing = await purchasingStates(this.db, topics.map((t) => t.key));
    const waiting = await requestsToAnswer(this.db);
    return { topics: topics.map((topic) => ({ ...topic, needsAnswer: waiting.has(topic.key), purchasing: purchasing.get(topic.key) ?? null, requests: people.rows.filter((row) => row.topic === topic.key).map((row) => ({ ...view(row), accountId: row.account_id, displayName: row.display_name })) })) };
  }

  /** POST /api/admin/shop/requests: one answer to everybody who waits for a topic. */
  async answer(account: ActingAccount, value: unknown) {
    await requireDuty(this.db, account.identityId, 'shop.orders');
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const status = ANSWERS.find((s) => s === body.status);
    if (!status || typeof body.key !== 'string') throw new BadRequestException('Choose an answer.');
    const words = line(body.answer, 500) || null;
    if (status === 'declined' && !words) throw new BadRequestException('Say why, so people know whether to look elsewhere.');
    const told = await this.db.transaction(async (client) => {
      const rows = await client.query<Row>(`UPDATE shop_requests SET status=$2,answer=$3,handled_by=$4,updated_at=now() WHERE topic=$1 AND status IN ${WAITING} AND (status<>$2 OR answer IS DISTINCT FROM $3) RETURNING *`, [body.key, status, words, account.identityId]);
      for (const row of rows.rows) await tell(client, row, status, words);
      // The audit is kept for good, so it never holds what a member wrote (M-177).
      if (rows.rows.length) await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'shop.request_answered', account.accountId, JSON.stringify({ product: rows.rows[0]!.product_id, status, people: rows.rows.length })]);
      return rows.rows.length;
    });
    if (!told) throw new ConflictException('Nobody is waiting for this any more, or they already have this answer.');
    return { told };
  }

  /** POST /api/admin/shop/requests/ordered: how many are ordered on a line, as staff read it in ERPNext, where Matlao cannot tell (M-184). */
  async ordered(account: ActingAccount, value: unknown) {
    await requireDuty(this.db, account.identityId, 'shop.orders');
    const { key, reference, quantity } = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    if (typeof key !== 'string' || typeof reference !== 'string') throw new BadRequestException('Choose a request.');
    if (typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) throw new BadRequestException(`Type the number that ERPNext shows, from 1 to ${MAX_QUANTITY.toLocaleString('en-GB')}.`);
    await this.db.transaction(async (client) => {
      if (!(await new Purchasing(this.db, this).ordered(client, key, reference, quantity))) throw new ConflictException('This number is no longer needed. Open the page again to see where it stands.');
      // As above: the product and the line, never the words a member wrote.
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'shop.request_ordered', account.accountId, JSON.stringify({ product: key.startsWith('p:') ? key.slice(2) : null, reference, quantity })]);
    });
    return { quantity };
  }

  /** POST /api/admin/shop/requests/again: the goods that came were sold to others, so purchasing is asked once more (M-184). */
  async again(account: ActingAccount, value: unknown) {
    await requireDuty(this.db, account.identityId, 'shop.orders');
    const { key, quantity } = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    if (typeof key !== 'string' || typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 1) throw new BadRequestException('Choose a request.');
    await this.db.transaction(async (client) => {
      if (!(await new Purchasing(this.db, this).again(client, key, quantity))) throw new ConflictException('This changed in the meantime, so nothing was asked for. Look again at where it stands now.');
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'shop.request_again', account.accountId, JSON.stringify({ product: key.startsWith('p:') ? key.slice(2) : null, quantity })]);
    });
    return { quantity };
  }

  /**
   * GET /api/shop/demand for the purchasing team: how much is wanted, never by whom. Something
   * typed by a member is left out until staff have read it and set it to "sourcing".
   */
  async partnerList(authorization: string | undefined, env: NodeJS.ProcessEnv = process.env) {
    requirePartnerToken(authorization, env);
    const topics = (await this.topics()).filter((t) => t.productId || t.status === 'sourcing');
    const { products } = await this.shop.products('browse');
    return {
      demand: topics.map((t) => ({ key: t.key, productId: t.productId, medusa: t.productId ? medusaIds(t.productId) : null, sku: (t.productId && itemOf(products, t.productId)?.sku) || null,
        title: t.title, people: t.people, quantity: t.quantity, businessPeople: t.businessPeople, businessQuantity: t.businessQuantity, neededBy: t.neededBy, status: t.status, firstAskedAt: t.firstAskedAt, lastAskedAt: t.lastAskedAt })),
    };
  }

  /**
   * M-184: everything people wait for, and which of it purchasing may hear of. Something with the
   * shop's own code goes at once when the shop has fewer than wanted; anything else, such as words, a
   * price question or goods that only need a delivery answer, once staff have set it to "sourcing".
   */
  async wanted(): Promise<Demand[]> {
    const rows = await this.db.query<Row>(`SELECT * FROM shop_requests WHERE status IN ${WAITING} AND ${STANDING} ORDER BY created_at,id`);
    if (!rows.rows.length) return [];
    const { products, down } = await this.shop.products('every');
    const today = new Date(this.now()).toISOString().slice(0, 10);
    const demands = new Map<string, Demand>();
    const sourcing = new Set(rows.rows.filter((row) => row.status === 'sourcing').map((row) => row.topic));
    for (const row of rows.rows) {
      const item = row.product_id ? itemOf(products, row.product_id) : null;
      // A shop that cannot be read says nothing about its products.
      const unread = row.product_id !== null && down.includes(storeOf(row.product_id));
      const sku = item?.sku && !item.elsewhere && item.sku.length <= 140 ? item.sku : null;
      const demand = demands.get(row.topic) ?? { key: row.topic, title: row.title, sku, wishes: [] };
      const until = day(row.needed_by);
      demand.wishes.push({ id: row.id, quantity: Number(row.quantity), business: row.for_business, neededBy: until && until >= today ? until : null, upTo: unread ? 0 : Number(row.ask_up_to),
        fresh: !unread && (sourcing.has(row.topic) || (sku !== null && !item!.askFirst && Number(row.quantity) > item!.stock)) });
      demands.set(row.topic, demand);
    }
    return [...demands.values()];
  }

  /** Worker: says when the wanted number can be bought, and forgets old requests. */
  async tick(limit = 5000) {
    await this.db.transaction(async (client) => {
      const old = await client.query<{ id: string }>(`DELETE FROM shop_requests WHERE updated_at < now() - interval '${KEEP_MONTHS} months' RETURNING id`);
      if (old.rows.length) await client.query("DELETE FROM notifications WHERE event_key LIKE 'shop:request:%' AND split_part(event_key,':',4)=ANY($1::text[])", [old.rows.map((row) => row.id)]);
    });
    // While the shop is closed nothing can be bought, whatever the stores say.
    if (!(await loadShopSettings(this.db)).settings.officialEnabled) return { told: 0 };
    const waiting = await this.db.query<Row>(`SELECT * FROM shop_requests WHERE short AND status IN ${WAITING} AND ${STANDING} ORDER BY created_at LIMIT $1`, [limit]);
    if (!waiting.rows.length) return { told: 0 };
    // A shop that does not answer keeps its last list, and says so in `down`: nothing is announced from it.
    const { products, down } = await this.shop.products('every');
    let told = 0;
    for (const row of waiting.rows) {
      const item = itemOf(products, row.product_id!);
      if (!item || item.stock < Number(row.quantity) || down.includes(storeOf(row.product_id!))) continue;
      await this.db.transaction(async (client) => {
        const changed = await client.query<Row>(`UPDATE shop_requests SET status='available',answer=NULL,updated_at=now() WHERE id=$1 AND quantity<=$2 AND short AND status IN ${WAITING} RETURNING *`, [row.id, item.stock]);
        if (changed.rows[0]) { await tell(client, changed.rows[0], 'available', null); told += 1; }
      });
    }
    return { told };
  }

  private async topics() {
    const rows = await this.db.query<{ topic: string; product_id: string | null; title: string; people: number; quantity: string | number; business_people: number; business_quantity: string | number; needed_by: Date | string | null; sourcing: boolean; first_asked: Date | string; last_asked: Date | string }>(
      `SELECT topic, max(product_id) AS product_id, (array_agg(title ORDER BY created_at DESC))[1] AS title, count(*)::int AS people, sum(quantity) AS quantity,
              (count(*) FILTER (WHERE for_business))::int AS business_people, coalesce(sum(quantity) FILTER (WHERE for_business),0) AS business_quantity,
              min(needed_by) FILTER (WHERE needed_by >= $1::date) AS needed_by, bool_or(status='sourcing') AS sourcing, min(created_at) AS first_asked, max(updated_at) AS last_asked
         FROM shop_requests WHERE status IN ${WAITING} AND ${STANDING} GROUP BY topic ORDER BY people DESC, first_asked LIMIT 500`, [new Date(this.now()).toISOString().slice(0, 10)]);
    return rows.rows.map((r) => ({
      key: r.topic, productId: r.product_id, title: r.title, people: Number(r.people), quantity: Number(r.quantity), businessPeople: Number(r.business_people), businessQuantity: Number(r.business_quantity),
      neededBy: day(r.needed_by), status: r.sourcing ? 'sourcing' as const : 'open' as const, firstAskedAt: iso(r.first_asked), lastAskedAt: iso(r.last_asked),
    }));
  }

  private date(value: unknown): string | null {
    if (value === undefined || value === null || value === '') return null;
    const time = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(value + 'T00:00:00Z') : NaN;
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) throw new BadRequestException('Choose a real date.');
    // A day of grace: it can still be yesterday where the member is.
    if (time < this.now() - 2 * 86_400_000 || time > this.now() + 366 * 86_400_000) throw new BadRequestException('Choose a date within the next year.');
    return value as string;
  }
}

const isUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

async function tell(client: Pick<SqlClient, 'query'>, row: Row, status: Answer, words: string | null) {
  const [title, body] = status === 'available' ? ['You can buy it now', `${row.title} is in the Matlao shop.`]
    : status === 'sourcing' ? ['We’re looking for it', `The shop is trying to get ${row.title}. We’ll tell you when you can buy it.`]
      : ['The shop can’t get this', `${row.title}.`];
  // A changed answer is news again; the same one is never told twice.
  await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'shop',$4,$5) ON CONFLICT (event_key) DO NOTHING",
    [randomUUID(), row.account_id, `shop:request:${status}:${row.id}:${new Date(row.updated_at).getTime()}`, title, words ? `${body} ${words}` : body]);
}
