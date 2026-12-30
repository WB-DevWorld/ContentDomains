import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { DatabaseService, SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { forShelf, type Product, type ShopService } from './shop.service.js';
import { loadShopVisibility } from './shop-visibility.js';
import { MEDUSA_PRODUCT_ID } from './medusa.js';
import { WOO_STORE_PRODUCT_ID } from './stores.js';

// Saved shop products (M-145). A member keeps a list of products to come back to, and may
// turn on a back-in-stock or a price-drop notice for each one. Notices are opt-in per
// product, at most one a day per saved product, and only on a real change since the member
// last saw it. Hidden products (M-130) leave the list; sold-out ones stay, marked by stock.

export const MAX_SAVES = 200;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Same as the shop's own product ids (shop.service.ts PRODUCT_ID). */
const WOO_OR_SAMPLE_ID = /^(woo-[0-9]{1,18}(-[0-9]{1,18})?|sample-[a-z0-9-]{1,40})$/;
export const isProductId = (value: unknown): value is string =>
  typeof value === 'string' && (WOO_OR_SAMPLE_ID.test(value) || MEDUSA_PRODUCT_ID.test(value) || WOO_STORE_PRODUCT_ID.test(value));

/** The connected store a product id belongs to; '' is the original shop. */
export const storeOf = (id: string) => MEDUSA_PRODUCT_ID.exec(id)?.[1] ?? WOO_STORE_PRODUCT_ID.exec(id)?.[1] ?? '';

type SaveRow = {
  account_id: string; product_id: string; notify_stock: boolean; notify_price: boolean;
  seen_in_stock: boolean | null; seen_price_minor: string | number | null; seen_currency: string | null;
  notified_at: Date | string | null; created_at: Date | string;
};
const minor = (price: number) => Math.round(price * 100);
const money = (currency: string, value: number) => `${currency} ${value.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** M-184: goods the shop must be asked about first are not "back in stock" for a member. */
const buyable = (product: Product) => product.stock > 0 && !product.askFirst;

export class ShopSaves {
  constructor(private readonly db: DatabaseService, private readonly shop: Pick<ShopService, 'products'>, private readonly now: () => number = Date.now) {}

  /** GET /api/shop/saves: the account's saved products, newest first; hidden ones left out. */
  async list(account: ActingAccount) {
    const rows = await this.db.query<SaveRow>('SELECT * FROM shop_saves WHERE account_id=$1 ORDER BY created_at DESC, product_id LIMIT $2', [account.accountId, MAX_SAVES]);
    const { products, source, down, hiddenIds = [] } = await this.shop.products('browse');
    const byId = new Map(products.map((p) => [p.id, p]));
    const shown = rows.rows.flatMap((row): { row: SaveRow; product: Product | null }[] => {
      const product = byId.get(row.product_id);
      // While the shop, or this product's own store, cannot be reached, keep the id so the buttons stay right.
      if (!product) return !hiddenIds.includes(row.product_id) && (source === 'none' || down.includes(storeOf(row.product_id))) ? [{ row, product: null }] : [];
      return [{ row, product }];
    });
    return {
      ids: shown.map((s) => s.row.product_id),
      products: shown.flatMap((s) => (s.product ? [forShelf(s.product)] : [])),
      saves: shown.map((s) => ({ productId: s.row.product_id, notifyStock: s.row.notify_stock, notifyPrice: s.row.notify_price, savedAt: new Date(s.row.created_at).toISOString() })),
      reachable: source !== 'none', unreachableIds: shown.flatMap((s) => (s.product ? [] : [s.row.product_id])), max: MAX_SAVES,
    };
  }

  /** PUT /api/shop/saves/:productId {notifyStock?, notifyPrice?}: saves, or changes the notices. */
  async save(account: ActingAccount, productId: unknown, value: unknown) {
    if (!isProductId(productId)) throw new BadRequestException('Choose a product.');
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    for (const key of ['notifyStock', 'notifyPrice']) if (body[key] !== undefined && typeof body[key] !== 'boolean') throw new BadRequestException('Notices are either on or off.');
    const { products, down, hiddenIds = [] } = await this.shop.products('save', productId);
    const product = products.find((p) => p.id === productId);
    if (!product && !hiddenIds.includes(productId) && down.includes(storeOf(productId))) throw new ServiceUnavailableException('This product’s shop can’t be reached just now. Please try again later.');
    if (!product) throw new NotFoundException('This product is not offered.');
    await this.db.transaction(async (client) => {
      const count = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM shop_saves WHERE account_id=$1 AND product_id<>$2', [account.accountId, productId]);
      if (Number(count.rows[0]?.n ?? 0) >= MAX_SAVES) throw new ConflictException(`You can save up to ${MAX_SAVES} products. Remove some to save more.`);
      await client.query(
        `INSERT INTO shop_saves(account_id,product_id,notify_stock,notify_price,seen_in_stock,seen_price_minor,seen_currency) VALUES($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (account_id,product_id) DO UPDATE SET
           notify_stock=COALESCE($8,shop_saves.notify_stock), notify_price=COALESCE($9,shop_saves.notify_price),
           seen_in_stock=excluded.seen_in_stock, seen_price_minor=excluded.seen_price_minor, seen_currency=excluded.seen_currency, updated_at=now()`,
        [account.accountId, productId, body.notifyStock === true, body.notifyPrice === true, buyable(product), minor(product.price), product.currency,
          typeof body.notifyStock === 'boolean' ? body.notifyStock : null, typeof body.notifyPrice === 'boolean' ? body.notifyPrice : null]);
    });
    return this.list(account);
  }

  async remove(account: ActingAccount, productId: unknown) {
    if (!isProductId(productId)) throw new BadRequestException('Choose a product.');
    await this.db.query('DELETE FROM shop_saves WHERE account_id=$1 AND product_id=$2', [account.accountId, productId]);
    return this.list(account);
  }

  /**
   * Worker: sends the notices members asked for. Nothing is sent while the shop cannot be
   * read, for a product no longer offered, or twice for one saved product within a day.
   */
  async tick(limit = 500) {
    const { products, source, down } = await this.shop.products('every');
    if (source === 'none') return { sent: 0 };
    const byId = new Map(products.map((p) => [p.id, p]));
    // M-218: no news of the Shop to people it is hidden from. They are left out here, so they do not hold up the
    // others; their old values stay, so the news comes once the Shop is back. Same rule as shopShownToAccount.
    const { settings } = await loadShopVisibility(this.db);
    if (!settings.enabled) return { sent: 0 };
    const rows = await this.db.query<SaveRow>(`SELECT s.* FROM shop_saves s JOIN accounts a ON a.id=s.account_id WHERE (s.notify_stock OR s.notify_price)
      AND CASE WHEN a.country IS NULL THEN $2::boolean ELSE a.country <> ALL($3::text[]) END ORDER BY s.updated_at LIMIT $1`, [limit, settings.showUnknown, settings.hiddenCountries]);
    let sent = 0;
    for (const row of rows.rows) {
      const product = byId.get(row.product_id);
      // A store that did not answer left an old list: it says nothing about today's stock or price.
      if (!product || down.includes(storeOf(row.product_id))) continue;
      const notice = this.noticeFor(row, product);
      const recently = row.notified_at !== null && this.now() - new Date(row.notified_at).getTime() < DAY_MS;
      await this.db.transaction(async (client) => {
        if (notice && !recently) {
          await notify(client, row.account_id, `shop:save:${notice.kind}:${row.product_id}:${new Date(this.now()).toISOString().slice(0, 10)}`, notice.title, notice.body);
          sent += 1;
        }
        // A change held back by the one-a-day rule keeps the old seen values, so it is sent later, not lost.
        if (notice && recently) return;
        await client.query('UPDATE shop_saves SET seen_in_stock=$3,seen_price_minor=$4,seen_currency=$5,notified_at=CASE WHEN $6 THEN $7::timestamptz ELSE notified_at END,updated_at=now() WHERE account_id=$1 AND product_id=$2',
          [row.account_id, row.product_id, buyable(product), minor(product.price), product.currency, Boolean(notice && !recently), new Date(this.now()).toISOString()]);
      });
    }
    return { sent };
  }

  private noticeFor(row: SaveRow, product: Product): { kind: 'stock' | 'price'; title: string; body: string } | null {
    if (row.notify_stock && row.seen_in_stock === false && buyable(product)) {
      return { kind: 'stock', title: 'Back in stock', body: `${product.title} is available again in the Matlao shop.` };
    }
    const was = row.seen_price_minor === null ? null : Number(row.seen_price_minor);
    if (row.notify_price && was !== null && row.seen_currency === product.currency && product.stock > 0 && minor(product.price) < was) {
      return { kind: 'price', title: 'Price dropped', body: `${product.title} is now ${money(product.currency, product.price)}, down from ${money(product.currency, was / 100)}.` };
    }
    return null;
  }
}

async function notify(client: Pick<SqlClient, 'query'>, accountId: string, key: string, title: string, body: string) {
  await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'shop',$4,$5) ON CONFLICT (event_key) DO NOTHING",
    [randomUUID(), accountId, key, title, body]);
}
