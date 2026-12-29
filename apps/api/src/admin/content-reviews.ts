import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService, type SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { record, reviewId, reviewText } from './admin.policy.js';
import { TARGETS, memberReasonLabel, reasonLabel, type ModerationAction, type ModerationTarget } from './moderation.policy.js';

/**
 * Another look at a staff decision, for the person whose content it was (M-146, migration 0109).
 * M-083 gave this to people who report something; this gives the same to the person reported.
 * - One request per decision, within REVIEW_DAYS, while that decision still stands.
 * - Staff keep it, or change it: the content then returns to what it was before the decision.
 * - Services on a removed post stay off it, since their owners were not asked; the member is told.
 */
export const REVIEW_DAYS = 7;
export const REVIEW_MAX_LENGTH = 800;

type ActionRow = { id: string; target_kind: ModerationTarget; target_id: string; target_account_id: string; action: ModerationAction;
  reason: string; note: string; previous_status: string; new_status: string; created_at: Date | string };
type DecisionRow = ActionRow & { label: string | null; post_id: string | null; current_status: string | null; latest: boolean;
  review_status: 'pending' | 'kept' | 'changed' | null; review_reason: string | null; review_note: string | null; review_at: Date | string | null; review_decided_at: Date | string | null };

const iso = (value: Date | string) => new Date(value).toISOString();
/** Decisions that take something away. Flags are internal; a restore gives back. */
const TAKES_AWAY = "m.action IN ('hide','return_to_draft','delete')";
/** A decision staff reversed after a request, and the restore that did it, cancel out. */
const LATEST = `NOT EXISTS(SELECT 1 FROM moderation_actions n WHERE n.target_kind=m.target_kind AND n.target_id=m.target_id
  AND n.action NOT IN ('flag','unflag') AND n.created_at>m.created_at
  AND NOT EXISTS(SELECT 1 FROM moderation_reviews u WHERE u.put_back_action_id IS NOT NULL AND n.id IN (u.action_id,u.put_back_action_id)))`;
const STATUS = `CASE m.target_kind ${Object.entries(TARGETS).map(([kind, t]) => `WHEN '${kind}' THEN (SELECT ${t.status} FROM ${t.table} WHERE id=m.target_id)`).join(' ')} END`;
/** A later decision on the same content stands and may yet be reversed: a request about it waits, or can still be made.
 *  Clearing a profile's photo and bio changes nothing that a reversal brings back, so it never counts. */
const LATER = `EXISTS(SELECT 1 FROM moderation_actions n WHERE n.target_kind=m.target_kind AND n.target_id=m.target_id
  AND n.action IN ('hide','return_to_draft','delete') AND n.created_at>m.created_at AND n.new_status=${STATUS}
  AND NOT (m.target_kind='profile' AND 'delete' IN (m.action,n.action))
  AND coalesce((SELECT u.status='pending' FROM moderation_reviews u WHERE u.action_id=n.id), n.created_at>now()-interval '${REVIEW_DAYS} days'))`;
/** Whom a request is about: the one who asks, and for a review of a service also its seller (M-193). */
const ABOUT = `(r.account_id,(SELECT v.seller_account_id FROM moderation_actions d JOIN offering_reviews v ON v.id=d.target_id WHERE d.id=r.action_id AND d.target_kind='review'))`;
/** One of these is the staff member's own account, or one they belong to, whichever account they are using now. */
const YOURS = `(EXISTS(SELECT 1 FROM identities s WHERE s.id=$1 AND s.account_id IN ${ABOUT})
  OR EXISTS(SELECT 1 FROM account_memberships s WHERE s.identity_id=$1 AND s.account_id IN ${ABOUT}))`;
/** What the content is called in a list: its own words, which only its owner and staff see. */
const LABEL = `left(CASE m.target_kind
  WHEN 'post' THEN (SELECT caption FROM posts WHERE id=m.target_id)
  WHEN 'offering' THEN (SELECT name FROM content_offerings WHERE id=m.target_id)
  WHEN 'comment' THEN (SELECT body FROM post_comments WHERE id=m.target_id)
  WHEN 'review' THEN (SELECT body FROM offering_reviews WHERE id=m.target_id)
  WHEN 'product_review' THEN (SELECT body FROM shop_product_reviews WHERE id=m.target_id)
  WHEN 'message' THEN (SELECT body FROM enquiry_messages WHERE id=m.target_id) END,200)`;
const POST = `CASE m.target_kind WHEN 'post' THEN m.target_id WHEN 'comment' THEN (SELECT post_id FROM post_comments WHERE id=m.target_id) END`;

const open = (row: { action: string; created_at: Date | string; latest: boolean; current_status: string | null; new_status: string }, now: number) =>
  row.latest && row.current_status === row.new_status && now - new Date(row.created_at).getTime() <= REVIEW_DAYS * 86_400_000;

@Injectable()
export class ContentReviewsService {
  constructor(private readonly db: DatabaseService) {}

  /** GET /api/me/content-decisions: what staff hid, returned or removed, newest first. */
  async decisions(account: ActingAccount) {
    const rows = await this.db.query<DecisionRow>(
      `SELECT m.*,${LABEL} AS label,${POST} AS post_id,${STATUS} AS current_status,${LATEST} AS latest,
         r.status AS review_status,r.reason AS review_reason,r.decision_note AS review_note,r.created_at AS review_at,r.decided_at AS review_decided_at
       FROM moderation_actions m LEFT JOIN moderation_reviews r ON r.action_id=m.id
       WHERE m.target_account_id=$1 AND ${TAKES_AWAY} ORDER BY m.created_at DESC,m.id LIMIT 100`, [account.accountId]);
    const now = Date.now();
    return { days: REVIEW_DAYS, items: rows.rows.map(row => ({
      id: row.id, kind: row.target_kind, noun: TARGETS[row.target_kind].noun, label: row.current_status === 'deleted' ? '' : row.label ?? '',
      action: row.action, reason: memberReasonLabel(row.reason), note: row.note, decidedAt: iso(row.created_at),
      stands: row.latest && row.current_status === row.new_status,
      postId: row.current_status === 'deleted' ? null : row.post_id,
      canAsk: !row.review_status && open(row, now),
      ...(row.review_status ? { review: { status: row.review_status, reason: row.review_reason ?? '', note: row.review_status === 'pending' ? null : row.review_note,
        createdAt: iso(row.review_at!), decidedAt: row.review_decided_at ? iso(row.review_decided_at) : null } } : {}),
    })) };
  }

  /** POST /api/me/content-decisions/:id/review {reason}. */
  async ask(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Decision');
    const reason = reviewText(record(value).reason, 'Why it should be looked at again', REVIEW_MAX_LENGTH);
    return this.db.transaction(async (client) => {
      const row = (await client.query<DecisionRow>(
        `SELECT m.*,${STATUS} AS current_status,${LATEST} AS latest FROM moderation_actions m WHERE m.id=$1 AND m.target_account_id=$2 AND ${TAKES_AWAY} FOR UPDATE OF m`, [id, account.accountId])).rows[0];
      if (!row) throw new NotFoundException('Decision not found.');
      if ((await client.query('SELECT 1 FROM moderation_reviews WHERE action_id=$1', [id])).rows.length) throw new ConflictException('You already asked for another look at this decision.');
      if (!row.latest || row.current_status !== row.new_status) throw new ConflictException('This has changed since the decision. Refresh to see where it stands.');
      if (!open(row, Date.now())) throw new ConflictException(`You can ask for another look within ${REVIEW_DAYS} days of the decision.`);
      const reviewId = randomUUID();
      await client.query('INSERT INTO moderation_reviews(id,action_id,account_id,reason) VALUES($1,$2,$3,$4)', [reviewId, id, account.accountId, reason]);
      await audit(client, account.identityId, account.accountId, 'content.review_asked', reviewId, { decision: id, kind: row.target_kind, contentId: row.target_id });
      return { review: { id: reviewId, status: 'pending' } };
    });
  }

  /** GET /api/admin/content-reviews: requests waiting for staff, oldest first. */
  async queue(account: ActingAccount) {
    await requireStaff(this.db, account);
    const rows = await this.db.query<DecisionRow & { review_id: string; yours: boolean; later: boolean; asked: string; asked_at: Date | string; member: string; staff: string | null; actor_identity_id: string }>(
      `SELECT m.*,${LABEL} AS label,${POST} AS post_id,${STATUS} AS current_status,${LATEST} AS latest,
         r.id AS review_id,r.reason AS asked,r.created_at AS asked_at,a.display_name AS member,i.display_name AS staff,${YOURS} AS yours,${LATER} AS later
       FROM moderation_reviews r JOIN moderation_actions m ON m.id=r.action_id JOIN accounts a ON a.id=r.account_id
       LEFT JOIN identities i ON i.id=m.actor_identity_id
       WHERE r.status='pending' ORDER BY r.created_at,r.id LIMIT 100`, [account.identityId]);
    return { items: rows.rows.map(row => ({
      id: row.review_id, kind: row.target_kind, targetId: row.target_id, noun: TARGETS[row.target_kind].noun, label: row.label ?? '', member: row.member, memberId: row.target_account_id,
      asked: row.asked, askedAt: iso(row.asked_at), before: row.previous_status, yours: row.yours, later: row.later, stands: row.latest && row.current_status === row.new_status,
      decision: { action: row.action, reason: reasonLabel(row.reason), note: row.note, staff: row.staff ?? 'Staff member', own: row.actor_identity_id === account.identityId, at: iso(row.created_at) },
    })) };
  }

  /** POST /api/admin/content-reviews/:id/decide {outcome: kept|changed, note}. */
  async decide(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Request');
    const body = record(value);
    if (body.outcome !== 'kept' && body.outcome !== 'changed') throw new BadRequestException('Choose whether the decision was kept or changed.');
    const outcome = body.outcome;
    const note = reviewText(body.note, 'Note to the member', REVIEW_MAX_LENGTH);
    return this.db.transaction(async (client) => {
      await requireStaff(client, account);
      const review = (await client.query<{ status: string; action_id: string; account_id: string }>('SELECT status,action_id,account_id FROM moderation_reviews WHERE id=$1 FOR UPDATE', [id])).rows[0];
      if (!review) throw new NotFoundException('Request not found.');
      if (review.status !== 'pending') throw new ConflictException('This request has already been decided.');
      if ((await client.query<{ yours: boolean }>(`SELECT ${YOURS} AS yours FROM moderation_reviews r WHERE r.id=$2`, [account.identityId, id])).rows[0]!.yours) throw new ForbiddenException('This is about your own content, or an account you belong to, so another staff member has to decide it.');
      const action = (await client.query<ActionRow>('SELECT * FROM moderation_actions WHERE id=$1', [review.action_id])).rows[0]!;
      // Reversing the later decision brings this one back into force; changing this now would use it up for nothing.
      if (outcome === 'changed' && (await client.query<{ later: boolean }>(`SELECT ${LATER} AS later FROM moderation_actions m WHERE m.id=$1`, [action.id])).rows[0]!.later)
        throw new ConflictException('The member has asked, or can still ask, about a later decision on this. That one has to be decided first, unless you keep this decision.');
      const result = outcome === 'changed' ? await putBack(client, account, action, note) : null;
      await client.query('UPDATE moderation_reviews SET status=$2,decided_by=$3,decided_at=now(),decision_note=$4,put_back_action_id=$5 WHERE id=$1', [id, outcome, account.identityId, note, result?.actionId ?? null]);
      await audit(client, account.identityId, review.account_id, 'admin.content_review_decided', id, { decision: action.id, kind: action.target_kind, contentId: action.target_id, outcome, note, status: result?.status ?? null });
      const noun = TARGETS[action.target_kind].noun;
      await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body) VALUES($1,$2,$3,'content_review',$4,$5) ON CONFLICT(event_key) DO NOTHING`,
        [randomUUID(), review.account_id, `content-review:${id}`, outcome === 'changed' ? `We changed our decision on your ${noun}` : `We looked at your ${noun} again and kept the decision`,
          result ? `${result.message} ${note}` : note]);
      return { review: { id, status: outcome }, putBack: result?.putBack ?? false };
    });
  }
}

/** Returns the content to what it was before the decision, when that is still possible. */
async function putBack(client: SqlClient, account: ActingAccount, action: ActionRow, note: string): Promise<{ putBack: boolean; status: string | null; message: string; actionId?: string }> {
  const { target_kind: kind, target_id: id } = action;
  const target = TARGETS[kind];
  // A deleted profile photo and bio were cleared, not hidden, so there is nothing to bring back.
  if (kind === 'profile' && action.action === 'delete') return { putBack: false, status: null, message: 'Your old photo and bio were not kept, so please add them again.' };
  // Waits for an account deletion that is under way. Nothing of a deleted account comes back.
  const deleted = await client.query<{ completed_at: Date | null }>('SELECT completed_at FROM account_deletions WHERE account_id=$1 FOR SHARE', [action.target_account_id]);
  if (deleted.rows.some(item => item.completed_at)) return { putBack: false, status: null, message: 'The account was deleted, so nothing was put back.' };
  // The worker locks its job before touching a post. Keep the same order here.
  if (kind === 'post') await client.query("SELECT id FROM jobs WHERE kind='publish-post' AND payload->>'postId'=$1 ORDER BY id FOR UPDATE", [id]);
  const row = (await client.query<{ status: string; version: number }>(`SELECT ${target.status} AS status,${target.version} AS version FROM ${target.table} WHERE id=$1 FOR UPDATE`, [id])).rows[0];
  const latest = (await client.query<{ latest: boolean }>(`SELECT ${LATEST} AS latest FROM moderation_actions m WHERE m.id=$1`, [action.id])).rows[0]!.latest;
  if (!row || !latest || row.status !== action.new_status) return { putBack: false, status: row?.status ?? null, message: `Your ${target.noun} has changed or been deleted since, so nothing was put back.` };
  if (kind === 'post') {
    const missing = await client.query(
      `SELECT 1 FROM posts p WHERE p.id=$1 AND ((p.narration_asset_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM media_assets m WHERE m.id=p.narration_asset_id AND m.status='ready'))
         OR EXISTS(SELECT 1 FROM post_media pm JOIN media_assets m ON m.id=pm.asset_id WHERE pm.post_id=p.id AND m.status<>'ready'))`, [id]);
    if (missing.rows.length) return { putBack: false, status: row.status, message: 'Its photos or recording were deleted since, so the post can’t be put back. You can post it again.' };
    const collection = await client.query('SELECT 1 FROM collections WHERE id=(SELECT collection_id FROM posts WHERE id=$1) AND deleted_at IS NULL FOR SHARE', [id]);
    if (!collection.rows.length) return { putBack: false, status: row.status, message: 'Its collection was deleted since, so the post can’t be put back. You can post it again.' };
  }
  // Publishing stopped when the post was removed, so one that was still being processed goes to staff review.
  const status = kind === 'post' && action.previous_status === 'processing' ? 'needs_review' : action.previous_status;
  // While an account is deactivated its profile stays hidden; it shows again when the account comes back.
  const paused = kind === 'profile' && (await client.query("UPDATE accounts SET deactivated_profile_status=$2,profile_version=profile_version+1 WHERE id=$1 AND deactivated_at IS NOT NULL RETURNING id", [id, status])).rows.length > 0;
  if (!paused) await client.query(`UPDATE ${target.table} SET ${target.status}=$2,${target.version}=${target.version}+1${target.touch ? ',updated_at=now()' : ''}${kind === 'post' ? ',processing_message=NULL' : ''} WHERE id=$1`, [id, status]);
  const restored = await client.query<{ id: string }>(`INSERT INTO moderation_actions(target_kind,target_id,target_account_id,action,reason,note,previous_status,new_status,actor_identity_id)
    VALUES($1,$2,$3,'restore','other',$4,$5,$6,$7) RETURNING id`, [kind, id, action.target_account_id, note, row.status, status, account.identityId]);
  await audit(client, account.identityId, action.target_account_id, 'moderation.restore', id, { kind, note, from: row.status, to: status, version: row.version + 1, review: true });
  const services = action.action === 'delete' && (kind === 'post' || kind === 'offering')
    ? (await client.query(`SELECT 1 FROM post_attachments WHERE ${kind === 'post' ? 'post_id' : 'offering_id'}=$1 AND status='inactive' AND updated_at=(SELECT created_at FROM moderation_actions WHERE id=$2) LIMIT 1`, [id, action.id])).rows.length > 0 : false;
  const where = paused ? 'It shows again when your account is active.'
    : status === 'hidden' ? 'It is no longer removed, but it is still hidden from public view.'
    : status === 'returned' ? 'It is no longer removed, but it is still back in draft.'
    : status === 'needs_review' ? 'It is back with our team to be checked before it goes live.'
    : status === 'failed' ? 'It is no longer removed, but publishing it had failed.'
    : 'It is back where it was.';
  return { putBack: true, status, actionId: restored.rows[0]!.id, message: where + (services ? kind === 'post' ? ' Products and services need to be added to the post again.' : ' It needs to be added to your posts again.' : '') };
}

async function requireStaff(client: Pick<SqlClient, 'query'>, account: ActingAccount) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role IN ('admin','moderator')", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao review role is required.');
}

async function audit(client: SqlClient, actorId: string, accountId: string, action: string, resourceId: string, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)', [randomUUID(), actorId, accountId, action, resourceId, JSON.stringify(metadata)]);
}
