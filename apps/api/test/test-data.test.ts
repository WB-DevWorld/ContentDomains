import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { TestDataService } from '../dist/admin/test-data/test-data.service.js';
import { POSTS, ACCOUNTS } from '../dist/admin/test-data/catalog.js';

// Staging test data (M-082): loads every feature's samples and removes all of it again.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    let result;
    try { result = await connection.query(statement, params); } catch (e) { if (process.env.DEBUG_SQL) console.error('SQLFAIL', statement.slice(0, 200)); throw e; }
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))), pool: { end: async () => {} } };
const admin = { identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName: 'Staging admin' };
const member = { identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName: 'Not staff' };
const stored = new Map<string, number>();
const removed: string[] = [];

function service(origin = 'https://staging.matlao.com') {
  const s = new TestDataService(database as any);
  s.env = { APP_ORIGIN: origin };
  s.waitMs = 200; s.pollMs = 20;
  s.source = async (titles: string[]) => new Map(titles.filter((t) => !t.startsWith('Missing')).map((t) => [t, async () => ({ bytes: new Uint8Array([1, 2, 3, 4]), contentType: 'image/jpeg', credit: 'Someone via Wikimedia Commons', licence: 'CC BY-SA 4.0 · https://commons.wikimedia.org/wiki/File:' + t })]));
  s.store = { put: async (key: string, bytes: Uint8Array) => { stored.set(key, bytes.byteLength); }, remove: async (_db: unknown, keys: string[]) => { removed.push(...keys); } };
  return s;
}

async function counts() {
  // Histories that stay on purpose. The removal record must outlive the samples: a missing row reads as a restored backup (M-166).
  const tables = (await sql.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT IN ('audit_events','jobs','commerce_events','removal_log') ORDER BY tablename")).rows.map((r: any) => r.tablename);
  const out: Record<string, number> = {};
  for (const t of tables) out[t] = Number((await sql.query(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n);
  return out;
}

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  for (const who of [admin, member]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [who.accountId, who.displayName]);
    await sql.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,'https://accesslobby.test',$4,$2,$3)", [who.identityId, who.accountId, who.displayName, who.identityId]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [who.identityId, who.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin'),($1,'account_manager')", [admin.identityId]);
  // One real place already on staging is reused; the rest are added as test places.
  await sql.query("INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source) VALUES($1,'Osu','Accra','GH','locality',true,'approved','geonames')", [randomUUID()]);
  // Run as the API does on staging: the matlao_runtime grants from ops/migrate-and-grant.mjs
  // (no writes to staff_roles or schema_migrations, no updates or deletes of audit_events).
  const ops = await readFile(new URL('../../../ops/migrate-and-grant.mjs', import.meta.url), 'utf8');
  const grants = ops.match(/`(REVOKE ALL ON SCHEMA public FROM PUBLIC;[\s\S]*?)`/)?.[1];
  assert.ok(grants, 'runtime grants found in ops/migrate-and-grant.mjs');
  await pg.exec('CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY); CREATE ROLE matlao_runtime NOLOGIN');
  await pg.exec(grants);
  await pg.exec('SET ROLE matlao_runtime');
});

test('refuses production, non-admins and origins that are not plainly staging', async () => {
  await assert.rejects(service('https://matlao.com').load(admin), /never on matlao.com/);
  await assert.rejects(service('https://www.matlao.com').remove(admin), /never on matlao.com/);
  await assert.rejects(service('https://example.com').load(admin), /never on matlao.com/);
  await assert.rejects(service().load(member), /admin role/);
  assert.equal((await service('https://matlao.com').status(admin)).allowed, false);
});

test('loads every feature sample on staging, then removes every row it made', async () => {
  const baseline = await counts();
  const s = service();
  const started = await s.load(admin);
  assert.equal(started.loaded, true);
  // Stand in for the worker: media become ready and posts go live.
  const worker = setInterval(() => {
    void sql.query("UPDATE media_assets SET status='ready' WHERE status='uploaded'");
    void sql.query("UPDATE posts SET status='published',published_at=requested_published_at WHERE status='processing' AND id IN (SELECT (payload->>'postId')::uuid FROM jobs WHERE kind='publish-post')");
  }, 10);
  await s.settled();
  clearInterval(worker);
  const status = await s.status(admin);
  assert.equal(status.progress.phase, 'done', JSON.stringify(status.progress.problems));
  assert.equal(status.accounts.total, ACCOUNTS.length + 1);
  assert.equal(status.posts.total, POSTS.length);
  assert.equal(status.media.byStatus.pending ?? 0, 0);
  assert.ok(stored.size > 100, 'every media use is stored as its own file');

  const n = async (q: string, p: unknown[] = []) => Number((await sql.query(q, p)).rows[0].n);
  // At least three of every plan, organization and role.
  for (const plan of ['Free', 'Basic', 'Plus', 'Pro', 'Max', 'Ultra'])
    assert.ok(await n("SELECT count(*)::int AS n FROM accounts WHERE managed_import_key LIKE 'test-data:%' AND plan=$1", [plan]) >= 3, plan);
  for (const role of ['owner', 'editor', 'viewer'])
    assert.ok(await n("SELECT count(*)::int AS n FROM account_memberships m JOIN accounts a ON a.id=m.account_id WHERE a.kind='organization' AND a.managed_import_key LIKE 'test-data:%' AND m.role=$1", [role]) >= 3, role);
  for (const state of ['active', 'grace', 'lapsed'])
    assert.ok(await n('SELECT count(*)::int AS n FROM account_subscriptions WHERE status=$1', [state]) >= 3, state);
  for (const v of ['public', 'private', 'person', 'link'])
    assert.ok(await n("SELECT count(*)::int AS n FROM collections WHERE visibility=$1", [v]) + await n("SELECT count(*)::int AS n FROM posts WHERE visibility=$1", [v]) + await n("SELECT count(*)::int AS n FROM media_assets WHERE visibility=$1 AND account_id IN (SELECT id FROM accounts WHERE managed_import_key LIKE 'test-data:%')", [v]) >= 3, v);
  for (const [table, min] of [['post_comments', 3], ['post_likes', 3], ['post_saves', 3], ['account_follows', 3], ['account_blocks', 3], ['content_reports', 3], ['member_reports', 3], ['message_reports', 3],
    ['enquiries', 3], ['enquiry_messages', 3], ['offering_reviews', 3], ['content_offerings', 3], ['post_attachments', 3], ['featured_members', 3], ['promotion_campaigns', 3],
    ['shop_orders', 3], ['shop_bag_items', 3], ['billing_invoices', 3], ['post_drafts', 3], ['place_requests', 3], ['invite_codes', 3], ['waitlist_entries', 3], ['account_deletions', 3],
    ['notifications', 3], ['media_shares', 3], ['post_shares', 1], ['collection_shares', 3], ['commerce_events', 3], ['moderation_actions', 3], ['ranking_lists', 5], ['ranking_entries', 30], ['keyword_batches', 3], ['keyword_records', 12]] as const)
    assert.ok(await n(`SELECT count(*)::int AS n FROM ${table}`) >= min, table);
  assert.equal(await n("SELECT count(*)::int AS n FROM post_comments WHERE depth=3"), 4);
  assert.ok(await n("SELECT count(*)::int AS n FROM ranking_lists WHERE status='published'") >= 3);
  assert.equal(await n("SELECT count(*)::int AS n FROM ranking_lists WHERE status IN ('draft','withdrawn')"), 2);
  assert.equal(await n("SELECT count(*)::int AS n FROM posts WHERE status='hidden'"), 1);
  assert.equal(await n("SELECT count(*)::int AS n FROM posts WHERE status='returned'"), 1);
  assert.ok(await n("SELECT count(*)::int AS n FROM media_assets WHERE source='licensed' AND source_licence LIKE '%commons.wikimedia.org%'") > 100);
  // The staff member who loads the data sees it from their own account too.
  assert.ok(await n('SELECT count(*)::int AS n FROM account_follows WHERE followee_account_id=$1', [admin.accountId]) >= 3);
  assert.ok(await n('SELECT count(*)::int AS n FROM notifications WHERE account_id=$1', [admin.accountId]) >= 3);
  // Loading again adds nothing.
  await s.load(admin); await s.settled();
  assert.equal((await s.status(admin)).accounts.total, ACCOUNTS.length + 1);

  // A real member's like and comment on a test post go with it.
  const post = (await sql.query("SELECT id FROM posts WHERE client_request_id='test-data:p01'")).rows[0].id;
  await sql.query('INSERT INTO post_likes(account_id,post_id) VALUES($1,$2)', [member.accountId, post]);
  await sql.query("INSERT INTO post_comments(id,post_id,account_id,client_request_id,depth,body) VALUES($1,$2,$3,'real',1,'Nice')", [randomUUID(), post, member.accountId]);

  // So does a shop review a test account wrote on its order (M-146).
  const bought = (await sql.query("SELECT id,account_id FROM shop_orders WHERE account_id<>$1 AND account_id<>$2 LIMIT 1", [admin.accountId, member.accountId])).rows[0];
  await sql.query("INSERT INTO shop_product_reviews(id,product_id,product_title,reviewer_account_id,order_id,rating,body) VALUES($1,'woo-1','Test wig',$2,$3,5,'Lovely')", [randomUUID(), bought.account_id, bought.id]);

  const after = await s.remove(admin);
  assert.equal(after.loaded, false);
  assert.deepEqual(await counts(), baseline);
  // Revenue events are append-only; they stay, detached from the removed accounts.
  assert.equal(await n('SELECT count(*)::int AS n FROM commerce_events WHERE account_id IS NOT NULL'), 0);
  assert.ok(removed.length >= stored.size, 'stored files are deleted');
});

test('a file Commons cannot give marks only its own media as failed', async () => {
  const s = service();
  s.source = async () => new Map();
  await s.load(admin); await s.settled();
  const status = await s.status(admin);
  assert.equal(status.progress.phase, 'failed');
  assert.ok((status.media.byStatus.failed ?? 0) > 0);
  await s.remove(admin);
  assert.equal((await s.status(admin)).loaded, false);
});
