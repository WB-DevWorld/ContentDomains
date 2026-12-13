import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import type { ActingAccount } from './content.service.js';
import { objectInput } from './content.policy.js';

/** Owner decision 12 December 2026 23:32: 30 days to change your mind (M-063). */
export const DELETION_GRACE_DAYS = 30;
export const DELETED_NAME = 'Deleted account';

const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null);

export type DeletionView = { requestedAt: string; dueAt: string } | null;

/**
 * Members' own data (M-063): download everything they put into Matlao, and close the
 * account with 30 days to change their mind. Nothing about other people is exported
 * beyond the names of accounts the member chose to follow or block.
 */
@Injectable()
export class AccountDataService {
  constructor(private readonly db: DatabaseService) {}

  async exportData(account: ActingAccount) {
    const id = account.accountId;
    const q = async <T extends object>(sql: string) => (await this.db.query<T>(sql, [id])).rows;
    const [profile] = await q<Record<string, unknown>>(
      `SELECT id,kind,display_name AS "displayName",handle,bio,plan,created_at AS "createdAt" FROM accounts WHERE id=$1`);
    const collections = await q(`SELECT id,name,visibility,created_at AS "createdAt" FROM collections WHERE account_id=$1 AND deleted_at IS NULL ORDER BY created_at`);
    const posts = await q(`SELECT p.id,p.status,p.caption,p.private_context AS "privateContext",p.narration_visibility AS "narrationVisibility",
        p.narration_transcript AS "narrationTranscript",p.article,p.hashtags,p.visibility,c.name AS collection,pl.name AS place,
        p.created_at AS "createdAt",p.published_at AS "publishedAt"
      FROM posts p LEFT JOIN collections c ON c.id=p.collection_id LEFT JOIN places pl ON pl.id=p.place_id
      WHERE p.account_id=$1 AND p.status<>'deleted' ORDER BY p.created_at`);
    const media = await q(`SELECT id,kind,status,file_name AS "fileName",content_type AS "contentType",byte_length AS "byteLength",
        duration_seconds AS "durationSeconds",visibility,created_at AS "createdAt"
      FROM media_assets WHERE account_id=$1 AND status<>'deleted' ORDER BY created_at`);
    const comments = await q(`SELECT id,post_id AS "postId",body,status,created_at AS "createdAt" FROM post_comments
      WHERE account_id=$1 AND status<>'deleted' ORDER BY created_at`);
    const likes = await q(`SELECT post_id AS "postId",created_at AS "createdAt" FROM post_likes WHERE account_id=$1 ORDER BY created_at`);
    const saved = await q(`SELECT post_id AS "postId",created_at AS "createdAt" FROM post_saves WHERE account_id=$1 ORDER BY created_at`);
    const following = await q(`SELECT a.id,a.display_name AS "displayName",f.created_at AS "since" FROM account_follows f JOIN accounts a ON a.id=f.followee_account_id
      WHERE f.follower_account_id=$1 ORDER BY f.created_at`);
    const [followers] = await q<{ count: string }>(`SELECT count(*)::text AS count FROM account_follows WHERE followee_account_id=$1`);
    const blocked = await q(`SELECT a.id,a.display_name AS "displayName",b.created_at AS "since" FROM account_blocks b JOIN accounts a ON a.id=b.blocked_account_id
      WHERE b.blocker_account_id=$1 ORDER BY b.created_at`);
    const offerings = await q(`SELECT id,kind,name,description,status,created_at AS "createdAt" FROM content_offerings WHERE account_id=$1 ORDER BY created_at`);
    const messages = await q(`SELECT m.enquiry_id AS "enquiryId",m.body,m.created_at AS "createdAt" FROM enquiry_messages m WHERE m.account_id=$1 ORDER BY m.created_at`);
    const reports = await q(`SELECT 'post' AS kind,post_id AS "targetId",reason,details,status,created_at AS "createdAt" FROM content_reports WHERE account_id=$1
      UNION ALL SELECT target_kind,target_id,reason,details,status,created_at FROM member_reports WHERE account_id=$1
      UNION ALL SELECT 'message',message_id,reason,details,status,created_at FROM message_reports WHERE account_id=$1 ORDER BY 6`);
    const notifications = await q(`SELECT kind,title,body,created_at AS "createdAt" FROM notifications WHERE account_id=$1 ORDER BY created_at DESC LIMIT 1000`);
    return {
      format: 'matlao-export-1',
      exportedAt: new Date().toISOString(),
      note: 'Everything you added to Matlao. Photos, videos and recordings are listed here; open them in your library to save copies. Membership payments are on the receipts WooCommerce sent you.',
      account: profile ?? null,
      deletion: await this.deletion(account),
      collections, posts, media, comments, likes, saved, following,
      followerCount: Number(followers?.count ?? 0),
      blocked, offerings, enquiryMessages: messages, reports, notifications,
    };
  }

  async deletion(account: ActingAccount): Promise<DeletionView> {
    const row = (await this.db.query<{ requested_at: Date | string; due_at: Date | string }>(
      'SELECT requested_at,due_at FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL', [account.accountId])).rows[0];
    return row ? { requestedAt: iso(row.requested_at)!, dueAt: iso(row.due_at)! } : null;
  }

  /** Starts the 30 days. Personal accounts only; the member typed DELETE and recently entered their password. */
  async requestDeletion(account: ActingAccount, value: unknown) {
    const body = objectInput(value);
    if (body.confirm !== 'DELETE') throw new ForbiddenException('Type DELETE to confirm.');
    return this.db.transaction(async (client) => {
      const found = (await client.query<{ kind: string; managed: boolean }>('SELECT kind,managed FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId])).rows[0];
      if (!found) throw new ForbiddenException('Account not found.');
      if (found.managed) throw new ForbiddenException('Curated accounts are closed by Matlao staff.');
      if (found.kind.toLowerCase() !== 'personal') throw new ForbiddenException('Organisation accounts are closed by their owner with Matlao staff. Switch to your personal account to delete it.');
      const existing = (await client.query<{ requested_at: Date; due_at: Date }>(
        'SELECT requested_at,due_at FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL', [account.accountId])).rows[0];
      if (existing) return { deletion: { requestedAt: iso(existing.requested_at)!, dueAt: iso(existing.due_at)! } };
      const saved = (await client.query<{ requested_at: Date; due_at: Date }>(
        `INSERT INTO account_deletions(id,account_id,requested_by,requested_at,due_at) VALUES($1,$2,$3,now(),now()+make_interval(days => $4))
         RETURNING requested_at,due_at`, [randomUUID(), account.accountId, account.identityId, DELETION_GRACE_DAYS])).rows[0]!;
      await this.audit(client, account, 'account.deletion_requested', { dueAt: iso(saved.due_at) });
      await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'account',$4,$5,NULL) ON CONFLICT(event_key) DO NOTHING`,
        [randomUUID(), account.accountId, `account-deletion:${account.accountId}:${new Date(saved.requested_at).getTime()}`, 'Your account will be deleted',
          `Your Matlao posts, media and profile will be removed on ${new Date(saved.due_at).toUTCString().slice(0, 16)}. You can cancel from Account and settings until then. Your AccessLobby account and other apps are not affected.`]);
      return { deletion: { requestedAt: iso(saved.requested_at)!, dueAt: iso(saved.due_at)! } };
    });
  }

  async cancelDeletion(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      const cancelled = await client.query('UPDATE account_deletions SET cancelled_at=now() WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL RETURNING id', [account.accountId]);
      if (!cancelled.rows.length) throw new ConflictException('There is no deletion to cancel.');
      await this.audit(client, account, 'account.deletion_cancelled', {});
      return { deletion: null };
    });
  }

  private async audit(client: SqlClient, account: ActingAccount, action: string, metadata: Record<string, unknown>) {
    await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
      [randomUUID(), account.identityId, account.accountId, action, account.accountId, JSON.stringify(metadata)]);
  }
}

export type StoredKey = { Key: string; VersionId?: string };

/**
 * The worker removes accounts whose 30 days have passed (M-063). Content is removed the
 * way the owner would remove it (posts, comments and library files become 'deleted' and
 * stored files are erased); social links go; the profile becomes "Deleted account".
 * Records other people and staff rely on stay: enquiry messages, reports, moderation,
 * billing and audit history. Returns the storage keys to erase after commit.
 */
export async function purgeDueAccounts(db: { transaction<T>(fn: (client: SqlClient) => Promise<T>): Promise<T>; query: SqlClient['query'] }, limit = 5) {
  const due = (await db.query<{ account_id: string }>(
    'SELECT account_id FROM account_deletions WHERE cancelled_at IS NULL AND completed_at IS NULL AND due_at<=now() ORDER BY due_at LIMIT $1', [limit])).rows;
  const done: { accountId: string; keys: StoredKey[] }[] = [];
  for (const { account_id: id } of due) {
    const keys = await db.transaction(async (client) => {
      const still = await client.query('SELECT 1 FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL AND due_at<=now() FOR UPDATE', [id]);
      if (!still.rows.length) return null;
      await client.query(`UPDATE posts SET status='deleted',deleted_at=now(),version=version+1,narration_transcript=NULL,private_context='',article=NULL,caption='',
        processing_message=NULL,link_token=NULL,updated_at=now() WHERE account_id=$1 AND status<>'deleted'`, [id]);
      await client.query("UPDATE post_comments SET status='deleted',body='[deleted]',version=version+1 WHERE account_id=$1 AND status<>'deleted'", [id]);
      await client.query("UPDATE member_reports SET status='resolved',resolved_by='author_deleted',resolved_at=now() WHERE target_kind='comment' AND status='pending' AND target_id IN (SELECT id FROM post_comments WHERE account_id=$1)", [id]);
      await client.query("UPDATE content_offerings SET status='archived',archived_at=coalesce(archived_at,now()),version=version+1,updated_at=now() WHERE account_id=$1 AND status='active'", [id]);
      await client.query("UPDATE post_attachments SET status='inactive',updated_at=now() WHERE provider_account_id=$1", [id]);
      await client.query('UPDATE collections SET deleted_at=coalesce(deleted_at,now()),link_token=NULL WHERE account_id=$1', [id]);
      await client.query('DELETE FROM post_drafts WHERE account_id=$1', [id]);
      const assets = (await client.query<{ object_key: string | null; original_version_id: string | null; upload_key: string | null; derivative_key: string | null; small_key: string | null }>(
        `UPDATE media_assets SET status='deleted',deleted_at=now(),link_token=NULL,updated_at=now() WHERE account_id=$1 AND status<>'deleted'
         RETURNING object_key,original_version_id,upload_key,derivative_key,small_key`, [id])).rows;
      for (const table of ['post_likes', 'post_saves', 'notifications', 'push_subscriptions', 'notification_settings']) await client.query(`DELETE FROM ${table} WHERE account_id=$1`, [id]);
      await client.query('DELETE FROM account_follows WHERE follower_account_id=$1 OR followee_account_id=$1', [id]);
      await client.query('DELETE FROM account_follow_grace WHERE account_id=$1', [id]);
      // Commerce events (M-074) stay as anonymous counts: only the link to the account is cleared.
      await client.query('UPDATE commerce_events SET account_id=NULL WHERE account_id=$1', [id]);
      await client.query("UPDATE accounts SET display_name=$2,handle=NULL,bio='',portrait_asset_id=NULL,profile_version=profile_version+1 WHERE id=$1", [id, DELETED_NAME]);
      // End every Matlao session on the account; AccessLobby and other apps are not affected.
      await client.query('UPDATE auth_sessions SET revoked_at=now() WHERE active_account_id=$1 AND revoked_at IS NULL', [id]);
      await client.query('UPDATE account_deletions SET completed_at=now() WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL', [id]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,NULL,$2,$3,$4,$5::jsonb)',
        [randomUUID(), id, 'account.deleted_after_grace', id, JSON.stringify({ files: assets.length })]);
      return assets.flatMap((a) => [
        ...(a.object_key ? [{ Key: a.object_key, ...(a.original_version_id ? { VersionId: a.original_version_id } : {}) }] : []),
        ...[a.upload_key, a.derivative_key, a.small_key].filter((k): k is string => Boolean(k)).map((Key) => ({ Key })),
      ]);
    });
    if (keys) done.push({ accountId: id, keys });
  }
  return done;
}
