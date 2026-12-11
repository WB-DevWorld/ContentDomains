import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import { ContentService, type ActingAccount } from '../content/content.service.js';
import { naturalBackdate } from '../content/content.policy.js';
import { record, reviewId } from './admin.policy.js';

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
      const results: { importKey: string; id?: string; created?: boolean; error?: string }[] = [];
      for (const raw of rows) {
        const row = (raw && typeof raw === 'object' ? raw : {}) as Row;
        const importKey = typeof row.importKey === 'string' ? row.importKey.trim() : '';
        const displayName = typeof row.displayName === 'string' ? row.displayName.replace(/\s+/g, ' ').trim() : '';
        const plan = row.plan === undefined ? 'Ultra' : row.plan;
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

  private async requireAccountManager(client: SqlClient, account: ActingAccount) {
    const role = await client.query("SELECT role FROM staff_roles WHERE identity_id=$1 AND role='account_manager'", [account.identityId]);
    if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao account manager role is required.');
  }

  private async audit(client: SqlClient, actorId: string, accountId: string, action: string, metadata: unknown) {
    await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)', [randomUUID(), actorId, accountId, action, accountId, JSON.stringify(metadata)]);
  }
}
