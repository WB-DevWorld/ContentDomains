import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { walletBalance, walletCredit } from '../wallet/wallet-ledger.js';

/** The wallet balance, or null before migration 0059 (M-100). */
async function walletHeld(client: Pick<SqlClient, 'query'>, accountId: string): Promise<{ balanceMinor: number; currency: string } | null> {
  const ok = (await client.query<{ ok: boolean }>("SELECT to_regclass('wallet_entries') IS NOT NULL AS ok")).rows[0]?.ok === true;
  if (!ok) return null;
  const { balanceMinor } = await walletBalance(client, accountId);
  const cur = (await client.query<{ currency: string }>('SELECT currency FROM wallet_entries WHERE account_id=$1 ORDER BY created_at DESC LIMIT 1', [accountId])).rows[0];
  return { balanceMinor, currency: cur?.currency ?? 'GHS' };
}
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import type { ActingAccount } from './content.service.js';
import { ContentValidationError, objectInput } from './content.policy.js';
import { holdHandle } from './handle-holds.js';

/** Owner decision 12 December 2026 23:32: 30 days to change your mind (M-063). */
export const DELETION_GRACE_DAYS = 30;
export const DELETED_NAME = 'Deleted account';
export const EXPORT_NOTE = 'Everything you added to Matlao. Photos, videos and recordings are listed here; open them in your library to save copies. '
  + 'Your shop orders and the Promote campaigns you paid for are included with their amounts, stages and dates; membership payments are on the receipts WooCommerce sent you. '
  + 'Campaign money is in minor units (pesewas for GHS) and charges in millionths of the currency. '
  + 'Shop views, impressions and clicks are used only as counts in Matlao\'s reports, so they are not part of this download; deleting your account removes their link to you. '
  + 'The post and profile views and searches Matlao measured while you were signed in are under measuredActivity; they are kept 5 years and 3 months.';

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

  /** M-109: the name WooCommerce receipts use. Unset, receipts use the display name. */
  async billingName(account: ActingAccount) {
    const row = (await this.db.query<{ billing_name: string | null; display_name: string }>('SELECT billing_name,display_name FROM accounts WHERE id=$1', [account.accountId])).rows[0];
    return { billingName: row?.billing_name ?? null, suggested: row?.billing_name ?? row?.display_name ?? '' };
  }

  async setBillingName(account: ActingAccount, value: unknown) {
    const raw = objectInput(value).billingName;
    if (raw !== null && typeof raw !== 'string') throw new ContentValidationError('Write the billing name as text.');
    const name = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '';
    if (name && (Array.from(name).length < 2 || Array.from(name).length > 120)) throw new ContentValidationError('Use a billing name of 2–120 characters.');
    await this.db.query('UPDATE accounts SET billing_name=$2 WHERE id=$1', [account.accountId, name || null]);
    return { billingName: name || null };
  }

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
    const reportAppeals = await q(`SELECT source,report_id AS "reportId",reason,status,decision_note AS "decisionNote",created_at AS "createdAt",decided_at AS "decidedAt"
      FROM report_appeals WHERE account_id=$1 ORDER BY created_at`);
    const notifications = await q(`SELECT kind,title,body,created_at AS "createdAt" FROM notifications WHERE account_id=$1 ORDER BY created_at DESC LIMIT 1000`);
    // M-079: the member's shop orders and the campaigns they paid for. Payment links, order
    // keys and internal WooCommerce addresses are left out; the WooCommerce order number is
    // the one on the member's receipt.
    const shopOrders = await q(`SELECT id,stage,method,country,area,lines,goods_total::float8 AS "goodsTotal",delivery_quote::float8 AS "deliveryQuote",
        refund_amount::float8 AS "refundAmount",currency,simulated,goods_woo_order_id::text AS "wooOrderNumber",goods_paid_at AS "goodsPaidAt",
        delivery_paid_at AS "deliveryPaidAt",note,created_at AS "createdAt",updated_at AS "updatedAt"
      FROM shop_orders WHERE account_id=$1 ORDER BY created_at`);
    const campaigns = await q(`SELECT c.id,c.post_id AS "postId",(c.creator_account_id=c.payer_account_id) AS "ownPost",c.status,c.country,pl.name AS place,
        o.name AS "promotedOffering",c.currency,c.budget_minor::float8 AS "budgetMinor",c.guaranteed_impressions AS "guaranteedImpressions",
        c.delivery_days AS "deliveryDays",c.simulated,c.created_at AS "createdAt",c.paid_at AS "paidAt",c.starts_at AS "startsAt",c.ends_at AS "endsAt",
        c.ended_at AS "endedAt",c.settled_at AS "settledAt",c.decision_reason AS "decisionReason",
        (SELECT count(*)::int FROM promotion_impressions i WHERE i.campaign_id=c.id) AS impressions,
        (SELECT count(*)::int FROM promotion_ledger l WHERE l.campaign_id=c.id AND l.kind='click') AS clicks,
        (SELECT count(*)::int FROM promotion_ledger l WHERE l.campaign_id=c.id AND l.kind='enquiry') AS enquiries,
        (SELECT coalesce(sum(amount_micros),0)::float8 FROM promotion_ledger l WHERE l.campaign_id=c.id) AS "spentMicros",
        c.refund_minor::float8 AS "refundMinor",c.refund_reason AS "refundReason",c.refund_status AS "refundStatus",c.refunded_at AS "refundedAt"
      FROM promotion_campaigns c LEFT JOIN places pl ON pl.id=c.place_id LEFT JOIN content_offerings o ON o.id=c.beneficiary_offering_id
      WHERE c.payer_account_id=$1 ORDER BY c.created_at`);
    // M-100: the wallet ledger (top-ups, spending, credits). Payment links are left out.
    const wallet = await q(`SELECT kind,amount_minor::float8 AS "amountMinor",currency,reference_type AS "referenceType",reference_id AS "referenceId",simulated,note,created_at AS "createdAt"
      FROM wallet_entries WHERE account_id=$1 ORDER BY created_at`);
    // M-090: how this account joined, and how many people joined from its invites.
    const [signupSource] = await q(`SELECT s.via,r.display_name AS "invitedBy",s.utm_source AS "source",s.utm_medium AS "medium",s.utm_campaign AS "campaign",
        s.landing_path AS "landingPath",s.created_at AS "createdAt" FROM signup_sources s LEFT JOIN accounts r ON r.id=s.referrer_account_id WHERE s.account_id=$1`);
    // M-125: what this account did that Matlao measured (its own views and searches, newest 5,000).
    const activity = await q(`SELECT name,surface,subject_id AS "subjectId",props,created_at AS "createdAt" FROM analytics_events
      WHERE account_id=$1 ORDER BY created_at DESC LIMIT 5000`);
    // M-134: this account's answers to Matlao's quick questions.
    const quickAnswers = await q(`SELECT q.prompt,a.choice,a.skipped,a.placement,a.created_at AS "createdAt" FROM survey_answers a JOIN survey_questions q ON q.id=a.question_id
      WHERE a.account_id=$1 ORDER BY a.created_at`);
    // M-137: messages this account sent to Matlao and the answers.
    const contactMessages = await q(`SELECT reference,topic,message,link,status,reply,created_at AS "sentAt",handled_at AS "answeredAt" FROM contact_messages
      WHERE account_id=$1 ORDER BY created_at`);
    // Only a count of the people this account brought in: who they are is their own data.
    const [invited] = await q<{ count: number }>(`SELECT count(*)::int AS count FROM signup_sources WHERE referrer_account_id=$1`);
    return {
      format: 'matlao-export-1',
      exportedAt: new Date().toISOString(),
      note: EXPORT_NOTE,
      account: profile ?? null,
      deletion: await this.deletion(account),
      collections, posts, media, comments, likes, saved, following,
      followerCount: Number(followers?.count ?? 0),
      blocked, offerings, enquiryMessages: messages, reports, reportAppeals, notifications,
      shopOrders, promotionCampaigns: campaigns, walletEntries: wallet,
      signupSource: signupSource ?? null, peopleInvited: Number(invited?.count ?? 0), measuredActivity: activity, quickAnswers, contactMessages,
    };
  }

  async deletion(account: ActingAccount): Promise<DeletionView> {
    const row = (await this.db.query<{ requested_at: Date | string; due_at: Date | string }>(
      'SELECT requested_at,due_at FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL', [account.accountId])).rows[0];
    return row ? { requestedAt: iso(row.requested_at)!, dueAt: iso(row.due_at)! } : null;
  }

  /** Deletion, deactivation and the wallet balance that decides between them (M-100). */
  async accountState(account: ActingAccount) {
    const row = (await this.db.query<{ deactivated_at: Date | string | null; deactivated_by: string | null; deactivation_reason: string | null }>('SELECT deactivated_at,deactivated_by,deactivation_reason FROM accounts WHERE id=$1', [account.accountId])).rows[0];
    const wallet = await walletHeld(this.db, account.accountId);
    return { deletion: await this.deletion(account), deactivatedAt: iso(row?.deactivated_at ?? null), deactivatedBy: row?.deactivated_by ?? null, deactivationReason: row?.deactivated_by === 'moderation' ? row.deactivation_reason : null, wallet };
  }

  /**
   * Hides the account from the public (owner, 13 December 2026): the profile is hidden and
   * public posts become private, recording what changed so reactivation restores exactly that.
   * The member still signs in, contacts support and can spend a wallet balance promoting
   * other members' posts.
   */
  async deactivate(account: ActingAccount) {
    await this.db.transaction(async (client) => {
      const found = (await client.query<{ kind: string; managed: boolean; deactivated_at: Date | null; profile_status: string }>('SELECT kind,managed,deactivated_at,profile_status FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId])).rows[0];
      if (!found) throw new ForbiddenException('Account not found.');
      if (found.managed) throw new ForbiddenException('Curated accounts are managed by Matlao staff.');
      if (!await this.isOwner(client, account)) throw new ForbiddenException('Only the account owner can deactivate it.');
      if (!found.deactivated_at) {
        await client.query("UPDATE accounts SET deactivated_at=now(),deactivated_by='owner',deactivation_reason=NULL,deactivated_profile_status=profile_status,profile_status='hidden' WHERE id=$1", [account.accountId]);
        const hidden = await hidePublic(client, account.accountId);
        await this.audit(client, account, 'account.deactivated', { by: 'owner', postsHidden: hidden });
      }
    });
    return this.accountState(account);
  }

  async reactivate(account: ActingAccount) {
    await this.db.transaction(async (client) => {
      const found = (await client.query<{ deactivated_at: Date | null; deactivated_by: string | null }>('SELECT deactivated_at,deactivated_by FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId])).rows[0];
      if (!found?.deactivated_at) throw new ConflictException('This account is not deactivated.');
      if (found.deactivated_by === 'moderation') throw new ForbiddenException('Matlao deactivated this account for breaking the community rules. Contact support to ask for a review.');
      if (!await this.isOwner(client, account)) throw new ForbiddenException('Only the account owner can reactivate it.');
      const shown = await restoreAccount(client, account.accountId);
      await this.audit(client, account, 'account.reactivated', { postsShown: shown });
    });
    return this.accountState(account);
  }

  private async isOwner(client: SqlClient, account: ActingAccount) {
    return (await client.query("SELECT 1 FROM account_memberships WHERE identity_id=$1 AND account_id=$2 AND role='owner'", [account.identityId, account.accountId])).rows.length > 0;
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
      // M-100: an account holding wallet money cannot be deleted; it can be deactivated.
      const held = await walletHeld(client, account.accountId);
      if (held && held.balanceMinor > 0) throw new ConflictException(`Your wallet holds ${held.currency} ${(held.balanceMinor / 100).toFixed(2)}, so this account can’t be deleted yet. Wallet money can’t be withdrawn or refunded, so deleting would lose it. Spend it to GHS 0.00 and you can delete: pay for a plan, or promote your own or other members’ posts (several posts and places at once from Promotions). Or deactivate the account instead: it is hidden from everyone, and you can still sign in, contact support and spend the balance.`);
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
 * billing, paid shop orders, campaign ledgers and audit history; shop and Promote
 * activity is closed by closeCommerce (M-079). Returns the storage keys to erase after commit.
 */
export async function purgeDueAccounts(db: { transaction<T>(fn: (client: SqlClient) => Promise<T>): Promise<T>; query: SqlClient['query'] }, limit = 5) {
  const due = (await db.query<{ account_id: string }>(
    'SELECT account_id FROM account_deletions WHERE cancelled_at IS NULL AND completed_at IS NULL AND due_at<=now() ORDER BY due_at LIMIT $1', [limit])).rows;
  const done: { accountId: string; keys: StoredKey[] }[] = [];
  for (const { account_id: id } of due) {
    const keys = await db.transaction(async (client) => {
      const still = await client.query('SELECT 1 FROM account_deletions WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL AND due_at<=now() FOR UPDATE', [id]);
      if (!still.rows.length) return null;
      // M-100: money arrived in the wallet after the request (for example a campaign credit).
      // The account is deactivated instead of deleted, and the member is told why.
      const held = await walletHeld(client, id);
      if (held && held.balanceMinor > 0) {
        await client.query("UPDATE account_deletions SET cancelled_at=now() WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL", [id]);
        await client.query("UPDATE accounts SET deactivated_by=coalesce(deactivated_by,'owner'),deactivated_profile_status=CASE WHEN deactivated_at IS NULL THEN profile_status ELSE deactivated_profile_status END,deactivated_at=coalesce(deactivated_at,now()),profile_status='hidden' WHERE id=$1", [id]);
        await hidePublic(client, id);
        await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,NULL,$2,$3,$4,$5::jsonb)', [randomUUID(), id, 'account.deletion_blocked_by_wallet', id, JSON.stringify({ balanceMinor: held.balanceMinor })]);
        await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'account',$4,$5) ON CONFLICT (event_key) DO NOTHING",
          [randomUUID(), id, `account-deactivated-wallet:${id}:${Date.now()}`, 'Your account was deactivated, not deleted',
            `Your wallet holds ${held.currency} ${(held.balanceMinor / 100).toFixed(2)}, so your account can’t be deleted. It is now hidden from everyone. You can still sign in, contact support and use the balance to promote other members’ posts.`]);
        return null;
      }
      await client.query(`UPDATE posts SET status='deleted',deleted_at=now(),version=version+1,narration_transcript=NULL,private_context='',article=NULL,caption='',
        processing_message=NULL,link_token=NULL,updated_at=now() WHERE account_id=$1 AND status<>'deleted'`, [id]);
      await client.query("UPDATE post_comments SET status='deleted',body='[deleted]',version=version+1 WHERE account_id=$1 AND status<>'deleted'", [id]);
      await client.query("UPDATE member_reports SET status='resolved',resolved_by='author_deleted',resolved_at=now() WHERE target_kind='comment' AND status='pending' AND target_id IN (SELECT id FROM post_comments WHERE account_id=$1)", [id]);
      await client.query("UPDATE content_offerings SET status='archived',archived_at=coalesce(archived_at,now()),version=version+1,updated_at=now() WHERE account_id=$1 AND status='active'", [id]);
      await client.query("UPDATE post_attachments SET status='inactive',updated_at=now() WHERE provider_account_id=$1", [id]);
      await client.query('UPDATE collections SET deleted_at=coalesce(deleted_at,now()),link_token=NULL WHERE account_id=$1', [id]);
      await client.query('DELETE FROM post_drafts WHERE account_id=$1', [id]);
      const assets = (await client.query<{ object_key: string | null; original_version_id: string | null; upload_key: string | null; derivative_key: string | null; small_key: string | null; share_key: string | null }>(
        `UPDATE media_assets SET status='deleted',deleted_at=now(),link_token=NULL,updated_at=now() WHERE account_id=$1 AND status<>'deleted'
         RETURNING object_key,original_version_id,upload_key,derivative_key,small_key,share_key`, [id])).rows;
      for (const table of ['post_likes', 'post_saves', 'notifications', 'push_subscriptions', 'notification_settings']) await client.query(`DELETE FROM ${table} WHERE account_id=$1`, [id]);
      await client.query('DELETE FROM account_follows WHERE follower_account_id=$1 OR followee_account_id=$1', [id]);
      await client.query('DELETE FROM account_follow_grace WHERE account_id=$1', [id]);
      // Commerce events (M-074) stay as anonymous counts: only the link to the account is cleared.
      await client.query('UPDATE commerce_events SET account_id=NULL WHERE account_id=$1', [id]);
      // M-125: analytics rows the account made, and rows about its posts and profile, are deleted.
      await client.query('DELETE FROM analytics_events WHERE account_id=$1 OR owner_account_id=$1', [id]);
      // M-134: quick-question answers go with the account.
      await client.query('DELETE FROM survey_answers WHERE account_id=$1', [id]);
      // M-137: messages to Matlao go with the account.
      await client.query('DELETE FROM contact_messages WHERE account_id=$1', [id]);
      // M-090: the personal link stops working; sign-up source rows stay as counts for the "Deleted account".
      await client.query('DELETE FROM referral_keys WHERE account_id=$1', [id]);
      await client.query('UPDATE signup_sources SET landing_path=NULL WHERE account_id=$1', [id]);
      const commerce = await closeCommerce(client, id);
      // M-109: the handle stays held for 30 days; the person can take it back from a fresh account.
      const freed = (await client.query<{ handle: string | null; owner: string | null }>(
        "SELECT a.handle,(SELECT i.id FROM identities i WHERE i.account_id=a.id ORDER BY i.created_at LIMIT 1) AS owner FROM accounts a WHERE a.id=$1", [id])).rows[0];
      if (freed?.handle) await holdHandle(client, freed.handle, { accountId: id, identityId: freed.owner }, 'deleted');
      await client.query("UPDATE accounts SET display_name=$2,handle=NULL,bio='',portrait_asset_id=NULL,profile_version=profile_version+1 WHERE id=$1", [id, DELETED_NAME]);
      // End every Matlao session on the account; AccessLobby and other apps are not affected.
      await client.query('UPDATE auth_sessions SET revoked_at=now() WHERE active_account_id=$1 AND revoked_at IS NULL', [id]);
      await client.query('UPDATE account_deletions SET completed_at=now() WHERE account_id=$1 AND cancelled_at IS NULL AND completed_at IS NULL', [id]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,NULL,$2,$3,$4,$5::jsonb)',
        [randomUUID(), id, 'account.deleted_after_grace', id, JSON.stringify({ files: assets.length, ...commerce })]);
      return assets.flatMap((a) => [
        ...(a.object_key ? [{ Key: a.object_key, ...(a.original_version_id ? { VersionId: a.original_version_id } : {}) }] : []),
        ...[a.upload_key, a.derivative_key, a.small_key, a.share_key].filter((k): k is string => Boolean(k)).map((Key) => ({ Key })),
      ]);
    });
    if (keys) done.push({ accountId: id, keys });
  }
  return done;
}

const ACCOUNT_GONE = 'The account that paid for this campaign was deleted.';
const CREATOR_GONE = 'The post was removed because its creator deleted their account.';

/**
 * Shop and Promote records of an account being purged (M-079). The account row stays
 * (M-064), so nothing here can break a foreign key; the aim is to keep every financial
 * record the business must keep while ending what should not go on:
 * - the bag is emptied; unpaid orders are cancelled (a late payment then goes to staff
 *   review, as for any cancelled order); paid orders stay for fulfilment, refunds and
 *   accounting; the free-text delivery area of finished delivery orders is cleared;
 * - campaigns the account paid for, and campaigns promoting its (now removed) posts, stop:
 *   unpaid ones are cancelled, ones in review are declined (another payer is credited in their wallet, M-100), and
 *   running ones end now and settle automatically with what they delivered; no refund (M-058, M-099).
 *   Ledger and impression rows stay; impressions lose their link to the account as viewer;
 * - "let others promote my posts" is switched off. An account holding wallet money is never
 *   purged: it is deactivated instead (M-100).
 * Campaigns waiting for staff (needs_review) are left to staff.
 */
async function closeCommerce(client: SqlClient, id: string) {
  await client.query('DELETE FROM shop_bag_items WHERE account_id=$1', [id]);
  const cancelledOrders = await client.query(`UPDATE shop_orders SET stage='cancelled',note='Cancelled before payment because the account was deleted.',version=version+1,updated_at=now()
    WHERE account_id=$1 AND stage='awaiting-payment' AND goods_paid_at IS NULL RETURNING id`, [id]);
  await client.query(`UPDATE shop_orders SET area='' WHERE account_id=$1 AND method='delivery' AND area<>'' AND stage IN ('dispatched','collected','refunded','cancelled')`, [id]);
  await client.query('UPDATE accounts SET allow_promotion=false WHERE id=$1', [id]);
  await client.query('UPDATE promotion_impressions SET viewer_account_id=NULL WHERE viewer_account_id=$1', [id]);

  type Row = { id: string; payer_account_id: string; status: string; currency: string; budget_minor: string; simulated: boolean; paid_at: Date | null; ends_at: Date | null };
  const rows = (await client.query<Row>(
    `SELECT id,payer_account_id,status,currency,budget_minor::text,simulated,paid_at,ends_at FROM promotion_campaigns
      WHERE (payer_account_id=$1 OR creator_account_id=$1) AND status IN ('draft','awaiting_payment','in_review','active') FOR UPDATE`, [id])).rows;
  const campaigns = { cancelled: 0, declined: 0, ended: 0 };
  for (const row of rows) {
    const reason = row.payer_account_id === id ? ACCOUNT_GONE : CREATOR_GONE;
    let to: string;
    if (row.status === 'draft' || row.status === 'awaiting_payment') {
      await client.query("UPDATE promotion_campaigns SET status='cancelled',decision_reason=$2,version=version+1,updated_at=now() WHERE id=$1", [row.id, reason]);
      to = 'cancelled'; campaigns.cancelled++;
    } else if (row.status === 'in_review') {
      // As a staff decline (M-100): another payer's paid campaign is credited in full to their
      // wallet. The deleted account's own payment is not refunded; its wallet is emptied below.
      const credit = row.paid_at !== null && row.payer_account_id !== id;
      await client.query(`UPDATE promotion_campaigns SET status='declined',reviewed_at=now(),decision_reason=$2,
          refund_minor=CASE WHEN $3 THEN budget_minor ELSE NULL END,refund_reason='declined',
          refund_status=CASE WHEN $3 THEN 'credited' ELSE 'none' END,
          refunded_at=CASE WHEN $3 THEN now() ELSE NULL END,version=version+1,updated_at=now() WHERE id=$1`, [row.id, reason, credit]);
      if (credit) await walletCredit(client, { accountId: row.payer_account_id, kind: 'campaign_credit', amountMinor: Number(row.budget_minor), currency: row.currency, referenceType: 'promotion_campaign', referenceId: row.id, simulated: row.simulated, note: 'The promoted post was removed' });
      to = 'declined'; campaigns.declined++;
    } else {
      // Delivery stops now; the worker settles it once the attribution window closes.
      await client.query("UPDATE promotion_campaigns SET status='ended',ends_at=least(ends_at,now()),ended_at=now(),decision_reason=$2,version=version+1,updated_at=now() WHERE id=$1", [row.id, reason]);
      to = 'ended'; campaigns.ended++;
    }
    await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,NULL,$2,$3,$4,$5::jsonb)',
      [randomUUID(), row.payer_account_id, 'promotion.stopped_account_deleted', row.id, JSON.stringify({ from: row.status, to, deletedAccount: id, plannedEnd: row.ends_at ? new Date(row.ends_at).toISOString() : null })]);
    if (row.payer_account_id !== id) {
      const refund = to === 'declined' ? ' Your full payment is added to your Matlao wallet.' : to === 'ended' ? ' It will be settled with what it delivered, and any unspent budget is added to your Matlao wallet.' : '';
      await client.query("INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'promotion',$4,$5) ON CONFLICT (event_key) DO NOTHING",
        [randomUUID(), row.payer_account_id, `promotion:creator-deleted:${row.id}`, 'Campaign stopped', CREATOR_GONE + refund]);
    }
  }
  return { cancelledOrders: cancelledOrders.rows.length, campaigns };
}

/**
 * Hides an account's public side (M-100): public posts become private (marked, so they can be
 * restored), active products and services pause, and "let others promote my posts" is off.
 */
export async function hidePublic(client: Pick<SqlClient, 'query'>, accountId: string): Promise<number> {
  const hidden = await client.query("UPDATE posts SET visibility='private',hidden_by_deactivation=true,version=version+1,updated_at=now() WHERE account_id=$1 AND visibility='public' AND status<>'deleted' RETURNING id", [accountId]);
  await client.query('UPDATE accounts SET allow_promotion=false WHERE id=$1', [accountId]);
  return hidden.rows.length;
}

/** Undoes a deactivation: exactly what hidePublic changed, and the profile's earlier state. */
export async function restoreAccount(client: Pick<SqlClient, 'query'>, accountId: string): Promise<number> {
  // A profile staff hid separately stays hidden: only the deactivation is undone.
  await client.query(`UPDATE accounts SET profile_status=CASE WHEN profile_flagged_at IS NOT NULL THEN profile_status ELSE coalesce(deactivated_profile_status,'visible') END,
      deactivated_at=NULL,deactivated_by=NULL,deactivation_reason=NULL,deactivated_profile_status=NULL WHERE id=$1`, [accountId]);
  const shown = await client.query("UPDATE posts SET visibility='public',hidden_by_deactivation=false,version=version+1,updated_at=now() WHERE account_id=$1 AND hidden_by_deactivation=true AND visibility='private' AND status<>'deleted' RETURNING id", [accountId]);
  await client.query('UPDATE posts SET hidden_by_deactivation=false WHERE account_id=$1 AND hidden_by_deactivation=true', [accountId]);
  return shown.rows.length;
}
