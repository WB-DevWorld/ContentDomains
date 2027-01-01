import { BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { DatabaseService, SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { enforceWriteLimit } from '../content/write-limits.js';
import { extraSeatsNow, freeSeat, lockTeam, teamSeats } from '../auth/team-seats.js';
import { formatMinor, loadWalletSettings, walletBalance, walletDebit } from '../wallet/wallet-ledger.js';
import { loadBusinessSettings } from './business-settings.js';
import { notSold, requireSold, type Buyer } from './sales-countries.js';
import { DAY, addMonths } from './terms.js';
import { logEvent } from '../observability.js';

// Extra team seats (M-156, price from M-131). An owner acting for an organisation buys seats on
// top of its plan's, for 1, 3 or 12 months, from the organisation's Matlao wallet. Prepaid:
// nothing renews by itself. Off until an admin puts them on sale ('business' settings).
// When paid seats end, nobody leaves for GRACE_DAYS after the owners are told, to the end of that
// day; then the last people to join leave until the team fits again. Owners always keep their seat.

export const SEAT_TERMS = [1, 3, 12] as const;
/** The most extra seats one organisation can have at a time. */
export const MAX_EXTRA_SEATS = 100;
export const GRACE_DAYS = 3;
const REMINDER_DAYS = [1, 7];
/** Seats already paid this far ahead cannot be kept for longer yet. */
const MAX_AHEAD_DAYS = 400;

type Query = Pick<SqlClient, 'query'>;
type SeatRow = { id: string; account_id: string; seats: number; months: number; total_minor: string | number; currency: string; simulated: boolean; starts_at: Date | string; ends_at: Date | string; ended_noticed_at: Date | string | null; settled_at: Date | string | null; renewed: boolean };
const ms = (value: Date | string) => new Date(value).getTime();
const iso = (value: number) => new Date(value).toISOString();
const day = (value: number) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Accra' });
const many = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** The price and why seats cannot be bought now, or null. The wallet's own switches apply too (M-100), and seats are sold where plans are (M-235). */
export async function sale(client: Query, buyer: Buyer | null = null): Promise<{ closed: string | null; seatMinor: number; currency: string }> {
  const { settings } = await loadBusinessSettings(client);
  const wallet = (await loadWalletSettings(client)).settings;
  const closed = !settings.extraSeatsOnSale || settings.extraSeatMinor <= 0 ? 'Extra team seats are not on sale now.'
    : !(wallet.enabled && wallet.payPlans) || wallet.currency !== settings.currency ? 'Extra team seats can’t be bought right now, because paying from the wallet is paused.'
    : buyer ? (await notSold(client, buyer, 'plans'))?.reason ?? null : null;
  return { closed, seatMinor: settings.extraSeatMinor, currency: settings.currency };
}

/** Seats that are paid for and not yet renewed, soonest to end first. */
async function paidLots(client: Query, accountId: string, now: number) {
  return (await client.query<SeatRow>(
    `SELECT s.* FROM extra_team_seats s WHERE s.account_id=$1 AND s.ends_at>$2 AND NOT EXISTS (SELECT 1 FROM extra_team_seats n WHERE n.renews_id=s.id)
     ORDER BY s.ends_at,s.created_at`, [accountId, iso(now)])).rows;
}

/** Every purchase of one organisation, and whether it was kept for longer. */
async function everyLot(client: Query, accountId: string) {
  return (await client.query<SeatRow>(
    `SELECT s.*,EXISTS (SELECT 1 FROM extra_team_seats n WHERE n.renews_id=s.id) AS renewed FROM extra_team_seats s WHERE s.account_id=$1 ORDER BY s.ends_at,s.created_at`, [accountId])).rows;
}

/** The last moment of the day, in Accra (UTC), that ends the days of grace after a notice. */
const graceEnd = (told: number) => (Math.floor((told + GRACE_DAYS * DAY) / DAY) + 1) * DAY - 1;

/** Paid seats that ended by this moment and whose days of grace were not over yet. */
function running(lot: SeatRow, at: number) {
  if (lot.renewed || ms(lot.ends_at) > at || (lot.settled_at && ms(lot.settled_at) <= at)) return false;
  return !lot.ended_noticed_at || ms(lot.ended_noticed_at) > at || at <= graceEnd(ms(lot.ended_noticed_at));
}

const paidAt = (lots: SeatRow[], at: number) => lots.reduce((sum, lot) => sum + (ms(lot.starts_at) <= at && ms(lot.ends_at) > at ? Number(lot.seats) : 0), 0);
const startsBetween = (lots: SeatRow[], after: number, to: number) => lots.map((lot) => ms(lot.starts_at)).filter((at) => at > after && at <= to);

/**
 * Extra seats the team may still use at a moment: the most it had paid for since the first of the
 * seats now in their days of grace ended. The highest number and not a sum, so a purchase that
 * takes the place of ended seats is never counted on top of them, and a purchase that ends later
 * gives no more time to the seats that ended before it.
 */
function heldAt(lots: SeatRow[], at: number) {
  const first = Math.min(...lots.filter((lot) => running(lot, at)).map((lot) => ms(lot.ends_at)));
  if (!Number.isFinite(first)) return paidAt(lots, at);
  return Math.max(paidAt(lots, first - 1), ...[at, ...startsBetween(lots, first - 1, at)].map((moment) => paidAt(lots, moment)));
}

/** What an owner sees under Team seats. Null while there is nothing on sale and nothing paid for. */
export async function extraSeatsView(client: Query, buyer: Buyer & { accountId: string }, now = Date.now()) {
  const { accountId } = buyer;
  const [offer, lots] = [await sale(client, buyer), await paidLots(client, accountId, now)];
  const ended = (await everyLot(client, accountId)).filter((lot) => running(lot, now));
  // Until the worker has told the owners, the days of grace have not started.
  const until = Math.min(...ended.map((lot) => graceEnd(lot.ended_noticed_at ? ms(lot.ended_noticed_at) : now)));
  if (offer.closed && !lots.length && !ended.length) return null;
  return {
    // Seats ended and the team may be too big: until when nobody has to leave.
    graceUntil: ended.length ? iso(until) : null,
    onSale: offer.closed === null, reason: offer.closed, seatMinor: offer.seatMinor, currency: offer.currency, terms: SEAT_TERMS, maximum: MAX_EXTRA_SEATS,
    balanceMinor: (await walletBalance(client, accountId)).balanceMinor,
    lots: lots.map((lot) => ({ id: lot.id, seats: Number(lot.seats), until: iso(ms(lot.ends_at)) })),
  };
}

function order(value: unknown) {
  const body = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, unknown>;
  const uuid = (item: unknown): item is string => typeof item === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(item);
  if (!uuid(body.id)) throw new BadRequestException('Refresh this page, then try again.');
  const renews = body.renews === undefined || body.renews === null ? null : body.renews;
  if (renews !== null && !uuid(renews)) throw new BadRequestException('Choose the seats to keep.');
  const seats = body.seats;
  if (renews === null && (typeof seats !== 'number' || !Number.isSafeInteger(seats) || seats < 1 || seats > MAX_EXTRA_SEATS)) throw new BadRequestException(`Choose 1 to ${MAX_EXTRA_SEATS} seats.`);
  if (!(SEAT_TERMS as readonly unknown[]).includes(body.months)) throw new BadRequestException('Choose 1, 3 or 12 months.');
  if (typeof body.totalMinor !== 'number' || !Number.isSafeInteger(body.totalMinor)) throw new BadRequestException('Send the total you agreed to pay.');
  return { id: body.id.toLowerCase(), renews: renews?.toLowerCase() ?? null, seats: renews === null ? seats as number : 0, months: body.months as number, totalMinor: body.totalMinor };
}

/**
 * Buys extra seats, or keeps paid ones for longer ({renews}). The page sends its own id, so a
 * second tap or a lost answer never pays twice, and the total it showed, so a price that has
 * just changed is never charged unseen.
 */
export async function buyExtraSeats(db: DatabaseService, account: ActingAccount, value: unknown, now = Date.now()) {
  const ask = order(value);
  return db.transaction(async (client) => {
    const acc = (await client.query<{ kind: string; organization: string | null }>('SELECT kind,accesslobby_organization_id AS organization FROM accounts WHERE id=$1', [account.accountId])).rows[0];
    if (acc?.kind !== 'organization' || !acc.organization) throw new BadRequestException('Switch to the organisation first.');
    await lockTeam(client, acc.organization);
    await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
    const owner = await client.query("SELECT 1 FROM account_memberships WHERE identity_id=$1 AND account_id=$2 AND role='owner'", [account.identityId, account.accountId]);
    if (!owner.rows[0]) throw new ForbiddenException('Only an owner of the organisation can buy team seats.');
    const done = (await client.query<SeatRow>('SELECT * FROM extra_team_seats WHERE id=$1', [ask.id])).rows[0];
    if (done) {
      if (done.account_id !== account.accountId) throw new BadRequestException('Refresh this page, then try again.');
      return bought(done);
    }
    await requireSold(client, account, 'plans');
    const offer = await sale(client);
    if (offer.closed) throw new ServiceUnavailableException(offer.closed);
    const leaving = await client.query('SELECT 1 FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL', [account.accountId]);
    if (leaving.rows[0]) throw new ConflictException('This account is being deleted. Cancel the deletion request before buying seats.');
    let seats = ask.seats;
    let start = now;
    if (ask.renews) {
      const lot = (await paidLots(client, account.accountId, now)).find((item) => item.id === ask.renews);
      if (!lot) throw new ConflictException('These seats have ended or were already kept for longer. Refresh this page to see your seats.');
      seats = Number(lot.seats);
      start = ms(lot.ends_at);
      if (start - now > MAX_AHEAD_DAYS * DAY) throw new ConflictException('These seats are already paid more than a year ahead.');
    } else {
      const held = await extraSeatsNow(client, account.accountId, now);
      if (held + seats > MAX_EXTRA_SEATS) throw new ConflictException(`An organisation can have up to ${MAX_EXTRA_SEATS} extra seats. You have ${held}.`);
    }
    const total = offer.seatMinor * seats * ask.months;
    if (total !== ask.totalMinor) throw new ConflictException(`The price has changed. It is now ${offer.currency} ${formatMinor(total)}. Refresh this page to see it before you pay.`);
    await enforceWriteLimit(client, account, 'checkout');
    const paid = await walletDebit(client, { accountId: account.accountId, kind: 'extra_seats', amountMinor: total, currency: offer.currency, referenceType: 'extra_team_seats', referenceId: ask.id,
      createdBy: account.identityId, note: `${many(seats, 'extra team seat')}, ${many(ask.months, 'month')}` });
    const row = (await client.query<SeatRow>(
      `INSERT INTO extra_team_seats(id,account_id,bought_by,seats,months,seat_minor,total_minor,currency,simulated,starts_at,ends_at,renews_id)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [ask.id, account.accountId, account.identityId, seats, ask.months, offer.seatMinor, total, offer.currency, paid.simulated, iso(start), iso(addMonths(start, ask.months)), ask.renews])).rows[0];
    await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
      [randomUUID(), account.identityId, account.accountId, 'billing.extra_seats_bought', ask.id, JSON.stringify({ seats, months: ask.months, totalMinor: total, currency: offer.currency, renews: ask.renews, simulated: paid.simulated })]);
    return bought(row);
  });
}

function bought(row: SeatRow) {
  return { id: row.id, seats: Number(row.seats), totalMinor: Number(row.total_minor), currency: row.currency, until: iso(ms(row.ends_at)), simulated: row.simulated,
    message: `Paid from your wallet. ${many(Number(row.seats), 'extra seat')} until ${day(ms(row.ends_at))}.` };
}

/** Paid seats that ended without being renewed and have not been dealt with. */
const ENDED = `s.settled_at IS NULL AND s.ends_at<=$1 AND NOT EXISTS (SELECT 1 FROM extra_team_seats n WHERE n.renews_id=s.id)`;
const NOT_DELETED = 'NOT EXISTS (SELECT 1 FROM account_deletions d WHERE d.account_id=s.account_id AND d.completed_at IS NOT NULL)';

/** Worker: says when paid seats are about to end or have ended, and takes them back after the days of grace. */
export async function extraSeatsTick(db: DatabaseService, clock: () => number = Date.now) {
  const now = clock();
  const result = { reminders: 0, ended: 0, freed: 0 };
  const onSale = (await sale(db)).closed === null;
  const ending = await db.query<SeatRow>(
    `SELECT s.* FROM extra_team_seats s WHERE s.ends_at>$1 AND s.ends_at<=$2 AND NOT EXISTS (SELECT 1 FROM extra_team_seats n WHERE n.renews_id=s.id) AND ${NOT_DELETED} ORDER BY s.ends_at LIMIT 200`,
    [iso(now), iso(now + Math.max(...REMINDER_DAYS) * DAY)]);
  for (const row of ending.rows) {
    const end = ms(row.ends_at);
    const one = Number(row.seats) === 1;
    const days = REMINDER_DAYS.find((window) => end - now <= window * DAY)!;
    if (await notify(db, row.account_id, `seats:remind:${row.id}:${days}`, `Extra team seats end ${days === 1 ? 'within a day' : `within ${days} days`}`,
      `${many(Number(row.seats), 'extra team seat')} ${one ? 'is' : 'are'} paid until ${day(end)}. ${onSale ? `Nothing renews by itself: an owner can keep ${one ? 'it' : 'them'} for longer in Account.` : `Extra seats are not on sale now, so ${one ? 'it' : 'they'} can’t be kept for longer.`}`)) result.reminders++;
  }
  const teams = await db.query<{ account_id: string }>(`SELECT DISTINCT s.account_id FROM extra_team_seats s WHERE ${ENDED} AND ${NOT_DELETED} LIMIT 200`, [iso(now)]);
  for (const team of teams.rows) {
    // One team's problem never holds up the others; the next run tries it again.
    try {
      const did = await db.transaction((client) => settleEnded(client, team.account_id, onSale, clock));
      result.ended += did.ended;
      result.freed += did.freed;
    } catch (error) { logEvent({ level: 'error', event: 'extra_team_seats_team_failed', account: team.account_id, reason: (error as Error).message }); }
  }
  return result;
}

/**
 * One organisation's ended seats. How many people may have to leave is how far its extra seats
 * have fallen from their highest since this was last settled, and never more than the team is
 * over its seats now. So seats bought in place of others count once, and people who are over for
 * another reason, such as a smaller plan, stay (M-146).
 */
async function settleEnded(client: Query, accountId: string, onSale: boolean, clock: () => number) {
  const account = (await client.query<{ organization: string | null; name: string }>('SELECT accesslobby_organization_id AS organization,display_name AS name FROM accounts WHERE id=$1', [accountId])).rows[0];
  if (account?.organization) await lockTeam(client, account.organization);
  // Read once the team is locked, so seats bought while this waited count.
  const now = clock();
  const all = await everyLot(client, accountId);
  const lots = all.filter((lot) => !lot.settled_at && !lot.renewed && ms(lot.ends_at) <= now);
  if (!lots.length) return { ended: 0, freed: 0 };
  const settled = Math.max(...all.filter((lot) => lot.settled_at).map((lot) => ms(lot.settled_at!)));
  const highest = Math.max(Number.isFinite(settled) ? heldAt(all, settled) : 0, ...startsBetween(all, settled, now).map((at) => paidAt(all, at)));
  const team = await teamSeats(client, accountId, now);
  const paid = paidAt(all, now);
  /** People who must leave once the team has only this many extra seats. */
  const tooMany = (extra: number) => Math.max(0, Math.min(highest - extra, team.used - (team.limit - paid) - extra));
  const people = (count: number) => (count === 1 ? '1 person' : `${count} people`);
  const settle = (done: SeatRow[]) => client.query('UPDATE extra_team_seats SET settled_at=$2 WHERE id=ANY($1::uuid[])', [done.map((lot) => lot.id), iso(now)]);
  const over = tooMany(paid);
  if (!over) {
    await settle(lots);
    return { ended: 0, freed: 0 };
  }
  const untold = lots.filter((lot) => !lot.ended_noticed_at);
  if (untold.length) {
    // The days of grace run from the notice, so a worker that was down never cuts them short.
    const earlier = Math.min(...lots.filter((lot) => lot.ended_noticed_at && running(lot, now)).map((lot) => graceEnd(ms(lot.ended_noticed_at!))));
    await client.query('UPDATE extra_team_seats SET ended_noticed_at=$2 WHERE id=ANY($1::uuid[])', [untold.map((lot) => lot.id), iso(now)]);
    for (const lot of untold) lot.ended_noticed_at = iso(now);
    const seats = untold.reduce((sum, lot) => sum + Number(lot.seats), 0);
    await notify(client, accountId, `seats:ended:${untold[0].id}`, 'Extra team seats have ended',
      `${many(seats, 'extra team seat')} ended, and your team is ${people(over)} over its seats. ${onSale ? 'Buy seats or free some' : 'Free some seats or choose a bigger plan'} in Account by the end of ${day(graceEnd(now))}. After that the last to join will lose their seat. Owners keep theirs.${Number.isFinite(earlier) ? ` Seats that ended earlier still have only until ${day(earlier)}.` : ''}`);
  }
  const due = lots.filter((lot) => !running(lot, now));
  if (!due.length) return { ended: untold.length ? 1 : 0, freed: 0 };
  const leave = tooMany(heldAt(all, now));
  let freed = 0;
  if (leave > 0) {
    const last = (await client.query<{ identity_id: string; home: string }>(
      `SELECT m.identity_id,i.account_id AS home FROM account_memberships m JOIN identities i ON i.id=m.identity_id
       WHERE m.account_id=$1 AND m.role<>'owner' ORDER BY m.joined_at DESC,m.identity_id LIMIT $2`, [accountId, leave])).rows;
    for (const person of last) {
      if (!await freeSeat(client, accountId, person.identity_id, null, 'extra_seats_ended')) continue;
      freed++;
      await notify(client, person.home, `seats:left:${due[0].id}:${person.identity_id}`, 'Your team seat has ended',
        `You can no longer act for ${account!.name} in Matlao, because its extra team seats ended. Your own account is unchanged. An owner of the organisation can make room for you again.`);
    }
    if (freed) await notify(client, accountId, `seats:freed:${due[0].id}`, 'Team seats were freed',
      `${people(freed)} who joined last no longer ${freed === 1 ? 'has' : 'have'} a seat, because extra seats ended. They can join again when there is room.`);
  }
  await settle(due);
  return { ended: untold.length ? 1 : 0, freed };
}

async function notify(client: Query, accountId: string, key: string, title: string, body: string) {
  return (await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'billing',$4,$5) ON CONFLICT (event_key) DO NOTHING RETURNING id",
    [randomUUID(), accountId, key, title, body])).rows.length > 0;
}
