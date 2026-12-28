import { refuseWhileHeld } from '../content/deactivation.js';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { DatabaseService, SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import type { Capacity } from './booking-capacity.js';
import type { BookingSettings } from './booking-settings.js';

// Moving a booking to another time (M-200). One side suggests a time, the other accepts or keeps
// the booked time. Nothing moves before that, and the booking fee never changes. A suggested time
// is not held: whether it is free is checked when it is suggested and again when it is accepted.

export type Side = 'client' | 'seller';
export type MoveBooking = {
  id: string; client_account_id: string; seller_account_id: string; offering_id: string; offering_snapshot: { name: string };
  starts_at: Date | string; ends_at: Date | string; status: string; paid_at: Date | string | null; payment_recorded_at: Date | string | null;
};
type MoveRow = {
  id: string; booking_id: string; asked_by: Side; from_starts_at: Date | string; starts_at: Date | string; ends_at: Date | string;
  status: 'open' | 'accepted' | 'declined' | 'withdrawn' | 'lapsed'; expires_at: Date | string; answered_at: Date | string | null;
};
/** What a booking's card needs to know about moving it. */
export type MoveView = {
  /** The suggestion waiting for an answer. */
  /** confirmBy: the seller has not confirmed the booked time yet and has until then; null once confirmed. */
  move: { id: string; mine: boolean; startsAt: string; expiresAt: string; confirmBy: string | null } | null;
  canMove: boolean;
  /** The time before the last agreed change, and when it was agreed. */
  moved: { from: string; at: string } | null;
};
export type Slot = { open: boolean; reason: string | null; outsideHours: boolean; timeZone: string; endsAt: string; nextOpenAt: string | null };
type Query = Pick<SqlClient, 'query'>;
/** What the booking service knows about a seller's times. */
export type SellerTimes = {
  slot(client: Query, booking: MoveBooking, side: Side, startsAt: number, settings: BookingSettings): Promise<Slot>;
  capacity(client: Query, booking: MoveBooking, settings: BookingSettings): Promise<Capacity>;
  when(client: Query, booking: MoveBooking, at: Date | string): Promise<string>;
  notify(client: Query, accountId: string, key: string, title: string, body: string): Promise<void>;
  audit(client: Query, account: ActingAccount, action: string, bookingId: string, metadata: unknown): Promise<void>;
};

const HOUR = 3_600_000;
const time = (value: Date | string) => new Date(value).getTime();
const iso = (value: Date | string) => new Date(value).toISOString();
const otherSide = (side: Side): Side => (side === 'client' ? 'seller' : 'client');
const live = (booking: MoveBooking) => booking.status === 'requested' || booking.status === 'confirmed';
/**
 * When a booking the seller has not answered is declined and refunded. A seller who suggested another
 * time gets one more answer time, once (from when Matlao learned of the payment, M-211), so the client's money never waits without end.
 */
const confirmBy = (booking: MoveBooking, moves: Pick<MoveRow, 'asked_by'>[], settings: BookingSettings) =>
  Math.min(time(booking.starts_at), time(booking.payment_recorded_at ?? booking.paid_at ?? booking.starts_at) + (settings.sellerAnswerHours + (moves.some((move) => move.asked_by === 'seller') ? settings.moveAnswerHours : 0)) * HOUR);
const GONE = 'That time is no longer free. Suggest another one.';

export class BookingMoves {
  constructor(private readonly db: Pick<DatabaseService, 'query' | 'transaction'>, private readonly now: () => number, private readonly times: SellerTimes) {}

  /** The new time from the browser: later than now and inside the admin's booking range. */
  newTime(booking: MoveBooking, value: unknown, settings: BookingSettings): number {
    const at = typeof value === 'string' ? Date.parse(value) : NaN;
    if (!Number.isFinite(at)) throw new BadRequestException('Choose a date and time.');
    if (at <= this.now()) throw new BadRequestException('That time has passed. Choose a later one.');
    if (at > this.now() + settings.maxDaysAhead * 24 * HOUR) throw new BadRequestException(`Choose a time in the next ${settings.maxDaysAhead} days.`);
    if (at === time(booking.starts_at)) throw new BadRequestException('That is the time already booked.');
    return at;
  }

  async suggest(account: ActingAccount, bookingId: string, side: Side, value: unknown, settings: BookingSettings): Promise<void> {
    await this.db.transaction(async (client) => {
      const booking = await this.lock(client, bookingId);
      if (!live(booking) || time(booking.starts_at) <= this.now()) throw new ConflictException('This booking can no longer be moved.');
      const startsAt = this.newTime(booking, value, settings);
      await client.query("UPDATE booking_moves SET status='lapsed' WHERE booking_id=$1 AND status='open' AND expires_at <= $2", [bookingId, this.at()]);
      const moves = (await client.query<MoveRow>('SELECT * FROM booking_moves WHERE booking_id=$1', [bookingId])).rows;
      const waiting = moves.find((move) => move.status === 'open');
      if (waiting) {
        // The same suggestion sent twice (a double tap) is one suggestion.
        if (waiting.asked_by === side && time(waiting.starts_at) === startsAt) return;
        throw new ConflictException(waiting.asked_by === side ? 'You already suggested a time. Take it back first to suggest another.' : `The ${otherSide(side)} already suggested a time. Answer that first.`);
      }
      if (!this.mayMove(booking, moves, side, settings)) {
        throw new ConflictException(settings.movesPerSide ? `You have suggested a new time ${settings.movesPerSide} ${settings.movesPerSide === 1 ? 'time' : 'times'} for this booking, which is the most.` : 'Moving bookings is switched off for now.');
      }
      await refuseWhileHeld(client, account.accountId);
      await this.refuseBlocked(client, booking);
      const requested = booking.status === 'requested';
      const deadline = requested ? confirmBy(booking, [...moves, { asked_by: side }], settings) : Infinity;
      const answerBy = this.answerBy(booking, moves, side, settings);
      if (answerBy <= this.now()) throw new ConflictException(side === 'seller' ? 'Confirm or decline this booking first: there is no time left to wait for the client’s answer. Once it is confirmed you can suggest another time.' : 'The seller’s time to answer this booking is over. If they don’t confirm it, you get the whole fee back.');
      const slot = await this.times.slot(client, booking, side, startsAt, settings);
      if (!slot.open) throw new ConflictException(`${slot.reason} Choose another time.`);
      const id = randomUUID();
      const expiresAt = Math.min(this.now() + settings.moveAnswerHours * HOUR, startsAt, time(booking.starts_at), answerBy);
      await client.query(`INSERT INTO booking_moves(id,booking_id,asked_by,from_starts_at,starts_at,ends_at,expires_at,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, bookingId, side, iso(booking.starts_at), new Date(startsAt).toISOString(), slot.endsAt, new Date(expiresAt).toISOString(), this.at()]);
      const by = await this.times.when(client, booking, new Date(expiresAt));
      const [now, then] = [await this.times.when(client, booking, booking.starts_at), await this.times.when(client, booking, new Date(startsAt))];
      await this.tell(client, booking, otherSide(side), id, 'asked', 'New time suggested',
        `The ${side} suggests moving ${booking.offering_snapshot.name} from ${now} to ${then}. ${requested ? side === 'seller' ? `Accept by ${by}. If you keep the booked time, the seller still has to confirm it by ${await this.times.when(client, booking, new Date(deadline))}. Otherwise you get the whole fee back.` : `Accept by ${by}, or confirm the booked time by ${await this.times.when(client, booking, new Date(deadline))}. Otherwise the client gets the fee back.` : `It stays at the booked time unless you accept by ${by}.`}`);
      await this.times.audit(client, account, 'booking.move_suggested', bookingId, { side, move: id });
    });
  }

  /**
   * accept or decline by the other side, withdraw by the side that asked. A seller who keeps the booked
   * time has answered the booking too, so it is confirmed.
   */
  async answer(account: ActingAccount, bookingId: string, moveId: string, side: Side, answer: unknown, settings: BookingSettings): Promise<void> {
    const status = answer === 'accept' ? 'accepted' : answer === 'decline' ? 'declined' : answer === 'withdraw' ? 'withdrawn' : null;
    if (!status) throw new BadRequestException('Accept the new time or keep the booked one.');
    let confirms = false;
    await this.db.transaction(async (client) => {
      const booking = await this.lock(client, bookingId);
      const move = (await client.query<MoveRow>('SELECT * FROM booking_moves WHERE id=$1 AND booking_id=$2', [moveId, bookingId])).rows[0];
      if (!move || (move.asked_by === side) !== (status === 'withdrawn')) throw new NotFoundException('That suggestion was not found.');
      if (move.status === status) return;
      if (move.status !== 'open' || !live(booking)) throw new ConflictException('This suggestion is closed. Refresh to see your booking.');
      if (time(move.expires_at) <= this.now()) throw new ConflictException('This suggestion was not answered in time. The booking stays as it is.');
      if (status === 'accepted') await this.move(client, booking, move, settings);
      confirms = status === 'declined' && side === 'seller' && booking.status === 'requested';
      if (confirms) await client.query("UPDATE bookings SET status='confirmed',refund_share_waived=false,version=version+1,updated_at=now() WHERE id=$1", [bookingId]);
      await client.query('UPDATE booking_moves SET status=$2,answered_at=$3 WHERE id=$1', [moveId, status, this.at()]);
      const name = booking.offering_snapshot.name;
      if (status === 'accepted') {
        await this.tell(client, booking, move.asked_by, moveId, status, 'New time accepted', `${name} is now on ${await this.times.when(client, booking, move.starts_at)}, and confirmed. The booking fee stays the same.`);
      } else if (status === 'declined') {
        await this.tell(client, booking, move.asked_by, moveId, status, 'New time not accepted', `${name} ${confirms ? 'is confirmed for' : 'stays on'} ${await this.times.when(client, booking, booking.starts_at)}.${confirms ? '' : await this.stillToConfirm(client, booking, move.asked_by, settings)}`);
      }
      await this.times.audit(client, account, `booking.move_${status}`, bookingId, { side, move: moveId });
    }).catch((error: unknown) => {
      if ((error as { code?: string } | null)?.code === '23P01') throw new ConflictException(confirms ? 'You already confirmed another booking at that time. Decline this one and the client gets the whole fee back.' : GONE);
      throw error;
    });
  }

  /** Both sides agree on the time now, so an unanswered booking is confirmed by the move. */
  private async move(client: Query, booking: MoveBooking, move: MoveRow, settings: BookingSettings) {
    // The seller decides about their own hours by suggesting or accepting, so only free places count here.
    const slot = await this.times.slot(client, booking, 'seller', time(move.starts_at), settings);
    if (!slot.open) throw new ConflictException(GONE);
    const capacity = await this.times.capacity(client, booking, settings);
    await client.query(`UPDATE bookings SET starts_at=$2,ends_at=$3,status='confirmed',refund_share_waived=false,people_needed=$4,team_size=$5,clients_at_once=$6,version=version+1,updated_at=now() WHERE id=$1`,
      [booking.id, iso(move.starts_at), iso(move.ends_at), capacity.people, capacity.team, capacity.clients]);
  }

  /** On a booking the seller has not confirmed: until when they can, said to either side. */
  private async stillToConfirm(client: Query, booking: MoveBooking, to: Side, settings: BookingSettings): Promise<string> {
    if (booking.status !== 'requested') return '';
    const moves = (await client.query<MoveRow>('SELECT * FROM booking_moves WHERE booking_id=$1', [booking.id])).rows;
    const by = await this.times.when(client, booking, new Date(confirmBy(booking, moves, settings)));
    return to === 'seller' ? ` Confirm it by ${by}, or the client gets the fee back.` : ` The seller still has to confirm it by ${by}. Otherwise you get the whole fee back.`;
  }

  async refuseBlocked(client: Query, booking: MoveBooking): Promise<void> {
    if ((await this.blocked(client, [booking])).size) throw new ForbiddenException('You cannot suggest another time to this account.');
  }

  /** The bookings between two accounts of which one has blocked the other. */
  private async blocked(client: Query, bookings: MoveBooking[]): Promise<Set<string>> {
    const found = await client.query<{ id: string }>(`SELECT b.id FROM bookings b WHERE b.id = ANY($1::uuid[]) AND EXISTS (SELECT 1 FROM account_blocks k
      WHERE (k.blocker_account_id=b.client_account_id AND k.blocked_account_id=b.seller_account_id) OR (k.blocker_account_id=b.seller_account_id AND k.blocked_account_id=b.client_account_id))`, [bookings.map((b) => b.id)]);
    return new Set(found.rows.map((row) => row.id));
  }

  /** Worker: closes suggestions nobody answered and tells the side that asked. */
  async lapse(settings: BookingSettings): Promise<number> {
    const due = await this.db.query<{ id: string }>("SELECT id FROM booking_moves WHERE status='open' AND expires_at <= $1 ORDER BY expires_at LIMIT 200", [this.at()]);
    for (const { id } of due.rows) {
      await this.db.transaction(async (client) => {
        const move = (await client.query<MoveRow>("UPDATE booking_moves SET status='lapsed' WHERE id=$1 AND status='open' RETURNING *", [id])).rows[0];
        const booking = move && (await client.query<MoveBooking>('SELECT * FROM bookings WHERE id=$1', [move.booking_id])).rows[0];
        if (!booking || !live(booking) || time(booking.starts_at) <= this.now()) return;
        await this.tell(client, booking, move.asked_by, id, 'lapsed', 'New time not answered', `${booking.offering_snapshot.name} stays on ${await this.times.when(client, booking, booking.starts_at)}.${await this.stillToConfirm(client, booking, move.asked_by, settings)}`);
      });
    }
    return due.rows.length;
  }

  /** The move part of each booking's card, for the side looking at it. One read for the whole list. */
  async views(bookings: MoveBooking[], accountId: string, settings: BookingSettings): Promise<Map<string, MoveView>> {
    if (!bookings.length) return new Map();
    const [all, blocked] = await Promise.all([
      this.db.query<MoveRow>('SELECT * FROM booking_moves WHERE booking_id = ANY($1::uuid[]) ORDER BY created_at', [bookings.map((b) => b.id)]).then((found) => found.rows),
      this.blocked(this.db, bookings),
    ]);
    return new Map(bookings.map((booking) => {
      const side: Side = booking.seller_account_id === accountId ? 'seller' : 'client';
      const moves = all.filter((move) => move.booking_id === booking.id);
      const open = live(booking) && time(booking.starts_at) > this.now() ? moves.find((move) => move.status === 'open' && time(move.expires_at) > this.now()) : undefined;
      const last = moves.filter((move) => move.status === 'accepted').sort((a, b) => time(a.answered_at!) - time(b.answered_at!)).pop();
      return [booking.id, {
        move: open ? { id: open.id, mine: open.asked_by === side, startsAt: iso(open.starts_at), expiresAt: iso(open.expires_at), confirmBy: booking.status === 'requested' ? new Date(confirmBy(booking, moves, settings)).toISOString() : null } : null,
        canMove: !open && !blocked.has(booking.id) && this.mayMove(booking, moves, side, settings) && this.answerBy(booking, moves, side, settings) > this.now(),
        moved: last ? { from: iso(last.from_starts_at), at: iso(last.answered_at!) } : null,
      }];
    }));
  }

  private at() { return new Date(this.now()).toISOString(); }

  /** The seller's payout row first, then the booking: the order that paying, confirming and deleting an account use. */
  private async lock(client: Query, id: string): Promise<MoveBooking> {
    await client.query('SELECT 1 FROM booking_payouts WHERE account_id=(SELECT seller_account_id FROM bookings WHERE id=$1) FOR UPDATE', [id]);
    const booking = (await client.query<MoveBooking>('SELECT * FROM bookings WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!booking) throw new NotFoundException('Booking not found.');
    return booking;
  }

  /**
   * Until when a suggestion made now can be answered. Before the seller has confirmed, the client answers
   * early enough to leave the seller half an answer time to confirm after all.
   */
  private answerBy(booking: MoveBooking, moves: MoveRow[], side: Side, settings: BookingSettings): number {
    if (booking.status !== 'requested') return Infinity;
    return confirmBy(booking, [...moves, { asked_by: side }], settings) - (side === 'seller' ? settings.moveAnswerHours * HOUR / 2 : 0);
  }

  private mayMove(booking: MoveBooking, moves: MoveRow[], side: Side, settings: BookingSettings) {
    return live(booking) && time(booking.starts_at) > this.now() && moves.filter((move) => move.asked_by === side).length < settings.movesPerSide;
  }

  private tell(client: Query, booking: MoveBooking, side: Side, moveId: string, step: string, title: string, body: string) {
    return this.times.notify(client, side === 'seller' ? booking.seller_account_id : booking.client_account_id, `booking:${side === 'seller' ? 'move-seller' : 'move'}:${moveId}:${step}`, title, body);
  }
}
