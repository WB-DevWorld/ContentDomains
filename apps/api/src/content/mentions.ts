import type { SqlClient } from '../database.js';
import { postSeenSql } from './privacy.js';

/** Agent choice, open to change: the most people one comment can name (M-146). */
export const MAX_MENTIONS = 5;
export type Mention = { handle: string; accountId: string };

const MENTION = /(?<![\p{L}\p{N}_@/])@([a-z][a-z0-9_]{2,29})(?![a-z0-9_])/giu;

/** The handles a text names, in order, each once. An email address or a link names nobody. */
export function handlesIn(text: string): string[] {
  return [...new Set([...text.matchAll(MENTION)].map((match) => match[1]!.toLowerCase()))].slice(0, MAX_MENTIONS);
}

const blocked = (one: string, other: string) => `EXISTS(SELECT 1 FROM account_blocks b
  WHERE (b.blocker_account_id=${one} AND b.blocked_account_id=${other}) OR (b.blocker_account_id=${other} AND b.blocked_account_id=${one}))`;
const SHOWN = "a.deactivated_at IS NULL AND coalesce(a.profile_status,'visible')<>'hidden'";

/**
 * Records who a new comment names. Only someone who can open the post counts, and never across a
 * block with the writer or the post's owner; any other @name stays plain text.
 */
export async function saveMentions(client: SqlClient, commentId: string, authorId: string, postId: string, text: string): Promise<string[]> {
  const handles = handlesIn(text);
  if (!handles.length) return [];
  const saved = await client.query<{ account_id: string }>(
    `INSERT INTO comment_mentions(comment_id,account_id,handle)
     SELECT $1,a.id,lower(a.handle) FROM accounts a JOIN posts p ON p.id=$3
     WHERE lower(a.handle)=ANY($4::text[]) AND ${SHOWN} AND ${postSeenSql('a.id')}
       AND NOT ${blocked('a.id', '$2::uuid')} AND NOT ${blocked('a.id', 'p.account_id')}
     RETURNING account_id`, [commentId, authorId, postId, handles]);
  return saved.rows.map((row) => row.account_id);
}

/** Who the comments name, for one viewer: nobody they blocked, or who blocked them, and nobody whose profile is closed. */
export async function mentionsOf(client: Pick<SqlClient, 'query'>, comments: { id: string; body: string }[], viewerId?: string): Promise<Map<string, Mention[]>> {
  const found = new Map<string, Mention[]>();
  const ids = comments.filter((comment) => comment.body.includes('@')).map((comment) => comment.id);
  if (!ids.length) return found;
  const rows = await client.query<{ comment_id: string; account_id: string; handle: string }>(
    `SELECT m.comment_id,m.account_id,m.handle FROM comment_mentions m JOIN accounts a ON a.id=m.account_id
     WHERE m.comment_id=ANY($1::uuid[]) AND ${SHOWN} AND ($2::uuid IS NULL OR NOT ${blocked('a.id', '$2::uuid')})
     ORDER BY m.handle`, [ids, viewerId ?? null]);
  for (const row of rows.rows) found.set(row.comment_id, [...(found.get(row.comment_id) ?? []), { handle: row.handle, accountId: row.account_id }]);
  return found;
}
