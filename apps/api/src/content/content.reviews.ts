import { deactivatedAmong, refuseWhileHeld } from './deactivation.js';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import type { ActingAccount } from './content.service.js';
import { ContentValidationError, objectInput, textInput, uuidInput } from './content.policy.js';
import { allowance, loadSettings } from '../billing/plan-settings.js';
import { enforceWriteLimit } from './write-limits.js';

// Reviews of products and services (M-025). A review needs a real dealing with the
// seller: an enquiry now, a shop purchase once checkout exists. Reviews are tied to
// the seller as well as the offering, so archiving an offering keeps them on the
// seller's profile and in the seller's rating. Sellers cannot edit or remove reviews;
// they may post one public reply each. Only staff remove reviews, through moderation.

export const REVIEW_BASIS_LABELS: Record<string, string> = { enquiry: 'Enquired with the seller', purchase: 'Bought in the Matlao shop' };

interface ReviewRow {
  id: string; offering_id: string; offering_name: string; offering_status: string; seller_account_id: string;
  reviewer_account_id: string; reviewer_name: string; basis: string; rating: number; body: string;
  edited_at: Date | string | null; seller_reply: string | null; seller_replied_at: Date | string | null; created_at: Date | string;
}

const REVIEW_SELECT = `SELECT r.id,r.offering_id,o.name AS offering_name,o.status AS offering_status,r.seller_account_id,r.reviewer_account_id,
  a.display_name AS reviewer_name,r.basis,r.rating,r.body,r.edited_at,r.seller_reply,r.seller_replied_at,r.created_at
  FROM offering_reviews r JOIN content_offerings o ON o.id=r.offering_id JOIN accounts a ON a.id=r.reviewer_account_id`;

const BLOCKED = `EXISTS(SELECT 1 FROM account_blocks b WHERE (b.blocker_account_id=$1 AND b.blocked_account_id=$2) OR (b.blocker_account_id=$2 AND b.blocked_account_id=$1))`;

function iso(value: Date | string | null) { return value ? new Date(value).toISOString() : null; }

export function parseReviewInput(value: unknown) {
  const body = objectInput(value);
  const rating = body.rating;
  if (typeof rating !== 'number' || !Number.isInteger(rating) || rating < 1 || rating > 5) throw new ContentValidationError('Give a rating from 1 to 5 stars.');
  return { rating, text: textInput(body.body ?? body.text, 'Review', 3000) };
}

@Injectable()
export class ContentReviewService {
  constructor(private readonly db: DatabaseService) {}

  /** Writes or updates the viewer's own review of an offering they enquired about. */
  async writeReview(account: ActingAccount, offeringValue: unknown, value: unknown) {
    const offeringId = uuidInput(offeringValue, 'Offering');
    const input = parseReviewInput(value);
    return this.db.transaction(async (client) => {
      const offering = (await client.query<{ account_id: string; status: string }>('SELECT account_id,status FROM content_offerings WHERE id=$1', [offeringId])).rows[0];
      if (!offering || !['active', 'archived'].includes(offering.status)) throw new NotFoundException('Offering not found.');
      if (offering.account_id === account.accountId) throw new ForbiddenException('You cannot review your own product or service.');
      if ((await client.query(`SELECT ${BLOCKED} AS blocked`, [account.accountId, offering.account_id])).rows[0]?.blocked) throw new NotFoundException('Offering not found.');
      await refuseWhileHeld(client, account.accountId);
      // The basis must be real: an enquiry this account sent about this offering.
      const enquiry = (await client.query<{ id: string }>(
        'SELECT id FROM enquiries WHERE offering_id=$1 AND sender_account_id=$2 ORDER BY created_at LIMIT 1', [offeringId, account.accountId])).rows[0];
      if (!enquiry) throw new ForbiddenException('Only people who enquired about this product or service, or bought it in the shop, can review it.');
      await enforceWriteLimit(client, account, 'review');
      const existing = (await client.query<{ id: string; status: string }>(
        'SELECT id,status FROM offering_reviews WHERE offering_id=$1 AND reviewer_account_id=$2 FOR UPDATE', [offeringId, account.accountId])).rows[0];
      if (existing && existing.status !== 'visible') throw new ConflictException('Matlao moderated your review, so it can no longer be changed.');
      if (existing) {
        await client.query('UPDATE offering_reviews SET rating=$2,body=$3,edited_at=now(),version=version+1 WHERE id=$1', [existing.id, input.rating, input.text]);
      } else {
        await client.query(`INSERT INTO offering_reviews(id,offering_id,seller_account_id,reviewer_account_id,basis,enquiry_id,rating,body)
          VALUES($1,$2,$3,$4,'enquiry',$5,$6,$7)`, [randomUUID(), offeringId, offering.account_id, account.accountId, enquiry.id, input.rating, input.text]);
        await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'offering_review',$4,$5,NULL) ON CONFLICT(event_key) DO NOTHING`,
          [randomUUID(), offering.account_id, `review:${offeringId}:${account.accountId}`, 'New review', 'Someone who enquired reviewed one of your products or services. You can reply once, publicly.']);
      }
      const row = (await client.query<ReviewRow>(`${REVIEW_SELECT} WHERE r.offering_id=$1 AND r.reviewer_account_id=$2`, [offeringId, account.accountId])).rows[0];
      return { review: this.dto(row) };
    });
  }

  /** The seller's single public reply, which they may correct. */
  async reply(account: ActingAccount, reviewValue: unknown, value: unknown) {
    const id = uuidInput(reviewValue, 'Review');
    const text = textInput(objectInput(value).body, 'Reply', 2000);
    return this.db.transaction(async (client) => {
      const review = (await client.query<{ seller_account_id: string; status: string }>('SELECT seller_account_id,status FROM offering_reviews WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!review || review.status !== 'visible') throw new NotFoundException('Review not found.');
      if (review.seller_account_id !== account.accountId) throw new ForbiddenException('Only the seller can reply to this review.');
      await refuseWhileHeld(client, account.accountId);
      await enforceWriteLimit(client, account, 'review');
      await client.query('UPDATE offering_reviews SET seller_reply=$2,seller_replied_at=now(),version=version+1 WHERE id=$1', [id, text]);
      return { review: this.dto((await client.query<ReviewRow>(`${REVIEW_SELECT} WHERE r.id=$1`, [id])).rows[0]) };
    });
  }

  /** Visible reviews of one offering, with the viewer's own review and whether they may write one. */
  async offeringReviews(offeringValue: unknown, viewerAccountId?: string) {
    const offeringId = uuidInput(offeringValue, 'Offering');
    const offering = (await this.db.query<{ account_id: string; status: string }>('SELECT account_id,status FROM content_offerings WHERE id=$1', [offeringId])).rows[0];
    if (!offering || !['active', 'archived'].includes(offering.status)
      || (viewerAccountId !== offering.account_id && (await deactivatedAmong(this.db, [offering.account_id])).size)) throw new NotFoundException('Offering not found.');
    const rows = await this.db.query<ReviewRow>(
      `${REVIEW_SELECT} WHERE r.offering_id=$1 AND r.status='visible' AND (a.deactivated_at IS NULL OR a.id=$2)
         AND ($2::uuid IS NULL OR r.reviewer_account_id=$2 OR NOT EXISTS(SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=$2 AND b.blocked_account_id=r.reviewer_account_id) OR (b.blocker_account_id=r.reviewer_account_id AND b.blocked_account_id=$2)))
       ORDER BY r.created_at DESC,r.id DESC LIMIT 200`, [offeringId, viewerAccountId ?? null]);
    const mayReview = Boolean(viewerAccountId && viewerAccountId !== offering.account_id &&
      (await this.db.query('SELECT 1 FROM enquiries WHERE offering_id=$1 AND sender_account_id=$2 LIMIT 1', [offeringId, viewerAccountId])).rows.length);
    return { summary: await this.summary('offering_id', offeringId), items: rows.rows.map(row => this.dto(row)), mayReview };
  }

  /** Every visible review a seller received, including for archived offerings. */
  async sellerReviews(sellerValue: unknown, viewerAccountId?: string) {
    const sellerId = uuidInput(sellerValue, 'Account');
    if (viewerAccountId !== sellerId && (await deactivatedAmong(this.db, [sellerId])).size) throw new NotFoundException('Account not found.');
    if (viewerAccountId && viewerAccountId !== sellerId && (await this.db.query(`SELECT ${BLOCKED} AS blocked`, [viewerAccountId, sellerId])).rows[0]?.blocked) throw new NotFoundException('Account not found.');
    const rows = await this.db.query<ReviewRow>(
      // Reviews stay even when the offering was archived or removed by Matlao.
      `${REVIEW_SELECT} WHERE r.seller_account_id=$1 AND r.status='visible' AND a.deactivated_at IS NULL
       ORDER BY r.created_at DESC,r.id DESC LIMIT 200`, [sellerId]);
    return { summary: await this.summary('seller_account_id', sellerId), items: rows.rows.map(row => this.dto(row)) };
  }

  async setArchived(account: ActingAccount, offeringValue: unknown, archive: boolean) {
    const id = uuidInput(offeringValue, 'Offering');
    return this.db.transaction(async (client) => {
      await archiveOffering(client, account.accountId, id, archive);
      return { offering: { id, status: archive ? 'archived' : 'active' } };
    });
  }

  private async summary(column: 'offering_id' | 'seller_account_id', id: string) {
    const row = (await this.db.query<{ count: string; average: string | null }>(
      `SELECT count(*)::text AS count,round(avg(r.rating)::numeric,1)::text AS average FROM offering_reviews r JOIN accounts a ON a.id=r.reviewer_account_id WHERE r.${column}=$1 AND r.status='visible' AND a.deactivated_at IS NULL`, [id])).rows[0];
    return { count: Number(row?.count ?? 0), average: row?.average ? Number(row.average) : null };
  }

  private dto(row: ReviewRow) {
    return {
      id: row.id, offeringId: row.offering_id, offeringName: row.offering_name, offeringListed: row.offering_status === 'active',
      reviewer: { id: row.reviewer_account_id, displayName: row.reviewer_name },
      basis: row.basis, basisLabel: REVIEW_BASIS_LABELS[row.basis] ?? row.basis, rating: row.rating, body: row.body,
      createdAt: iso(row.created_at), editedAt: iso(row.edited_at),
      ...(row.seller_reply ? { sellerReply: { body: row.seller_reply, createdAt: iso(row.seller_replied_at) } } : {}),
    };
  }
}

/**
 * Active products and services follow the plan's allowances in Admin > Plans (M-052).
 * Call inside a transaction that holds the account row lock. Offerings already listed
 * stay listed when a plan changes; only new listings and relistings are refused.
 */
export async function requireOfferingRoom(client: SqlClient, accountId: string, plan: string, kind: string) {
  const key = kind === 'service' ? 'activeServices' : 'activeProducts';
  const limit = allowance((await loadSettings(client)).plans, plan, key);
  const noun = kind === 'service' ? 'service' : 'product';
  if (limit <= 0) throw new ForbiddenException(`Your plan does not include active ${noun}s. Choose a larger plan in Membership.`);
  const count = await client.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM content_offerings WHERE account_id=$1 AND kind=$2 AND status='active'", [accountId, kind],
  );
  if (Number(count.rows[0]?.count ?? 0) >= limit) {
    throw new ForbiddenException(`Your plan allows ${limit.toLocaleString('en-US')} active ${noun}s. Archive one or choose a larger plan in Membership.`);
  }
}

/** Sellers archive offerings; they are never deleted, so their reviews stay. */
export async function archiveOffering(client: SqlClient, accountId: string, offeringId: string, archive: boolean) {
  // The account first: relisting counts what is active, and two at once must not both see room.
  const owner = (await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1 FOR UPDATE', [accountId])).rows[0];
  const found = (await client.query<{ account_id: string; status: string; kind: string }>('SELECT account_id,status,kind FROM content_offerings WHERE id=$1 FOR UPDATE', [offeringId])).rows[0];
  if (!found || found.account_id !== accountId) throw new NotFoundException('Offering not found.');
  if (archive ? found.status !== 'active' : found.status !== 'archived') throw new ConflictException(archive ? 'Only a listed product or service can be archived.' : 'Only an archived product or service can be listed again.');
  if (!archive) {
    await requireOfferingRoom(client, accountId, owner?.plan ?? 'Free', found.kind);
  }
  await client.query(`UPDATE content_offerings SET status=$2,archived_at=${archive ? 'now()' : 'NULL'},version=version+1,updated_at=now() WHERE id=$1`, [offeringId, archive ? 'archived' : 'active']);
  if (archive) await client.query("UPDATE post_attachments SET status='inactive',updated_at=now() WHERE offering_id=$1 AND status<>'inactive'", [offeringId]);
}
