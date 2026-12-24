import { holdSuspended } from './auth/suspension.js';
import { hidePublic } from './content/account-data.js';
import { SHARES, newLinkToken } from './content/privacy.js';
import type { SqlClient } from './database.js';
import type { Removal } from './removals.js';

/**
 * What was hidden after a backup was made stays hidden when it is put back (M-166, migration 0126).
 * These only ever show less, never more: the member or staff can open something again, but a private
 * post seen by a stranger cannot be unseen. So "public" and "back" change nothing here.
 */

type Shared = keyof typeof SHARES;
const PRIVACY: Record<string, { kind: Shared; table: string; live: string }> = {
  post_privacy: { kind: 'post', table: 'posts', live: "status<>'deleted'" },
  collection_privacy: { kind: 'collection', table: 'collections', live: 'deleted_at IS NULL' },
  media_privacy: { kind: 'media', table: 'media_assets', live: "status<>'deleted'" },
};
const SHARE: Record<string, Shared> = { post_share: 'post', collection_share: 'collection', media_share: 'media' };
/** The time of everything 0126 found hidden already. */
const NOTED = '2026-12-24T00:00:00.000000Z';
/** A moderator's own words are not in the files. The member sees this instead. */
export const REASON_LOST = 'Matlao decided this before it was restored from a backup. Contact support for the reason.';

export const HIDDEN_KINDS: ReadonlySet<string> = new Set([...Object.keys(PRIVACY), ...Object.keys(SHARE), 'account_deactivated', 'account_suspended', 'profile', 'profile_text', 'shop_hide']);

/** True when something changed. What does not exist in this copy needs nothing. */
export async function applyHidden(client: SqlClient, item: Removal): Promise<boolean> {
  const { kind, subject: id, other, state } = item;
  const run = async (sql: string, params: unknown[]) => ((await client.query(sql, params)).rowCount ?? 0) > 0;
  if (state === 'back' || state === 'public') return false;
  if (PRIVACY[kind]) return narrow(client, item);
  if (SHARE[kind]) {
    const { table, column } = SHARES[SHARE[kind]];
    const gone = await run(`DELETE FROM ${table} WHERE ${column}=$1 AND account_id=$2`, [id, other]);
    // Posts that follow the collection have a copy of its list, and no note of their own.
    const posts = kind === 'collection_share' && await run("DELETE FROM post_shares s USING posts p WHERE p.id=s.post_id AND p.collection_id=$1 AND p.privacy_from='collection' AND s.account_id=$2", [id, other]);
    return gone || posts;
  }
  if (kind === 'account_deactivated' && (state === 'owner' || state === 'moderation')) {
    const changed = await run(`UPDATE accounts SET deactivated_profile_status=CASE WHEN deactivated_at IS NULL THEN profile_status ELSE deactivated_profile_status END,
      deactivated_at=now(),deactivated_by=$2,deactivation_reason=$3,profile_status='hidden' WHERE id=$1 AND deactivated_by IS DISTINCT FROM $2`, [id, state, state === 'moderation' ? REASON_LOST : null]);
    if (changed) await hidePublic(client, id);
    return changed;
  }
  if (kind === 'account_suspended' && state === 'suspended') {
    // With the time it was noted, so the person's next admission by AccessLobby ends it as usual.
    const people = (await client.query<{ issuer: string; subject: string }>(`SELECT i.issuer,i.subject FROM identities i JOIN accounts a ON a.id=i.account_id
      WHERE i.account_id=$1 AND a.kind='personal' AND a.accesslobby_suspended_at IS NULL`, [id])).rows;
    for (const person of people) await holdSuspended(client, person.issuer, person.subject, new Date(item.at));
    return people.length > 0;
  }
  if (kind === 'profile' && state === 'hidden') {
    return run(`UPDATE accounts SET profile_status='hidden',deactivated_profile_status=CASE WHEN deactivated_at IS NULL THEN deactivated_profile_status ELSE 'hidden' END,profile_version=profile_version+1
      WHERE id=$1 AND coalesce(CASE WHEN deactivated_at IS NULL THEN profile_status ELSE deactivated_profile_status END,'visible')<>'hidden'`, [id]);
  }
  if (kind === 'profile_text' && state === 'deleted') {
    return run("UPDATE accounts SET bio='',portrait_asset_id=NULL,profile_version=profile_version+1 WHERE id=$1 AND (bio<>'' OR portrait_asset_id IS NOT NULL)", [id]);
  }
  if (kind === 'shop_hide' && state === 'hidden') {
    const { what, store, target } = item.detail;
    return run('INSERT INTO shop_hides(id,kind,store,target,reason) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING', [id, what, store, target, 'Hidden before a backup was restored. The first reason is not known.']);
  }
  throw new Error(`Unknown removal: ${kind} ${state}.`);
}

/** Who may see a post, collection or file: at most the people who could at the end. */
async function narrow(client: SqlClient, { kind: noted, subject: id, state, at, detail }: Removal): Promise<boolean> {
  if (!['private', 'person', 'link'].includes(state)) throw new Error(`Unknown removal: ${noted} ${state}.`);
  const { kind, table, live } = PRIVACY[noted];
  const now = (await client.query<{ visibility: string }>(`SELECT ${kind === 'media' ? "CASE WHEN privacy_from='post' THEN 'public' ELSE visibility END" : 'visibility'} AS visibility FROM ${table} WHERE id=$1 AND ${live} FOR UPDATE`, [id])).rows[0]?.visibility;
  if (!now) return false;
  // Taken out of its collection's setting: a collection that is opened again must not open it too.
  const left = kind === 'post' && detail.from === 'own' && ((await client.query("UPDATE posts SET privacy_from='own' WHERE id=$1 AND privacy_from='collection'", [id])).rowCount ?? 0) > 0;
  // Already private. A deactivation that ends must not open it, because the member closed it later.
  if (now === 'private') return (kind === 'post' && ((await client.query('UPDATE posts SET hidden_by_deactivation=false WHERE id=$1 AND hidden_by_deactivation', [id])).rowCount ?? 0) > 0) || left;
  // Only noted because it was so already when 0126 ran. Nobody changed the people or the link.
  if (at === NOTED && now === state) return left;
  // The list of people and the link are not in the files, and the backup's may be the ones that were
  // taken away. So the list starts empty and the link is new; the owner can share it again.
  // A post that still followed its collection at the end goes on doing so.
  const own = kind === 'collection' ? '' : `${kind === 'post' && detail.from === 'collection' ? '' : ",privacy_from='own'"},updated_at=now()`;
  await client.query(`UPDATE ${table} SET visibility=$2,link_token=$3,shared_with_account_id=NULL${own}${kind === 'post' ? ',hidden_by_deactivation=false' : ''} WHERE id=$1`, [id, state, state === 'link' ? newLinkToken() : null]);
  await client.query(`DELETE FROM ${SHARES[kind].table} WHERE ${SHARES[kind].column}=$1`, [id]);
  return true;
}
