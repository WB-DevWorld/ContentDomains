import { ForbiddenException } from '@nestjs/common';
import type { SqlClient } from '../database.js';

// Deactivated accounts (M-100, owner 13 December 2026): hidden from the public, by their
// owner's choice or by moderation. Helpers that work before migration 0059 too.

let hasColumn: boolean | null = null;

export async function deactivationReady(client: Pick<SqlClient, 'query'>): Promise<boolean> {
  if (hasColumn) return true;
  const found = await client.query<{ ok: boolean }>("SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='accounts' AND column_name='deactivated_at') AS ok");
  hasColumn = found.rows[0]?.ok === true;
  return hasColumn;
}

/** Which of these accounts are deactivated. */
export async function deactivatedAmong(client: Pick<SqlClient, 'query'>, ids: string[]): Promise<Set<string>> {
  if (!ids.length || !await deactivationReady(client)) return new Set();
  const rows = await client.query<{ id: string }>('SELECT id FROM accounts WHERE id = ANY($1::uuid[]) AND deactivated_at IS NOT NULL', [Array.from(new Set(ids))]);
  return new Set(rows.rows.map((row) => row.id));
}

/** 'unavailable': suspended in AccessLobby (M-149). Visitors are not told why. */
export type DeactivationNotice = { by: 'owner' | 'moderation' | 'unavailable'; at: string; message: string };

/** What a visitor sees on a deactivated profile. Nothing else about the account is shown. */
export async function deactivationNotice(client: Pick<SqlClient, 'query'>, accountId: string): Promise<DeactivationNotice | null> {
  if (!await deactivationReady(client)) return null;
  const row = (await client.query<{ deactivated_at: Date | string | null; deactivated_by: string | null }>('SELECT deactivated_at,deactivated_by FROM accounts WHERE id=$1', [accountId])).rows[0];
  if (!row?.deactivated_at) return null;
  if (row.deactivated_by === 'accesslobby') return { by: 'unavailable', at: new Date(row.deactivated_at).toISOString(), message: 'This account is unavailable.' };
  const by = row.deactivated_by === 'moderation' ? 'moderation' : 'owner';
  return {
    by, at: new Date(row.deactivated_at).toISOString(),
    message: by === 'moderation'
      ? 'Matlao deactivated this account for breaking the community rules. It may be restored if a review finds in its favour.'
      : 'This account was deactivated by its owner.',
  };
}

/**
 * An account Matlao's staff deactivated (M-100) can still sign in, ask support for a review and use
 * its balance, but it cannot reach other members: no messages, comments, reviews, likes or follows
 * (M-193). Owners who paused their own account are not held back.
 */
export async function refuseWhileHeld(client: Pick<SqlClient, 'query'>, accountId: string) {
  if (!(await deactivationReady(client))) return;
  const held = await client.query("SELECT 1 FROM accounts WHERE id=$1 AND deactivated_by='moderation'", [accountId]);
  if (held.rows.length) throw new ForbiddenException('Matlao deactivated this account, so it cannot contact other members. Write to support from Help to ask for a review.');
}
