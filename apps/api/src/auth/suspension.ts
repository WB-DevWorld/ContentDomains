import { randomUUID } from 'node:crypto';
import type { SqlClient } from '../database.js';
import { resetDeletionCheck } from './deletion-check.js';
import { hidePosts, restoreAccount } from '../content/account-data.js';

// A person suspended in AccessLobby (M-149). AccessLobby decides who may use Matlao; Matlao ends
// their sign-ins and hides their public side until AccessLobby admits them again. The hold is
// AccessLobby's signal, never a Matlao decision, so it is stored apart from deactivations.

const record = (client: Pick<SqlClient, 'query'>, accountId: string, action: string, metadata: Record<string, unknown>) =>
  client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,NULL,$2,$3,$4,$5::jsonb)',
    [randomUUID(), accountId, action, accountId, JSON.stringify(metadata)]);

/** Two sign-ins of one person take turns, so a suspension and an older admission cannot cross. */
export const lockPerson = (client: Pick<SqlClient, 'query'>, issuer: string, subject: string) =>
  client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [issuer + '\n' + subject]);

/** Ends every sign-in of the person, and hides their own account. Organisations stay as they are. */
export async function holdSuspended(client: Pick<SqlClient, 'query'>, issuer: string, subject: string, at: Date): Promise<void> {
  await lockPerson(client, issuer, subject);
  const person = (await client.query<{ id: string; account_id: string }>('SELECT id,account_id FROM identities WHERE issuer=$1 AND subject=$2 FOR UPDATE', [issuer, subject])).rows[0];
  if (!person) return;
  await client.query('UPDATE auth_sessions SET revoked_at=now(),refresh_token_ciphertext=NULL,renewal_attempt_id=NULL WHERE identity_id=$1 AND revoked_at IS NULL', [person.id]);
  await resetDeletionCheck(client, person.id);
  await client.query('DELETE FROM push_subscriptions WHERE identity_id=$1 OR account_id=$2', [person.id, person.account_id]);
  // A deactivation that is already there stays as it is, with its own reason and earlier profile state.
  const held = await client.query(
    `UPDATE accounts SET accesslobby_suspended_at=$2,profile_status='hidden',
       deactivated_profile_status=CASE WHEN deactivated_at IS NULL THEN profile_status ELSE deactivated_profile_status END,
       deactivated_by=CASE WHEN deactivated_at IS NULL THEN 'accesslobby' ELSE deactivated_by END,
       deactivated_at=coalesce(deactivated_at,$2)
     WHERE id=$1 AND kind='personal' AND (accesslobby_suspended_at IS NULL OR deactivated_at IS NULL) RETURNING id`, [person.account_id, at]);
  if (!held.rows.length) {
    // Suspended again before anyone signed in: only the time moves on.
    await client.query('UPDATE accounts SET accesslobby_suspended_at=GREATEST(accesslobby_suspended_at,$2) WHERE id=$1 AND accesslobby_suspended_at IS NOT NULL', [person.account_id, at]);
    return;
  }
  await record(client, person.account_id, 'account.accesslobby_suspended', { postsHidden: await hidePosts(client, person.account_id) });
}

/**
 * AccessLobby admitted the person again: only this hold ends. False when the suspension was seen
 * after this sign-in began, so the admission is the older answer and must not count.
 */
export async function liftSuspension(client: Pick<SqlClient, 'query'>, accountId: string, signInStarted: Date): Promise<boolean> {
  const held = (await client.query<{ at: Date | string; deactivated_by: string | null }>(
    'SELECT accesslobby_suspended_at AS at,deactivated_by FROM accounts WHERE id=$1 AND accesslobby_suspended_at IS NOT NULL FOR UPDATE', [accountId])).rows[0];
  if (!held) return true;
  if (new Date(held.at).getTime() >= signInStarted.getTime()) return false;
  await client.query('UPDATE accounts SET accesslobby_suspended_at=NULL WHERE id=$1', [accountId]);
  const shown = held.deactivated_by === 'accesslobby' ? await restoreAccount(client, accountId) : 0;
  await record(client, accountId, 'account.accesslobby_reinstated', { postsShown: shown });
  return true;
}
