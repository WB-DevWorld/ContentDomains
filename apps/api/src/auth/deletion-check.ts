import type { SqlClient } from '../database.js';

// How often a person confirms it is them before a deletion (M-219). The person's choice and the time of
// their last check are kept with the person, so they count on every device. The check itself is a sign-in at
// AccessLobby made for this purpose (intent 'deletion'); a sign-in for anything else never counts.

type Query = Pick<SqlClient, 'query'>;

/** From most to least careful. A step to the right needs a check first; a step to the left does not. */
export const DELETION_CHECKS = ['every_time', 'day', 'week', 'month', 'never'] as const;
export type DeletionCheck = (typeof DELETION_CHECKS)[number];
export const isDeletionCheck = (value: unknown): value is DeletionCheck => (DELETION_CHECKS as readonly unknown[]).includes(value);
export const lessCareful = (from: DeletionCheck, to: DeletionCheck) => DELETION_CHECKS.indexOf(to) > DELETION_CHECKS.indexOf(from);

const HOURS: Partial<Record<DeletionCheck, number>> = { day: 24, week: 7 * 24, month: 30 * 24 };

/** When the last check runs out, or null where it does not carry over to a next deletion. */
export function checkedUntil(choice: DeletionCheck, checkedAt: Date | string | null): Date | null {
  const hours = HOURS[choice];
  return hours === undefined || checkedAt === null ? null : new Date(new Date(checkedAt).getTime() + hours * 3_600_000);
}

export const DELETION_CHECK_REQUIRED = { message: 'Confirm it’s you first. Nothing was changed.', error: 'deletion_check_required' };

/** After a sign that somebody else may have been in the account, every deletion asks again. */
export const resetDeletionCheck = (client: Query, identityId: string) =>
  client.query("UPDATE identities SET deletion_check='every_time',deletion_checked_at=NULL WHERE id=$1 AND (deletion_check<>'every_time' OR deletion_checked_at IS NOT NULL)", [identityId]);

/** Uses up this sign-in's one-time check, if it has one that is recent enough. Of two requests at once, one gets it. */
export async function spendCheck(client: Query, sessionId: string, maxAgeSeconds: number): Promise<Date | null> {
  const spent = await client.query<{ at: Date }>(
    `UPDATE auth_sessions s SET deletion_check_at=NULL FROM (SELECT id,deletion_check_at FROM auth_sessions WHERE id=$1 FOR UPDATE) old
     WHERE s.id=old.id AND old.deletion_check_at>now()-make_interval(secs => $2) RETURNING old.deletion_check_at AS at`, [sessionId, maxAgeSeconds]);
  return spent.rows[0]?.at ?? null;
}

/** A deletion that was refused deleted nothing, so the person need not confirm again to put it right. */
export const giveBackCheck = (client: Query, sessionId: string, at: Date) =>
  client.query('UPDATE auth_sessions SET deletion_check_at=$2 WHERE id=$1 AND deletion_check_at IS NULL AND revoked_at IS NULL', [sessionId, at]);

/** Whether the person's own choice lets this deletion pass without asking now. */
export async function choiceAllows(client: Query, identityId: string): Promise<boolean> {
  const row = (await client.query<{ deletion_check: DeletionCheck; deletion_checked_at: Date | null }>(
    'SELECT deletion_check,deletion_checked_at FROM identities WHERE id=$1', [identityId])).rows[0];
  if (!row) return false;
  if (row.deletion_check === 'never') return true;
  const until = checkedUntil(row.deletion_check, row.deletion_checked_at);
  return until !== null && until.getTime() > Date.now();
}
