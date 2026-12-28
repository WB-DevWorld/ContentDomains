import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { DatabaseService, SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { refuseWhileHeld } from '../content/deactivation.js';
import { enforceWriteLimit } from '../content/write-limits.js';
import { parseReviewInput } from '../content/content.reviews.js';
import { forMembers, type Product, type ShopService } from './shop.service.js';
import { isProductId } from './saves.js';
import { loadShopSettings } from './shop-settings.js';

// Reviews of shop products, and comparing products side by side (M-146).
// Only someone who received the product from a Matlao shop order may review it. A store whose
// products are bought on its own site has no orders here, so its products have no reviews here.

export const REVIEWS_SHOWN = 100;
export const COMPARE_MAX = 4;

type ReviewRow = { id: string; reviewer_account_id: string; reviewer_name: string; rating: number; body: string; created_at: Date | string; edited_at: Date | string | null };
export type ReviewTotals = { count: number; average: number | null };
const iso = (value: Date | string) => new Date(value).toISOString();

/** The product an id belongs to: an option's id (woo-1-2, med-x-prod_…-variant_…) gives its product. */
export function reviewedProduct(id: string): string {
  return /^(woo-\d+)-\d+$/.exec(id)?.[1] ?? /^(med-[a-z0-9]+-prod_[^-]+)-variant_/.exec(id)?.[1] ?? id;
}

export class ProductReviews {
  constructor(private readonly db: DatabaseService, private readonly shop: Pick<ShopService, 'products'>) {}

  /** GET /api/shop/products/:id/reviews. Reads only Matlao's own records, so it works while a store is down. */
  async list(idValue: unknown, viewerAccountId?: string) {
    const id = productId(idValue);
    const [rows, totals, order, own] = await Promise.all([
      this.db.query<ReviewRow>(`SELECT r.id,r.reviewer_account_id,a.display_name AS reviewer_name,r.rating,r.body,r.created_at,r.edited_at
        FROM shop_product_reviews r JOIN accounts a ON a.id=r.reviewer_account_id
        WHERE r.product_id=$1 AND r.status='visible' AND (a.deactivated_at IS NULL OR a.id=$2) AND ($2::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM account_blocks b
          WHERE (b.blocker_account_id=$2 AND b.blocked_account_id=r.reviewer_account_id) OR (b.blocker_account_id=r.reviewer_account_id AND b.blocked_account_id=$2)))
        ORDER BY (r.reviewer_account_id=$2) DESC NULLS LAST,r.created_at DESC,r.id LIMIT ${REVIEWS_SHOWN}`, [id, viewerAccountId ?? null]),
      this.totals([id]),
      viewerAccountId ? receivedOrder(this.db, viewerAccountId, id) : null,
      viewerAccountId ? this.db.query<{ status: string }>('SELECT status FROM shop_product_reviews WHERE product_id=$1 AND reviewer_account_id=$2', [id, viewerAccountId]) : null,
    ]);
    const mine = own?.rows[0]?.status;
    return {
      productId: id, summary: totals[id]!,
      items: rows.rows.map((row) => ({ id: row.id, reviewer: { id: row.reviewer_account_id, displayName: row.reviewer_name }, mine: row.reviewer_account_id === viewerAccountId,
        rating: row.rating, body: row.body, createdAt: iso(row.created_at), editedAt: row.edited_at ? iso(row.edited_at) : null })),
      mayReview: mine ? mine === 'visible' : Boolean(order),
    };
  }

  /** PUT /api/shop/products/:id/review {rating, body}: the account's one review of a product, written or changed. */
  async write(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = productId(idValue);
    const input = parseReviewInput(value);
    await this.db.transaction(async (client) => {
      // One at a time for this account, so two quick taps make one review.
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      await refuseWhileHeld(client, account.accountId);
      const existing = (await client.query<{ id: string; status: string }>('SELECT id,status FROM shop_product_reviews WHERE product_id=$1 AND reviewer_account_id=$2 FOR UPDATE', [id, account.accountId])).rows[0];
      if (existing && existing.status !== 'visible') throw new ConflictException('Matlao moderated your review, so it can no longer be changed.');
      const order = existing ? null : await receivedOrder(client, account.accountId, id);
      if (!existing && !order) throw new ForbiddenException('Only people who received this product from the Matlao shop can review it.');
      await enforceWriteLimit(client, account, 'review');
      if (existing) await client.query('UPDATE shop_product_reviews SET rating=$2,body=$3,edited_at=now(),version=version+1 WHERE id=$1', [existing.id, input.rating, input.text]);
      else await client.query('INSERT INTO shop_product_reviews(id,product_id,product_title,reviewer_account_id,order_id,rating,body) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [randomUUID(), id, order!.title, account.accountId, order!.id, input.rating, input.text]);
    });
    return this.list(id, account.accountId);
  }

  /** DELETE /api/shop/products/:id/review: the account takes its own review back. One staff moderated stays on record. */
  async remove(account: ActingAccount, idValue: unknown) {
    const id = productId(idValue);
    const gone = await this.db.query("DELETE FROM shop_product_reviews WHERE product_id=$1 AND reviewer_account_id=$2 AND status='visible' AND flagged_at IS NULL RETURNING id", [id, account.accountId]);
    if (!gone.rows.length && (await this.db.query('SELECT 1 FROM shop_product_reviews WHERE product_id=$1 AND reviewer_account_id=$2', [id, account.accountId])).rows.length)
      throw new ConflictException('Matlao staff are looking at your review or moderated it, so it can’t be deleted now.');
    return this.list(id, account.accountId);
  }

  /** GET /api/shop/compare?ids=a,b: up to four products side by side, sold out or not, with their ratings. */
  async compare(idsValue: unknown) {
    const ids = [...new Set((typeof idsValue === 'string' ? idsValue : '').split(',').filter(Boolean))];
    if (!ids.length || ids.length > COMPARE_MAX || !ids.every(isProductId)) throw new BadRequestException(`Choose up to ${COMPARE_MAX} products to compare.`);
    if (!(await loadShopSettings(this.db)).settings.officialEnabled) throw new NotFoundException('The official shop is closed.');
    const { products, down } = await this.shop.products('browse');
    const found = ids.map((id) => products.find((item) => item.id === id)).filter((item): item is Product => Boolean(item));
    return { products: found.map(forMembers), reviews: await this.totals(found.map((item) => item.id)),
      missing: ids.filter((id) => !found.some((item) => item.id === id)), incomplete: down.length > 0 };
  }

  /** Every visible review counts, whoever is looking, except while its writer's account is deactivated. */
  private async totals(ids: string[]): Promise<Record<string, ReviewTotals>> {
    const rows = ids.length ? (await this.db.query<{ product_id: string; count: number; average: string }>(
      `SELECT r.product_id,count(*)::int AS count,round(avg(r.rating)::numeric,1)::text AS average FROM shop_product_reviews r JOIN accounts a ON a.id=r.reviewer_account_id WHERE r.product_id=ANY($1::text[]) AND r.status='visible' AND a.deactivated_at IS NULL GROUP BY r.product_id`, [ids])).rows : [];
    return Object.fromEntries(ids.map((id) => { const row = rows.find((item) => item.product_id === id); return [id, { count: row?.count ?? 0, average: row ? Number(row.average) : null }]; }));
  }
}

function productId(value: unknown): string {
  if (!isProductId(value)) throw new BadRequestException('Choose a product.');
  return reviewedProduct(value);
}

/**
 * The account's newest order that brought this product. The original shop has no delivery signal, so
 * its orders count once dispatched; a connected store's once its records say the delivery arrived.
 * An order refunded after it arrived still counts, when its arrival was recorded (delivered_at).
 */
async function receivedOrder(client: Pick<SqlClient, 'query'>, accountId: string, id: string): Promise<{ id: string; title: string } | null> {
  const rows = await client.query<{ id: string; title: string }>(
    `SELECT o.id,line->>'title' AS title FROM shop_orders o CROSS JOIN LATERAL jsonb_array_elements(o.lines) line
      WHERE o.account_id=$1 AND (o.stage='collected' OR o.delivered_at IS NOT NULL OR (o.backend='woocommerce' AND o.stage='dispatched'))
        AND (line->>'productId'=$2 OR starts_with(line->>'productId',$2||'-'))
      ORDER BY o.created_at DESC LIMIT 1`, [accountId, id]);
  return rows.rows[0] ?? null;
}
