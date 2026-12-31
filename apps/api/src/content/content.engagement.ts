import { deactivatedAmong, refuseWhileHeld } from './deactivation.js';
import { mentionsOf, saveMentions, type Mention } from './mentions.js';
import { linkKey, postSeenSql } from './privacy.js';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import { ContentService } from './content.service.js';
import type { ActingAccount } from './content.service.js';
import { ContentValidationError, encodeCursor, FOLLOW_GRACE_HOURS, incomingFollowMessage, INCOMING_FOLLOW_MINIMUM, OTHER_AREAS_ONLY, attachInput, objectInput, parseCursor, parseLimit, textInput, uuidInput } from './content.policy.js';
import { authorChoiceSql, chooseForPost, providerAddedSql, takeOff, tellAuthorOfService, tellRecommended } from './attachments.js';
import { requireDifferentServiceAreas, sameServiceAreas } from './content.attachment-policy.js';
import { allowance, loadSettings } from '../billing/plan-settings.js';
import { enforceWriteLimit } from './write-limits.js';
import { isShown, readPushSettings } from '../push/push-policy.js';

export const CONTROL_PLANS = new Set(['Pro', 'Max', 'Ultra']);
export const ATTACHMENT_PLANS = new Set(['Plus', 'Pro', 'Max', 'Ultra']);
const REPORT_REASONS = new Set(['spam', 'scam', 'harassment', 'hate', 'sexual_content', 'child_safety', 'violence', 'impersonation', 'privacy', 'copyright', 'misleading_content', 'other']);

interface CommentRow {
  id: string; account_id: string; parent_id: string | null; reply_to_id: string | null;
  depth: number; body: string; status: string; created_at: Date | string;
  display_name: string; reply_to_name: string | null; reply_to_account_id?: string | null;
}

/** A combined page answer never waits long on one slow part (M-111): the page asks for it on its own. */
export const POST_PAGE_PART_BUDGET_MS = 1500;

/** The work's answer, or null when it fails or takes longer than the budget. */
export function withinBudget<T>(work: Promise<T>, budgetMs: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), budgetMs); });
  return Promise.race([work.catch(() => null), late]).finally(() => clearTimeout(timer));
}

@Injectable()
export class ContentEngagementService {
  constructor(private readonly db: DatabaseService, private readonly content: ContentService) {}

  /**
   * Everything the post page shows first, in one request (M-111): the post, its first 50
   * comments, its attachments and related posts. On slow mobile data the page used to wait
   * for the post and then ask for the other three. Each part answers exactly what its own
   * endpoint would; a part that fails or takes over 1.5 s is null and the page asks for it on its own.
   */
  async postPage(idValue: unknown, viewerAccountId?: string, key?: unknown) {
    const { post } = await this.content.getPost(idValue, viewerAccountId, key);
    if (post.status !== 'published') return { post, comments: null, attachments: null, related: null };
    const shareKey = typeof key === 'string' && key ? key : undefined;
    const part = <T>(work: Promise<T>) => withinBudget(work, POST_PAGE_PART_BUDGET_MS);
    const [comments, attachments, related] = await Promise.all([
      part(this.comments(post.id, shareKey ? { limit: '50', key: shareKey } : { limit: '50' }, viewerAccountId)),
      part(this.attachments(post.id, viewerAccountId, shareKey)),
      part(this.content.relatedPosts(post.id, viewerAccountId)),
    ]);
    return { post, comments, attachments, related };
  }

  async comments(idValue: unknown, query: Record<string, unknown>, viewerAccountId?: string) {
    const id = uuidInput(idValue, 'Post');
    const post = await this.content.requireAccessiblePost(id, viewerAccountId, true, query.key);
    if (viewerAccountId && viewerAccountId !== post.account_id && await this.content.isBlocked(this.db, viewerAccountId, post.account_id)) throw new NotFoundException('Post not found.');
    // A block in either direction hides that person's comments from the viewer, as it hides their posts.
    // Replies to a hidden comment stay, without naming the hidden person.
    const cursor = parseCursor(query.cursor);
    const limit = parseLimit(query.limit);
    const rows = await this.db.query<CommentRow>(
      `SELECT c.id,c.account_id,c.parent_id,c.reply_to_id,c.depth,c.body,c.status,c.created_at,a.display_name,
       target_actor.display_name AS reply_to_name, target.account_id AS reply_to_account_id
       FROM post_comments c JOIN accounts a ON a.id=c.account_id
       LEFT JOIN post_comments target ON target.id=c.reply_to_id
       LEFT JOIN accounts target_actor ON target_actor.id=target.account_id
       WHERE c.post_id=$1 AND ($2::timestamptz IS NULL OR (c.created_at,c.id)>($2::timestamptz,$3::uuid))
         AND ($5::uuid IS NULL OR c.account_id=$5 OR NOT EXISTS (
           SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=c.account_id AND b.blocked_account_id=$5)
              OR (b.blocker_account_id=$5 AND b.blocked_account_id=c.account_id)))
       ORDER BY c.created_at,c.id LIMIT $4`, [id, cursor?.createdAt ?? null, cursor?.id ?? null, limit + 1, viewerAccountId ?? null],
    );
    const hiddenAuthors = viewerAccountId ? new Set((await this.db.query<{ account_id: string }>(
      `SELECT CASE WHEN blocker_account_id=$1 THEN blocked_account_id ELSE blocker_account_id END AS account_id
       FROM account_blocks WHERE blocker_account_id=$1 OR blocked_account_id=$1`, [viewerAccountId],
    )).rows.map((row) => row.account_id)) : new Set<string>();
    const selected = rows.rows.slice(0, limit);
    const last = selected.at(-1);
    // M-100: a deactivated account's comments keep their place in the thread, without name or text.
    const [gone, mentions] = await Promise.all([
      deactivatedAmong(this.db, selected.flatMap((row) => row.reply_to_account_id ? [row.account_id, row.reply_to_account_id] : [row.account_id])),
      mentionsOf(this.db, selected.filter((row) => row.status === 'visible'), viewerAccountId),
    ]);
    const unnamed = new Set([...hiddenAuthors, ...gone]);
    return {
      items: selected.map((row) => gone.has(row.account_id)
        ? { ...this.commentDto(row, unnamed), status: 'deactivated', message: null, mentions: [], author: { id: null, displayName: 'Deactivated account' } }
        : this.commentDto(row, unnamed, mentions.get(row.id))),
      nextCursor: rows.rows.length > limit && last ? encodeCursor(last.created_at, last.id) : null,
    };
  }

  async createComment(account: ActingAccount, idValue: unknown, value: unknown, key?: unknown) {
    const postId = uuidInput(idValue, 'Post');
    const body = objectInput(value);
    const message = textInput(body.message ?? body.body, 'Comment', 3000);
    const clientRequestId = textInput(body.clientRequestId, 'Comment reference', 128);
    const requestedParentId = body.parentId ? uuidInput(body.parentId, 'Parent comment') : null;
    return this.db.transaction(async (client) => {
      // Not a full lock: two members mentioning each other at once must not wait for one another.
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR NO KEY UPDATE', [account.accountId]);
      const post = await client.query<{ account_id: string }>(`SELECT account_id FROM posts p WHERE p.id=$1 AND p.status='published' AND ${postSeenSql('$2::uuid', '$3::text')} FOR SHARE`, [postId, account.accountId, linkKey(key)]);
      if (!post.rows[0]) throw new NotFoundException('Post not found.');
      await this.assertUnblocked(client, account.accountId, post.rows[0].account_id);
      const previous = await client.query<{ id: string; body: string; reply_to_id: string | null }>(
        'SELECT id,body,reply_to_id FROM post_comments WHERE post_id=$1 AND account_id=$2 AND client_request_id=$3', [postId, account.accountId, clientRequestId],
      );
      if (previous.rows[0]) {
        if (previous.rows[0].body !== message || previous.rows[0].reply_to_id !== requestedParentId) {
          throw new ConflictException('This comment reference was already used for another comment.');
        }
        return { comment: await this.readComment(client, previous.rows[0].id) };
      }
      await refuseWhileHeld(client, account.accountId);
      await enforceWriteLimit(client, account, 'comment');
      let parentId: string | null = null;
      let depth = 1;
      if (requestedParentId) {
        const result = await client.query<{ id: string; parent_id: string | null; depth: number; account_id: string }>(
          "SELECT id,parent_id,depth,account_id FROM post_comments WHERE id=$1 AND post_id=$2 AND status='visible' FOR SHARE", [requestedParentId, postId],
        );
        const parent = result.rows[0];
        if (!parent) throw new ContentValidationError('Choose a visible comment on this post to reply to.');
        await this.assertUnblocked(client, account.accountId, parent.account_id);
        depth = Math.min(parent.depth + 1, 3);
        // A fourth-level reply is displayed beneath the same level-two parent,
        // with its actual addressee retained in reply_to_id.
        parentId = parent.depth === 3 ? parent.parent_id : parent.id;
      }
      const id = randomUUID();
      await client.query(
        `INSERT INTO post_comments(id,post_id,account_id,client_request_id,parent_id,reply_to_id,depth,body)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [id, postId, account.accountId, clientRequestId, parentId, requestedParentId, depth, message],
      );
      const mentioned = await saveMentions(client, id, account.accountId, postId, message);
      await this.notifyComment(client, account.accountId, post.rows[0].account_id, postId, id, requestedParentId, message, mentioned);
      return { comment: await this.readComment(client, id) };
    });
  }

  async report(account: ActingAccount, idValue: unknown, value: unknown, key?: unknown) {
    const postId = uuidInput(idValue, 'Post');
    const body = objectInput(value);
    const clientRequestId = textInput(body.clientRequestId, 'Report reference', 128);
    const reason = textInput(body.reason, 'Report reason', 40);
    if (!REPORT_REASONS.has(reason)) throw new ContentValidationError('Choose a supported report reason.');
    const details = textInput(body.details, 'Report details', 5000, false);
    // A report may name a service attached to the post (M-037); staff then see the
    // attachment, the post and the reasons together.
    const attachmentId = body.attachmentId === undefined || body.attachmentId === null ? null : uuidInput(body.attachmentId, 'Attachment');
    await this.content.requireAccessiblePost(postId, account.accountId, false, key);
    return this.db.transaction(async (client) => {
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      const existing = await client.query<{ id: string; status: string; post_id: string; reason: string; details: string; attachment_id: string | null }>(
        'SELECT id,status,post_id,reason,details,attachment_id FROM content_reports WHERE account_id=$1 AND client_request_id=$2', [account.accountId, clientRequestId],
      );
      if (existing.rows[0]) {
        const row = existing.rows[0];
        if (row.post_id !== postId || row.reason !== reason || row.details !== details || (row.attachment_id ?? null) !== attachmentId) throw new ConflictException('This report reference was already used.');
        return { report: { id: row.id, status: row.status } };
      }
      await enforceWriteLimit(client, account, 'report');
      if (attachmentId) {
        const attachment = await client.query("SELECT 1 FROM post_attachments WHERE id=$1 AND post_id=$2 AND kind<>'own' AND status='active'", [attachmentId, postId]);
        if (!attachment.rows.length) throw new NotFoundException('That service is not on this post.');
      }
      const id = randomUUID();
      await client.query(
        'INSERT INTO content_reports(id,account_id,post_id,client_request_id,reason,details,attachment_id) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [id, account.accountId, postId, clientRequestId, reason, details, attachmentId],
      );
      return { report: { id, status: 'pending' } };
    });
  }

  /**
   * A member reports someone else's comment or profile (launch checklist 2.3).
   * One report per member and item; sending again updates it and reopens it.
   */
  async reportMember(account: ActingAccount, kind: 'comment' | 'profile', idValue: unknown, value: unknown, key?: unknown) {
    const id = uuidInput(idValue, kind === 'comment' ? 'Comment' : 'Account');
    const body = objectInput(value);
    const reason = textInput(body.reason, 'Report reason', 40);
    if (!REPORT_REASONS.has(reason)) throw new ContentValidationError('Choose a supported report reason.');
    const details = textInput(body.details ?? '', 'Report details', 2000, false);
    let owner: string;
    if (kind === 'comment') {
      const found = await this.db.query<{ account_id: string; post_id: string }>("SELECT account_id,post_id FROM post_comments WHERE id=$1 AND status='visible'", [id]);
      const comment = found.rows[0];
      if (!comment) throw new NotFoundException('Comment not found.');
      await this.content.requireAccessiblePost(comment.post_id, account.accountId, false, key);
      owner = comment.account_id;
    } else {
      const found = await this.db.query<{ id: string }>('SELECT id FROM accounts WHERE id=$1', [id]);
      if (!found.rows[0]) throw new NotFoundException('Profile not found.');
      owner = id;
    }
    if (owner === account.accountId) throw new ContentValidationError(kind === 'comment' ? 'You cannot report your own comment.' : 'You cannot report your own profile.');
    return this.db.transaction(async (client) => {
      await enforceWriteLimit(client, account, 'report');
      const saved = await client.query<{ id: string }>(
        `INSERT INTO member_reports(id,target_kind,target_id,account_id,reason,details) VALUES($1,$2,$3,$4,$5,$6)
         ON CONFLICT(target_kind,target_id,account_id) DO UPDATE SET reason=EXCLUDED.reason,details=EXCLUDED.details,status='pending',created_at=now(),resolved_by=NULL,resolved_at=NULL
         RETURNING id`, [randomUUID(), kind, id, account.accountId, reason, details]);
      return { report: { id: saved.rows[0]!.id, status: 'pending' } };
    });
  }

  /**
   * The author deletes their own comment (v10 parity). The row stays as 'deleted' so
   * replies keep their place; open member reports on it close without a staff review.
   */
  async deleteComment(account: ActingAccount, idValue: unknown) {
    const id = uuidInput(idValue, 'Comment');
    return this.db.transaction(async (client) => {
      const found = await client.query<{ account_id: string; status: string; post_id: string }>('SELECT account_id,status,post_id FROM post_comments WHERE id=$1 FOR UPDATE', [id]);
      const comment = found.rows[0];
      if (!comment || comment.account_id !== account.accountId) throw new NotFoundException('Comment not found.');
      if (comment.status === 'removed') throw new ConflictException('Matlao already removed this comment.');
      if (comment.status !== 'deleted') {
        await client.query("UPDATE post_comments SET status='deleted',version=version+1 WHERE id=$1", [id]);
        await client.query("UPDATE member_reports SET status='resolved',resolved_by='author_deleted',resolved_at=now() WHERE target_kind='comment' AND target_id=$1 AND status='pending'", [id]);
      }
      return { comment: { id, postId: comment.post_id, status: 'deleted' } };
    });
  }

  /** The people this member has blocked, newest first, so they can unblock them. */
  async blocks(account: ActingAccount) {
    const rows = await this.db.query<{ id: string; display_name: string; created_at: Date | string }>(
      `SELECT a.id,a.display_name,b.created_at FROM account_blocks b JOIN accounts a ON a.id=b.blocked_account_id
       WHERE b.blocker_account_id=$1 ORDER BY b.created_at DESC,a.id LIMIT 500`, [account.accountId]);
    return { items: rows.rows.map((row) => ({ id: row.id, displayName: row.display_name, blockedAt: new Date(row.created_at).toISOString() })) };
  }

  /**
   * Receipts for every report this member sent: posts and services, comments, profiles
   * and private messages. Only the member's own reason, details and the review state.
   */
  async myReports(account: ActingAccount) {
    const rows = await this.db.query<ReceiptRow>(
      `SELECT receipts.*,ap.status AS appeal_status,ap.reason AS appeal_reason,ap.decision_note AS appeal_note,ap.created_at AS appealed_at,ap.decided_at AS appeal_decided_at
       FROM (
         SELECT r.id,'content' AS source,CASE WHEN r.attachment_id IS NULL THEN 'post' ELSE 'service' END AS kind,r.post_id AS target_id,r.post_id,
           coalesce(nullif(p.caption,''),'A post') AS label,r.reason,r.details,r.status,NULL::text AS resolved_by,r.created_at,r.resolved_at
         FROM content_reports r JOIN posts p ON p.id=r.post_id WHERE r.account_id=$1
         UNION ALL
         SELECT r.id,'member','comment',r.target_id,c.post_id,'A comment by '||a.display_name,r.reason,r.details,r.status,r.resolved_by,r.created_at,r.resolved_at
         FROM member_reports r JOIN post_comments c ON c.id=r.target_id JOIN accounts a ON a.id=c.account_id WHERE r.account_id=$1 AND r.target_kind='comment'
         UNION ALL
         SELECT r.id,'member','profile',r.target_id,NULL::uuid,a.display_name||'’s profile',r.reason,r.details,r.status,r.resolved_by,r.created_at,r.resolved_at
         FROM member_reports r JOIN accounts a ON a.id=r.target_id WHERE r.account_id=$1 AND r.target_kind='profile'
         UNION ALL
         SELECT r.id,'message','message',m.enquiry_id,NULL::uuid,'A private message',r.reason,r.details,r.status,NULL::text,r.created_at,NULL::timestamptz
         FROM message_reports r JOIN enquiry_messages m ON m.id=r.message_id WHERE r.account_id=$1
       ) receipts LEFT JOIN report_appeals ap ON ap.source=receipts.source AND ap.report_id=receipts.id AND ap.account_id=$1
       ORDER BY receipts.created_at DESC,receipts.id LIMIT 200`, [account.accountId]);
    const now = Date.now();
    return {
      items: rows.rows.map((row) => {
        const state = receiptState(row);
        const reviewedAt = row.resolved_at ? new Date(row.resolved_at).toISOString() : null;
        return {
          id: row.id, kind: row.kind, targetId: row.target_id, postId: row.post_id, label: row.label ?? '', reason: row.reason, details: row.details,
          state, createdAt: new Date(row.created_at).toISOString(), reviewedAt,
          ...(row.appeal_status ? { appeal: { status: row.appeal_status, reason: row.appeal_reason ?? '', note: row.appeal_status === 'pending' ? null : row.appeal_note ?? null,
            createdAt: new Date(row.appealed_at!).toISOString(), decidedAt: row.appeal_decided_at ? new Date(row.appeal_decided_at).toISOString() : null } } : {}),
          canAppeal: !row.appeal_status && appealOpen(state, row.resolved_at ?? row.created_at, now),
        };
      }),
    };
  }

  /**
   * The reporter asks for another review of a reviewed report (v10 Activity > Reports, M-083).
   * One request per report, within APPEAL_DAYS of the review. A message report has no
   * review time, so its window is counted from the report.
   */
  async appealReport(account: ActingAccount, kindValue: unknown, idValue: unknown, value: unknown) {
    const kind = typeof kindValue === 'string' ? kindValue : '';
    const source = REPORT_SOURCES[kind];
    if (!source) throw new ContentValidationError('Choose a report to appeal.');
    const id = uuidInput(idValue, 'Report');
    const reason = textInput(objectInput(value).reason, 'Why it should be reviewed again', APPEAL_MAX_LENGTH);
    return this.db.transaction(async (client) => {
      const found = await client.query<{ status: string; resolved_by: string | null; resolved_at: Date | string | null; created_at: Date | string }>(
        source === 'content' ? `SELECT status,NULL::text AS resolved_by,resolved_at,created_at FROM content_reports WHERE id=$1 AND account_id=$2 AND (attachment_id IS NULL)=($3='post') FOR UPDATE`
          : source === 'member' ? 'SELECT status,resolved_by,resolved_at,created_at FROM member_reports WHERE id=$1 AND account_id=$2 AND target_kind=$3 FOR UPDATE'
          : 'SELECT status,NULL::text AS resolved_by,NULL::timestamptz AS resolved_at,created_at FROM message_reports WHERE id=$1 AND account_id=$2 AND $3=\'message\' FOR UPDATE',
        [id, account.accountId, kind]);
      const report = found.rows[0];
      if (!report) throw new NotFoundException('Report not found.');
      const existing = await client.query('SELECT 1 FROM report_appeals WHERE source=$1 AND report_id=$2', [source, id]);
      if (existing.rows.length) throw new ConflictException('You already asked for another review of this report.');
      const state = receiptState(report);
      if (state !== 'reviewed') throw new ConflictException('You can ask for another review once this report has been reviewed.');
      if (!appealOpen(state, report.resolved_at ?? report.created_at, Date.now())) throw new ConflictException(`Another review can be requested within ${APPEAL_DAYS} days of the decision.`);
      const appealId = randomUUID();
      await client.query('INSERT INTO report_appeals(id,source,report_id,account_id,reason) VALUES($1,$2,$3,$4,$5)', [appealId, source, id, account.accountId, reason]);
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'report.appealed', appealId, JSON.stringify({ kind, reportId: id })]);
      return { appeal: { id: appealId, status: 'pending' } };
    });
  }

  async block(account: ActingAccount, targetValue: unknown, remove = false) {
    const target = uuidInput(targetValue, 'Account');
    if (target === account.accountId) throw new ContentValidationError('You cannot block your own account.');
    if (remove) {
      await this.db.query('DELETE FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [account.accountId, target]);
      return { blocked: false };
    }
    await this.db.transaction(async (client) => {
      const locked = await client.query<{ id: string; plan: string }>(
        'SELECT id, plan FROM accounts WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE',
        [[account.accountId, target].sort()],
      );
      if (locked.rows.length !== 2) throw new NotFoundException('Account not found.');
      const existing = await client.query(
        'SELECT 1 FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2',
        [account.accountId, target],
      );
      if (!existing.rows.length) {
        const targetAccount = locked.rows.find((row) => row.id === target);
        const outgoing = await this.outgoingFollowCount(client, target);
        const followsBlocker = await client.query(
          'SELECT 1 FROM account_follows WHERE follower_account_id=$1 AND followee_account_id=$2',
          [target, account.accountId],
        );
        const blockerFollows = await client.query(
          'SELECT 1 FROM account_follows WHERE follower_account_id=$1 AND followee_account_id=$2',
          [account.accountId, target],
        );
        if (followsBlocker.rows.length && targetAccount?.plan === 'Free' && outgoing === INCOMING_FOLLOW_MINIMUM) {
          await this.grantFollowGrace(client, target);
        }
        if (blockerFollows.rows.length) await client.query('DELETE FROM account_follow_grace WHERE account_id=$1', [account.accountId]);
        await client.query(
          `DELETE FROM account_follows
           WHERE (follower_account_id=$1 AND followee_account_id=$2)
              OR (follower_account_id=$2 AND followee_account_id=$1)`,
          [account.accountId, target],
        );
        await client.query(
          'INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)',
          [account.accountId, target],
        );
      }
      await client.query(
        `UPDATE post_attachments pa SET status='inactive',updated_at=now() FROM posts p
         WHERE p.id=pa.post_id AND ((p.account_id=$1 AND pa.provider_account_id=$2)
         OR (p.account_id=$2 AND pa.provider_account_id=$1))`, [account.accountId, target],
      );
    });
    return { blocked: true };
  }

  async setFollow(account: ActingAccount, targetValue: unknown, follow: boolean) {
    const target = uuidInput(targetValue, 'Account');
    if (target === account.accountId) throw new ContentValidationError('This is your account.');
    const result = await this.db.transaction(async (client) => {
      const locked = await client.query<{ id: string; plan: string; managed: boolean }>(
        'SELECT id, plan, managed FROM accounts WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE',
        [[account.accountId, target].sort()],
      );
      if (locked.rows.length !== 2) throw new NotFoundException('Account not found.');
      const blocked = await client.query(
        `SELECT 1 FROM account_blocks WHERE (blocker_account_id=$1 AND blocked_account_id=$2)
         OR (blocker_account_id=$2 AND blocked_account_id=$1) LIMIT 1`, [account.accountId, target],
      );
      if (blocked.rows.length) throw new ForbiddenException('This follow is unavailable.');
      if (!follow) {
        await client.query('DELETE FROM account_follows WHERE follower_account_id=$1 AND followee_account_id=$2', [account.accountId, target]);
        await client.query('DELETE FROM account_follow_grace WHERE account_id=$1', [account.accountId]);
        return { following: false, followerCount: await this.followerCount(client, target) };
      }
      const existing = await client.query(
        'SELECT 1 FROM account_follows WHERE follower_account_id=$1 AND followee_account_id=$2',
        [account.accountId, target],
      );
      if (!existing.rows.length) {
        await refuseWhileHeld(client, account.accountId);
        await enforceWriteLimit(client, account, 'follow');
        const targetAccount = locked.rows.find((row) => row.id === target);
        // Accounts curated by Matlao are there to welcome new members, so the rule is for members only (M-225).
        if (targetAccount?.plan === 'Free' && !targetAccount.managed) {
          const outgoing = await this.outgoingFollowCount(client, target);
          const grace = await client.query(
            'SELECT 1 FROM account_follow_grace WHERE account_id=$1 AND until_at > now()', [target],
          );
          if (outgoing < INCOMING_FOLLOW_MINIMUM && !grace.rows.length) return { limited: true as const, followed: outgoing, following: false };
        }
        await client.query(
          'INSERT INTO account_follows(follower_account_id, followee_account_id) VALUES($1,$2)',
          [account.accountId, target],
        );
        // New follower (M-061): shown in Activity and summarised once a day on devices. Only the first follow ever is announced.
        const name = (await client.query<{ display_name: string }>('SELECT display_name FROM accounts WHERE id=$1', [account.accountId])).rows[0]?.display_name ?? 'Someone';
        await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'follow','New follower',$4,NULL) ON CONFLICT(event_key) DO NOTHING`,
          [randomUUID(), target, `follow:${account.accountId}:${target}`, `${name} followed you.`]);
        if (await this.outgoingFollowCount(client, account.accountId) >= INCOMING_FOLLOW_MINIMUM) {
          await client.query('DELETE FROM account_follow_grace WHERE account_id=$1', [account.accountId]);
        }
      }
      return { following: true, followerCount: await this.followerCount(client, target) };
    });
    if (result.limited) {
      // M-098: tell the Free account, at most once a day, that someone wanted to follow it and how to accept followers.
      // Written after the refused transaction so the refusal itself changes nothing else.
      const told = await this.tellFollowWaits(target, result.followed).catch(() => false);
      throw new ContentValidationError(incomingFollowMessage(result.followed, told), 'incoming_follow_limited');
    }
    return result;
  }

  /** True when the account has today's notice and can see it: members can switch notices about followers off. */
  private async tellFollowWaits(target: string, followed: number) {
    const left = INCOMING_FOLLOW_MINIMUM - followed;
    await this.db.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'follow','Someone wants to follow you',$4,NULL) ON CONFLICT(event_key) DO NOTHING`,
      [randomUUID(), target, `follow-limited:${target}:${new Date().toISOString().slice(0, 10)}`,
        `You follow ${followed} of the ${INCOMING_FOLLOW_MINIMUM} people a Free account needs before new people can follow it. Follow ${left} more, or choose a plan in Membership to receive followers now.`]);
    const settings = (await this.db.query<{ value: unknown }>('SELECT value FROM notification_settings WHERE account_id=$1', [target])).rows[0]?.value;
    return isShown('follow', readPushSettings(settings));
  }

  /** Replies and comments for Activity and push (M-061): the post's owner, and the person replied to. Never yourself. */
  private async notifyComment(client: SqlClient, authorId: string, ownerId: string, postId: string, commentId: string, replyToId: string | null, message: string, mentioned: string[]) {
    const name = (await client.query<{ display_name: string }>('SELECT display_name FROM accounts WHERE id=$1', [authorId])).rows[0]?.display_name ?? 'Someone';
    const excerpt = message.length > 120 ? message.slice(0, 117).trimEnd() + '…' : message;
    const notified = new Set<string>([authorId]);
    if (replyToId) {
      const target = (await client.query<{ account_id: string }>('SELECT account_id FROM post_comments WHERE id=$1', [replyToId])).rows[0]?.account_id;
      if (target && !notified.has(target)) {
        notified.add(target);
        await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'reply',$4,$5,$6) ON CONFLICT(event_key) DO NOTHING`,
          [randomUUID(), target, `reply:${commentId}:${target}`, `${name} replied to you`, excerpt, postId]);
      }
    }
    if (!notified.has(ownerId)) {
      await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'comment',$4,$5,$6) ON CONFLICT(event_key) DO NOTHING`,
        [randomUUID(), ownerId, `comment:${commentId}:${ownerId}`, `${name} commented on your post`, excerpt, postId]);
      notified.add(ownerId);
    }
    // One notice per person and comment: a reply or a comment on your own post already tells you.
    for (const accountId of mentioned.filter((id) => !notified.has(id))) {
      await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'mention',$4,$5,$6) ON CONFLICT(event_key) DO NOTHING`,
        [randomUUID(), accountId, `mention:${commentId}:${accountId}`, `${name} mentioned you in a comment`, excerpt, postId]);
    }
  }

  async setLike(account: ActingAccount, idValue: unknown, like: boolean, key?: unknown) {
    const postId = uuidInput(idValue, 'Post');
    return this.db.transaction(async (client) => {
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      const post = await client.query<{ account_id: string }>(
        `SELECT account_id FROM posts p WHERE p.id=$1 AND p.status='published' AND ${postSeenSql('$2::uuid', '$3::text')} FOR SHARE`, [postId, account.accountId, linkKey(key)],
      );
      if (!post.rows[0]) throw new NotFoundException('Post not found.');
      await this.assertUnblocked(client, account.accountId, post.rows[0].account_id);
      if (like) {
        await refuseWhileHeld(client, account.accountId);
        await enforceWriteLimit(client, account, 'reaction');
        const added = await client.query('INSERT INTO post_likes(account_id, post_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING post_id', [account.accountId, postId]);
        const ownerId = post.rows[0].account_id;
        // One notice per person and post, so liking again after an unlike never repeats it (M-062).
        if (added.rows.length && ownerId !== account.accountId) {
          const name = (await client.query<{ display_name: string }>('SELECT display_name FROM accounts WHERE id=$1', [account.accountId])).rows[0]?.display_name ?? 'Someone';
          await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'like',$4,$5,$6) ON CONFLICT(event_key) DO NOTHING`,
            [randomUUID(), ownerId, `like:${account.accountId}:${postId}`, `${name} liked your post`, 'Open the post to see it.', postId]);
        }
      }
      else await client.query('DELETE FROM post_likes WHERE account_id=$1 AND post_id=$2', [account.accountId, postId]);
      const count = await client.query<{ count: string }>('SELECT count(*)::text AS count FROM post_likes WHERE post_id=$1', [postId]);
      return { liked: like, likeCount: Number(count.rows[0]?.count ?? 0) };
    });
  }

  async setSave(account: ActingAccount, idValue: unknown, save: boolean) {
    const postId = uuidInput(idValue, 'Post');
    return this.db.transaction(async (client) => {
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      // Removing an account's own bookmark needs no access to its former target.
      // Removal or a block must not trap a private save, and retries stay harmless.
      if (!save) {
        await client.query('DELETE FROM post_saves WHERE account_id=$1 AND post_id=$2', [account.accountId, postId]);
        return { saved: false };
      }
      const post = await client.query<{ account_id: string }>(
        `SELECT account_id FROM posts p WHERE p.id=$1 AND p.status='published' AND ${postSeenSql('$2')} FOR SHARE`, [postId, account.accountId],
      );
      if (!post.rows[0]) throw new NotFoundException('Post not found.');
      await this.assertUnblocked(client, account.accountId, post.rows[0].account_id);
      await enforceWriteLimit(client, account, 'reaction');
      await client.query('INSERT INTO post_saves(account_id, post_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [account.accountId, postId]);
      return { saved: true };
    });
  }

  async setAttachmentPolicy(account: ActingAccount, idValue: unknown, value: unknown) {
    const postId = uuidInput(idValue, 'Post');
    const body = objectInput(value);
    if (typeof body.allow !== 'boolean') throw new ContentValidationError('Choose whether service attachments are allowed.');
    return this.db.transaction(async (client) => {
      const plan = await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId]);
      if (!CONTROL_PLANS.has(plan.rows[0]?.plan ?? '')) throw new ForbiddenException('Pro or above is required to disable otherwise eligible service attachments.');
      const changed = await client.query(
        'UPDATE posts SET allow_service_attachments=$3,updated_at=now() WHERE id=$1 AND account_id=$2 RETURNING id', [postId, account.accountId, body.allow],
      );
      if (!changed.rows[0]) throw new NotFoundException('Post not found.');
      if (!body.allow) await client.query("UPDATE post_attachments SET status='inactive',updated_at=now() WHERE post_id=$1 AND kind='third_party_service'", [postId]);
      return { allow: body.allow };
    });
  }

  async attachOffering(account: ActingAccount, idValue: unknown, value: unknown) {
    if (await this.content.isManaged(this.db, account.accountId)) throw new ForbiddenException('Matlao-managed accounts cannot attach products or services.');
    const postId = uuidInput(idValue, 'Post');
    const body = objectInput(value);
    const offeringId = uuidInput(body.offeringId, 'Offering');
    const relevanceNote = textInput(body.relevanceNote, 'How the service relates to this post', 2000, false);
    return this.db.transaction(async (client) => {
      // Not a full lock: two authors recommending each other, or a provider taking theirs off, must not wait for one another.
      const provider = await client.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1 FOR NO KEY UPDATE', [account.accountId]);
      const plan = provider.rows[0]?.plan ?? 'Free';
      const posts = await client.query<{ account_id: string; place_id: string; allow_service_attachments: boolean; creator_plan: string }>(
        `SELECT p.account_id,p.place_id,p.allow_service_attachments,a.plan AS creator_plan FROM posts p JOIN accounts a ON a.id=p.account_id
         WHERE p.id=$1 AND p.status='published' AND p.visibility='public' FOR SHARE OF p`, [postId],
      );
      const post = posts.rows[0];
      if (!post) throw new NotFoundException('Post not found.');
      const own = post.account_id === account.accountId;
      if (own) {
        // Their own product or service, or somebody else's service they recommend (M-220).
        // The same service saved again, for instance to add that it is paid, tells nobody and is not counted as another.
        const already = (await client.query("SELECT 1 FROM post_attachments WHERE post_id=$1 AND offering_id=$2 AND kind='recommended' AND status='active'", [postId, offeringId])).rows.length > 0;
        const chosen = await chooseForPost(client, account.accountId, postId, attachInput(body));
        await enforceWriteLimit(client, account, chosen.kind === 'recommended' && !already ? 'attachment' : 'reaction');
        await tellRecommended(client, { postId });
        return { attachment: chosen };
      }
      const offerings = await client.query<{ kind: string; open: boolean }>(
        `SELECT o.kind,(o.flagged_at IS NULL AND coalesce(a.profile_status,'visible')<>'hidden') AS open FROM content_offerings o JOIN accounts a ON a.id=o.account_id
         WHERE o.id=$1 AND o.account_id=$2 AND o.status='active' FOR SHARE OF o`, [offeringId, account.accountId],
      );
      const offering = offerings.rows[0];
      if (!offering) throw new ContentValidationError('Choose an active offering owned by your current account.');
      // Nobody would see it, and its author would be told of something that is not there.
      if (!offering.open) throw new ForbiddenException('This service cannot be added to a post at the moment.');
      if (offering.kind === 'service' && plan === 'Free') {
        // Free lists a few services (M-131); only those shown to others can be attached.
        const shown = await client.query<{ shown: boolean }>("SELECT matlao_service_shown('Free',$1::uuid,$2::uuid) AS shown", [offeringId, account.accountId]);
        if (!shown.rows[0]?.shown) throw new ForbiddenException('On Free only your first services are shown. Archive one or choose a larger plan in Membership.');
      }
      if (offering.kind !== 'service') throw new ForbiddenException('Products may only be attached to their owner’s posts.');
      if (!ATTACHMENT_PLANS.has(plan)) throw new ForbiddenException('Plus or above is required to attach a service to another account’s post.');
      await this.assertUnblocked(client, account.accountId, post.account_id);
      if (CONTROL_PLANS.has(post.creator_plan) && !post.allow_service_attachments) throw new ForbiddenException('The creator does not allow service attachments on this post.');
      // A recommendation that the provider's own setting hides does not stand in the way of their adding it themselves.
      const recommended = await client.query(`SELECT 1 FROM post_attachments pa JOIN accounts a ON a.id=pa.provider_account_id
         WHERE pa.post_id=$1 AND pa.provider_account_id=$2 AND pa.kind='recommended' AND pa.status='active' AND a.recommendations_open`, [postId, account.accountId]);
      if (recommended.rows.length) throw new ConflictException('The author already recommends your service in this post.');
      if (!relevanceNote) throw new ContentValidationError('Explain how your service and its examples relate to this post.');
      const quota = allowance((await loadSettings(client)).plans, plan, 'attachmentsOnOthers');
      const used = await client.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM post_attachments WHERE provider_account_id=$1
         AND kind='third_party_service' AND status IN ('active','pending_review') AND post_id<>$2`, [account.accountId, postId],
      );
      if (Number(used.rows[0]?.count ?? 0) >= quota) throw new ForbiddenException('Your active service attachment allowance is full.');
      if (OTHER_AREAS_ONLY.has(plan)) await requireDifferentServiceAreas(client, offeringId, post.place_id);
      // M-037: an eligible plan attaches straight away. A report sends the
      // attachment, the post and the reasons to staff, who can remove it.
      const id = randomUUID();
      const result = await client.query<{ id: string; status: string; kind: string }>(
        `INSERT INTO post_attachments(id,post_id,offering_id,provider_account_id,kind,status,relevance_note)
         VALUES($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT(post_id,provider_account_id) DO UPDATE SET offering_id=excluded.offering_id,kind=excluded.kind,status=excluded.status,paid_partnership=false,
           relevance_note=excluded.relevance_note,reviewed_by=NULL,reviewed_at=NULL,updated_at=now()
         -- A service staff removed stays removed: the provider cannot simply attach it again (M-071).
         WHERE NOT (post_attachments.status='inactive' AND post_attachments.reviewed_by IS NOT NULL)
         RETURNING id,status,kind`, [id, postId, offeringId, account.accountId, 'third_party_service', 'active', relevanceNote],
      );
      if (!result.rows[0]) throw new ForbiddenException('Matlao removed your service from this post, so it cannot be attached here again.');
      // Each one tells an author, so there are only a few a day; a refusal here undoes the row above.
      await enforceWriteLimit(client, account, 'attachment');
      await tellAuthorOfService(client, result.rows[0].id);
      return { attachment: { ...result.rows[0], postId, offeringId } };
    });
  }

  async removeAttachment(account: ActingAccount, idValue: unknown) {
    const postId = uuidInput(idValue, 'Post');
    await this.db.transaction((client) => takeOff(client, account.accountId, postId));
    return { removed: true };
  }

  async attachments(idValue: unknown, viewerAccountId?: string, key?: unknown) {
    const postId = uuidInput(idValue, 'Post');
    const post = await this.content.requireAccessiblePost(postId, viewerAccountId, true, key);
    // A block in either direction hides the post's attachments and every provider the
    // viewer blocked or was blocked by, matching posts and comments (M-014).
    if (viewerAccountId && viewerAccountId !== post.account_id && await this.content.isBlocked(this.db, viewerAccountId, post.account_id)) {
      throw new NotFoundException('Post not found.');
    }
    const result = await this.db.query<{ id: string; offering_id: string; provider_account_id: string; kind: string; provider_plan: string; place_id: string; paid_partnership: boolean; recommended_by: number }>(
      `SELECT pa.id,pa.offering_id,pa.provider_account_id,pa.kind,pa.paid_partnership,
         -- How many members recommend this service in a public post of theirs.
         (SELECT count(DISTINCT rp.account_id)::int FROM post_attachments ra JOIN posts rp ON rp.id=ra.post_id JOIN accounts rc ON rc.id=rp.account_id
           WHERE ra.offering_id=pa.offering_id AND ra.kind='recommended' AND ra.status='active' AND NOT ra.paid_partnership
             AND a.recommendations_open AND rp.status='published' AND rp.visibility='public' AND rc.deactivated_at IS NULL) AS recommended_by,a.plan AS provider_plan,p.place_id
       FROM post_attachments pa JOIN posts p ON p.id=pa.post_id JOIN accounts creator ON creator.id=p.account_id
       JOIN accounts a ON a.id=pa.provider_account_id JOIN content_offerings o ON o.id=pa.offering_id
       WHERE pa.post_id=$1 AND pa.status='active' AND o.status='active'
       AND (o.kind='product' OR matlao_service_shown(a.plan,o.id,o.account_id))
       AND (a.deactivated_at IS NULL OR a.id=$2)
       AND (${authorChoiceSql('p.account_id', 'a')} OR ${providerAddedSql('a')})
       AND ($2::uuid IS NULL OR pa.provider_account_id=$2 OR NOT EXISTS(SELECT 1 FROM account_blocks vb WHERE
           (vb.blocker_account_id=$2 AND vb.blocked_account_id=pa.provider_account_id)
           OR (vb.blocker_account_id=pa.provider_account_id AND vb.blocked_account_id=$2)))
       ORDER BY CASE WHEN pa.kind='third_party_service' THEN 1 ELSE 0 END,pa.created_at,pa.id LIMIT 100`, [postId, viewerAccountId ?? null],
    );
    const same = await sameServiceAreas(this.db, result.rows.filter((row) => row.kind === 'third_party_service' && OTHER_AREAS_ONLY.has(row.provider_plan))
      .map((row) => ({ offeringId: row.offering_id, placeId: row.place_id })));
    // Whether other providers may add a service here: their button, and the author's own switch (Pro and above).
    const open = viewerAccountId ? (await this.db.query<{ open: boolean }>(
      `SELECT p.status='published' AND p.visibility='public' AND NOT (a.plan IN ('Pro','Max','Ultra') AND NOT p.allow_service_attachments) AS open
       FROM posts p JOIN accounts a ON a.id=p.account_id WHERE p.id=$1`, [postId])).rows[0]?.open === true : false;
    const items = [];
    for (const row of result.rows) {
      if (row.kind === 'third_party_service' && same.has(row.offering_id + ':' + row.place_id)) continue;
      const { offering } = await this.content.getOffering(row.offering_id, row.provider_account_id === viewerAccountId ? viewerAccountId : undefined);
      items.push({ id: row.id, postId, kind: row.kind, pinned: row.kind !== 'third_party_service', offering,
        ...(row.kind === 'recommended' && row.paid_partnership ? { paid: true } : {}), ...(row.recommended_by ? { recommendedBy: row.recommended_by } : {}) });
    }
    return { items, ...(viewerAccountId ? { othersMayAdd: open } : {}) };
  }


  private async outgoingFollowCount(client: SqlClient, accountId: string) {
    const count = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM account_follows f
       WHERE f.follower_account_id=$1
         AND NOT EXISTS (
           SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=f.follower_account_id AND b.blocked_account_id=f.followee_account_id)
              OR (b.blocker_account_id=f.followee_account_id AND b.blocked_account_id=f.follower_account_id))`,
      [accountId],
    );
    return Number(count.rows[0]?.count ?? 0);
  }

  private async followerCount(client: SqlClient, accountId: string) {
    const count = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM account_follows f
       WHERE f.followee_account_id=$1
         AND NOT EXISTS (
           SELECT 1 FROM account_blocks b
           WHERE (b.blocker_account_id=f.follower_account_id AND b.blocked_account_id=f.followee_account_id)
              OR (b.blocker_account_id=f.followee_account_id AND b.blocked_account_id=f.follower_account_id))`,
      [accountId],
    );
    return Number(count.rows[0]?.count ?? 0);
  }

  private async grantFollowGrace(client: SqlClient, accountId: string) {
    await client.query(
      `INSERT INTO account_follow_grace(account_id, until_at)
       VALUES ($1, now() + ($2::int * interval '1 hour'))
       ON CONFLICT (account_id) DO UPDATE SET until_at=excluded.until_at`,
      [accountId, FOLLOW_GRACE_HOURS],
    );
  }

  private async assertUnblocked(client: SqlClient, first: string, second: string) {
    const block = await client.query(
      `SELECT 1 FROM account_blocks WHERE (blocker_account_id=$1 AND blocked_account_id=$2)
       OR (blocker_account_id=$2 AND blocked_account_id=$1) LIMIT 1`, [first, second],
    );
    if (block.rows.length) throw new ForbiddenException('This interaction is unavailable.');
  }

  private async readComment(client: SqlClient, id: string) {
    const row = await client.query<CommentRow>(
      `SELECT c.*,a.display_name,target_actor.display_name AS reply_to_name
       FROM post_comments c JOIN accounts a ON a.id=c.account_id
       LEFT JOIN post_comments target ON target.id=c.reply_to_id
       LEFT JOIN accounts target_actor ON target_actor.id=target.account_id WHERE c.id=$1`, [id],
    );
    if (!row.rows[0]) throw new NotFoundException('Comment not found.');
    return this.commentDto(row.rows[0], undefined, (await mentionsOf(client, row.rows, row.rows[0].account_id)).get(id));
  }

  private commentDto(row: CommentRow, hiddenAuthors: Set<string> = new Set(), mentions: Mention[] = []) {
    return {
      id: row.id, parentId: row.parent_id, depth: row.depth, status: row.status,
      message: row.status === 'visible' ? row.body : null,
      mentions: row.status === 'visible' ? mentions : [],
      author: { id: row.account_id, displayName: row.display_name },
      replyTo: row.reply_to_id && !(row.reply_to_account_id && hiddenAuthors.has(row.reply_to_account_id))
        ? { id: row.reply_to_id, displayName: row.reply_to_name } : null,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }
}

type ReceiptRow = {
  id: string; source: string; kind: string; target_id: string; post_id: string | null; label: string | null; reason: string; details: string; status: string;
  resolved_by: string | null; created_at: Date | string; resolved_at: Date | string | null;
  appeal_status: string | null; appeal_reason: string | null; appeal_note: string | null; appealed_at: Date | string | null; appeal_decided_at: Date | string | null;
};

/** Report appeals (M-083): one per report, within this many days of the review. */
export const APPEAL_DAYS = 7;
export const APPEAL_MAX_LENGTH = 800;
const REPORT_SOURCES: Record<string, 'content' | 'member' | 'message'> = { post: 'content', service: 'content', comment: 'member', profile: 'member', message: 'message' };

function receiptState(row: { status: string; resolved_by: string | null }) {
  return row.resolved_by === 'author_deleted' ? 'closed' : row.status === 'pending' ? 'received' : row.status === 'reviewing' ? 'in_review' : 'reviewed';
}

function appealOpen(state: string, reviewedAt: Date | string | null, now: number) {
  if (state !== 'reviewed') return false;
  if (!reviewedAt) return true;
  return now - new Date(reviewedAt).getTime() <= APPEAL_DAYS * 86_400_000;
}
