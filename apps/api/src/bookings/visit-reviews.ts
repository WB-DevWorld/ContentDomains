import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService, type SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { uuidInput } from '../content/content.policy.js';
import { LASTED_LABELS, type ContentReviewService } from '../content/content.reviews.js';
import { loadBookingSettings } from './booking-settings.js';
import { latestVisit, visitOver } from './visits.js';

// Results after a visit (M-201). The client is asked for a review some hours after the visit, and
// once more after some days how it lasted. Both are answered on one page, /bookings/review/.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A visit that was over longer ago than this when its question was due is not asked about any more. */
const ASK_WITHIN_DAYS = 7;
/** Each of the two questions reaches a client about the same seller at most once in this many days. */
const ASK_AGAIN_DAYS = 30;

type BookingFacts = {
  id: string; offering_id: string; seller_account_id: string; seller_name: string; service: string; starts_at: Date | string; ends_at: Date | string;
  status: string; over: boolean; reachable: boolean;
};

@Injectable()
export class VisitReviews {
  constructor(private readonly db: DatabaseService, private readonly reviews: ContentReviewService, private readonly now: () => number = Date.now) {}

  private async booking(account: ActingAccount, idValue: unknown): Promise<BookingFacts> {
    const id = uuidInput(idValue, 'Booking');
    const row = (await this.db.query<BookingFacts>(
      `SELECT b.id,b.offering_id,b.seller_account_id,s.display_name AS seller_name,b.offering_snapshot->>'name' AS service,b.starts_at,b.ends_at,b.status,${visitOver('b', 3)} AS over,
         (o.status IN ('active','archived') AND s.deactivated_at IS NULL AND NOT EXISTS(SELECT 1 FROM account_blocks k
           WHERE (k.blocker_account_id=$2 AND k.blocked_account_id=s.id) OR (k.blocker_account_id=s.id AND k.blocked_account_id=$2))) AS reachable
       FROM bookings b JOIN accounts s ON s.id=b.seller_account_id JOIN content_offerings o ON o.id=b.offering_id
       WHERE b.id=$1 AND b.client_account_id=$2`, [id, account.accountId, new Date(this.now()).toISOString()])).rows[0];
    // The seller, and everyone else, gets the same answer as for a booking that does not exist.
    if (!row) throw new NotFoundException('Booking not found.');
    return row;
  }

  /** GET /api/bookings/:id/review: what the client can say about this visit now, and what they said before. */
  async view(account: ActingAccount, idValue: unknown) {
    const booking = await this.booking(account, idValue);
    const [{ settings }, mine] = await Promise.all([loadBookingSettings(this.db), this.reviews.ownReview(booking.offering_id, account.accountId)]);
    const days = settings.reviewLastedDays;
    const lasting = days > 0 ? await latestVisit(this.db, booking.offering_id, account.accountId, this.now() - days * DAY) : null;
    const state = mine && mine.status !== 'visible' ? 'moderated' as const
      : booking.over ? booking.reachable ? 'open' as const : 'unavailable' as const
      : ['awaiting_payment', 'requested', 'confirmed'].includes(booking.status) ? 'early' as const : 'closed' as const;
    return {
      booking: { id: booking.id, offeringId: booking.offering_id, service: booking.service, sellerId: booking.seller_account_id, sellerName: booking.seller_name,
        startsAt: new Date(booking.starts_at).toISOString(), endsAt: new Date(booking.ends_at).toISOString(), confirmedOnly: booking.status === 'confirmed' },
      state,
      review: mine?.status === 'visible' ? mine.review : null,
      lasted: { open: state === 'open' && lasting !== null, from: days > 0 && booking.over ? new Date(new Date(booking.ends_at).getTime() + days * DAY).toISOString() : null,
        choices: Object.entries(LASTED_LABELS).map(([value, label]) => ({ value, label })) },
    };
  }

  /** PUT /api/bookings/:id/review {rating, body, lasted?}: writes or changes the client's one review of this service. */
  async write(account: ActingAccount, idValue: unknown, value: unknown) {
    const booking = await this.booking(account, idValue);
    if (!booking.over) throw new ConflictException('You can review a visit once it is over.');
    if (!booking.reachable) throw new ConflictException('This service can’t be reviewed any more.');
    await this.reviews.writeReview(account, booking.offering_id, value, this.now());
    return this.view(account, booking.id);
  }

  /**
   * Worker, every five minutes. One statement for each question writes the notices that are due.
   * The event key makes each notice single, however many workers look.
   */
  async tick() {
    const { settings } = await loadBookingSettings(this.db);
    const asked = settings.reviewAskHours > 0 ? await this.ask('review', settings.reviewAskHours * HOUR, {
      title: 'How was your visit?', body: 'Tell others how it went. It takes a minute.',
      // Someone who has already reviewed the service as a client is not asked again.
      done: "r.basis='visit'",
    }) : 0;
    const askedLasted = settings.reviewLastedDays > 0 ? await this.ask('lasted', settings.reviewLastedDays * DAY, {
      title: 'How did it last?', body: 'Tell others how well it held up.', done: 'r.lasted IS NOT NULL',
    }) : 0;
    return { asked, askedLasted };
  }

  private async ask(name: 'review' | 'lasted', after: number, words: { title: string; body: string; done: string }): Promise<number> {
    const now = this.now();
    const at = (ms: number) => new Date(ms).toISOString();
    const written = await (this.db as Pick<SqlClient, 'query'>).query(
      `INSERT INTO notifications(id,account_id,event_key,kind,title,body,created_at)
       SELECT gen_random_uuid(),v.client,'booking:${name}:'||v.id,'booking',$4,v.service||' with '||v.seller||'. '||$5,$1::timestamptz FROM (
         SELECT DISTINCT ON (b.client_account_id,b.seller_account_id) b.id,b.client_account_id AS client,coalesce(b.offering_snapshot->>'name','Your booking') AS service,s.display_name AS seller
         FROM bookings b JOIN accounts s ON s.id=b.seller_account_id JOIN accounts c ON c.id=b.client_account_id JOIN content_offerings o ON o.id=b.offering_id
         WHERE b.ends_at<=$2::timestamptz AND b.ends_at>$3::timestamptz AND ${visitOver('b', 1)}
           -- Someone who reported the visit has already told Matlao how it went.
           AND b.dispute_note IS NULL
           AND o.status IN ('active','archived') AND s.deactivated_at IS NULL AND c.deactivated_at IS NULL
           AND NOT EXISTS(SELECT 1 FROM account_blocks k WHERE (k.blocker_account_id=s.id AND k.blocked_account_id=c.id) OR (k.blocker_account_id=c.id AND k.blocked_account_id=s.id))
           AND NOT EXISTS(SELECT 1 FROM offering_reviews r WHERE r.offering_id=b.offering_id AND r.reviewer_account_id=b.client_account_id AND (r.status<>'visible' OR ${words.done}))
           AND NOT EXISTS(SELECT 1 FROM bookings p JOIN notifications n ON n.event_key='booking:${name}:'||p.id
             WHERE p.client_account_id=b.client_account_id AND p.seller_account_id=b.seller_account_id AND n.created_at>$1::timestamptz-interval '${ASK_AGAIN_DAYS} days')
         ORDER BY b.client_account_id,b.seller_account_id,b.ends_at DESC,b.id) v
       ON CONFLICT(event_key) DO NOTHING RETURNING id`,
      [at(now), at(now - after), at(now - after - ASK_WITHIN_DAYS * DAY), words.title, words.body]);
    return written.rows.length;
  }
}
