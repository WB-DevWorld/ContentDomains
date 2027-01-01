import { ConflictException, ForbiddenException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { allowance, loadSettings } from '../billing/plan-settings.js';
import { articlesWritten } from '../billing/monthly-use.js';
import { DatabaseService, type SqlClient } from '../database.js';
import { aiBlock } from '../enrichment/ai-controls.js';
import type { ActingAccount } from './content.service.js';
import { ContentValidationError, objectInput, textInput, uuidInput } from './content.policy.js';
import { enforceWriteLimit, reserveAiArticle } from './write-limits.js';

// What the AI heard in a voice note and what its creator corrected (M-233). The AI's text is kept as
// it was made and is never changed. posts.creator_transcript is the creator's own text, and
// posts.narration_transcript the one everybody sees: the creator's whenever there is one.

type Query = Pick<SqlClient, 'query'>;
export type TranscriptSource = 'ai' | 'creator' | 'staff';
type Version = { id: string; asset_id: string; source: TranscriptSource; transcript: string; created_at: Date | string | null };
/** The same limit as the Studio field (M-105). */
export const MAXIMUM_TRANSCRIPT = 16000;
/** How many earlier versions the creator is shown. All are kept. */
const SHOWN_VERSIONS = 20;

/** Names the words somebody opened. The post's own version also changes when its article is ready, which is no conflict. */
const markOf = (transcript: string | null) => createHash('sha256').update(transcript ?? '').digest('hex').slice(0, 16);

const iso = (value: Date | string | null) => (value ? new Date(value).toISOString() : null);

/** Keeps the AI's own text, once for each recording. Answers with the one that is kept. */
export async function keepOriginal(client: Query, assetId: string, transcript: string, made: { model?: string; costUsd?: number } = {}): Promise<void> {
  await client.query(
    `INSERT INTO transcript_versions(asset_id,source,transcript,model,estimated_cost_usd) SELECT id,'ai',$2,$3,$4 FROM media_assets WHERE id=$1 AND status<>'deleted'
     ON CONFLICT (asset_id) WHERE source='ai' DO NOTHING`, [assetId, transcript, made.model ?? null, made.costUsd ?? null]);
}

/** One more version of a post's words, by its creator or by staff. */
export async function keepVersion(client: Query, postId: string, assetId: string, source: 'creator' | 'staff', transcript: string, identityId: string | null): Promise<void> {
  await client.query('INSERT INTO transcript_versions(asset_id,post_id,source,transcript,actor_identity_id) VALUES($1,$2,$3,$4,$5)', [assetId, postId, source, transcript, identityId]);
}

async function versionsOf(client: Query, postId: string, assetId: string): Promise<Version[]> {
  return (await client.query<Version>(
    `SELECT id,asset_id,source,transcript,created_at FROM transcript_versions WHERE asset_id=$1 AND (post_id=$2 OR post_id IS NULL)
     ORDER BY created_at DESC NULLS LAST,id`, [assetId, postId])).rows;
}

export type ArticleWords = {
  /** What the AI heard, or the only words there are. */
  transcript: string;
  /** The words shown on the post, when they differ from what the AI heard. */
  correctedTranscript?: string;
  originalId: string | null;
  shownId: string | null;
};

/**
 * The words an article is written from, as they stand at this moment. Ask for them right before the
 * writer starts: a later correction never changes an article that is being written.
 */
export async function articleWords(client: Query, postId: string): Promise<ArticleWords> {
  const post = (await client.query<{ narration_asset_id: string | null; shown: string | null }>(
    'SELECT narration_asset_id,coalesce(narration_transcript,creator_transcript) AS shown FROM posts WHERE id=$1', [postId])).rows[0];
  if (!post?.narration_asset_id) return { transcript: '', originalId: null, shownId: null };
  const versions = await versionsOf(client, postId, post.narration_asset_id);
  const original = versions.find(version => version.source === 'ai');
  const shown = post.shown?.trim() || undefined;
  // The newest version with these words: a creator who agreed with the AI has one of their own.
  const shownId = (shown && versions.find(version => version.transcript.trim() === shown)?.id) || original?.id || null;
  const transcript = original?.transcript ?? shown ?? '';
  return { transcript, ...(shown && shown !== transcript.trim() ? { correctedTranscript: shown } : {}), originalId: original?.id ?? null, shownId };
}

/** Text from before versions were kept: saved before the first correction replaces it, without a time. */
async function keepEarlierText(client: Query, post: { id: string; narration_asset_id: string; narration_transcript: string | null; creator_transcript: string | null }) {
  const kept = (await versionsOf(client, post.id, post.narration_asset_id)).map(version => version.transcript.trim());
  // Both, when staff published other words than the creator had typed.
  for (const text of new Set([post.creator_transcript, post.narration_transcript])) {
    if (!text?.trim() || kept.includes(text.trim())) continue;
    const staff = text !== post.creator_transcript && (await client.query(
      `SELECT 1 FROM post_reviews WHERE post_id=$1 UNION ALL SELECT 1 FROM audit_events WHERE action='staff.transcript_added' AND resource_id=$2 LIMIT 1`, [post.id, post.id])).rows.length > 0;
    const source: TranscriptSource = text === post.creator_transcript ? 'creator' : staff ? 'staff' : 'ai';
    await client.query(`INSERT INTO transcript_versions(asset_id,post_id,source,transcript,created_at) VALUES($1,$2,$3,$4,NULL) ON CONFLICT DO NOTHING`,
      [post.narration_asset_id, source === 'ai' ? null : post.id, source, text]);
  }
}

/**
 * For the owner's own post page: whose words are shown, and whether the AI's article was written
 * before the newest correction, so that they are offered a new one.
 */
export async function transcriptState(client: Query, postId: string) {
  const row = (await client.query<{ shown: string | null; own: boolean; corrected_at: Date | string | null; newest: string | null; newest_text: string | null; used: string | null; used_text: string | null; origin: string | null; has_article: boolean; regeneration: string | null; paid: boolean }>(
    `SELECT p.narration_transcript AS shown,(p.creator_transcript IS NOT NULL AND p.creator_transcript=p.narration_transcript) AS own,
       mine.created_at AS corrected_at,mine.id AS newest,mine.transcript AS newest_text,written.transcript_id AS used,
       -- Articles from before versions were kept were written from what the AI heard.
       coalesce(used.transcript,(SELECT transcript FROM transcript_versions WHERE asset_id=p.narration_asset_id AND source='ai')) AS used_text,
       p.article_origin AS origin,p.article IS NOT NULL AS has_article,p.article_regeneration AS regeneration,
       -- Only a new article already asked for after this correction can be tried again without using more of the month.
       EXISTS(SELECT 1 FROM usage_events WHERE event_key='post:'||p.id||':ai-rewrite:'||mine.id) AS paid
     FROM posts p
     LEFT JOIN LATERAL (SELECT id,transcript,created_at FROM transcript_versions WHERE post_id=p.id AND source='creator' ORDER BY created_at DESC NULLS LAST,id LIMIT 1) mine ON true
     LEFT JOIN LATERAL (SELECT transcript_id FROM article_versions WHERE post_id=p.id AND source IN ('ai','regenerated') ORDER BY created_at DESC,id DESC LIMIT 1) written ON true
     LEFT JOIN transcript_versions used ON used.id=written.transcript_id
     WHERE p.id=$1 AND p.narration_asset_id IS NOT NULL`, [postId])).rows[0];
  if (!row) return null;
  // Agreeing with the words the article was written from changes nothing in it, nor does a text that isn't the one shown.
  const behind = row.own && row.has_article && row.origin === 'ai_assisted' && row.newest !== null && row.newest !== row.used && row.newest_text?.trim() !== row.used_text?.trim();
  return {
    newestId: row.newest,
    view: {
      writtenBy: !row.shown ? null : row.own ? 'creator' as const : 'matlao' as const,
      ...(row.own && row.corrected_at ? { correctedAt: iso(row.corrected_at) } : {}),
      ...(behind ? { articleBehind: true } : {}),
      ...(row.regeneration === 'pending' ? { articleRewriting: true } : behind && row.paid && row.regeneration === 'failed' ? { articleRewriteFailed: true } : {}),
    },
  };
}

type OwnPost = { id: string; version: number; status: string; narration_asset_id: string | null; narration_transcript: string | null; creator_transcript: string | null;
  article: string | null; article_status: string | null; article_regeneration: string | null };

@Injectable()
export class TranscriptService {
  constructor(private readonly db: DatabaseService) {}

  private async ownPost(client: Query, account: ActingAccount, id: string, lock: boolean): Promise<OwnPost & { narration_asset_id: string }> {
    const post = (await client.query<OwnPost>(
      `SELECT id,version,status,narration_asset_id,narration_transcript,creator_transcript,article,article_status,article_regeneration
       FROM posts WHERE id=$1 AND account_id=$2 AND status<>'deleted'${lock ? ' FOR UPDATE' : ''}`, [id, account.accountId])).rows[0];
    if (!post) throw new NotFoundException('Post not found.');
    if (!post.narration_asset_id) throw new ContentValidationError('This post has no voice note.');
    return post as OwnPost & { narration_asset_id: string };
  }

  /** GET /posts/:id/transcript: everything its creator needs to check the words. Nobody else can read it. */
  async read(account: ActingAccount, idValue: unknown) {
    const id = uuidInput(idValue, 'Post');
    const post = await this.ownPost(this.db, account, id, false);
    const versions = await versionsOf(this.db, id, post.narration_asset_id);
    const original = versions.find(version => version.source === 'ai');
    const view = (version: Version) => ({ id: version.id, writtenBy: version.source === 'staff' ? 'matlao' : version.source, transcript: version.transcript, createdAt: iso(version.created_at) });
    return {
      mark: markOf(post.narration_transcript), transcript: post.narration_transcript ?? '',
      // Older posts: until the first correction, the text shown is the original.
      original: original ? view(original) : null,
      versions: versions.slice(0, SHOWN_VERSIONS).map(view),
    };
  }

  /** PATCH /posts/:id/transcript {mark,transcript}: the creator's words become the ones everybody sees. */
  async correct(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuidInput(idValue, 'Post');
    const body = objectInput(value);
    const transcript = textInput(body.transcript, 'The transcript', MAXIMUM_TRANSCRIPT);
    if (typeof body.mark !== 'string') throw new ContentValidationError('Open the transcript again before correcting it.');
    return this.db.transaction(async (client) => {
      const post = await this.ownPost(client, account, id, true);
      if (post.status !== 'published') throw new ContentValidationError('You can correct the transcript once your post is live.');
      // The same words again, such as a second press after a lost answer.
      if (post.creator_transcript === transcript && post.narration_transcript === transcript) return { saved: true };
      if (markOf(post.narration_transcript) !== body.mark) throw new ConflictException('The words of this voice note changed since you opened them.');
      await keepEarlierText(client, post as OwnPost & { narration_asset_id: string });
      await keepVersion(client, id, post.narration_asset_id, 'creator', transcript, account.identityId);
      await client.query('UPDATE posts SET creator_transcript=$2,narration_transcript=$2,version=version+1,updated_at=now() WHERE id=$1', [id, transcript]);
      // Without the words: audit records cannot be erased later (M-177).
      await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
        [randomUUID(), account.identityId, account.accountId, 'post.transcript_corrected', id, JSON.stringify({ characters: transcript.length })]);
      return { saved: true };
    });
  }

  /**
   * POST /posts/:id/article/rewrite {version}: the creator asks for a new article after correcting the
   * words. Nothing is rewritten by itself. The current article stays until the new one is ready.
   */
  async rewriteArticle(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = uuidInput(idValue, 'Post');
    const body = objectInput(value);
    if (typeof body.version !== 'number' || !Number.isSafeInteger(body.version)) throw new ContentValidationError('Reload the post before asking for a new article.');
    return this.db.transaction(async (client) => {
      const owner = (await client.query<{ plan: string; managed: boolean }>('SELECT plan,managed FROM accounts WHERE id=$1 FOR NO KEY UPDATE', [account.accountId])).rows[0];
      const post = await this.ownPost(client, account, id, true);
      if (post.status !== 'published' || !post.article) throw new ContentValidationError('You can ask for a new article once your post has one.');
      if (post.article_regeneration === 'pending' || post.article_status === 'writing') throw new ConflictException('A new article is already being written.');
      if (post.version !== body.version) throw new ConflictException('This post changed in another tab. Reload it before asking for a new article.');
      const state = await transcriptState(client, id);
      if (!state?.view.articleBehind) throw new ConflictException('Your article already uses your newest words.');
      if (await aiBlock(client, 'rewrites')) throw new ConflictException('New articles are paused at the moment. Your article is unchanged. Please try again later.');
      const key = `post:${id}:ai-rewrite:${state.newestId}`;
      // Trying again for the same correction uses nothing more of the month.
      const counted = (await client.query('SELECT 1 FROM usage_events WHERE event_key=$1', [key])).rows.length > 0;
      if (!counted && owner?.managed !== true) {
        const limit = allowance((await loadSettings(client)).plans, owner!.plan, 'articleGenerations');
        if (await articlesWritten(client, account.accountId) >= limit) throw new ContentValidationError(`Your plan’s AI-written articles for this month are used (${limit}). You can edit the article yourself, or see Membership for more.`, 'article_allowance');
      }
      if (!(await reserveAiArticle(client, account.accountId))) throw new ConflictException('You reached today’s limit of AI-written articles. Please try again tomorrow.');
      if (!counted) await client.query("INSERT INTO usage_events(id,account_id,event_key,kind,quantity) VALUES($1,$2,$3,'ai_article',1)", [randomUUID(), account.accountId, key]);
      const latest = (await client.query<{ id: string }>('SELECT id FROM article_versions WHERE post_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1', [id])).rows[0]?.id ?? null;
      // An approval or edit after this moment wins over the new article.
      const lock = (await client.query<{ at: string }>("SELECT coalesce(extract(epoch FROM creator_locked_at)::text,'') AS at FROM posts WHERE id=$1", [id])).rows[0]!.at;
      await client.query("UPDATE posts SET article_regeneration='pending',article_regeneration_message=NULL,version=version+1,updated_at=now() WHERE id=$1", [id]);
      await client.query("INSERT INTO jobs(id,kind,payload) VALUES($1,'regenerate-article',$2::jsonb)", [randomUUID(), JSON.stringify({ postId: id, requestedBy: account.identityId, byCreator: 'yes', replaces: latest, lockedAt: lock })]);
      return { queued: true, version: post.version + 1 };
    });
  }

  private async ownRecording(client: Query, account: ActingAccount, id: string) {
    const asset = (await client.query<{ id: string; status: string }>(
      "SELECT id,status FROM media_assets WHERE id=$1 AND account_id=$2 AND kind='audio' AND status<>'deleted'", [id, account.accountId])).rows[0];
    if (!asset) throw new NotFoundException('Recording not found.');
    return asset;
  }

  /** GET /media/:id/transcript: what the AI heard in the creator's own recording, before it is on a post. */
  async heard(account: ActingAccount, idValue: unknown, client: Query = this.db) {
    const id = uuidInput(idValue, 'Recording');
    await this.ownRecording(client, account, id);
    const original = (await client.query<{ transcript: string }>("SELECT transcript FROM transcript_versions WHERE asset_id=$1 AND source='ai'", [id])).rows[0];
    if (original) return { state: 'ready' as const, transcript: original.transcript };
    const job = (await client.query<{ status: string; payload: Record<string, unknown> }>(
      "SELECT status,payload FROM jobs WHERE kind='transcribe-narration' AND payload->>'assetId'=$1 ORDER BY created_at DESC LIMIT 1", [id])).rows[0];
    if (!job) return { state: 'none' as const };
    if (job.payload.noSpeech) return { state: 'no_speech' as const };
    if (job.status === 'running') return { state: 'working' as const };
    // A provider that is out of credit can take hours; the person is not kept waiting for it.
    if (job.status === 'failed' || job.status === 'blocked' || job.status === 'completed' || job.payload.limitPauses) return { state: 'unavailable' as const };
    return { state: 'working' as const };
  }

  /** POST /media/:id/transcript: the creator asks to see the words before posting. Made once for a recording. */
  async listen(account: ActingAccount, idValue: unknown) {
    const id = uuidInput(idValue, 'Recording');
    return this.db.transaction(async (client) => {
      const owner = (await client.query<{ plan: string; managed: boolean }>('SELECT plan,managed FROM accounts WHERE id=$1 FOR NO KEY UPDATE', [account.accountId])).rows[0];
      const asset = await this.ownRecording(client, account, id);
      const now = await this.heard(account, id, client);
      if (now.state !== 'none' && now.state !== 'unavailable') return now;
      if (asset.status !== 'ready') throw new ConflictException('Your recording is still being checked. Try again in a moment.');
      await enforceWriteLimit(client, account, 'draft');
      const later = 'The AI can’t write your words down right now. You can type them yourself, or post and correct them afterwards.';
      if (await aiBlock(client, 'articles')) throw new ConflictException(later);
      if (owner?.managed !== true && await articlesWritten(client, account.accountId) >= allowance((await loadSettings(client)).plans, owner!.plan, 'articleGenerations')) {
        throw new ForbiddenException('Your plan’s AI writing for this month is used. You can type the words yourself.');
      }
      if (!(await reserveAiArticle(client, account.accountId, undefined, 'ai_transcript'))) throw new HttpException({ error: 'rate_limited', message: 'You have checked as many recordings as you can today. You can type the words yourself, or post and correct them afterwards.' }, 429);
      // One that is still waiting for the provider goes on by itself; it must not be paid for twice.
      const waiting = await client.query("UPDATE jobs SET status='pending',available_at=now(),payload=payload-'limitPauses',updated_at=now() WHERE kind='transcribe-narration' AND payload->>'assetId'=$1 AND status IN ('pending','blocked') RETURNING id", [id]);
      if (!waiting.rows.length) await client.query("INSERT INTO jobs(id,kind,payload) SELECT $1,'transcribe-narration',$2::jsonb WHERE NOT EXISTS (SELECT 1 FROM jobs WHERE kind='transcribe-narration' AND payload->>'assetId'=$3 AND status='running')", [randomUUID(), JSON.stringify({ assetId: id }), id]);
      return { state: 'working' as const };
    });
  }
}
