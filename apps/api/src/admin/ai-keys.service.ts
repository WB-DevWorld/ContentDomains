import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import type { WorkerStatus } from './article-health.js';
import { autoArticlesSetting, cleanKey, PROVIDERS, removeKey, saveKey, savedKeys, settingsKey, type Provider } from '../ai-secrets.js';

const LABEL: Record<Provider, string> = { openai: 'OpenAI', anthropic: 'Anthropic' };
const USED_FOR: Record<Provider, string> = {
  openai: 'Narration transcripts, photos made with AI and ChatGPT articles',
  anthropic: 'Claude articles',
};

/**
 * M-046: admins set AI provider keys and the automatic-articles switch in Matlao.
 * Keys are write-only: a browser only ever sees the last four characters.
 */
@Injectable()
export class AiKeysService {
  constructor(private readonly db: DatabaseService) {}

  async view(account: ActingAccount) {
    return this.db.transaction(async client => { await requireAdmin(client, account); return this.render(client); });
  }

  async setKey(account: ActingAccount, providerValue: unknown, value: unknown) {
    const provider = providerOf(providerValue);
    const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const key = cleanKey(provider, body.key);
    if (!key) throw new BadRequestException(provider === 'anthropic'
      ? 'Paste the whole Anthropic key. It starts with sk-ant- and has no spaces.'
      : 'Paste the whole OpenAI key. It starts with sk- and has no spaces.');
    const seal = settingsKey();
    if (!seal) throw new ConflictException('Saving keys in Matlao is not set up on this server yet. Ask the operator to add MATLAO_SETTINGS_ENCRYPTION_KEY.');
    return this.db.transaction(async client => {
      await requireAdmin(client, account);
      const before = (await savedKeys(client)).find(item => item.provider === provider);
      await saveKey(client, provider, key, account.identityId, seal);
      await audit(client, account, before ? 'admin.ai_key_replaced' : 'admin.ai_key_set', { provider, last4: key.slice(-4), previousLast4: before?.last4 ?? null });
      return this.render(client);
    });
  }

  async removeKey(account: ActingAccount, providerValue: unknown) {
    const provider = providerOf(providerValue);
    return this.db.transaction(async client => {
      await requireAdmin(client, account);
      const before = (await savedKeys(client)).find(item => item.provider === provider);
      if (!before || !await removeKey(client, provider)) throw new NotFoundException('No key is saved in Matlao for this provider.');
      await audit(client, account, 'admin.ai_key_removed', { provider, last4: before.last4 });
      return this.render(client);
    });
  }

  /** enabled true or false saves Matlao's choice; null goes back to the server's setting. */
  async setAutoArticles(account: ActingAccount, value: unknown) {
    const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    if (!(body.enabled === true || body.enabled === false || body.enabled === null)) throw new BadRequestException('Choose on, off or the server setting.');
    return this.db.transaction(async client => {
      await requireAdmin(client, account);
      const before = await autoArticlesSetting(client);
      if (body.enabled === null) await client.query("DELETE FROM platform_settings WHERE key='auto_articles'");
      else await client.query(`INSERT INTO platform_settings(key,value,version,updated_by,updated_at) VALUES('auto_articles',$1::jsonb,1,$2,now())
        ON CONFLICT(key) DO UPDATE SET value=excluded.value,version=platform_settings.version+1,updated_by=excluded.updated_by,updated_at=now()`,
      [JSON.stringify({ enabled: body.enabled }), account.identityId]);
      await audit(client, account, 'admin.auto_articles_changed', { from: before ? before.enabled : 'server', to: body.enabled === null ? 'server' : body.enabled });
      return this.render(client);
    });
  }

  private async render(client: SqlClient) {
    const saved = await savedKeys(client);
    const auto = await autoArticlesSetting(client);
    const worker = (await client.query<{ value: WorkerStatus }>("SELECT value FROM platform_settings WHERE key='article_worker'")).rows[0]?.value ?? null;
    return {
      // Whether this server can save keys at all, and whether the worker can read them.
      storageReady: settingsKey() !== null,
      workerCanRead: worker?.settingsKey ?? null,
      workerReportedAt: worker?.reportedAt ?? null,
      keys: PROVIDERS.map(provider => {
        const item = saved.find(entry => entry.provider === provider);
        return {
          provider, label: LABEL[provider], usedFor: USED_FOR[provider],
          saved: item ? { last4: item.last4, updatedAt: item.updatedAt, updatedBy: item.updatedBy } : null,
          serverHasKey: worker?.server ? worker.server[provider] : null,
          inEffect: worker?.sources ? worker.sources[provider] : null,
          unreadable: worker?.unreadable?.includes(provider) ?? false,
        };
      }),
      autoArticles: {
        saved: auto, server: worker?.server ? worker.server.autoArticles : null,
        inEffect: worker ? worker.autoArticles : null, source: worker?.sources?.autoArticles ?? null,
      },
    };
  }
}

function providerOf(value: unknown): Provider {
  if (value === 'openai' || value === 'anthropic') return value;
  throw new NotFoundException('Unknown provider.');
}

async function requireAdmin(client: SqlClient, account: ActingAccount) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}

async function audit(client: SqlClient, account: ActingAccount, action: string, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), account.identityId, account.accountId, action, 'ai_keys', JSON.stringify(metadata)]);
}
