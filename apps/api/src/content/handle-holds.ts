import type { SqlClient } from '../database.js';
import { ContentValidationError } from './content.policy.js';

/**
 * A freed @handle stays unavailable for 30 days (M-108), so nobody can take a known handle the
 * moment its owner changes it or their account is deleted. In that time only the account, or
 * the person, that held it may take it back. A handle staff cleared is held for nobody.
 */
export const HANDLE_HOLD_DAYS = 30;

export type HandleHolder = { accountId: string | null; identityId: string | null };

export async function holdHandle(client: SqlClient, handle: string, holder: HandleHolder, reason: 'changed' | 'deleted' | 'cleared_by_staff') {
  await client.query(
    `INSERT INTO handle_holds(handle,account_id,identity_id,reason,released_at,held_until)
     VALUES(lower($1),$2,$3,$4,now(),now()+make_interval(days => $5))
     ON CONFLICT (handle) DO UPDATE SET account_id=excluded.account_id,identity_id=excluded.identity_id,reason=excluded.reason,
       released_at=excluded.released_at,held_until=excluded.held_until`,
    [handle, holder.accountId, holder.identityId, reason, HANDLE_HOLD_DAYS]);
}

/** Refuses a handle held for someone else; a claimant taking their own handle back ends the hold. */
export async function claimHandle(client: SqlClient, handle: string, claimant: HandleHolder) {
  const hold = (await client.query<{ account_id: string | null; identity_id: string | null; held_until: Date | string }>(
    'SELECT account_id,identity_id,held_until FROM handle_holds WHERE handle=lower($1) AND held_until>now() FOR UPDATE', [handle])).rows[0];
  if (!hold) return;
  const own = (hold.account_id !== null && hold.account_id === claimant.accountId) || (hold.identity_id !== null && hold.identity_id === claimant.identityId);
  if (!own) {
    const until = new Date(hold.held_until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    throw new ContentValidationError(`That handle was freed recently and stays unavailable until ${until}. Choose another.`);
  }
  await client.query('DELETE FROM handle_holds WHERE handle=lower($1)', [handle]);
}
