import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import { CountBudget } from '../content/install.service.js';
import { SURFACES, type Surface } from './flairoc.js';

// Commerce events (M-074): an append-only record in commerce_events (migration 0047).
// The same visitor, kind and product within 30 minutes counts once. A visitor is the
// signed-in account, or for guests a hash of address and browser with a daily salt that
// exists only in this process's memory (compare the install tally, M-060).

export const EVENT_KINDS = ['flairoc_outbound', 'product_view', 'product_impression', 'bag_add', 'checkout_start', 'store_outbound'] as const;
export type EventKind = typeof EVENT_KINDS[number];
/** The only kinds a browser may report; the others are recorded by the server itself. */
export const PUBLIC_KINDS: readonly EventKind[] = ['product_impression', 'product_view'];
// M-077: woo-<parent>-<variation> for a variation of a variable product (migration 0049).
// M-117: med-<store>-… (connected Medusa store) and wcs-<store>-<id> (WooCommerce store in redirect mode), migration 0068.
export const PRODUCT_REF = /^(woo-[0-9]{1,18}(-[0-9]{1,18})?|sample-[a-z0-9-]{1,40}|flairoc:[a-z0-9-]{1,60}|med-[a-z0-9]{1,16}-(prod_[0-9A-Z]{20,32}(-variant_[0-9A-Z]{20,32})?|variant_[0-9A-Z]{20,32})|wcs-[a-z0-9]{1,16}-[0-9]{1,18})$/;
export const DEDUP_MINUTES = 30;
/** A browser batch (M-079): impressions are gathered for a moment and sent together. */
export const BATCH_MAX = 20;

export type EventVisitor = { accountId: string | null; visitorHash: string | null };
export type EventInput = { kind: EventKind; surface: Surface; product: string | null };

export function surfaceOf(value: unknown, fallback: Surface = 'shop'): Surface {
  return typeof value === 'string' && (SURFACES as readonly string[]).includes(value) ? value as Surface : fallback;
}

export function parsePublicEvent(value: unknown): EventInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Send the event as an object.');
  const { kind, surface, product } = value as Record<string, unknown>;
  if (!PUBLIC_KINDS.includes(kind as EventKind)) throw new BadRequestException('Unknown event.');
  if (!(SURFACES as readonly string[]).includes(surface as string)) throw new BadRequestException('Unknown surface.');
  if (typeof product !== 'string' || !PRODUCT_REF.test(product)) throw new BadRequestException('Unknown product.');
  // FLAIROC is measured by its outbound redirect only (M-073); a browser never reports it.
  if (product.startsWith('flairoc:')) throw new BadRequestException('Unknown product.');
  return { kind: kind as EventKind, surface: surface as Surface, product };
}

/** A daily salt kept in memory only; yesterday's hashes cannot be recomputed after it rotates. */
export class DailySalt {
  private day = '';
  private salt = Buffer.alloc(0);
  constructor(private readonly now: () => number = Date.now) {}
  hash(address: string, userAgent: string): string {
    const today = new Date(this.now()).toISOString().slice(0, 10);
    if (today !== this.day) { this.day = today; this.salt = randomBytes(32); }
    return createHash('sha256').update(this.salt).update(address).update('\n').update(userAgent.slice(0, 300)).digest('hex').slice(0, 32);
  }
}

export type CommerceEventsOptions = { budget?: CountBudget; now?: () => number };

@Injectable()
export class CommerceEvents {
  /** 300 browser-reported events an hour per address; FLAIROC clicks share it. */
  readonly budget: CountBudget;
  readonly salt: DailySalt;
  constructor(private readonly db: DatabaseService, options: CommerceEventsOptions = {}) {
    this.budget = options.budget ?? new CountBudget(300);
    this.salt = new DailySalt(options.now);
  }

  /**
   * Records one event unless the same visitor recorded the same kind and product in the
   * last 30 minutes. Never throws: measurement must not break a purchase or a redirect.
   */
  async record(input: EventInput, visitor: EventVisitor, client: Pick<SqlClient, 'query'> = this.db): Promise<boolean> {
    if (!visitor.accountId && !visitor.visitorHash) return false;
    if (input.product !== null && !PRODUCT_REF.test(input.product)) return false;
    try {
      const result = await client.query(
        `INSERT INTO commerce_events(id,kind,surface,product_ref,account_id,visitor_hash)
         SELECT $1::uuid,$2::text,$3::text,$4::text,$5::uuid,$6::text
         WHERE NOT EXISTS (SELECT 1 FROM commerce_events e WHERE e.kind=$2::text AND e.product_ref IS NOT DISTINCT FROM $4::text
           AND e.created_at > now() - make_interval(mins => $7::int)
           AND (($5::uuid IS NOT NULL AND e.account_id=$5::uuid) OR ($5::uuid IS NULL AND e.visitor_hash=$6::text)))
         RETURNING id`,
        [randomUUID(), input.kind, input.surface, input.product, visitor.accountId, visitor.visitorHash, DEDUP_MINUTES]);
      return result.rows.length > 0;
    } catch { return false; }
  }

  /**
   * A browser-reported impression or view, within the per-address hourly budget. M-079:
   * `{events:[...]}` carries up to 20 at once and uses one unit of the budget; it answers
   * how many were counted. Any malformed event refuses the whole batch.
   */
  async recordPublic(value: unknown, visitor: EventVisitor, budgetKey: string): Promise<{ counted: boolean | number }> {
    if (value && typeof value === 'object' && !Array.isArray(value) && 'events' in value) {
      const list = (value as { events: unknown }).events;
      if (!Array.isArray(list) || list.length < 1 || list.length > BATCH_MAX) throw new BadRequestException(`Send 1 to ${BATCH_MAX} events.`);
      const inputs = list.map(parsePublicEvent);
      if (!this.budget.allow(budgetKey)) return { counted: 0 };
      let counted = 0;
      for (const input of inputs) if (await this.record(input, visitor)) counted++;
      return { counted };
    }
    const input = parsePublicEvent(value);
    if (!this.budget.allow(budgetKey)) return { counted: false };
    return { counted: await this.record(input, visitor) };
  }
}
