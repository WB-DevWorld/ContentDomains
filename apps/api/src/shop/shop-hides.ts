import { BadRequestException, ConflictException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { DatabaseService } from '../database.js';
import type { Product } from './shop.service.js';
import { MEDUSA_PRODUCT_ID } from './medusa.js';
import { STORE_KEY } from './stores.js';

// Shop hides (M-130, 21 December 2026). What may be sold on Matlao is decided upstream: the
// PIM and the Commerce Bridge put products in Medusa's Matlao channel, and Medusa enforces
// it at checkout. Matlao can only say no. Staff hide one product, or every product of one
// owner in one connected store, for takedowns, community rules or brand fit. A hide applies
// at once to listings, product pages, the bag and checkout, is recorded with a reason, and
// stays readable as a list (GET /api/shop/hides with the partner token) so the ERPNext team
// can move long-standing hides upstream.

export type HideKind = 'product' | 'owner';
export type Hide = { id: string; kind: HideKind; store: string; target: string; label: string; reason: string; createdAt: string; liftedAt: string | null; liftReason: string | null };
type Row = { id: string; kind: HideKind; store: string; target: string; label: string; reason: string; created_at: Date | string; lifted_at: Date | string | null; lift_reason: string | null };
type Acting = { identityId: string; accountId: string };

const OWNER_CODE = /^[a-z0-9-]{1,40}$/;
const iso = (value: Date | string | null) => (value === null ? null : new Date(value).toISOString());
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const view = (row: Row): Hide => ({ id: row.id, kind: row.kind, store: row.store, target: row.target, label: row.label, reason: row.reason, createdAt: iso(row.created_at)!, liftedAt: iso(row.lifted_at), liftReason: row.lift_reason });

/** The store a product belongs to: its connected store's key, or "woo" for the original store and samples. */
export const storeOfProduct = (product: Pick<Product, 'store'>) => product.store?.key ?? 'woo';

/** Whether any active hide covers a product. */
export function isHidden(product: Pick<Product, 'id' | 'store' | 'owner'>, hides: Pick<Hide, 'kind' | 'store' | 'target'>[]): boolean {
  const store = storeOfProduct(product);
  return hides.some((h) => h.store === store && (h.kind === 'product' ? h.target === product.id : h.target === product.owner?.code));
}

/** The Medusa ids behind a Matlao product id, so upstream teams can find it. */
export function medusaIds(productId: string): { product: string | null; variant: string | null } | null {
  const match = MEDUSA_PRODUCT_ID.exec(productId);
  if (!match) return null;
  const rest = match[2];
  const product = /^(prod_[0-9A-Z]+)/.exec(rest)?.[1] ?? null;
  const variant = /(variant_[0-9A-Z]+)$/.exec(rest)?.[1] ?? null;
  return { product, variant };
}

/** The upstream teams' key: MATLAO_SHOP_HIDES_TOKEN as a bearer token. 401 when it is unset or wrong. */
export function requirePartnerToken(authorization: string | undefined, env: NodeJS.ProcessEnv = process.env): void {
  const expected = env.MATLAO_SHOP_HIDES_TOKEN?.trim() ?? '';
  const given = typeof authorization === 'string' && authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  const digest = (value: string) => createHash('sha256').update(value).digest();
  if (expected.length < 24 || !given || !timingSafeEqual(digest(given), digest(expected))) throw new UnauthorizedException('A valid partner token is required.');
}

export class ShopHides {
  constructor(private readonly db: Pick<DatabaseService, 'query'>) {}

  /** Active hides. Read on every catalogue request, so a hide applies at once. */
  async active(): Promise<Hide[]> {
    const rows = await this.db.query<Row>('SELECT * FROM shop_hides WHERE lifted_at IS NULL ORDER BY created_at DESC LIMIT 2000');
    return rows.rows.map(view);
  }

  /** Every hide, newest first; lifted ones too when asked. */
  async list(includeLifted: boolean): Promise<Hide[]> {
    const rows = await this.db.query<Row>(`SELECT * FROM shop_hides ${includeLifted ? '' : 'WHERE lifted_at IS NULL'} ORDER BY created_at DESC LIMIT 500`);
    return rows.rows.map(view);
  }

  /**
   * Hides a product (target: its Matlao product id) or an owner (target: the owner code) in
   * one store. The product must be in the current catalogue, or the owner must own at least
   * one product there, so a typo never hides nothing silently.
   */
  async add(account: Acting, value: unknown, catalogue: Product[]): Promise<Hide> {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const kind: HideKind | null = body.kind === 'product' || body.kind === 'owner' ? body.kind : null;
    if (!kind) throw new BadRequestException('Choose whether to hide a product or an owner.');
    const reason = text(body.reason, 500);
    if (reason.length < 3) throw new BadRequestException('Give a reason of at least 3 characters. It is kept with the hide.');
    const target = text(body.target, 160);
    let store = text(body.store, 16);
    let label = '';
    if (kind === 'product') {
      const product = catalogue.find((p) => p.id === target);
      if (!product) throw new NotFoundException('That product is not in the catalogue now.');
      store = storeOfProduct(product);
      label = product.title.slice(0, 200);
    } else {
      if (!OWNER_CODE.test(target)) throw new BadRequestException('An owner code is 1 to 40 lower-case letters, digits or dashes.');
      if (!STORE_KEY.test(store) && store !== 'woo') throw new BadRequestException('Choose the store.');
      const owned = catalogue.find((p) => storeOfProduct(p) === store && p.owner?.code === target);
      if (!owned) throw new NotFoundException('No product of that owner is in that store now.');
      label = owned.owner!.name.slice(0, 200);
    }
    try {
      const row = await this.db.query<Row>(`INSERT INTO shop_hides(id,kind,store,target,label,reason,created_by) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [randomUUID(), kind, store, target, label, reason, account.identityId]);
      await this.audit(account, 'shop.hide_added', { hide: row.rows[0].id, kind, store, target, reason });
      return view(row.rows[0]);
    } catch (error) {
      if ((error as { code?: string }).code === '23505' || /shop_hides_active_once/.test(String((error as Error).message))) throw new ConflictException('That is already hidden.');
      throw error;
    }
  }

  async lift(account: Acting, id: unknown, value: unknown): Promise<Hide> {
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) throw new NotFoundException('Hide not found.');
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const reason = text(body.reason, 500) || null;
    const row = await this.db.query<Row>('UPDATE shop_hides SET lifted_at=now(),lifted_by=$2,lift_reason=$3 WHERE id=$1 AND lifted_at IS NULL RETURNING *', [id, account.identityId, reason]);
    if (!row.rows[0]) throw new NotFoundException('That hide is not active.');
    await this.audit(account, 'shop.hide_lifted', { hide: id, reason });
    return view(row.rows[0]);
  }

  /**
   * GET /api/shop/hides for upstream teams: active hides only, with the Medusa ids behind
   * each product, and no staff names. Needs MATLAO_SHOP_HIDES_TOKEN as a bearer token;
   * answers 401 when the token is unset or wrong.
   */
  async partnerList(authorization: string | undefined, env: NodeJS.ProcessEnv = process.env) {
    requirePartnerToken(authorization, env);
    const hides = await this.active();
    return {
      hides: hides.map((h) => ({ id: h.id, kind: h.kind, store: h.store, target: h.target, label: h.label, reason: h.reason, createdAt: h.createdAt,
        ...(h.kind === 'product' ? { medusa: medusaIds(h.target) } : { owner: h.target }) })),
    };
  }

  private async audit(account: Acting, action: string, metadata: unknown) {
    await this.db.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
      [randomUUID(), account.identityId, account.accountId, action, account.accountId, JSON.stringify(metadata)]);
  }
}
