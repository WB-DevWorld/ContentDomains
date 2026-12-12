// Stores price checks and applies published prices to the admin's settings (M-032).
// Used by the admin "Check prices now" button and by the worker's daily check.
import type { SqlClient } from '../database.js';
import { storedArticleSettings } from './settings.js';
import { loadAiControls } from './ai-controls.js';
import { applyPrices, checkPrices, type PriceCheck } from './price-check.js';

type Database = { query: SqlClient['query']; transaction<T>(work: (client: SqlClient) => Promise<T>): Promise<T> };

export async function storedPriceCheck(db: Pick<SqlClient, 'query'>): Promise<(PriceCheck & { applied?: string[]; held?: string[]; automatic?: boolean }) | null> {
  const row = (await db.query<{ value: PriceCheck }>("SELECT value FROM platform_settings WHERE key='ai_price_check'")).rows[0];
  return row?.value ?? null;
}

async function saveSetting(client: SqlClient, key: string, value: unknown, actor: string | null) {
  await client.query(`INSERT INTO platform_settings(key,value,version,updated_by,updated_at) VALUES($1,$2::jsonb,1,$3,now())
    ON CONFLICT(key) DO UPDATE SET value=excluded.value,version=platform_settings.version+1,updated_by=excluded.updated_by,updated_at=now()`, [key, JSON.stringify(value), actor]);
}

/** Read the providers' pages and store the comparison. Prices are not changed. */
export async function runPriceCheck(db: Database, request?: typeof fetch) {
  const articles = storedArticleSettings((await db.query<{ value: unknown }>("SELECT value FROM platform_settings WHERE key='articles'")).rows[0]?.value);
  const { controls } = await loadAiControls(db);
  const check = await checkPrices(articles, controls, request);
  await db.transaction(client => saveSetting(client, 'ai_price_check', check, null));
  return check;
}

/**
 * Apply the stored check's published prices. With `automatic`, large changes are held
 * for an admin. Only prices from the server's own check are used, never browser values.
 */
export async function applyStoredPrices(client: SqlClient, options: { automatic: boolean; keys?: string[]; actor: string | null }) {
  const check = await storedPriceCheck(client);
  if (!check) return { applied: [] as string[], held: [] as string[] };
  await client.query("SELECT key FROM platform_settings WHERE key IN ('articles','ai_controls') FOR UPDATE");
  const articlesRow = (await client.query<{ value: unknown }>("SELECT value FROM platform_settings WHERE key='articles'")).rows[0];
  const articles = storedArticleSettings(articlesRow?.value);
  const { controls } = await loadAiControls(client);
  const result = applyPrices(check, articles, controls, options);
  if (result.applied.some(key => !key.startsWith('image:'))) await saveSetting(client, 'articles', result.articles, options.actor);
  if (result.applied.some(key => key.startsWith('image:'))) await saveSetting(client, 'ai_controls', result.controls, options.actor);
  await saveSetting(client, 'ai_price_check', { ...check, applied: result.applied, held: result.held, automatic: options.automatic, appliedAt: new Date().toISOString() }, options.actor);
  return { applied: result.applied, held: result.held };
}

/** The worker's daily check: only when an admin turned it on, at most once a day. */
export async function dailyPriceCheck(db: Database, request?: typeof fetch, now = new Date()) {
  const { controls } = await loadAiControls(db);
  if (!controls.autoUpdatePrices) return null;
  const last = await storedPriceCheck(db);
  if (last && now.getTime() - Date.parse(last.checkedAt) < 24 * 60 * 60 * 1000) return null;
  await runPriceCheck(db, request);
  return db.transaction(client => applyStoredPrices(client, { automatic: true, actor: null }));
}
