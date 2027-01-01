import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { ContentService } from '../dist/content/content.service.js';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { ShareService } from '../dist/content/share.service.js';

// Link previews (M-068): only what a signed-out guest may see reaches a preview.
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
const share = new ShareService(database as any);
const actor = (plan: string, displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan, displayName });
const author = actor('Pro', 'Share test author');
const quiet = actor('Pro', 'Share test quiet member');
const hidden = actor('Pro', 'Share test hidden profile');
const placeId = randomUUID();
const PRIVATE = 'PRIVATE CONTEXT SENTINEL';

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0009_post_drafts.sql', '0063_post_details_v10.sql', '0010_account_profiles.sql', '0011_lookup_indexes.sql', '0012_owner_deletion.sql', '0013_article_edits.sql', '0014_article_settings.sql', '0015_moderation.sql', '0016_article_keywords.sql', '0182_transcript_versions.sql', '0017_managed_accounts.sql', '0018_live_first_articles.sql', '0019_moderation_more.sql', '0020_offering_reviews.sql', '0021_organisation_accounts.sql', '0022_seed_import.sql', '0023_media_sources.sql', '0024_small_renditions.sql', '0025_ai_controls.sql', '0026_keyword_research.sql', '0027_attachments_collection_privacy.sql', '0028_owner_deletion_more.sql', '0031_share_lists_domain_rankings.sql', '0033_audio_waveforms.sql', '0034_featured_members.sql', '0035_plans_billing.sql', '0072_paystack_billing.sql', '0043_write_limits.sql', '0050_offering_price_duration.sql', '0053_share_renditions.sql', '0055_places_catalogue.sql', '0058_places_import.sql', '0078_business_ladder.sql', '0133_home_visits_and_asks.sql', '0138_whatsapp_numbers.sql', '0090_bookings.sql', '0168_recommended_services.sql', '0169_recommendations_setting.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
    // 0059 (wallet, deactivation) needs tables this file does not load; only these columns are read here.
    if (name === '0001_foundation.sql') await pg.exec('ALTER TABLE accounts ADD COLUMN IF NOT EXISTS deactivated_at timestamptz, ADD COLUMN IF NOT EXISTS deactivated_by text');
  }
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const account of [author, quiet, hidden]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan,bio) VALUES($1,'personal',$2,$3,$4)", [account.accountId, account.displayName, account.plan, `Bio of ${account.displayName}`]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [account.identityId, 'https://share.example.test', account.identityId, account.accountId, account.displayName]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await sql.query(`INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source)
    VALUES($1,'Share test neighbourhood','Share test city','GH','neighbourhood',true,'approved','test-fixture')`, [placeId]);
});
after(async () => { await pg.close(); });

async function readyAsset(owner: typeof author, kind: string, small: [number, number] | null = [720, 960]) {
  const id = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,content_type,byte_length,duration_seconds,upload_expires_at,small_key,small_width,small_height)
    VALUES($1,$2,$3,'ready',$4,$5,$6,$7,$8,500,$9,now()+interval '1 hour',$10,$11,$12)`,
  [id, owner.accountId, kind, `fixture-${id}`, `original/${id}`, `upload/${id}`, `rendered/${id}`, kind === 'audio' ? 'audio/mp4' : 'image/webp', kind === 'audio' ? 61 : null,
    kind === 'image' && small ? `rendered/${id}-sm.webp` : null, kind === 'image' && small ? small[0] : null, kind === 'image' && small ? small[1] : null]);
  return id;
}
async function publishedPost(owner: typeof author, caption: string, mediaIds?: string[]) {
  const collection = (await content.createCollection(owner, { name: `Share fixture ${randomUUID()}` })).collection;
  const { post } = await content.createPost(owner, {
    clientRequestId: randomUUID(), collectionId: collection.id, domainId: 'hair', placeId,
    mediaIds: mediaIds ?? [await readyAsset(owner, 'image')], narrationId: await readyAsset(owner, 'audio'),
    narrationVisibility: 'private', caption, privateContext: PRIVATE, rightsConfirmed: true,
  });
  await sql.query("UPDATE posts SET status='published',published_at=now() WHERE id=$1", [post.id]);
  return post.id as string;
}

test('a public published post gives its caption, author and a small public image, and nothing private', async () => {
  const image = await readyAsset(author, 'image', [720, 540]);
  const id = await publishedPost(author, 'Knotless braids for the weekend\nTook four hours.', [image]);
  const { post } = await share.post(id);
  assert.equal(post.id, id);
  assert.equal(post.caption, 'Knotless braids for the weekend\nTook four hours.');
  assert.deepEqual(post.author, { id: author.accountId, displayName: author.displayName, kind: 'personal' });
  assert.equal(post.title, null);
  // M-175: the place, already on the public post, is part of the readable address.
  assert.deepEqual(post.place, { name: 'Share test neighbourhood' });
  assert.deepEqual(post.image, { url: `/api/media/${image}/content?size=small`, width: 720, height: 540 });
  // M-085: once the worker has made the JPEG copy, previews use it.
  await sql.query("UPDATE media_assets SET share_key='rendered/x/og.jpg' WHERE id=$1", [image]);
  assert.deepEqual((await share.post(id)).post.image, { url: `/api/media/${image}/content?size=share`, width: 720, height: 540 });
  await sql.query('UPDATE media_assets SET share_key=NULL WHERE id=$1', [image]);
  const text = JSON.stringify(post);
  assert.ok(!text.includes(PRIVATE));
  assert.ok(!text.includes('key='));
});

test('link-only, private, chosen-people, unpublished, moderated and deleted posts are not found', async () => {
  for (const [visibility, status] of [['link', 'published'], ['private', 'published'], ['person', 'published'], ['public', 'needs_review'], ['public', 'hidden'], ['public', 'removed'], ['public', 'deleted']]) {
    const id = await publishedPost(author, `Secret caption ${visibility} ${status}`);
    await sql.query('UPDATE posts SET visibility=$2,status=$3,link_token=$4 WHERE id=$1', [id, visibility, status, visibility === 'link' ? 'k'.repeat(40) : null]);
    await assert.rejects(share.post(id), (error: any) => error?.status === 404, `${visibility}/${status} must be not found`);
  }
  await assert.rejects(share.post(randomUUID()), (error: any) => error?.status === 404);
  await assert.rejects(share.post('../posts/x'), /valid identifier/);
});

test('the preview image is left out unless it is public, small-rendered, wide enough and not too stretched', async () => {
  const cases: [string, [number, number] | null][] = [['no small rendition', null], ['too narrow', [200, 200]], ['panorama', [720, 150]], ['very tall', [300, 1300]]];
  for (const [label, small] of cases) {
    const id = await publishedPost(author, `Image case ${label}`, [await readyAsset(author, 'image', small)]);
    assert.equal((await share.post(id)).post.image, null, label);
  }
  const privateImage = await readyAsset(author, 'image');
  const id = await publishedPost(author, 'Private file inside a public post', [privateImage]);
  await sql.query("UPDATE media_assets SET visibility='private',privacy_from='own' WHERE id=$1", [privateImage]);
  assert.equal((await share.post(id)).post.image, null);
  // A later public photo is used when the first does not qualify.
  const second = await readyAsset(author, 'image', [720, 720]);
  const mixed = await publishedPost(author, 'Mixed', [await readyAsset(author, 'image', null), second]);
  assert.equal((await share.post(mixed)).post.image?.url, `/api/media/${second}/content?size=small`);
});

test('a visible profile with a public post gives name, handle, bio and a picture; hidden or post-less profiles are not found', async () => {
  await sql.query("UPDATE accounts SET handle='share_author' WHERE id=$1", [author.accountId]);
  const { account } = await share.account(author.accountId);
  assert.equal(account.displayName, author.displayName);
  assert.equal(account.handle, 'share_author');
  assert.equal(account.bio, `Bio of ${author.displayName}`);
  assert.match(account.image?.url ?? '', /^\/api\/media\/[0-9a-f-]+\/content\?size=small$/);
  // A public portrait is preferred.
  const portrait = await readyAsset(author, 'image', [720, 720]);
  await sql.query('UPDATE accounts SET portrait_asset_id=$2 WHERE id=$1', [author.accountId, portrait]);
  assert.deepEqual((await share.account(author.accountId)).account.image, { url: `/api/media/${portrait}/content?size=small`, width: 720, height: 720 });
  // One others cannot open is never in a preview: the newest public photo is.
  await sql.query("UPDATE media_assets SET visibility='private' WHERE id=$1", [portrait]);
  const instead = (await share.account(author.accountId)).account.image?.url;
  assert.ok(instead && !instead.includes(portrait));

  // Only a link-only post: nothing public to show.
  const linkOnly = await publishedPost(quiet, 'Quiet link post');
  await sql.query("UPDATE posts SET visibility='link',link_token=$2 WHERE id=$1", [linkOnly, 'q'.repeat(40)]);
  await assert.rejects(share.account(quiet.accountId), (error: any) => error?.status === 404);

  await publishedPost(hidden, 'Hidden profile post');
  await sql.query("UPDATE accounts SET profile_status='hidden' WHERE id=$1", [hidden.accountId]);
  await assert.rejects(share.account(hidden.accountId), (error: any) => error?.status === 404);
  await assert.rejects(share.account(randomUUID()), (error: any) => error?.status === 404);
});

test('the site map lists public posts and visible profiles only (M-146)', async () => {
  const shown = await publishedPost(author, 'In the site map');
  const flagged = await publishedPost(author, 'Being looked at');
  await sql.query('UPDATE posts SET flagged_at=now() WHERE id=$1', [flagged]);
  const linkOnly = await publishedPost(author, 'Not public');
  await sql.query("UPDATE posts SET visibility='private' WHERE id=$1", [linkOnly]);
  const ofHidden = await publishedPost(hidden, 'By a hidden profile');
  await sql.query("UPDATE accounts SET profile_status='hidden' WHERE id=$1", [hidden.accountId]);
  const posts = (await share.sitemapPage('posts')).items, profiles = (await share.sitemapPage('profiles', '1')).items;
  // M-175: the words of each readable address: the title, or the caption's first line, and the place.
  const entry = (id: string) => posts.find((item: any) => item.id === id) as any;
  assert.deepEqual([entry(shown).title, entry(shown).place], ['In the site map', 'Share test neighbourhood']);
  const titled = await publishedPost(author, 'First line\nPRIVATE-LOOKING second line');
  assert.equal(((await share.sitemapPage('posts')).items.find((item: any) => item.id === titled) as any).title, 'First line');
  await sql.query("UPDATE posts SET title='My own title' WHERE id=$1", [titled]);
  assert.equal(((await share.sitemapPage('posts')).items.find((item: any) => item.id === titled) as any).title, 'My own title');
  await sql.query("UPDATE posts SET status='deleted' WHERE id=$1", [titled]);
  assert.equal((profiles.find((item: any) => item.id === author.accountId) as any).displayName, author.displayName);
  const counts = await share.sitemapCounts();
  assert.deepEqual([counts.posts, counts.profiles], [posts.length, profiles.length]);
  const ids = posts.map((item: any) => item.id);
  assert.ok(ids.includes(shown));
  for (const post of [flagged, linkOnly, ofHidden]) assert.ok(!ids.includes(post));
  assert.match(posts[0].updatedAt!, /^\d{4}-/);
  assert.ok(profiles.some((item: any) => item.id === author.accountId));
  assert.ok(!profiles.some((item: any) => item.id === hidden.accountId));
  assert.deepEqual((await share.sitemapPage('posts', '2')).items, []);
  for (const [kind, page] of [['accounts', '1'], ['constructor', '1'], ['posts', '0'], ['posts', 'x'], ['posts', '1.5']]) await assert.rejects(share.sitemapPage(kind!, page), /Not found/);
});
