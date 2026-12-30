import { ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { SqlClient } from '../database.js';
import { ContentValidationError } from './content.policy.js';

// The one product or service the author of a post shows in it (M-220): their own, or somebody
// else's service that they recommend. A provider's own service on somebody else's post is
// 'third_party_service' and stays in content.engagement.ts.

export type AuthorChoice = { offeringId: string; paid: boolean };

/** SQL: attachment `pa` on a post by `authorId` is one its author chose and may still be shown. `o` is the offering, `owner` the alias of its owner's account. */
export const authorChoiceSql = (authorId: string, owner: string) => `(
  (pa.kind='own' AND pa.provider_account_id=${authorId} AND o.account_id=${authorId})
  OR (pa.kind='recommended' AND o.kind='service' AND o.account_id=pa.provider_account_id AND pa.provider_account_id<>${authorId}
    AND o.flagged_at IS NULL AND ${owner}.deactivated_at IS NULL AND coalesce(${owner}.profile_status,'visible')<>'hidden'
    AND NOT EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_account_id=${authorId} AND b.blocked_account_id=pa.provider_account_id)
      OR (b.blocker_account_id=pa.provider_account_id AND b.blocked_account_id=${authorId}))))`;

/** Puts the author's choice on their post, in place of an earlier one. The caller has locked the author's account. */
export async function chooseForPost(client: SqlClient, authorId: string, postId: string, choice: AuthorChoice) {
  const offering = (await client.query<{ account_id: string; kind: string; name: string; shown: boolean; open: boolean; blocked: boolean }>(
    `SELECT o.account_id,o.kind,o.name,(o.kind='product' OR matlao_service_shown(a.plan,o.id,o.account_id)) AS shown,
       (o.flagged_at IS NULL AND a.deactivated_at IS NULL AND coalesce(a.profile_status,'visible')<>'hidden') AS open,
       EXISTS (SELECT 1 FROM account_blocks b WHERE (b.blocker_account_id=$2 AND b.blocked_account_id=o.account_id) OR (b.blocker_account_id=o.account_id AND b.blocked_account_id=$2)) AS blocked
     FROM content_offerings o JOIN accounts a ON a.id=o.account_id WHERE o.id=$1 AND o.status='active' FOR SHARE OF o`, [choice.offeringId, authorId])).rows[0];
  const own = offering?.account_id === authorId;
  // One answer for hidden, blocked and gone: nobody learns from it who blocked them.
  if (!offering || (!own && (!offering.shown || !offering.open || offering.blocked))) {
    throw new ContentValidationError('This service is no longer available. Choose another, or post without one.', 'offering_unavailable');
  }
  if (own && !offering.shown) throw new ForbiddenException('On Free only your first services are shown. Archive one or choose a larger plan in Membership.');
  if (!own && offering.kind !== 'service') throw new ForbiddenException('Products may only be attached to their owner’s posts.');
  const kind = own ? 'own' : 'recommended';
  await client.query("UPDATE post_attachments SET status='inactive',updated_at=now() WHERE post_id=$1 AND kind IN ('own','recommended') AND status='active' AND provider_account_id<>$2", [postId, offering.account_id]);
  const saved = await client.query<{ id: string; status: string; kind: string }>(
    `INSERT INTO post_attachments(id,post_id,offering_id,provider_account_id,kind,status,paid_partnership)
     VALUES($1,$2,$3,$4,$5,'active',$6)
     ON CONFLICT(post_id,provider_account_id) DO UPDATE SET offering_id=excluded.offering_id,kind=excluded.kind,status='active',
       paid_partnership=excluded.paid_partnership,relevance_note='',reviewed_by=NULL,reviewed_at=NULL,updated_at=now()
     -- What staff (M-071) or the provider took off this post stays off.
     WHERE post_attachments.declined_at IS NULL AND NOT (post_attachments.status='inactive' AND post_attachments.reviewed_by IS NOT NULL)
     RETURNING id,status,kind`, [randomUUID(), postId, choice.offeringId, offering.account_id, kind, !own && choice.paid]);
  if (!saved.rows[0]) throw new ForbiddenException(own ? 'Matlao removed your service from this post, so it cannot be attached here again.' : 'This person’s services cannot be shown on this post any more. Choose another.');
  return { ...saved.rows[0], postId, offeringId: choice.offeringId };
}

/** Tells a provider, once for each post, that its author recommends a service of theirs. Only when everybody, so the provider too, can open the post. */
export async function tellRecommended(client: SqlClient, postId: string) {
  const row = (await client.query<{ provider_account_id: string; offering_id: string; name: string; author: string }>(
    `SELECT pa.provider_account_id,pa.offering_id,o.name,author.display_name AS author FROM post_attachments pa
     JOIN content_offerings o ON o.id=pa.offering_id JOIN posts p ON p.id=pa.post_id JOIN accounts author ON author.id=p.account_id
     WHERE pa.post_id=$1 AND pa.kind='recommended' AND pa.status='active' AND p.status='published' AND p.visibility='public'`, [postId])).rows[0];
  if (!row) return;
  await notify(client, row.provider_account_id, `recommended:${postId}:${row.provider_account_id}`, `${row.author} recommended your service`,
    `“${row.name}” is in their post now, with your name on it. You can take it off the post at any time, under Services.`, postId);
}

/** The author takes their choice off the post, or a provider takes their own service off somebody else's. */
export async function takeOff(client: SqlClient, accountId: string, postId: string) {
  const author = (await client.query<{ account_id: string }>('SELECT account_id FROM posts WHERE id=$1', [postId])).rows[0]?.account_id;
  if (author === accountId) {
    await client.query("UPDATE post_attachments SET status='inactive',updated_at=now() WHERE post_id=$1 AND kind IN ('own','recommended') AND status='active'", [postId]);
    return;
  }
  const mine = (await client.query<{ id: string; kind: string; status: string; name: string }>(
    `SELECT pa.id,pa.kind,pa.status,o.name FROM post_attachments pa JOIN content_offerings o ON o.id=pa.offering_id
     WHERE pa.post_id=$1 AND pa.provider_account_id=$2 FOR UPDATE OF pa`, [postId, accountId])).rows[0];
  if (!mine) return;
  // The provider's no counts also when the author took the service off a moment earlier.
  await client.query(`UPDATE post_attachments SET status='inactive',declined_at=CASE WHEN kind='recommended' THEN coalesce(declined_at,now()) ELSE declined_at END,updated_at=now()
     WHERE id=$1 AND (status<>'inactive' OR (kind='recommended' AND declined_at IS NULL))`, [mine.id]);
  if (mine.kind === 'recommended' && mine.status === 'active' && author) {
    await notify(client, author, `recommended:${mine.id}:declined`, 'A service is no longer in your post',
      `Its provider took “${mine.name}” off your post. The rest of your post stays as it is.`, postId);
  }
}

async function notify(client: SqlClient, accountId: string, key: string, title: string, body: string, postId: string) {
  await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'service_attachment',$4,$5,$6) ON CONFLICT(event_key) DO NOTHING`,
    [randomUUID(), accountId, key, title, body, postId]);
}
