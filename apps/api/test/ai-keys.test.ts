import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { AiKeysService } from '../dist/admin/ai-keys.service.js';
import { aiEnvironment, cleanKey } from '../dist/ai-secrets.js';
import { reportArticleServices } from '../dist/worker.js';

test('M-046: admins save write-only AI keys and the automatic-articles switch in Matlao', async () => {
  const db = new PGlite();
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) {
    await db.exec(await readFile(new URL(file, migrations), 'utf8'));
  }
  const wrap = (q: any) => ({ query: async (sql: string, params: unknown[] = []) => {
    const result = await q.query(sql, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } });
  const database = { ...wrap(db), transaction: async (fn: (client: any) => Promise<unknown>) => db.transaction(tx => fn(wrap(tx))) };
  const person = async (name: string, admin: boolean) => {
    const identityId = randomUUID(); const accountId = randomUUID();
    await db.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [accountId, name]);
    await db.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [identityId, 'https://iss.test', name, accountId, name]);
    if (admin) await db.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [identityId]);
    return { identityId, accountId, plan: 'Free', displayName: name };
  };
  const admin = await person('Admin', true);
  const moderator = await person('Someone', false);
  const keys = new AiKeysService(database as any);
  const openaiKey = 'sk-proj-' + 'a'.repeat(40) + 'WXYZ';
  const previous = process.env.MATLAO_SETTINGS_ENCRYPTION_KEY;
  try {
    assert.equal(cleanKey('openai', ' ' + openaiKey + ' '), openaiKey);
    assert.equal(cleanKey('openai', 'sk-ant-' + 'b'.repeat(30)), null);
    assert.equal(cleanKey('anthropic', openaiKey), null);
    assert.equal(cleanKey('openai', 'sk-has space ' + 'c'.repeat(20)), null);

    await assert.rejects(() => keys.view(moderator as any), /admin role/);
    delete process.env.MATLAO_SETTINGS_ENCRYPTION_KEY;
    await assert.rejects(() => keys.setKey(admin as any, 'openai', { key: openaiKey }), /not set up on this server/);
    process.env.MATLAO_SETTINGS_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    await assert.rejects(() => keys.setKey(admin as any, 'openai', { key: 'not-a-key' }), /starts with sk-/);
    await assert.rejects(() => keys.setKey(admin as any, 'gemini', { key: openaiKey }), /Unknown provider/);

    const saved: any = await keys.setKey(admin as any, 'openai', { key: openaiKey });
    assert.equal(saved.storageReady, true);
    assert.deepEqual(saved.keys[0].saved && { last4: saved.keys[0].saved.last4, by: saved.keys[0].saved.updatedBy }, { last4: 'WXYZ', by: 'Admin' });
    assert.ok(!JSON.stringify(saved).includes(openaiKey), 'the key never goes back to a browser');
    const stored = (await db.query<any>('SELECT ciphertext FROM platform_secrets')).rows[0];
    assert.ok(!stored.ciphertext.includes(openaiKey), 'the key is encrypted at rest');
    const audits = (await db.query<any>("SELECT action,metadata FROM audit_events WHERE resource_id='ai_keys' ORDER BY created_at")).rows;
    assert.equal(audits[0].action, 'admin.ai_key_set');
    assert.ok(!JSON.stringify(audits).includes(openaiKey), 'the audit log keeps only the last four characters');

    // The worker uses Matlao's key over the server's and reports which applies.
    const ai = await aiEnvironment(database as any, { ...process.env, OPENAI_API_KEY: 'sk-server-' + 'd'.repeat(30), MATLAO_AUTO_ARTICLES: 'false' });
    assert.equal(ai.env.OPENAI_API_KEY, openaiKey);
    assert.deepEqual(ai.sources, { openai: 'matlao', anthropic: 'none', autoArticles: 'server' });
    await reportArticleServices(database as any, { ...process.env, ANTHROPIC_API_KEY: 'sk-ant-' + 'e'.repeat(30) });
    let view: any = await keys.view(admin as any);
    assert.deepEqual(view.keys.map((k: any) => [k.provider, k.inEffect, k.serverHasKey]), [['openai', 'matlao', false], ['anthropic', 'server', true]]);
    assert.equal(view.workerCanRead, true);

    // A worker with a different settings key cannot read it and says so.
    const wrong = await aiEnvironment(database as any, { MATLAO_SETTINGS_ENCRYPTION_KEY: randomBytes(32).toString('base64') });
    assert.deepEqual([wrong.env.OPENAI_API_KEY, wrong.unreadable], [undefined, ['openai']]);

    // Automatic articles: Matlao's choice wins; null goes back to the server's setting.
    view = await keys.setAutoArticles(admin as any, { enabled: true });
    assert.equal(view.autoArticles.saved.enabled, true);
    assert.equal((await aiEnvironment(database as any, { ...process.env, MATLAO_AUTO_ARTICLES: 'false' })).env.MATLAO_AUTO_ARTICLES, 'true');
    await assert.rejects(() => keys.setAutoArticles(admin as any, { enabled: 'yes' }), /Choose on, off/);
    view = await keys.setAutoArticles(admin as any, { enabled: null });
    assert.equal(view.autoArticles.saved, null);

    await keys.setKey(admin as any, 'openai', { key: 'sk-proj-' + 'f'.repeat(40) + 'ABCD' });
    view = await keys.removeKey(admin as any, 'openai');
    assert.equal(view.keys[0].saved, null);
    await assert.rejects(() => keys.removeKey(admin as any, 'openai'), /No key is saved/);
    const actions = (await db.query<any>("SELECT action FROM audit_events WHERE resource_id='ai_keys' ORDER BY created_at")).rows.map((r: any) => r.action);
    assert.deepEqual(actions, ['admin.ai_key_set', 'admin.auto_articles_changed', 'admin.auto_articles_changed', 'admin.ai_key_replaced', 'admin.ai_key_removed']);
  } finally {
    if (previous === undefined) delete process.env.MATLAO_SETTINGS_ENCRYPTION_KEY; else process.env.MATLAO_SETTINGS_ENCRYPTION_KEY = previous;
    await db.close();
  }
});
