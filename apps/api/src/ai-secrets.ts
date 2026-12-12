/**
 * AI provider keys and the automatic-articles switch that an admin sets in Matlao
 * (M-046). A value saved in Matlao wins; the server environment is the fallback.
 * Keys are sealed with MATLAO_SETTINGS_ENCRYPTION_KEY and only the worker unseals them.
 */
import { seal, unseal } from './auth/auth.crypto.js';

export type Provider = 'openai' | 'anthropic';
export const PROVIDERS: Provider[] = ['openai', 'anthropic'];
export const KEY_VARIABLE: Record<Provider, 'OPENAI_API_KEY' | 'ANTHROPIC_API_KEY'> = { openai: 'OPENAI_API_KEY', anthropic: 'ANTHROPIC_API_KEY' };
const SECRET_NAME: Record<Provider, string> = { openai: 'openai_api_key', anthropic: 'anthropic_api_key' };
const PURPOSE = 'platform-secret';
type Db = { query<T = any>(sql: string, params?: unknown[]): Promise<{ rows: T[]; rowCount?: number | null }> };

/** The settings encryption key, or null when the server has none (saving keys is then unavailable). */
export function settingsKey(env: NodeJS.ProcessEnv = process.env): Buffer | null {
  const value = env.MATLAO_SETTINGS_ENCRYPTION_KEY ?? '';
  if (!/^[A-Za-z0-9+/]{43}=$/.test(value)) return null;
  const key = Buffer.from(value, 'base64');
  return key.length === 32 && key.toString('base64') === value ? key : null;
}

/** Shape check only; the provider decides whether a key works. */
export function cleanKey(provider: Provider, value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const key = value.trim();
  if (key.length < 20 || key.length > 400 || !/^[A-Za-z0-9_-]+$/.test(key)) return null;
  if (provider === 'anthropic' ? !key.startsWith('sk-ant-') : !key.startsWith('sk-') || key.startsWith('sk-ant-')) return null;
  return key;
}

export async function saveKey(db: Db, provider: Provider, key: string, actor: string, sealKey: Buffer) {
  await db.query(`INSERT INTO platform_secrets(name,ciphertext,last4,updated_by,updated_at) VALUES($1,$2,$3,$4,now())
    ON CONFLICT(name) DO UPDATE SET ciphertext=excluded.ciphertext,last4=excluded.last4,updated_by=excluded.updated_by,updated_at=now()`,
  [SECRET_NAME[provider], seal(key, sealKey, PURPOSE + ':' + provider), key.slice(-4), actor]);
}

export async function removeKey(db: Db, provider: Provider): Promise<boolean> {
  return ((await db.query('DELETE FROM platform_secrets WHERE name=$1', [SECRET_NAME[provider]])).rowCount ?? 0) > 0;
}

export type SavedKey = { provider: Provider; last4: string; updatedAt: string; updatedBy: string | null };
export async function savedKeys(db: Db): Promise<SavedKey[]> {
  const rows = (await db.query<{ name: string; last4: string; updated_at: Date | string; display_name: string | null }>(
    'SELECT s.name,s.last4,s.updated_at,i.display_name FROM platform_secrets s LEFT JOIN identities i ON i.id=s.updated_by')).rows;
  return PROVIDERS.flatMap(provider => rows.filter(row => row.name === SECRET_NAME[provider]).map(row => ({
    provider, last4: row.last4, updatedAt: new Date(row.updated_at).toISOString(), updatedBy: row.display_name })));
}

export type AutoArticlesSetting = { enabled: boolean; updatedAt: string; updatedBy: string | null } | null;
export async function autoArticlesSetting(db: Db): Promise<AutoArticlesSetting> {
  const row = (await db.query<{ value: { enabled?: unknown }; updated_at: Date | string; display_name: string | null }>(
    "SELECT p.value,p.updated_at,i.display_name FROM platform_settings p LEFT JOIN identities i ON i.id=p.updated_by WHERE p.key='auto_articles'")).rows[0];
  if (!row || typeof row.value?.enabled !== 'boolean') return null;
  return { enabled: row.value.enabled, updatedAt: new Date(row.updated_at).toISOString(), updatedBy: row.display_name };
}

export type Source = 'matlao' | 'server' | 'none';
export type AiEnvironment = {
  env: NodeJS.ProcessEnv;
  sources: { openai: Source; anthropic: Source; autoArticles: 'matlao' | 'server' };
  server: { openai: boolean; anthropic: boolean; autoArticles: boolean };
  unreadable: Provider[];
};

/** The worker's environment with Matlao's saved values laid over the server's. */
export async function aiEnvironment(db: Db, base: NodeJS.ProcessEnv = process.env): Promise<AiEnvironment> {
  const env: NodeJS.ProcessEnv = { ...base };
  const server = { openai: Boolean(base.OPENAI_API_KEY?.trim()), anthropic: Boolean(base.ANTHROPIC_API_KEY?.trim()), autoArticles: base.MATLAO_AUTO_ARTICLES === 'true' };
  const sources: AiEnvironment['sources'] = { openai: server.openai ? 'server' : 'none', anthropic: server.anthropic ? 'server' : 'none', autoArticles: 'server' };
  const unreadable: Provider[] = [];
  const key = settingsKey(base);
  const rows = (await db.query<{ name: string; ciphertext: string }>('SELECT name,ciphertext FROM platform_secrets')).rows;
  for (const provider of PROVIDERS) {
    const row = rows.find(item => item.name === SECRET_NAME[provider]);
    if (!row) continue;
    try {
      if (!key) throw new Error('no settings key');
      env[KEY_VARIABLE[provider]] = unseal(row.ciphertext, key, PURPOSE + ':' + provider);
      sources[provider] = 'matlao';
    } catch { unreadable.push(provider); }
  }
  const auto = await autoArticlesSetting(db);
  if (auto) { env.MATLAO_AUTO_ARTICLES = auto.enabled ? 'true' : 'false'; sources.autoArticles = 'matlao'; }
  return { env, sources, server, unreadable };
}
