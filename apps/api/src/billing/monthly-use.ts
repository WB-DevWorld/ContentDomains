import type { SqlClient } from '../database.js';
import { allowance, loadSettings } from './plan-settings.js';

// What an account has used of its monthly allowances (M-146). Months are calendar months in
// UTC, as for post videos. Posts being processed reserve their use; a failed
// or deleted one gives it back, except an article the AI already wrote. Curated accounts have no monthly limit here: Matlao's own staff run them.

const MONTH = "(date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')";
const COUNTED = "p.status IN ('processing','needs_review','published','removed','hidden','returned')";

export type MonthlyUse = {
  narrationMinutes: { used: number; limit: number };
  articles: { used: number; limit: number };
  videos: { used: number; limit: number };
  /** When the count starts again. */
  resetsAt: string;
};

/** Seconds of narration on this month's posts. */
export async function narrationSeconds(client: Pick<SqlClient, 'query'>, accountId: string): Promise<number> {
  const found = await client.query<{ seconds: string }>(
    `SELECT coalesce(sum(m.duration_seconds),0)::text AS seconds FROM posts p JOIN media_assets m ON m.id=p.narration_asset_id
     WHERE p.account_id=$1 AND ${COUNTED} AND p.created_at >= ${MONTH}`, [accountId]);
  return Number(found.rows[0]?.seconds ?? 0);
}

/** This month's posts whose article the AI wrote or is writing. Writing one again for the same post counts once. */
export async function articlesWritten(client: Pick<SqlClient, 'query'>, accountId: string): Promise<number> {
  const found = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM posts p WHERE p.account_id=$1 AND p.created_at >= ${MONTH}
     AND (p.article_status='writing' OR EXISTS (SELECT 1 FROM article_versions v WHERE v.post_id=p.id AND v.source='ai'))`, [accountId]);
  return Number(found.rows[0]?.n ?? 0);
}

export async function videosUsed(client: Pick<SqlClient, 'query'>, accountId: string): Promise<number> {
  const found = await client.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM post_media pm JOIN posts p ON p.id=pm.post_id JOIN media_assets m ON m.id=pm.asset_id
     WHERE p.account_id=$1 AND m.kind='video' AND p.status IN ('processing','needs_review','published','removed','hidden','returned')
     AND p.created_at >= ${MONTH}`, [accountId]);
  return Number(found.rows[0]?.n ?? 0);
}

/** GET /billing/use, and part of GET /billing/me. Null for a curated account. */
export async function monthlyUse(client: Pick<SqlClient, 'query'>, accountId: string, now = new Date()): Promise<MonthlyUse | null> {
  const account = (await client.query<{ plan: string; managed: boolean }>('SELECT plan,managed FROM accounts WHERE id=$1', [accountId])).rows[0];
  if (!account || account.managed) return null;
  const [{ plans }, seconds, articles, videos] = await Promise.all([loadSettings(client), narrationSeconds(client, accountId), articlesWritten(client, accountId), videosUsed(client, accountId)]);
  return {
    narrationMinutes: { used: Math.round(seconds / 6) / 10, limit: allowance(plans, account.plan, 'narrationMinutes') },
    articles: { used: articles, limit: allowance(plans, account.plan, 'articleGenerations') },
    videos: { used: videos, limit: allowance(plans, account.plan, 'videoPublications') },
    resetsAt: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString(),
  };
}
