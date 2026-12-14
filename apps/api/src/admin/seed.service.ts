import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import { ContentService, type ActingAccount } from '../content/content.service.js';
import { naturalBackdate } from '../content/content.policy.js';
import { record, reviewId } from './admin.policy.js';
import { IMAGE_QUALITIES, IMAGE_SIZES, imageEstimateUsd } from '../enrichment/images.js';
import { aiBlock } from '../enrichment/ai-controls.js';

const SOURCES = ['ai_external', 'owned', 'licensed', 'creator', 'upload'] as const;

const PLANS = ['Free', 'Basic', 'Plus', 'Pro', 'Max', 'Ultra'];
type Row = Record<string, unknown>;

/**
 * Stage 4 seeding of curated accounts (M-020, M-022). Imports go through the same
 * validation as the Studio: posts are created by ContentService.createPost for the
 * curated account and then follow the normal publish and AI-article pipeline. Media
 * must already be in that account's library. Nothing here writes captions, facts or
 * rankings; only what the import supplies is used.
 */
@Injectable()
export class SeedService {
  constructor(private readonly db: DatabaseService, private readonly content: ContentService) {}

  /** Up to 100 curated accounts per call; a repeated importKey returns the existing account. */
  async importAccounts(account: ActingAccount, value: unknown) {
    const rows = record(value).accounts;
    if (!Array.isArray(rows) || !rows.length || rows.length > 100) throw new BadRequestException('Send between 1 and 100 accounts.');
    return this.db.transaction(async (client) => {
      await this.requireAccountManager(client, account);
      // M-108: bulk-creating curated accounts skips the approval queue, so only admins import them.
      const admin = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
      if (!admin.rows.length) throw new ForbiddenException('Only an admin imports curated accounts. Ask an admin, or create them one at a time for approval.');
      const results: { importKey: string; id?: string; created?: boolean; error?: string }[] = [];
      for (const raw of rows) {
        const row = (raw && typeof raw === 'object' ? raw : {}) as Row;
        const importKey = typeof row.importKey === 'string' ? row.importKey.trim() : '';
        const displayName = typeof row.displayName === 'string' ? row.displayName.replace(/\s+/g, ' ').trim() : '';
        const plan = row.plan === undefined ? 'Basic' : row.plan;
        if (!importKey || importKey.length > 128) { results.push({ importKey, error: 'Give each account an import key of up to 128 characters.' }); continue; }
        if (!displayName || displayName.length > 160) { results.push({ importKey, error: 'Give each account a display name of up to 160 characters.' }); continue; }
        if (!PLANS.includes(plan as string)) { results.push({ importKey, error: 'Choose a plan.' }); continue; }
        const existing = await client.query<{ id: string }>('SELECT id FROM accounts WHERE managed_import_key=$1', [importKey]);
        if (existing.rows[0]) { results.push({ importKey, id: existing.rows[0].id, created: false }); continue; }
        const id = randomUUID();
        await client.query("INSERT INTO accounts(id,kind,display_name,plan,managed,managed_by,managed_import_key) VALUES($1,'personal',$2,$3,true,$4,$5)", [id, displayName, plan, account.identityId, importKey]);
        await this.audit(client, account.identityId, id, 'managed.account_imported', { importKey, displayName, plan });
        results.push({ importKey, id, created: true });
      }
      return { created: results.filter(item => item.created).length, results };
    });
  }

  /**
   * Up to 50 posts per call for one curated account. Each post names a collection by
   * name, a fine locality, library media and, optionally, a narration, caption,
   * hashtags, media descriptions and an original date in the last 10 months. With no
   * date, a natural one between 10 months and 2 weeks ago is chosen (M-022). Each
   * post is created or rejected on its own; a repeated clientRequestId is not
   * created twice.
   */
  async importPosts(account: ActingAccount, idValue: unknown, value: unknown, now: () => Date = () => new Date()) {
    const id = reviewId(idValue, 'Account');
    const rows = record(value).posts;
    if (!Array.isArray(rows) || !rows.length || rows.length > 50) throw new BadRequestException('Send between 1 and 50 posts.');
    const target = await this.db.transaction(async (client) => {
      await this.requireAccountManager(client, account);
      const found = await client.query<{ plan: string; display_name: string }>('SELECT plan,display_name FROM accounts WHERE id=$1 AND managed', [id]);
      if (!found.rows[0]) throw new NotFoundException('Curated account not found.');
      return found.rows[0];
    });
    const acting: ActingAccount = { identityId: account.identityId, accountId: id, plan: target.plan, displayName: target.display_name };
    const results: { clientRequestId: string; postId?: string; existing?: boolean; publishedAt?: string; error?: string }[] = [];
    for (const raw of rows) {
      const row = (raw && typeof raw === 'object' ? raw : {}) as Row;
      const clientRequestId = typeof row.clientRequestId === 'string' ? row.clientRequestId : '';
      try {
        // A retried post returns the one already created, whatever date it was given.
        const previous = clientRequestId ? await this.db.query<{ id: string; requested_published_at: Date | string | null }>(
          'SELECT id,requested_published_at FROM posts WHERE account_id=$1 AND client_request_id=$2', [id, clientRequestId]) : { rows: [] };
        if (previous.rows[0]) {
          const at = previous.rows[0].requested_published_at;
          results.push({ clientRequestId, postId: previous.rows[0].id, existing: true, ...(at ? { publishedAt: new Date(at).toISOString() } : {}) });
          continue;
        }
        const collectionName = typeof row.collection === 'string' ? row.collection : '';
        if (!collectionName.trim()) throw new BadRequestException('Name the collection for each post.');
        const { collection } = await this.content.createCollection(acting, { name: collectionName });
        const publishedAt = row.publishedAt === undefined || row.publishedAt === null ? naturalBackdate(now()).toISOString() : row.publishedAt;
        const { collection: _ignored, ...rest } = row;
        const created: any = await this.content.createPost(acting, { ...rest, collectionId: collection.id, publishedAt, rightsConfirmed: row.rightsConfirmed });
        results.push({ clientRequestId, postId: created.post?.id, publishedAt: String(publishedAt) });
      } catch (error) {
        results.push({ clientRequestId, error: error instanceof Error ? error.message : 'This post could not be imported.' });
      }
    }
    await this.db.transaction(async (client) => this.audit(client, account.identityId, id, 'managed.posts_imported', { submitted: rows.length, created: results.filter(item => item.postId && !item.existing).length }));
    return { created: results.filter(item => item.postId && !item.existing).length, results };
  }

  /**
   * Ask the AI for a realistic photo for a curated account (M-030). The worker makes
   * it and runs the ordinary media pipeline; it then appears in the account's library.
   * The prompt is kept for staff and never shown publicly.
   */
  async generateImage(account: ActingAccount, idValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Account');
    const body = record(value);
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (prompt.length < 20 || prompt.length > 4000) throw new BadRequestException('Describe the photo in 20 to 4,000 characters.');
    const size = body.size === undefined ? '1024x1536' : body.size;
    const quality = body.quality === undefined ? 'high' : body.quality;
    if (!(IMAGE_SIZES as readonly unknown[]).includes(size)) throw new BadRequestException('Choose a square, portrait or landscape photo.');
    if (!(IMAGE_QUALITIES as readonly unknown[]).includes(quality)) throw new BadRequestException('Choose medium, high or very high quality.');
    return this.db.transaction(async (client) => {
      await this.requireAccountManager(client, account);
      // Admin AI settings (M-032): no new photos while the feature is off or the budget is spent.
      const blocked = await aiBlock(client, 'images');
      if (blocked) throw new ConflictException(blocked);
      const found = await client.query('SELECT 1 FROM accounts WHERE id=$1 AND managed FOR UPDATE', [id]);
      if (!found.rows.length) throw new NotFoundException('Curated account not found.');
      const assetId = randomUUID();
      // A 4 MB reservation counts toward storage until the real size is known.
      await client.query(`INSERT INTO media_assets(id,account_id,kind,file_name,object_key,upload_key,content_type,byte_length,upload_expires_at,source,generation_prompt,generation_options,source_recorded_by)
        VALUES($1,$2,'image',$3,$4,$5,'image/png',4000000,now()+interval '7 days','ai_generated',$6,$7::jsonb,$8)`,
      [assetId, id, `ai-photo-${assetId.slice(0, 8)}.png`, `originals/${id}/${assetId}`, `incoming/${id}/${assetId}`, prompt, JSON.stringify({ size, quality }), account.identityId]);
      await client.query("INSERT INTO jobs(id,kind,payload) VALUES($1,'generate-image',$2::jsonb)", [randomUUID(), JSON.stringify({ assetId })]);
      await this.audit(client, account.identityId, id, 'managed.image_requested', { assetId, size, quality });
      return { asset: { id: assetId, status: 'pending', source: 'ai_generated', size, quality } };
    });
  }

  /** Photos made with AI for a curated account, newest first, with status and estimated cost. */
  async generatedImages(account: ActingAccount, idValue: unknown) {
    const id = reviewId(idValue, 'Account');
    return this.db.transaction(async (client) => {
      await this.requireAccountManager(client, account);
      const rows = await client.query<{ id: string; status: string; generation_prompt: string; generation_model: string | null; generation_tokens: number | null; generation_cost_usd: string | null; generation_options: Record<string, string> | null; created_at: Date | string }>(
        "SELECT id,status,generation_prompt,generation_model,generation_tokens,generation_cost_usd,generation_options,created_at FROM media_assets WHERE account_id=$1 AND source='ai_generated' ORDER BY created_at DESC LIMIT 50", [id]);
      return { items: rows.rows.map(row => ({ id: row.id, status: row.status, prompt: row.generation_prompt, model: row.generation_model, options: row.generation_options,
        // Token totals only: the image share dominates, so the estimate uses the output rate.
        estimatedCostUsd: row.generation_cost_usd !== null ? Number(row.generation_cost_usd) : row.generation_tokens ? imageEstimateUsd(0, row.generation_tokens) : null, createdAt: new Date(row.created_at).toISOString() })) };
    });
  }

  /**
   * Record where a curated account's photo came from: made with AI outside Matlao,
   * owned by Matlao, licensed (credit and licence required) or given by a creator
   * (credit required). Photos made in Matlao keep their AI source.
   */
  async recordSource(account: ActingAccount, idValue: unknown, assetValue: unknown, value: unknown) {
    const id = reviewId(idValue, 'Account');
    const assetId = reviewId(assetValue, 'Media');
    const body = record(value);
    const source = body.source;
    if (!(SOURCES as readonly unknown[]).includes(source)) throw new BadRequestException('Choose where this photo came from.');
    const clean = (input: unknown, max: number) => typeof input === 'string' && input.trim() ? input.replace(/\s+/g, ' ').trim().slice(0, max) : null;
    const credit = clean(body.credit, 200), licence = clean(body.licence, 500);
    if ((source === 'licensed' || source === 'creator') && !credit) throw new BadRequestException('Name who to credit for this photo.');
    if (source === 'licensed' && !licence) throw new BadRequestException('Record the licence for this photo.');
    return this.db.transaction(async (client) => {
      await this.requireAccountManager(client, account);
      const found = await client.query<{ source: string }>('SELECT m.source FROM media_assets m JOIN accounts a ON a.id=m.account_id WHERE m.id=$1 AND m.account_id=$2 AND a.managed FOR UPDATE OF m', [assetId, id]);
      if (!found.rows[0]) throw new NotFoundException('Media not found in this curated account.');
      if (found.rows[0].source === 'ai_generated') throw new BadRequestException('This photo was made with AI in Matlao; its source cannot change.');
      await client.query('UPDATE media_assets SET source=$2,source_credit=$3,source_licence=$4,source_recorded_by=$5,updated_at=now() WHERE id=$1', [assetId, source, credit, licence, account.identityId]);
      await this.audit(client, account.identityId, id, 'managed.media_source_recorded', { assetId, source });
      return { asset: { id: assetId, source, credit, licence } };
    });
  }

  private async requireAccountManager(client: SqlClient, account: ActingAccount) {
    const role = await client.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role='account_manager'", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao account manager role is required.');
  }

  private async audit(client: SqlClient, actorId: string, accountId: string, action: string, metadata: unknown) {
    await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)', [randomUUID(), actorId, accountId, action, accountId, JSON.stringify(metadata)]);
  }
}
