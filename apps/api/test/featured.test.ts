import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { AdminService } from '../dist/admin/admin.service.js';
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
const admin = new AdminService(database as any);
const actor = (plan: string, displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan, displayName });
const author = actor('Pro', 'Featured test member');
const second = actor('Free', 'Featured second member');
const reader = actor('Free', 'Featured test viewer');
const moderator = actor('Free', 'Featured test moderator');
const administrator = actor('Free', 'Featured test administrator');
const placeId = randomUUID();
const broadPlaceId = randomUUID();

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0009_post_drafts.sql', '0010_account_profiles.sql', '0011_lookup_indexes.sql', '0012_owner_deletion.sql', '0013_article_edits.sql', '0014_article_settings.sql', '0015_moderation.sql', '0016_article_keywords.sql', '0017_managed_accounts.sql', '0018_live_first_articles.sql', '0019_moderation_more.sql', '0020_offering_reviews.sql', '0021_organisation_accounts.sql', '0022_seed_import.sql', '0023_media_sources.sql', '0024_small_renditions.sql', '0025_ai_controls.sql', '0026_keyword_research.sql', '0027_attachments_collection_privacy.sql', '0028_owner_deletion_more.sql', '0031_share_lists_domain_rankings.sql', '0033_audio_waveforms.sql', '0034_featured_members.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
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
async function publishedPost(owner: typeof author, narrationVisibility = 'private') {
  const collection = (await content.createCollection(owner, { name: `Featured fixture ${randomUUID()}` })).collection;
  const { post } = await content.createPost(owner, {
    clientRequestId: randomUUID(), collectionId: collection.id, domainId: 'hair', placeId,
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

  const guest = await content.featuredMembers({});
  assert.deepEqual(guest.items.map((item: any) => item.member.id), [author.accountId]);
  assert.equal(guest.items[0].post.id, postId);
  const text = JSON.stringify(guest);
  assert.equal(text.includes('PRIVATE CONTEXT SENTINEL'), false);
  assert.equal('narration' in guest.items[0].post && guest.items[0].post.narration !== undefined, false);
  assert.equal((await content.featuredMembers({ country: 'GH' })).items.length, 1);
  assert.equal((await content.featuredMembers({ country: 'NG' })).items.length, 0);
  await assert.rejects(content.featuredMembers({ country: 'Ghana' }), /two-letter/);

  // A block in either direction hides the member from that viewer only.
  await engagement.block(reader, author.accountId);
  assert.equal((await content.featuredMembers({}, reader.accountId)).items.length, 0);
  await engagement.block(reader, author.accountId, true);
  assert.equal((await content.featuredMembers({}, reader.accountId)).items.length, 1);

  // A post that stops being public leaves the rail without ending the feature.
  await sql.query("UPDATE posts SET visibility='private' WHERE id=$1", [postId]);
  assert.equal((await content.featuredMembers({})).items.length, 0);
  await sql.query("UPDATE posts SET visibility='public' WHERE id=$1", [postId]);

  const listed = await admin.featuredList(administrator);
  assert.equal(listed.items[0].id, feature.id);
  assert.equal(listed.items[0].open, true);
  await admin.endFeature(moderator, feature.id);
  await admin.endFeature(moderator, feature.id);
  assert.equal((await content.featuredMembers({})).items.length, 0);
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
  assert.equal((await content.featuredMembers({})).items.some((item: any) => item.id === first.id), false);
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
  await assert.rejects(admin.featureMember(moderator, { postId: await publishedPost(extra, 'public'), days: 1 }), /Up to 10/);
  assert.equal((await content.featuredMembers({})).items.length, 10);
});
