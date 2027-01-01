import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { FeaturedService } from '../dist/content/featured.service.js';
import { featuredMonthStart } from '../dist/content/featured.policy.js';
import { ContentService } from '../dist/content/content.service.js';
import { ContentEngagementService } from '../dist/content/content.engagement.js';

const pg = new PGlite();
function client(connection: any) {
  return { query: async (statement: string, params: unknown[] = []) => {
    const result = await connection.query(statement, params);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  } };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const content = new ContentService(database as any);
const engagement = new ContentEngagementService(database as any, content);
const featured = new FeaturedService(database as any, content);
const admin = { featureMember: (a: any, b: any) => featured.staffFeature(a, b), featuredList: (a: any) => featured.staffList(a), endFeature: (a: any, id: any) => featured.staffEnd(a, id) };
const actor = (plan: string, displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan, displayName });
const author = actor('Pro', 'Featured test member');
const second = actor('Free', 'Featured second member');
const reader = actor('Free', 'Featured test viewer');
const moderator = actor('Free', 'Featured test moderator');
const administrator = actor('Free', 'Featured test administrator');
const placeId = randomUUID();
const broadPlaceId = randomUUID();

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0009_post_drafts.sql', '0063_post_details_v10.sql', '0010_account_profiles.sql', '0011_lookup_indexes.sql', '0012_owner_deletion.sql', '0013_article_edits.sql', '0014_article_settings.sql', '0015_moderation.sql', '0016_article_keywords.sql', '0182_transcript_versions.sql', '0017_managed_accounts.sql', '0018_live_first_articles.sql', '0019_moderation_more.sql', '0020_offering_reviews.sql', '0021_organisation_accounts.sql', '0022_seed_import.sql', '0023_media_sources.sql', '0024_small_renditions.sql', '0025_ai_controls.sql', '0026_keyword_research.sql', '0027_attachments_collection_privacy.sql', '0028_owner_deletion_more.sql', '0031_share_lists_domain_rankings.sql', '0033_audio_waveforms.sql', '0034_featured_members.sql', '0035_plans_billing.sql', '0072_paystack_billing.sql', '0043_write_limits.sql', '0050_offering_price_duration.sql', '0055_places_catalogue.sql', '0058_places_import.sql', '0078_business_ladder.sql', '0133_home_visits_and_asks.sql', '0138_whatsapp_numbers.sql', '0090_bookings.sql', '0168_recommended_services.sql', '0169_recommendations_setting.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
    // 0059 (wallet, deactivation) needs tables this file does not load; only these columns are read here.
    if (name === '0001_foundation.sql') await pg.exec('ALTER TABLE accounts ADD COLUMN IF NOT EXISTS deactivated_at timestamptz, ADD COLUMN IF NOT EXISTS deactivated_by text');
  }
  for (const account of [author, second, reader, moderator, administrator]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [account.identityId, 'https://featured.example.test', account.identityId, account.accountId, account.displayName]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator'),($2,'admin')", [moderator.identityId, administrator.identityId]);
  await sql.query(`INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source)
    VALUES($1,'Featured test neighbourhood','Featured test city','GH','neighbourhood',true,'approved','test-fixture'),
          ($2,'Featured test city',NULL,'GH','city',false,'approved','test-fixture')`, [placeId, broadPlaceId]);
});
after(async () => { await pg.close(); });

async function addAccount(account: typeof author) {
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [account.identityId, 'https://featured.example.test', account.identityId, account.accountId, account.displayName]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
}
async function readyAsset(owner: typeof author, kind: string) {
  const id = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,$3,'ready',$4,$5,$6,$7,$8,500,$9,now()+interval '1 hour')`,
  [id, owner.accountId, kind, `fixture-${id}`, `original/${id}`, `upload/${id}`, `review/${id}`, kind === 'audio' ? 'audio/mp4' : 'image/webp', kind === 'audio' ? 61 : null]);
  return id;
}
async function publishedPost(owner: typeof author, narrationVisibility = 'private', place = placeId) {
  const collection = (await content.createCollection(owner, { name: `Featured fixture ${randomUUID()}` })).collection;
  const { post } = await content.createPost(owner, {
    clientRequestId: randomUUID(), collectionId: collection.id, domainId: 'hair', placeId: place,
    mediaIds: [await readyAsset(owner, 'image')], narrationId: await readyAsset(owner, 'audio'),
    narrationVisibility, caption: 'A featured fixture post.', privateContext: 'PRIVATE CONTEXT SENTINEL', rightsConfirmed: true,
  });
  await sql.query("UPDATE posts SET status='published',published_at=now() WHERE id=$1", [post.id]);
  return post.id as string;
}

test('only staff feature members, with limits, and the public list shows open public features without private fields', async () => {
  const postId = await publishedPost(author);
  await assert.rejects(admin.featureMember(reader, { postId, days: 7 }), /operator-assigned/);
  await assert.rejects(admin.featuredList(author), /operator-assigned/);
  await assert.rejects(admin.featureMember(moderator, { postId, days: 0 }), /between 1 and 30/);
  await assert.rejects(admin.featureMember(moderator, { postId, days: 31 }), /between 1 and 30/);
  await assert.rejects(admin.featureMember(moderator, { postId, days: 3, countryCode: 'Ghana' }), /two-letter/);
  const { feature } = await admin.featureMember(moderator, { postId, days: 7, countryCode: 'gh' });
  assert.equal(feature.countryCode, 'GH');
  await assert.rejects(admin.featureMember(moderator, { postId, days: 7 }), /already featured/);
  const audit = await sql.query("SELECT action FROM audit_events WHERE resource_id=$1", [feature.id]);
  assert.deepEqual(audit.rows.map((row: any) => row.action), ['admin.member_featured']);

  const guest = await featured.list({});
  assert.deepEqual(guest.items.map((item: any) => item.member.id), [author.accountId]);
  assert.equal(guest.items[0].post.id, postId);
  const text = JSON.stringify(guest);
  assert.equal(text.includes('PRIVATE CONTEXT SENTINEL'), false);
  assert.equal('narration' in guest.items[0].post && guest.items[0].post.narration !== undefined, false);
  assert.equal((await featured.list({ country: 'GH' })).items.length, 1);
  assert.equal((await featured.list({ country: 'NG' })).items.length, 0);
  await assert.rejects(featured.list({ country: 'Ghana' }), /two-letter/);

  // A block in either direction hides the member from that viewer only.
  await engagement.block(reader, author.accountId);
  assert.equal((await featured.list({}, reader.accountId)).items.length, 0);
  await engagement.block(reader, author.accountId, true);
  assert.equal((await featured.list({}, reader.accountId)).items.length, 1);

  // A post that stops being public leaves the rail without ending the feature.
  await sql.query("UPDATE posts SET visibility='private' WHERE id=$1", [postId]);
  assert.equal((await featured.list({})).items.length, 0);
  await sql.query("UPDATE posts SET visibility='public' WHERE id=$1", [postId]);

  const listed = await admin.featuredList(administrator);
  assert.equal(listed.items[0].id, feature.id);
  assert.equal(listed.items[0].open, true);
  await admin.endFeature(moderator, feature.id);
  await admin.endFeature(moderator, feature.id);
  assert.equal((await featured.list({})).items.length, 0);
  assert.equal((await admin.featuredList(moderator)).items[0].open, false);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM audit_events WHERE resource_id=$1 AND action='admin.feature_ended'", [feature.id])).rows[0].n, 1);
  await assert.rejects(admin.endFeature(reader, feature.id), /operator-assigned/);
});

test('only a published public post can be featured, an expired feature frees the slot and at most ten are open', async () => {
  const hidden = await publishedPost(second, 'public');
  await sql.query("UPDATE posts SET visibility='private' WHERE id=$1", [hidden]);
  await assert.rejects(admin.featureMember(moderator, { postId: hidden, days: 2 }), /published public post/);
  await assert.rejects(admin.featureMember(moderator, { postId: randomUUID(), days: 2 }), /Post not found/);
  const postId = await publishedPost(second, 'public');
  const first = (await admin.featureMember(moderator, { postId, days: 2 })).feature;
  await sql.query("UPDATE featured_members SET starts_at=now()-interval '3 days', ends_at=now()-interval '1 day' WHERE id=$1", [first.id]);
  assert.equal((await featured.list({})).items.some((item: any) => item.id === first.id), false);
  const again = (await admin.featureMember(moderator, { postId, days: 2 })).feature;
  assert.notEqual(again.id, first.id);
  // Fill the remaining slots with other members.
  const open = Number((await sql.query('SELECT count(*)::int AS n FROM featured_members WHERE ended_at IS NULL')).rows[0].n);
  for (let index = open; index < 10; index++) {
    const member = actor('Free', `Featured filler ${index}`);
    await addAccount(member);
    await admin.featureMember(moderator, { postId: await publishedPost(member, 'public'), days: 1 });
  }
  const extra = actor('Free', 'Featured one too many');
  await addAccount(extra);
  await assert.rejects(admin.featureMember(moderator, { postId: await publishedPost(extra, 'public'), days: 1 }), /up to 10 members/);
  assert.equal((await featured.list({})).items.length, 10);
});

test('Max and Ultra members activate within their allowances, and plans, claims and reuse are enforced', async () => {
  // End every open feature from earlier tests so the rail only holds this test's members.
  await sql.query("UPDATE featured_members SET ended_at=now() WHERE ended_at IS NULL");
  const free = actor('Free', 'Featured free member');
  const max = actor('Max', 'Featured max member');
  const ultra = actor('Ultra', 'Featured ultra member');
  for (const account of [free, max, ultra]) await addAccount(account);

  await assert.rejects(featured.activate(free, { postId: await publishedPost(free, 'public') }), /Max and Ultra/);

  const old = await publishedPost(max, 'public');
  await sql.query("UPDATE posts SET published_at=now()-interval '2 days' WHERE id=$1", [old]);
  await assert.rejects(featured.activate(max, { postId: old }), /within 24 hours/);
  await assert.rejects(featured.activate(max, { postId: await publishedPost(ultra, 'public') }), /Post not found/);

  const first = await publishedPost(max, 'public');
  const status = await featured.activate(max, { postId: first });
  assert.equal(status.usedMonth, 1);
  assert.equal(status.remainingToday, 0);
  assert.deepEqual(status.current.postIds, [first]);
  assert.equal(status.current.source, 'member');
  assert.ok(new Date(status.current.endsAt).getTime() - Date.now() > 23 * 3600e3);
  await assert.rejects(featured.activate(max, { postId: first }), /already been used/);
  await assert.rejects(featured.activate(max, { postId: await publishedPost(max, 'public') }), /one post a day/);

  // Ultra: two a day, and the second keeps the first post behind the same circle.
  const u1 = await publishedPost(ultra, 'public');
  const u2 = await publishedPost(ultra, 'public');
  await featured.activate(ultra, { postId: u1 });
  const extended = await featured.activate(ultra, { postId: u2 });
  assert.deepEqual(extended.current.postIds, [u2, u1]);
  assert.equal(extended.usedToday, 2);
  await assert.rejects(featured.activate(ultra, { postId: await publishedPost(ultra, 'public') }), /2 posts a day/);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM featured_members WHERE account_id=$1", [ultra.accountId])).rows[0].n, 1);
  assert.deepEqual((await sql.query("SELECT action FROM audit_events WHERE account_id=$1 AND action LIKE 'featured.%' ORDER BY created_at", [ultra.accountId])).rows.map((r: any) => r.action).sort(), ['featured.activated', 'featured.extended']);

  const rail = await featured.list({}, reader.accountId);
  const ultraItem = rail.items.find((item: any) => item.member.id === ultra.accountId);
  assert.deepEqual(ultraItem.posts.map((post: any) => post.id), [u2, u1]);
  assert.ok(rail.items.some((item: any) => item.member.id === max.accountId));

  // A downgrade below Max hides a member's own feature without deleting it.
  await sql.query("UPDATE accounts SET plan='Pro' WHERE id=$1", [max.accountId]);
  assert.equal((await featured.list({})).items.some((item: any) => item.member.id === max.accountId), false);
  await sql.query("UPDATE accounts SET plan='Max' WHERE id=$1", [max.accountId]);

  // Staff-featured members cannot stack a member activation on top.
  const staffPick = actor('Max', 'Featured staff-picked max');
  await addAccount(staffPick);
  await featured.staffFeature(moderator, { postId: await publishedPost(staffPick, 'public'), days: 1 });
  await assert.rejects(featured.activate(staffPick, { postId: await publishedPost(staffPick, 'public') }), /Matlao team is already featuring you/);
});

test('appearances are capped per viewer, never count the member, and rotate the rail fairly', async () => {
  await sql.query("UPDATE featured_members SET ended_at=now() WHERE ended_at IS NULL");
  const a = actor('Max', 'Rotation member A');
  const b = actor('Max', 'Rotation member B');
  for (const account of [a, b]) await addAccount(account);
  await featured.activate(a, { postId: await publishedPost(a, 'public') });
  await featured.activate(b, { postId: await publishedPost(b, 'public') });
  const items = (await featured.list({})).items;
  const featureA = items.find((item: any) => item.member.id === a.accountId).id;
  const featureB = items.find((item: any) => item.member.id === b.accountId).id;
  assert.equal((await featured.record(reader, { kind: 'seen', ids: [featureA] })).counted, 1);
  assert.equal((await featured.record(reader, { kind: 'seen', ids: [featureA] })).counted, 1);
  assert.equal((await featured.record(reader, { kind: 'seen', ids: [featureA] })).counted, 0);
  assert.equal((await featured.record(a, { kind: 'seen', ids: [featureA] })).counted, 0);
  await featured.record(reader, { kind: 'open', ids: [featureA] });
  await assert.rejects(featured.record(reader, { kind: 'click', ids: [featureA] }), /seen or open/);
  // A has two counted appearances, B none, so B comes first.
  const order = (await featured.list({})).items.map((item: any) => item.id);
  assert.ok(order.indexOf(featureB) < order.indexOf(featureA));
  const mine = await featured.status(a);
  assert.equal(mine.current.appearances, 2);
  assert.equal(mine.current.viewers, 1);
  assert.equal(mine.current.opens, 1);
});

test('only admins change featured settings, and invalid numbers are refused', async () => {
  const current = await featured.settings();
  assert.equal(current.monthly.Max, 20);
  assert.equal(current.monthly.Ultra, 60);
  assert.equal(current.windowHours, 24);
  const changed = { ...current, monthly: { ...current.monthly, Max: 0 } };
  await assert.rejects(featured.updateSettings(moderator, changed), /admin role/);
  await assert.rejects(featured.updateSettings(administrator, { ...current, daily: { ...current.daily, Max: 30 } }), /cannot be more than a month/);
  await assert.rejects(featured.updateSettings(administrator, { ...current, windowHours: 0 }), /from 1 to 720/);
  await assert.rejects(featured.updateSettings(administrator, { ...current, monthly: { ...current.monthly, Gold: 5 } }), /unknown plan/);
  const saved = await featured.updateSettings(administrator, { ...changed, daily: { ...current.daily, Max: 0 } });
  assert.equal(saved.settings.monthly.Max, 0);
  const max = actor('Max', 'Featured settings max');
  await addAccount(max);
  await assert.rejects(featured.activate(max, { postId: await publishedPost(max, 'public') }), /Max and Ultra/);
  const audit = await sql.query("SELECT metadata FROM audit_events WHERE action='admin.featured_settings'");
  assert.equal(audit.rows[0].metadata.before.monthly.Max, 20);
  await featured.updateSettings(administrator, current);
});

test("the viewer's selected area comes first, then the fair rotation", async () => {
  await sql.query("UPDATE featured_members SET ended_at=now() WHERE ended_at IS NULL");
  const otherPlace = randomUUID();
  await sql.query(`INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source)
    VALUES($1,'Featured other area','Featured other city','GH','neighbourhood',true,'approved','test-fixture')`, [otherPlace]);
  const near = actor('Max', 'Area member near');
  const far = actor('Max', 'Area member far');
  for (const account of [near, far]) await addAccount(account);
  await featured.activate(near, { postId: await publishedPost(near, 'public', otherPlace) });
  await featured.activate(far, { postId: await publishedPost(far, 'public') });
  const nearId = (await featured.list({})).items.find((item: any) => item.member.id === near.accountId).id;
  // The local member has been seen more, so without an area it comes second.
  await featured.record(reader, { kind: 'seen', ids: [nearId] });
  assert.equal((await featured.list({})).items[0].member.id, far.accountId);
  assert.equal((await featured.list({ area: 'Featured Other Area' })).items[0].member.id, near.accountId);
  assert.equal((await featured.list({ area: 'featured other city' })).items[0].member.id, near.accountId);
  assert.equal((await featured.list({ placeId: otherPlace })).items[0].member.id, near.accountId);
  // Preference, not a filter: the other member still shows.
  assert.equal((await featured.list({ area: 'Featured other area' })).items.length, 2);
});

test('Featured months follow the billing anniversary, and UTC months without a paid term', async () => {
  const at = (value: string) => Date.parse(value);
  // No paid term: the UTC calendar month.
  assert.equal(featuredMonthStart(at('2027-03-15T10:00:00Z'), null, null), at('2027-03-01T00:00:00Z'));
  // Anchored on the 20th at 09:30: before this month's anniversary, the month began last month.
  assert.equal(featuredMonthStart(at('2027-03-15T10:00:00Z'), at('2027-01-20T09:30:00Z'), 20), at('2027-02-20T09:30:00Z'));
  assert.equal(featuredMonthStart(at('2027-03-20T09:30:00Z'), at('2027-01-20T09:30:00Z'), 20), at('2027-03-20T09:30:00Z'));
  // A 31st anniversary uses the last day of a shorter month, as billing does.
  assert.equal(featuredMonthStart(at('2027-03-01T00:00:00Z'), at('2027-01-31T08:00:00Z'), 31), at('2027-02-28T08:00:00Z'));

  await sql.query("UPDATE featured_members SET ended_at=now() WHERE ended_at IS NULL");
  const member = actor('Max', 'Featured anniversary member');
  await addAccount(member);
  const day = 86_400_000;
  const start = new Date(Date.now() - 2 * day);
  await sql.query(`INSERT INTO account_subscriptions(account_id,plan,billing_interval,anchor_at,anniversary_day,paid_periods,paid_through,status)
    VALUES($1,'Max','monthly',$2,$3,4,now()+interval '20 days','active')`, [member.accountId, new Date(start.getTime() - 91 * day).toISOString(), start.getUTCDate()]);
  const earlier = await publishedPost(member, 'public');
  await featured.activate(member, { postId: earlier });
  // That activation falls in the previous billing month once it is three days old.
  await sql.query("UPDATE featured_activations SET activated_at=now()-interval '3 days' WHERE post_id=$1", [earlier]);
  await sql.query("UPDATE featured_members SET ended_at=now() WHERE account_id=$1", [member.accountId]);
  const status: any = await featured.status(member);
  assert.equal(status.usedMonth, 0);
  assert.equal(Date.parse(status.monthStartedAt), start.getTime());
});
