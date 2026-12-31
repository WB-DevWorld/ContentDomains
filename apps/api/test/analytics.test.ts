import 'reflect-metadata';
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { AnalyticsEvents, parseBrowserEvent, pruneAnalytics, searchWords } from '../dist/analytics/analytics-events.js';
import { InsightsService, parsePeriod, parseInsightTiers, DEFAULT_TIERS, windows, MIN_PEOPLE } from '../dist/analytics/insights.js';
import { CountBudget } from '../dist/content/install.service.js';

// M-125: analytics events (migration 0074), member insights and admin insights.
const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database: any = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const actor = (displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan: 'Free', displayName });
const admin = actor('Insights admin');
const ama = actor('Ama Stylist');
const kofi = actor('Kofi Viewer');
const esi = actor('Esi Viewer');
let postId = '';
let hiddenPostId = '';

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((file) => file.endsWith('.sql')).sort()) await pg.exec(await readFile(new URL(name, dir), 'utf8'));
  for (const [index, account] of [admin, ama, kofi, esi].entries()) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [account.accountId, account.displayName]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name,email) VALUES($1,$2,$3,$4,$5,$6)', [account.identityId, 'https://users.example.test', account.identityId, account.accountId, account.displayName, `analytics${index}@example.test`]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [admin.identityId]);
  const place = randomUUID(), collection = randomUUID();
  await sql.query("INSERT INTO places(id,name,country_code) VALUES($1,'Madina','GH')", [place]);
  await sql.query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'Braids')", [collection, ama.accountId]);
  postId = randomUUID(); hiddenPostId = randomUUID();
  for (const [id, status] of [[postId, 'published'], [hiddenPostId, 'needs_review']]) {
    const narration = randomUUID();
    await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,content_type,byte_length,duration_seconds,upload_expires_at)
      VALUES($1,$2,'audio','ready',$3,$4,$5,$6,'audio/mp4',500,61,now()+interval '1 hour')`, [narration, ama.accountId, `fixture-${narration}`, `original/${narration}`, `upload/${narration}`, `review/${narration}`]);
    await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,narration_asset_id,status,published_at)
      VALUES($1,$2,$3,'f',$4,$5,'Knotless braids in Madina',$6,$7,now())`, [id, ama.accountId, randomUUID(), collection, place, narration, status]);
  }
});

test('browser events: only views, a known surface and a uuid subject', () => {
  assert.deepEqual(parseBrowserEvent({ name: 'post_viewed', subject: postId }), { name: 'post_viewed', subject: postId, surface: 'post' });
  assert.equal(parseBrowserEvent({ name: 'profile_viewed', subject: ama.accountId }).surface, 'profile');
  assert.throws(() => parseBrowserEvent({ name: 'search_performed', subject: postId }), /Unknown event/);
  assert.throws(() => parseBrowserEvent({ name: 'post_viewed', subject: 'abc' }), /Unknown subject/);
  assert.throws(() => parseBrowserEvent({ name: 'post_viewed', subject: postId, surface: 'mars' }), /Unknown surface/);
  assert.equal(searchWords('  Knotless BRAIDS, near Madina!!  '), 'knotless braids near madina');
});

test('a view counts once in 30 minutes, never for the owner or a post that is not public', async () => {
  const events = new AnalyticsEvents(database);
  const viewer = events.visitor(kofi.accountId, '10.0.0.1', 'Test');
  assert.equal(await events.recordView({ name: 'post_viewed', subject: postId, surface: 'feed' }, viewer), true);
  assert.equal(await events.recordView({ name: 'post_viewed', subject: postId, surface: 'feed' }, viewer), false);
  assert.equal(await events.recordView({ name: 'post_viewed', subject: postId, surface: 'post' }, events.visitor(ama.accountId, '10.0.0.2', 'Test')), false);
  assert.equal(await events.recordView({ name: 'post_viewed', subject: hiddenPostId, surface: 'post' }, viewer), false);
  const guest = events.visitor(null, '10.0.0.9', 'Guest browser');
  assert.match(guest.visitorHash ?? '', /^[a-f0-9]{32}$/);
  assert.equal(await events.recordView({ name: 'post_viewed', subject: postId, surface: 'explore' }, guest), true);
  assert.equal(await events.recordView({ name: 'profile_viewed', subject: ama.accountId, surface: 'profile' }, events.visitor(esi.accountId, '', '')), true);
  // A maker's own share of their page counts, once in half an hour (M-202); their own view never does.
  const maker = events.visitor(ama.accountId, '10.0.0.2', 'Test');
  assert.equal(await events.recordView({ name: 'profile_viewed', subject: ama.accountId, surface: 'profile' }, maker), false);
  assert.equal(await events.recordView({ name: 'profile_shared', subject: ama.accountId, surface: 'profile' }, maker), true);
  assert.equal(await events.recordView({ name: 'profile_shared', subject: ama.accountId, surface: 'profile' }, maker), false);
  // Opening the service of a post (M-220) is about the post, and never counts for its owner.
  assert.equal(await events.recordView({ name: 'offer_opened', subject: postId, surface: 'feed' }, guest), true);
  assert.equal(await events.recordView({ name: 'offer_opened', subject: postId, surface: 'feed' }, maker), false);
  const rows = (await sql.query('SELECT name,owner_account_id FROM analytics_events ORDER BY created_at')).rows as any[];
  assert.equal(rows.length, 5);
  assert.ok(rows.every((row) => row.owner_account_id === ama.accountId));
});

test('a batch is refused whole when one event is bad, and the hourly budget stops counting', async () => {
  const events = new AnalyticsEvents(database, { budget: new CountBudget(1) });
  const viewer = events.visitor(esi.accountId, '', '');
  await assert.rejects(events.recordBrowser({ events: [{ name: 'post_viewed', subject: postId }, { name: 'nope', subject: postId }] }, viewer, 'k'), /Unknown event/);
  await assert.rejects(events.recordBrowser({ events: [] }, viewer, 'k'), /Send 1 to 20/);
  assert.deepEqual(await events.recordBrowser({ events: [{ name: 'post_viewed', subject: postId }] }, viewer, 'k'), { counted: 1 });
  assert.deepEqual(await events.recordBrowser({ events: [{ name: 'profile_viewed', subject: ama.accountId }] }, viewer, 'k'), { counted: 0 });
});

test('searches keep cleaned words and the result count; empty searches are not recorded', async () => {
  const events = new AnalyticsEvents(database);
  assert.equal(await events.recordSearch({ words: '', area: ' ', domain: 'hair', results: 4, filtered: false }, events.visitor(kofi.accountId, '', '')), false);
  for (const [i, who] of [kofi, esi, ama].entries()) {
    assert.equal(await events.recordSearch({ words: 'Goddess Locs', area: '', domain: 'hair', results: 0, filtered: false }, events.visitor(who.accountId, '', '')), true);
    if (i < 2) await events.recordSearch({ words: 'private name', area: 'Madina', domain: 'hair', results: 2, filtered: false }, events.visitor(who.accountId, '', ''));
  }
  const row = (await sql.query("SELECT props FROM analytics_events WHERE name='search_performed' AND props->>'words'='goddess locs' LIMIT 1")).rows[0] as any;
  assert.deepEqual(row.props, { words: 'goddess locs', area: '', domain: 'hair', results: 0, filtered: false });
});

test('member insights: own numbers only, with the period before', async () => {
  await sql.query('INSERT INTO post_likes(post_id,account_id) VALUES($1,$2)', [postId, kofi.accountId]);
  await sql.query('INSERT INTO post_saves(post_id,account_id) VALUES($1,$2)', [postId, esi.accountId]);
  await sql.query('INSERT INTO account_follows(follower_account_id,followee_account_id) VALUES($1,$2)', [kofi.accountId, ama.accountId]);
  const insights = new InsightsService(database);
  const mine: any = await insights.member({ ...ama, plan: 'Pro' }, '28');
  assert.equal(mine.locked, false);
  assert.deepEqual(mine.access.periods, [7, 28, 90]);
  assert.equal(mine.period.days, 28);
  assert.equal(mine.period.bucket, 'day');
  assert.equal(mine.byDay.length, 28);
  assert.deepEqual(mine.totals.postViews, { now: 3, before: 0 });
  assert.equal(mine.totals.viewers.now, 3);
  assert.equal(mine.totals.profileVisits.now, 1);
  assert.equal(mine.totals.likes.now, 1);
  assert.equal(mine.totals.saves.now, 1);
  assert.equal(mine.totals.newFollowers.now, 1);
  assert.equal(mine.topPosts[0].id, postId);
  assert.equal(mine.topPosts[0].views, 3);
  assert.equal(mine.surfaces, undefined, 'surfaces start at Max');
  assert.ok(!JSON.stringify(mine).includes(kofi.accountId), 'never names a viewer');
  await assert.rejects(insights.member({ ...ama, plan: 'Pro' }, '365'), /7, 28 or 90/);
  assert.throws(() => parsePeriod('30'), /7, 28, 90, 365 or 1918/);
});

test('insights are a paid feature: Free is locked, each plan sees more', async () => {
  const insights = new InsightsService(database);
  const free: any = await insights.member({ ...kofi, plan: 'Free' }, '28');
  assert.equal(free.locked, true);
  assert.equal(free.totals, undefined);
  assert.equal(free.access.firstPlan, 'Basic');
  assert.deepEqual(free.access.ladder.map((t: any) => t.plan), ['Free', 'Basic', 'Plus', 'Pro', 'Max', 'Ultra']);
  const basic: any = await insights.member({ ...ama, plan: 'Basic' }, undefined);
  assert.equal(basic.period.days, 7, 'Basic has 7 days only');
  assert.equal(basic.totals.postViews, 3, 'no period before without change');
  assert.equal(basic.totals.viewers, undefined);
  assert.equal(basic.byDay, undefined);
  assert.equal(basic.topPosts, undefined);
  const max: any = await insights.member({ ...ama, plan: 'Max' }, '365');
  assert.equal(max.period.bucket, 'month');
  assert.ok(max.byDay.length >= 12 && max.byDay.length <= 13);
  assert.equal(max.surfaces.reduce((sum: number, s: any) => sum + s.views, 0), 3);
  const ultra: any = await insights.member({ ...ama, plan: 'Ultra' }, '1918');
  assert.equal(ultra.period.days, 1918);
  // An admin may change the tiers; a table that takes something away from a higher plan is ignored.
  assert.equal(parseInsightTiers({ tiers: { ...DEFAULT_TIERS, Max: { periods: [7], parts: ['totals'] } } }), DEFAULT_TIERS);
  const custom = { tiers: { ...DEFAULT_TIERS, Free: { periods: [7], parts: ['totals'] } } };
  assert.deepEqual(parseInsightTiers(custom).Free, { periods: [7], parts: ['totals'] });
  await sql.query("INSERT INTO commercial_settings(key,value) VALUES('insights',$1) ON CONFLICT (key) DO UPDATE SET value=excluded.value", [JSON.stringify(custom)]);
  assert.equal(((await insights.member({ ...kofi, plan: 'Free' }, '7')) as any).locked, false);
  await sql.query("DELETE FROM commercial_settings WHERE key='insights'");
});

test('admin insights: admins only, search words need at least three people', async () => {
  const insights = new InsightsService(database);
  await assert.rejects(insights.admin(ama, '28'), /admin role is required/);
  const report = await insights.admin(admin, '28');
  assert.equal(MIN_PEOPLE, 3);
  assert.deepEqual(report.topSearches.map((s: any) => s.words), ['goddess locs']);
  assert.deepEqual(report.emptySearches.map((s: any) => [s.words, s.people]), [['goddess locs', 3]]);
  assert.deepEqual(report.topPlaces, [], 'Madina was searched by only two people');
  assert.equal(report.totals.searches.now, 5);
  assert.equal(report.totals.emptySearches.now, 3);
  assert.equal(report.totals.members, 3, 'the admin is left out');
  assert.ok(report.totals.active.now >= 3);
  assert.equal(report.byDay.length, 28);
});

test('windows end at the start of tomorrow, UTC', () => {
  const w = windows(7, new Date('2026-12-21T10:00:00Z'));
  assert.equal(w.end, '2026-12-22T00:00:00.000Z');
  assert.equal(w.start, '2026-12-15T00:00:00.000Z');
  assert.equal(w.before, '2026-12-08T00:00:00.000Z');
  assert.equal(w.to, '2026-12-21');
});

test('rows older than 5 years and 3 months are pruned', async () => {
  await sql.query("INSERT INTO analytics_events(id,name,source,account_id,created_at) VALUES($1,'post_viewed','browser',$2,now()-interval '64 months')", [randomUUID(), kofi.accountId]);
  assert.equal(await pruneAnalytics(sql), 1);
  assert.equal(await pruneAnalytics(sql), 0);
});

test('admins change the Insights tiers; a table that takes from a higher plan is refused', async () => {
  const insights = new InsightsService(database);
  await assert.rejects(insights.adminTiers(ama), /admin role is required/);
  const start: any = await insights.adminTiers(admin);
  assert.equal(start.custom, false);
  assert.deepEqual(start.periods, [7, 28, 90, 365, 1918]);
  assert.equal(start.parts.length, 7);
  const tiers = structuredClone(DEFAULT_TIERS) as any;
  tiers.Basic = { periods: [7, 28], parts: ['totals', 'change'] };
  await assert.rejects(insights.updateTiers(ama, { tiers }), /admin role is required/);
  const saved: any = await insights.updateTiers(admin, { tiers });
  assert.equal(saved.custom, true);
  assert.deepEqual(((await insights.member({ ...ama, plan: 'Basic' }, '28')) as any).access.periods, [7, 28]);
  const bad = structuredClone(tiers); bad.Plus = { periods: [7], parts: ['totals'] };
  await assert.rejects(insights.updateTiers(admin, { tiers: bad }), /Plus must keep everything Basic has/);
  const odd = structuredClone(tiers); odd.Max = { periods: [7, 28, 90, 30], parts: ['totals'] };
  await assert.rejects(insights.updateTiers(admin, { tiers: odd }), /periods can only be/);
  const audit = (await sql.query("SELECT metadata FROM audit_events WHERE action='admin.insight_tiers'")).rows as any[];
  assert.equal(audit.length, 1);
  assert.deepEqual(audit[0].metadata.after.Basic, { periods: [7, 28], parts: ['totals', 'change'] });
  const reset: any = await insights.updateTiers(admin, { reset: true });
  assert.equal(reset.custom, false);
  assert.equal(((await insights.adminTiers(admin)) as any).custom, false);
});
