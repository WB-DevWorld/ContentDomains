import { randomUUID } from 'node:crypto';
import type { SqlClient } from '../database.js';
import { allowance, loadSettings } from '../billing/plan-settings.js';

// Team seats of an organisation (M-146). Everyone who has opened the organisation in Matlao
// holds one. The plan gives a number of seats; extra ones can be bought (M-156).

type Query = Pick<SqlClient, 'query'>;
export type SeatHolder = { id: string; display_name: string; role: string };

/** Joining, freeing and buying seats of one organisation happen one at a time. Call inside a transaction. */
export async function lockTeam(client: Query, organizationId: string) {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['organization\n' + organizationId]);
}

/** Extra seats that are paid for at this moment. */
export async function extraSeatsNow(client: Query, accountId: string, now = Date.now()): Promise<number> {
  const found = await client.query<{ seats: number }>(
    'SELECT coalesce(sum(seats),0)::int AS seats FROM extra_team_seats WHERE account_id=$1 AND starts_at<=$2 AND ends_at>$2', [accountId, new Date(now).toISOString()]);
  return found.rows[0]?.seats ?? 0;
}

export async function teamSeats(client: Query, accountId: string, now = Date.now()) {
  const { plans } = await loadSettings(client);
  const account = await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1', [accountId]);
  const people = await client.query<SeatHolder>(
    `SELECT i.id,home.display_name,m.role FROM account_memberships m JOIN identities i ON i.id=m.identity_id JOIN accounts home ON home.id=i.account_id
     WHERE m.account_id=$1 ORDER BY (m.role='owner') DESC,(m.role='editor') DESC,home.display_name,i.id`, [accountId]);
  const planSeats = allowance(plans, account.rows[0]?.plan ?? 'Free', 'organizationSeats');
  return { limit: planSeats + await extraSeatsNow(client, accountId, now), used: people.rows.length, people: people.rows };
}

/** Takes one person's seat back. Their sessions leave the organisation at their next request. */
export async function freeSeat(client: Query, accountId: string, person: string, actor: string | null, reason?: string): Promise<boolean> {
  const held = (await client.query<{ role: string }>('DELETE FROM account_memberships WHERE identity_id=$1 AND account_id=$2 RETURNING role', [person, accountId])).rows[0];
  if (!held) return false;
  await client.query('DELETE FROM push_subscriptions WHERE identity_id=$1 AND account_id=$2', [person, accountId]);
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), actor, accountId, 'organization.seat_freed', person, JSON.stringify({ role: held.role, ...(reason ? { reason } : {}) })]);
  return true;
}
