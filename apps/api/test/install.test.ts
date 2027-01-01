import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { InstallService, CountBudget, parseInstallSettings } from '../dist/content/install.service.js';

const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const install = new InstallService(database as any);
const actor = (name: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName: name });
const member = actor('Install test member');
const moderator = actor('Install test moderator');
const administrator = actor('Install test administrator');

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0009_post_drafts.sql', '0063_post_details_v10.sql', '0010_account_profiles.sql', '0011_lookup_indexes.sql', '0012_owner_deletion.sql', '0013_article_edits.sql', '0014_article_settings.sql', '0015_moderation.sql', '0016_article_keywords.sql', '0182_transcript_versions.sql', '0017_managed_accounts.sql', '0018_live_first_articles.sql', '0019_moderation_more.sql', '0020_offering_reviews.sql', '0021_organisation_accounts.sql', '0022_seed_import.sql', '0023_media_sources.sql', '0024_small_renditions.sql', '0025_ai_controls.sql', '0026_keyword_research.sql', '0027_attachments_collection_privacy.sql', '0028_owner_deletion_more.sql', '0031_share_lists_domain_rankings.sql', '0033_audio_waveforms.sql', '0034_featured_members.sql', '0039_app_install.sql', '0050_offering_price_duration.sql', '0055_places_catalogue.sql', '0058_places_import.sql', '0133_home_visits_and_asks.sql', '0138_whatsapp_numbers.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  for (const account of [member, moderator, administrator]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [account.identityId, 'https://install.example.test', account.identityId, account.accountId, account.displayName]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator'),($2,'admin')", [moderator.identityId, administrator.identityId]);
});
after(async () => { await pg.close(); });

test('defaults match the owner rule: every part on, hidden for 7 days', async () => {
  assert.deepEqual(await install.settings(), { bar: true, moments: true, menu: true, phoneCode: true, hideDays: 7 });
});

test('install steps are counted per day without any account or address', async () => {
  await install.count({ event: 'shown', route: 'ios-safari', place: 'bar' }, 'a');
  await install.count({ event: 'shown', route: 'ios-safari', place: 'bar' }, 'b');
  await install.count({ event: 'installed', route: 'prompt', place: 'bar' }, 'a');
  await assert.rejects(install.count({ event: 'shown', route: 'ios-safari', place: 'bar', extra: 1 } as any, 'a').then(() => install.count({ event: 'nope', route: 'prompt', place: 'bar' }, 'a')), /Unknown install step/);
  await assert.rejects(install.count({ event: 'shown', route: 'Robert); DROP', place: 'bar' }, 'a'), /Unknown browser route/);
  const columns = (await sql.query("SELECT column_name FROM information_schema.columns WHERE table_name='install_counts' ORDER BY column_name")).rows.map((row: any) => row.column_name);
  assert.deepEqual(columns, ['count', 'day', 'event', 'place', 'route']);
  const view = await install.overview(moderator, undefined);
  const shown = view.totals.find((row: any) => row.event === 'shown' && row.route === 'ios-safari');
  assert.equal(shown?.count, 3);
  assert.equal(view.totals.find((row: any) => row.event === 'installed')?.count, 1);
  await assert.rejects(install.overview(member, undefined), /review role/);
});

test('one source over its hourly budget is dropped quietly', () => {
  const budget = new CountBudget(3, 1000);
  assert.deepEqual([1, 2, 3, 4].map(() => budget.allow('x', 10)), [true, true, true, false]);
  assert.equal(budget.allow('y', 10), true);
  assert.equal(budget.allow('x', 1010), true);
});

test('only admins change the switches, within 1 to 30 days, and the change is audited', async () => {
  await assert.rejects(install.updateSettings(moderator, { bar: false }), /admin role/);
  assert.throws(() => parseInstallSettings({ hideDays: 0 }), /1 to 30/);
  assert.throws(() => parseInstallSettings({ bar: 'no' }), /true or false/);
  const saved = await install.updateSettings(administrator, { bar: true, moments: false, menu: true, phoneCode: true, hideDays: 7 });
  assert.equal(saved.settings.moments, false);
  assert.equal((await install.settings()).moments, false);
  const audit = (await sql.query("SELECT metadata FROM audit_events WHERE action='admin.install_settings'")).rows[0] as any;
  assert.equal(audit.metadata.before.moments, true);
  assert.equal(audit.metadata.after.moments, false);
});

test('the install budget keys on the socket unless Cloudflare is trusted, never X-Forwarded-For', async () => {
  const { installSourceKey } = await import('../dist/content/install.controller.js');
  const request = (headers: Record<string, string>) => ({ headers, socket: { remoteAddress: '10.0.0.5' } }) as any;
  const plain = installSourceKey(request({}), {});
  // A spoofed X-Forwarded-For does not create a new budget.
  assert.equal(installSourceKey(request({ 'x-forwarded-for': '203.0.113.9' }), {}), plain);
  assert.equal(installSourceKey(request({ 'x-forwarded-for': '198.51.100.1, 10.0.0.1' }), {}), plain);
  // CF-Connecting-IP is ignored unless the deployment opts in.
  assert.equal(installSourceKey(request({ 'cf-connecting-ip': '203.0.113.9' }), {}), plain);
  assert.equal(installSourceKey(request({ 'cf-connecting-ip': '203.0.113.9' }), { AUTH_TRUST_CF_CONNECTING_IP: 'false' }), plain);
  const trusted = { AUTH_TRUST_CF_CONNECTING_IP: 'true' };
  const first = installSourceKey(request({ 'cf-connecting-ip': '203.0.113.9' }), trusted);
  assert.notEqual(first, plain);
  assert.notEqual(installSourceKey(request({ 'cf-connecting-ip': '203.0.113.10' }), trusted), first);
  // With trust on, X-Forwarded-For still does not matter and a malformed edge value falls back to the socket.
  assert.equal(installSourceKey(request({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '1.2.3.4' }), trusted), first);
  assert.equal(installSourceKey(request({ 'cf-connecting-ip': 'not-an-address' }), trusted), plain);
});
