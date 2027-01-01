import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { monthlyUse } from '../dist/billing/monthly-use.js';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { ContentService } from '../dist/content/content.service.js';
import { ContentEngagementService, POST_PAGE_PART_BUDGET_MS, withinBudget } from '../dist/content/content.engagement.js';
import { feedDraw } from '../dist/content/feed-rank.js';
import { tellRecommended } from '../dist/content/attachments.js';
import { AdminService } from '../dist/admin/admin.service.js';
import { archiveOffering } from '../dist/content/content.reviews.js';

const pg = new PGlite();
function client(connection: any) {
  return {
    query: async (sql: string, params: unknown[] = []) => {
      const result = await connection.query(sql, params);
      return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
    },
  };
}
const sql = client(pg);
const database = { ...sql, transaction: (fn: any) => pg.transaction((tx) => fn(client(tx))) };
const content = new ContentService(database as any);
const engagement = new ContentEngagementService(database as any, content);
const actor = (plan: string, displayName: string) => ({ identityId: randomUUID(), accountId: randomUUID(), plan, displayName });
const creator = actor('Pro', 'Test creator');
const viewer = actor('Free', 'Test viewer');
const provider = actor('Plus', 'Test provider');
const outsider = actor('Free', 'Test unrelated account');
const firstPlace = randomUUID();
const secondPlace = randomUUID();
const broadPlace = randomUUID();
let collectionId: string;
let initialPlaces: number;

before(async () => {
  for (const name of ['0001_foundation.sql', '0002_auth.sql', '0003_content.sql', '0004_media.sql', '0005_review.sql', '0008_social.sql', '0009_post_drafts.sql', '0063_post_details_v10.sql', '0010_account_profiles.sql', '0011_lookup_indexes.sql', '0012_owner_deletion.sql', '0013_article_edits.sql', '0014_article_settings.sql', '0015_moderation.sql', '0016_article_keywords.sql', '0182_transcript_versions.sql', '0017_managed_accounts.sql', '0018_live_first_articles.sql', '0019_moderation_more.sql', '0020_offering_reviews.sql', '0021_organisation_accounts.sql', '0022_seed_import.sql', '0023_media_sources.sql', '0024_small_renditions.sql', '0025_ai_controls.sql', '0026_keyword_research.sql', '0027_attachments_collection_privacy.sql', '0028_owner_deletion_more.sql', '0031_share_lists_domain_rankings.sql', '0033_audio_waveforms.sql', '0035_plans_billing.sql', '0072_paystack_billing.sql', '0038_member_reports.sql', '0041_push_notifications.sql', '0043_write_limits.sql', '0050_offering_price_duration.sql', '0055_places_catalogue.sql', '0058_places_import.sql', '0064_member_names_staff_requests.sql', '0076_member_country.sql', '0078_business_ladder.sql', '0112_account_interests.sql', '0133_home_visits_and_asks.sql', '0138_whatsapp_numbers.sql', '0149_post_search_words.sql', '0090_bookings.sql', '0168_recommended_services.sql', '0169_recommendations_setting.sql']) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
    // 0059 (wallet, deactivation) needs tables this file does not load; only these columns are read here.
    if (name === '0010_account_profiles.sql') await pg.exec('ALTER TABLE accounts ADD COLUMN IF NOT EXISTS deactivated_at timestamptz, ADD COLUMN IF NOT EXISTS deactivated_by text');
    if (name === '0010_account_profiles.sql') await pg.exec('ALTER TABLE posts ADD COLUMN IF NOT EXISTS hidden_by_deactivation boolean NOT NULL DEFAULT false');
  }
  // Write limits (M-065) have their own tests; these fixtures write far more than one member would.
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  initialPlaces = (await content.searchPlaces({ q: '' })).items.length;
  for (const account of [creator, viewer, provider, outsider]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [account.identityId, 'https://identity.example.test', account.identityId, account.accountId, account.displayName]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  // Explicit test fixtures, never a production locality seed or coverage claim.
  await sql.query(`INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source)
    VALUES($1,'Test neighbourhood A','Test city','GH','neighbourhood',true,'approved','test-fixture'),
          ($2,'Test neighbourhood B','Test city','GH','neighbourhood',true,'approved','test-fixture'),
          ($3,'Test broad city',NULL,'GH','city',false,'approved','test-fixture')`, [firstPlace, secondPlace, broadPlace]);
  collectionId = (await content.createCollection(creator, { name: 'Test collection' })).collection.id;
});
after(async () => { await pg.close(); });

async function media(account = creator, kind = 'image', duration: number | null = null) {
  const id = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,$3,'ready',$4,$5,$6,$7,500,$8,now()+interval '1 hour')`,
  [id, account.accountId, kind, `test-${id}`, `objects/${id}`, `uploads/${id}`, kind === 'image' ? 'image/webp' : kind === 'video' ? 'video/mp4' : 'audio/mp4', duration]);
  return id;
}
async function postInput(account = creator, extra: Record<string, unknown> = {}) {
  const collection = account.accountId === creator.accountId ? collectionId : (await content.createCollection(account, { name: 'Test collection' })).collection.id;
  return {
    clientRequestId: randomUUID(), collectionId: collection, domainId: 'hair', placeId: firstPlace,
    mediaIds: [await media(account)], narrationId: await media(account, 'audio', 60),
    narrationVisibility: 'public', caption: 'A test post.', privateContext: '', rightsConfirmed: true,
    ...extra,
  };
}
async function publishedPost(account = creator, extra: Record<string, unknown> = {}) {
  const input = await postInput(account, extra);
  const { post } = await content.createPost(account, input);
  // Isolate API access/projection tests from the separately tested worker.
  await sql.query("UPDATE posts SET status='published',published_at=now(),narration_transcript=$2 WHERE id=$1", [post.id, 'A faithful test transcript.']);
  return { post, input };
}
async function offering(account = creator, kind = 'product', extra: Record<string, unknown> = {}) {
  return (await content.createOffering(account, {
    clientRequestId: randomUUID(), kind, name: 'Test offering', description: 'Details supplied for this test.',
    placeId: secondPlace, imageIds: [await media(account)], ...(kind === 'service' ? { priceMinor: 25000 } : {}), ...extra,
  })).offering;
}

test('the catalogue covers launch countries and search ignores case, accents, spacing and aliases (M-088)', async () => {
  assert.ok(initialPlaces >= 30);
  const names = async (q: string, countryCode = 'GH') => (await content.searchPlaces({ q, countryCode })).items.map((p: { name: string }) => p.name);
  assert.equal((await names('osu'))[0], 'Osu');
  assert.equal((await names('ƆSU'))[0], 'Osu');
  assert.equal((await names('eastlegon'))[0], 'East Legon');
  assert.equal((await names('east leg'))[0], 'East Legon');
  assert.equal((await names('Labadi'))[0], 'La');
  assert.equal((await names('kejetia'))[0], 'Kejetia');
  assert.ok((await names('osu accra')).includes('Osu'));
  assert.ok((await names('Yaba', 'NG')).includes('Yaba'));
  assert.ok((await names('bed stuy', 'US')).includes('Bedford-Stuyvesant'));
  // A big city narrows the search but is never offered as a post's place.
  const accra = await content.searchPlaces({ q: 'Accra', countryCode: 'GH' });
  assert.equal(accra.items.some((p: { name: string }) => p.name === 'Accra'), false);
  assert.equal(accra.broad[0].name, 'Accra');
  assert.ok(accra.items.length >= 20);
  // A near miss is offered as a suggestion, never silently chosen.
  const typo = await content.searchPlaces({ q: 'Dzorwlu', countryCode: 'GH' });
  assert.equal(typo.items.length, 0);
  assert.equal(typo.suggestions[0].name, 'Dzorwulu');
  assert.equal((await content.searchPlaces({ q: 'jhjhhhjh', countryCode: 'GH' })).items.length, 0);
});

test('a missing place becomes a provisional place its requester can post with at once (M-088)', async () => {
  await assert.rejects(content.requestPlace(viewer, { name: 'Accra', parentName: 'Greater Accra', countryCode: 'GH' }), /whole city or region/);
  const known = await content.requestPlace(viewer, { name: 'osu', parentName: 'Accra', countryCode: 'GH' });
  assert.equal(known.request, null);
  assert.equal(known.matches[0].name, 'Osu');
  const request = await content.requestPlace(viewer, { name: 'Requested area', parentName: 'Requested parent', countryCode: 'GH' });
  assert.equal(request.request!.status, 'pending');
  assert.equal(request.place!.provisional, true);
  assert.equal((await content.searchPlaces({ q: 'Requested area' })).items.length, 0);
  const duplicate = await content.requestPlace(viewer, { name: 'Requested area', parentName: 'Requested parent', countryCode: 'GH' });
  assert.equal(duplicate.request!.id, request.request!.id);
  assert.equal(duplicate.place!.id, request.place!.id);
  // Only the requester may use it, and only for posts and drafts.
  const posted = await content.createPost(viewer, await postInput(viewer, { placeId: request.place!.id }));
  assert.equal(posted.post.place.id, request.place!.id);
  await assert.rejects(content.createPost(creator, await postInput(creator, { placeId: request.place!.id })), /Can’t find your place/);
  const draft = await content.saveDraft(viewer, { expectedGeneration: null, expectedVersion: 0, privateContext: '', mediaIds: [], narrationVisibility: 'public', caption: 'Draft with a new place', placeId: request.place!.id });
  assert.equal((await content.readDraft(viewer)).draft?.place?.provisional, true);
  await content.discardDraft(viewer, { expectedGeneration: draft.draft.generation, expectedVersion: draft.draft.version });
  await assert.rejects(offering(viewer, 'product', { placeId: request.place!.id, serviceAreaIds: [request.place!.id] }), /approved/);
});

test('submission is durable and idempotent with one publication job, never immediate fake publication', async () => {
  const input = await postInput();
  const first = await content.createPost(creator, input);
  const replay = await content.createPost(creator, input);
  assert.equal(first.post.id, replay.post.id);
  assert.equal(first.post.status, 'processing');
  assert.equal(first.post.place.id, firstPlace);
  const jobs = await sql.query("SELECT id FROM jobs WHERE kind='publish-post' AND payload->>'postId'=$1", [first.post.id]);
  assert.equal(jobs.rows.length, 1);
  assert.equal((await content.listPosts({})).items.some((item: any) => item.id === first.post.id), false);
  await assert.rejects(content.getPost(first.post.id, viewer.accountId), /Post not found/);
  await assert.rejects(content.createPost(creator, { ...input, caption: 'Different content with same request ID' }), /already used/);
  const consent = await sql.query('SELECT rights_confirmed_by,rights_confirmed_at FROM posts WHERE id=$1', [first.post.id]);
  assert.equal(consent.rows[0].rights_confirmed_by, creator.identityId);
  assert.ok(consent.rows[0].rights_confirmed_at);
});

test('private narration and context never enter public or other-account post projections', async () => {
  const { post } = await publishedPost(creator, { narrationVisibility: 'private', privateContext: 'PRIVATE SOURCE SENTINEL' });
  await sql.query('UPDATE posts SET narration_transcript=$2,article=$3 WHERE id=$1', [post.id, 'PRIVATE TRANSCRIPT SENTINEL', 'A separately approved public article.']);
  const owner = (await content.getPost(post.id, creator.accountId)).post;
  const guest = (await content.getPost(post.id)).post;
  const other = (await content.getPost(post.id, viewer.accountId)).post;
  assert.equal(owner.privateContext, 'PRIVATE SOURCE SENTINEL');
  assert.equal(owner.narration?.transcript, 'PRIVATE TRANSCRIPT SENTINEL');
  for (const projected of [guest, other]) {
    assert.equal('privateContext' in projected, false);
    assert.equal('narration' in projected, false);
    assert.equal(JSON.stringify(projected).includes('PRIVATE'), false);
    assert.equal(projected.article, 'A separately approved public article.');
  }
});

test('public narration receives its faithful transcript without publishing owner context', async () => {
  const { post } = await publishedPost(creator, { privateContext: 'ONLY THE OWNER CAN READ THIS' });
  const publicPost = (await content.getPost(post.id)).post;
  assert.equal(publicPost.narration?.transcript, 'A faithful test transcript.');
  assert.match(publicPost.narration?.url ?? '', /\/api\/media\/.+\/content\?postId=/);
  assert.equal('privateContext' in publicPost, false);
});

test('ownership, real current plan and fine locality are checked before a post or job is committed', async () => {
  const input = await postInput();
  await assert.rejects(content.createPost(creator, { ...input, placeId: broadPlace }), /Can’t find your place/);
  await assert.rejects(content.createPost(viewer, { ...input, accountId: creator.accountId, plan: 'Ultra' }), /collection owned/);
  const foreignMedia = await media(viewer);
  await assert.rejects(content.createPost(creator, { ...input, mediaIds: [foreignMedia] }), /owned by your current account/);
  const noConsent = { ...input, rightsConfirmed: false };
  await assert.rejects(content.createPost(creator, noConsent), /permission to publish/);
  const viewerInput = await postInput(viewer, { narrationVisibility: 'private' });
  await assert.rejects(content.createPost({ ...viewer, plan: 'Ultra' }, viewerInput), /Private narration/);
});

test('a narration belongs to one post and is never reused, public or private', async () => {
  const privateInput = await postInput(creator, { narrationVisibility: 'private' });
  const first = await content.createPost(creator, privateInput);
  // Retrying the same submission still returns the same post.
  assert.equal((await content.createPost(creator, privateInput)).post.id, first.post.id);
  for (const narrationVisibility of ['public', 'private']) {
    await assert.rejects(
      content.createPost(creator, { ...privateInput, clientRequestId: randomUUID(), mediaIds: [await media(creator)], narrationVisibility, allowPublicNarrationReuse: true }),
      (error: any) => error.code === 'narration_already_used',
    );
  }
  // A submission whose processing failed never became visible, so its recording may be used again.
  await sql.query("UPDATE posts SET status='failed' WHERE id=$1", [first.post.id]);
  const retried = await content.createPost(creator, { ...privateInput, clientRequestId: randomUUID() });
  assert.notEqual(retried.post.id, first.post.id);
  const library = await sql.query("SELECT EXISTS(SELECT 1 FROM posts p WHERE p.narration_asset_id=$1 AND p.status<>'failed') AS used", [privateInput.narrationId]);
  assert.equal(library.rows[0].used, true);
  await sql.query("UPDATE posts SET status='removed' WHERE id=$1", [retried.post.id]);
});

test('an owner deletes a post: it leaves every page, its private text is cleared and others cannot delete it', async () => {
  const { post, input } = await publishedPost(creator, { narrationVisibility: 'private', privateContext: 'PRIVATE NOTES' });
  await assert.rejects(content.deletePost(viewer, post.id), /Post not found/);
  assert.deepEqual(await content.deletePost(creator, post.id), { deleted: true });
  await assert.rejects(content.getPost(post.id), /Post not found/);
  await assert.rejects(content.getPost(post.id, creator.accountId), /Post not found/);
  assert.equal((await content.listPosts({ limit: '50' })).items.some((item: any) => item.id === post.id), false);
  assert.equal((await content.listPosts({ limit: '50' }, creator.accountId, creator.accountId)).items.some((item: any) => item.id === post.id), false);
  const row = (await sql.query('SELECT status,narration_transcript,private_context FROM posts WHERE id=$1', [post.id])).rows[0];
  assert.deepEqual(row, { status: 'deleted', narration_transcript: null, private_context: '' });
  await assert.rejects(content.deletePost(creator, post.id), /Post not found/);
  // A deleted post still holds its narration, so the recording cannot move to a new post.
  await assert.rejects(content.createPost(creator, { ...input, clientRequestId: randomUUID() }), (error: any) => error.code === 'narration_already_used');
});

test('the creator edits a live article in plain text, with at least 300 words, and nobody else can', async () => {
  const { post } = await publishedPost();
  const own = (await content.getPost(post.id, creator.accountId)).post;
  const article = Array.from({ length: 310 }, (_, index) => 'detail' + index).join(' ');
  await assert.rejects(content.editArticle(viewer, post.id, { article, version: own.version }), /Post not found/);
  await assert.rejects(content.editArticle(creator, post.id, { article: 'Too short.', version: own.version }), /at least 300 words/);
  await assert.rejects(content.editArticle(creator, post.id, { article: '<b>' + article + '</b>', version: own.version }), /without HTML/);
  await assert.rejects(content.editArticle(creator, post.id, { article, version: own.version + 5 }), /changed in another tab/);
  const edited = (await content.editArticle(creator, post.id, { article, version: own.version })).post;
  assert.equal(edited.article, article);
  assert.ok(edited.articleEditedAt);
  assert.equal(edited.version, own.version + 1);
  const guest = (await content.getPost(post.id)).post;
  assert.equal(guest.article, article);
  assert.equal('version' in guest, false);
  await sql.query("UPDATE posts SET status='removed' WHERE id=$1", [post.id]);
});

test('older data that shares one recording never exposes its private post on a shared page', async () => {
  const privateInput = await postInput(creator, { narrationVisibility: 'private', privateContext: 'PRIVATE CONTEXT SENTINEL' });
  const privatePost = (await content.createPost(creator, privateInput)).post;
  // New posts can no longer share a narration (M-015). Before that rule, they could; keep
  // the projection safe for such rows by creating the second post with a fresh
  // recording and then pointing it at the shared one.
  const publicPost = (await content.createPost(creator, await postInput(creator, { narrationVisibility: 'public' }))).post;
  await sql.query('UPDATE posts SET narration_asset_id=$2 WHERE id=$1', [publicPost.id, privateInput.narrationId]);
  await sql.query("UPDATE posts SET status='published',published_at=now(),narration_transcript=$2 WHERE id=$1", [privatePost.id, 'PRIVATE TRANSCRIPT SENTINEL']);
  await sql.query("UPDATE posts SET status='published',published_at=now(),narration_transcript=$2 WHERE id=$1", [publicPost.id, 'Public transcript of the shared recording.']);
  const pick = (page: { items: any[] }) => {
    const items = page.items.filter((item) => item.id === privatePost.id || item.id === publicPost.id);
    assert.equal(items.length, 2);
    return items;
  };
  const pages = [
    await content.listPosts({ limit: '50' }),
    await content.listPosts({ limit: '50' }, undefined, viewer.accountId),
    await content.listPosts({ mode: 'discover', limit: '50' }),
    await content.listPosts({ mode: 'discover', limit: '50' }, undefined, outsider.accountId),
  ];
  for (const page of pages) {
    for (const item of pick(page)) {
      if (item.id === privatePost.id) {
        assert.equal('narration' in item, false);
        assert.equal('privateContext' in item, false);
        assert.equal(JSON.stringify(item).includes('SENTINEL'), false);
      } else {
        assert.equal(item.narration?.transcript, 'Public transcript of the shared recording.');
      }
    }
  }
  const owner = (await content.getPost(privatePost.id, creator.accountId)).post;
  assert.equal(owner.narration?.transcript, 'PRIVATE TRANSCRIPT SENTINEL');
  assert.equal(owner.privateContext, 'PRIVATE CONTEXT SENTINEL');
  await sql.query("UPDATE posts SET status='removed' WHERE id = ANY($1::uuid[])", [[privatePost.id, publicPost.id]]);
});

test('a block in either direction hides that person\'s comments from the viewer, but not from others', async () => {
  const people = [actor('Free', 'Blocked commenter'), actor('Free', 'Blocking reader'), actor('Free', 'Third participant')];
  for (const person of people) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [person.accountId, person.displayName, person.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [person.identityId, 'https://identity.example.test', person.identityId, person.accountId, person.displayName]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [person.identityId, person.accountId]);
  }
  const [blocked, reader, third] = people;
  const { post } = await publishedPost(creator);
  const hidden = (await engagement.createComment(blocked, post.id, { message: 'HIDDEN COMMENT SENTINEL', clientRequestId: randomUUID() })).comment;
  const reply = (await engagement.createComment(third, post.id, { message: 'A reply that stays visible.', parentId: hidden.id, clientRequestId: randomUUID() })).comment;
  await engagement.block(reader, blocked.accountId);
  const forReader = await engagement.comments(post.id, {}, reader.accountId);
  assert.equal(JSON.stringify(forReader).includes('HIDDEN COMMENT SENTINEL'), false);
  assert.equal(JSON.stringify(forReader).includes('Blocked commenter'), false);
  const keptReply = forReader.items.find((item: any) => item.id === reply.id);
  assert.ok(keptReply);
  assert.equal(keptReply.replyTo, null);
  const forBlocked = await engagement.comments(post.id, {}, blocked.accountId);
  assert.equal(forBlocked.items.some((item: any) => item.id === hidden.id), true);
  for (const page of [await engagement.comments(post.id, {}), await engagement.comments(post.id, {}, third.accountId)]) {
    assert.equal(page.items.some((item: any) => item.id === hidden.id), true);
  }
  const preview = (await content.listPosts({ limit: '50' }, undefined, reader.accountId)).items.find((item: any) => item.id === post.id);
  assert.notEqual(preview?.latestComment?.id, hidden.id);
  const guestPreview = (await content.listPosts({ limit: '50' })).items.find((item: any) => item.id === post.id);
  assert.equal(guestPreview?.latestComment?.id, hidden.id);
  await sql.query("UPDATE posts SET status='removed' WHERE id=$1", [post.id]);
});

test('a combined post page never waits long on one slow or failing part (M-111)', async () => {
  const started = Date.now();
  assert.equal(await withinBudget(new Promise(() => {}), 50), null, 'a part that never answers is left out');
  assert.ok(Date.now() - started < 1000);
  assert.equal(await withinBudget(Promise.reject(new Error('down')), 50), null);
  assert.deepEqual(await withinBudget(Promise.resolve({ items: [] }), 50), { items: [] });
  assert.equal(POST_PAGE_PART_BUDGET_MS, 1500);
});

test('the post page answer holds exactly what the post, comments, attachments and related endpoints answer (M-111)', async () => {
  const { post } = await publishedPost(creator);
  await engagement.createComment(creator, post.id, { message: 'A comment the post page brings along.', clientRequestId: randomUUID() });
  for (const viewer of [undefined, creator.accountId]) {
    const page: any = await engagement.postPage(post.id, viewer);
    assert.deepEqual(page.post, (await content.getPost(post.id, viewer)).post);
    assert.deepEqual(page.comments, await engagement.comments(post.id, { limit: '50' }, viewer));
    assert.deepEqual(page.attachments, await engagement.attachments(post.id, viewer));
    assert.deepEqual(page.related, await content.relatedPosts(post.id, viewer));
    assert.equal(page.comments.items.length, 1);
  }
  await sql.query("UPDATE posts SET status='removed' WHERE id=$1", [post.id]);
  await assert.rejects(engagement.postPage(post.id), /not found/i, 'a post the viewer may not see is refused as before');
  await assert.rejects(engagement.postPage('not-a-post'), /Post/);
});

test('member offerings remain separate from the feed and require permitted media and tiers', async () => {
  const beforeCount = (await sql.query('SELECT count(*) AS count FROM posts')).rows[0].count;
  const freeProduct = await offering(viewer);
  assert.equal(freeProduct.action, 'enquiry');
  // M-131: Free lists up to 3 services (Admin > Plans), then is refused.
  for (let i = 0; i < 3; i++) await offering(viewer, 'service', { name: `Free service ${i + 1}` });
  await assert.rejects(offering(viewer, 'service'), /allows 3 active services/);
  const service = await offering(provider, 'service');
  assert.equal(service.serviceAreas[0].id, secondPlace);
  assert.equal((await sql.query('SELECT count(*) AS count FROM posts')).rows[0].count, beforeCount);
});

test('an enquiry crosses accounts, preserves offering terms and rejects unrelated participants', async () => {
  const offer = await offering(provider, 'service', { name: 'Original terms' });
  const input = { clientRequestId: randomUUID(), offeringId: offer.id, message: 'Can you help with this look?' };
  const { enquiry } = await content.createEnquiry(viewer, input);
  assert.equal(enquiry.recipient.id, provider.accountId);
  assert.equal((await content.createEnquiry(viewer, input)).enquiry.id, enquiry.id);
  await sql.query("UPDATE content_offerings SET name='Changed later',version=version+1 WHERE id=$1", [offer.id]);
  assert.equal((await content.getEnquiry(provider, enquiry.id)).enquiry.offering.name, 'Original terms');
  const reply = { clientRequestId: randomUUID(), message: 'Yes. Please share your preferred date.' };
  const answered = await content.replyToEnquiry(provider, enquiry.id, reply);
  assert.equal(answered.enquiry.status, 'responded');
  assert.equal(answered.enquiry.messages.length, 2);
  assert.equal((await content.replyToEnquiry(provider, enquiry.id, reply)).enquiry.messages.length, 2);
  await assert.rejects(content.getEnquiry(outsider, enquiry.id), /not found/);
  await assert.rejects(content.replyToEnquiry(outsider, enquiry.id, { clientRequestId: randomUUID(), message: 'Not a participant' }), /not found/);  // Each side is told once per message (M-062); a repeated request does not repeat it.
  const notices = (await sql.query("SELECT account_id,kind FROM notifications WHERE event_key=$1 OR event_key LIKE 'enquiry-message:%' AND kind='enquiry_reply' AND account_id=$2", [`enquiry:${enquiry.id}`, viewer.accountId])).rows;
  assert.deepEqual(notices.map((row: any) => row.kind).sort(), ['enquiry', 'enquiry_reply']);
  assert.equal(notices.find((row: any) => row.kind === 'enquiry').account_id, provider.accountId);
});

test('the owner edits an offering; enquiries keep their snapshot and either side can close one', async () => {
  const offer = await offering(provider, 'service', { name: 'First name' });
  const { enquiry } = await content.createEnquiry(viewer, { clientRequestId: randomUUID(), offeringId: offer.id, message: 'Is this available?' });
  const photo = await media(provider);
  const edit = { version: offer.version, name: 'Better name', description: 'Clearer details.', imageIds: [photo], priceMinor: 25000 };
  await assert.rejects(content.updateOffering(viewer, offer.id, edit), /not found/);
  const { offering: edited } = await content.updateOffering(provider, offer.id, edit);
  assert.equal(edited.name, 'Better name');
  assert.equal(edited.version, offer.version + 1);
  assert.equal(edited.kind, 'service');
  assert.equal(edited.place.id, offer.place.id);
  assert.deepEqual(edited.media.map((item: any) => item.id), [photo]);
  await assert.rejects(content.updateOffering(provider, offer.id, edit), /changed somewhere else/);
  await assert.rejects(content.updateOffering(provider, offer.id, { ...edit, version: edited.version, imageIds: [await media(viewer)] }), /owned by your current account/);
  assert.equal((await content.getEnquiry(viewer, enquiry.id)).enquiry.offering.name, 'First name');
  await assert.rejects(content.closeEnquiry(outsider, enquiry.id), /not found/);
  assert.equal((await content.closeEnquiry(viewer, enquiry.id)).enquiry.status, 'closed');
  assert.equal((await content.closeEnquiry(provider, enquiry.id)).enquiry.status, 'closed');
  await assert.rejects(content.replyToEnquiry(provider, enquiry.id, { clientRequestId: randomUUID(), message: 'Late reply' }), /does not accept/);
});

test('three-level comments flatten deeper replies while retaining the actual addressee', async () => {
  const { post } = await publishedPost();
  const add = (parentId?: string) => engagement.createComment(viewer, post.id, { clientRequestId: randomUUID(), message: 'A comment', parentId });
  const first = (await add()).comment;
  const second = (await add(first.id)).comment;
  const third = (await add(second.id)).comment;
  const fourth = (await add(third.id)).comment;
  assert.equal(first.depth, 1);
  assert.equal(second.depth, 2);
  assert.equal(third.depth, 3);
  assert.equal(fourth.depth, 3);
  assert.equal(fourth.parentId, second.id);
  assert.equal(fourth.replyTo?.id, third.id);
  const elsewhere = await publishedPost();
  await assert.rejects(engagement.createComment(viewer, elsewhere.post.id, { clientRequestId: randomUUID(), message: 'Wrong thread', parentId: first.id }), /on this post/);
  const hidden = await content.createPost(creator, await postInput());
  await assert.rejects(engagement.comments(hidden.post.id, {}), /not found/);
});

test('reports are persistent idempotent review records, not false completion receipts', async () => {
  const { post } = await publishedPost();
  const body = { clientRequestId: randomUUID(), reason: 'privacy', details: 'Please review the publication permission.' };
  const reported = await engagement.report(viewer, post.id, body);
  assert.equal(reported.report.status, 'pending');
  assert.equal((await engagement.report(viewer, post.id, body)).report.id, reported.report.id);
  assert.equal((await sql.query('SELECT details FROM content_reports WHERE id=$1', [reported.report.id])).rows[0].details, body.details);
  await assert.rejects(engagement.report(viewer, post.id, { ...body, reason: 'invented-reason' }), /supported report reason/);
});

test('one own offering is pinned and replacements do not create duplicate placements', async () => {
  const { post } = await publishedPost();
  const first = await offering();
  const second = await offering(creator, 'service');
  await engagement.attachOffering(creator, post.id, { offeringId: first.id });
  assert.equal((await content.getPost(post.id)).post.ownOfferingKind, 'product');
  await engagement.attachOffering(creator, post.id, { offeringId: second.id });
  const shown = (await content.getPost(post.id)).post;
  assert.equal(shown.ownOfferingKind, 'service');
  // The post brings what its one line says (M-220), so the feed needs no further read.
  assert.equal(shown.attached?.id, second.id);
  assert.equal(shown.attached?.owner.id, creator.accountId);
  assert.equal(shown.attached?.bookable, undefined);
  assert.equal(shown.attached?.reviews, undefined);
  assert.match(shown.attached?.photo?.url ?? '', /offeringId=/);
  // It can be booked once a fee and a payout account are there.
  await sql.query('INSERT INTO offering_booking_fees(offering_id,salon_fee_minor) VALUES($1,2500)', [second.id]);
  await sql.query("INSERT INTO booking_payouts(account_id,business_name,settlement_kind,bank_code,account_last4,subaccount_code,mode,link_key) VALUES($1,'Maker','mobile_money','MTN','0000','ACCT_test','simulate','only-for-this-test-1')", [creator.accountId]);
  assert.equal((await content.getPost(post.id)).post.attached?.bookable, true);
  // A photo its owner made private is left out for everybody else.
  await sql.query("UPDATE media_assets SET visibility='private' WHERE id IN (SELECT asset_id FROM offering_media WHERE offering_id=$1)", [second.id]);
  assert.equal((await content.getPost(post.id)).post.attached?.photo, undefined);
  const attached = (await engagement.attachments(post.id)).items;
  assert.equal(attached.length, 1);
  assert.equal(attached[0]?.pinned, true);
  assert.equal(attached[0]?.offering.id, second.id);
  const foreignProduct = await offering(provider);
  await assert.rejects(engagement.attachOffering(provider, post.id, { offeringId: foreignProduct.id }), /Products may only/);
});

test('an author recommends somebody else’s service: theirs by name, once per post, and its provider can take it off (M-220)', async () => {
  const { post } = await publishedPost();
  const own = await offering();
  const service = await offering(outsider, 'service'); // A provider on Free: the author, not the provider, chose this.
  const product = await offering(outsider);
  await engagement.attachOffering(creator, post.id, { offeringId: own.id });
  await assert.rejects(engagement.attachOffering(creator, post.id, { offeringId: product.id }), /Products may only/);
  const placed = await engagement.attachOffering(creator, post.id, { offeringId: service.id, paid: true });
  assert.equal(placed.attachment.kind, 'recommended');

  // It takes the place of the author's own, and says whose it is.
  const shown = (await content.getPost(post.id)).post;
  assert.equal(shown.attached?.id, service.id);
  assert.equal(shown.attached?.owner.id, outsider.accountId);
  assert.equal(shown.attached?.recommended, true);
  assert.equal(shown.attached?.paid, true);
  assert.equal(shown.ownOfferingKind, undefined);
  const items = (await engagement.attachments(post.id)).items;
  assert.deepEqual(items.map((item: any) => [item.kind, item.pinned, item.paid, item.recommendedBy]), [['recommended', true, true, undefined]]);
  // Without payment it counts as a recommendation, one for each member.
  await engagement.attachOffering(creator, post.id, { offeringId: service.id });
  const again = await publishedPost();
  await engagement.attachOffering(creator, again.post.id, { offeringId: service.id });
  assert.equal((await engagement.attachments(post.id)).items[0]?.recommendedBy, 1);

  // The provider is told once for a post, however often the author changes their mind.
  const told = async (account: typeof creator) => (await sql.query("SELECT title,body FROM notifications WHERE account_id=$1 AND kind='service_attachment' AND post_id=$2 ORDER BY created_at", [account.accountId, post.id])).rows;
  assert.equal((await told(outsider)).length, 1);
  assert.match((await told(outsider))[0].title, /recommended your service/);

  // People ask the provider, not the author; and they can report it.
  const asked = await content.createEnquiry(viewer, { clientRequestId: randomUUID(), offeringId: service.id, postId: post.id, message: 'When are you free?' });
  assert.equal((await content.getEnquiry(outsider, asked.enquiry.id)).enquiry.offering.id, service.id);
  assert.equal((await engagement.report(viewer, post.id, { clientRequestId: randomUUID(), reason: 'spam', details: 'Not real.', attachmentId: placed.attachment.id })).report.status, 'pending');

  // A block between viewer and provider, or author and provider, hides it. The post stays.
  await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [outsider.accountId, viewer.accountId]);
  assert.equal((await content.getPost(post.id, viewer.accountId)).post.attached, undefined);
  assert.equal((await engagement.attachments(post.id, viewer.accountId)).items.length, 0);
  assert.equal((await content.getPost(post.id)).post.attached?.id, service.id);
  await sql.query('UPDATE account_blocks SET blocked_account_id=$2 WHERE blocker_account_id=$1', [outsider.accountId, creator.accountId]);
  assert.equal((await content.getPost(post.id)).post.attached, undefined);
  await assert.rejects(engagement.attachOffering(creator, again.post.id, { offeringId: service.id }), /no longer available/);
  await sql.query('DELETE FROM account_blocks WHERE blocker_account_id=$1', [outsider.accountId]);

  // The provider takes it off. The author hears of it and cannot put it back here.
  await engagement.removeAttachment(outsider, post.id);
  assert.equal((await content.getPost(post.id)).post.attached, undefined);
  assert.match((await told(creator)).at(-1).body, /took .* off your post/);
  const notices = (await told(creator)).length;
  await engagement.removeAttachment(outsider, post.id);
  assert.equal((await told(creator)).length, notices);
  await assert.rejects(engagement.attachOffering(creator, post.id, { offeringId: service.id }), /cannot be shown on this post any more/);
  assert.equal((await content.getPost(again.post.id)).post.attached?.id, service.id);
  // The author takes theirs off without telling anybody, and may put it back.
  await engagement.removeAttachment(creator, again.post.id);
  await engagement.attachOffering(creator, again.post.id, { offeringId: service.id });
  assert.equal((await content.getPost(again.post.id)).post.attached?.id, service.id);
  // The provider's no counts also just after the author took it off.
  await engagement.removeAttachment(creator, again.post.id);
  await engagement.removeAttachment(outsider, again.post.id);
  await assert.rejects(engagement.attachOffering(creator, again.post.id, { offeringId: service.id }), /cannot be shown on this post any more/);
});

test('a provider decides whether others may recommend their services: on until they say no (M-220)', async () => {
  const service = await offering(outsider, 'service');
  const { post } = await publishedPost();
  assert.deepEqual(await content.recommendationSettings(outsider.accountId), { open: true });
  assert.equal(((await content.getOffering(service.id)) as any).offering.recommendable, true);
  await engagement.attachOffering(creator, post.id, { offeringId: service.id });

  await assert.rejects(content.setRecommendationSettings(outsider, { open: 'no' }), /Choose whether/);
  await content.setRecommendationSettings(outsider, { open: false });
  assert.equal(((await content.getOffering(service.id)) as any).offering.recommendable, undefined);
  assert.equal((await content.getPost(post.id)).post.attached, undefined);
  assert.equal((await engagement.attachments(post.id)).items.length, 0);
  await assert.rejects(content.createEnquiry(viewer, { clientRequestId: randomUUID(), offeringId: service.id, postId: post.id, message: 'Hello?' }), /not an active eligible attachment/);
  await assert.rejects(engagement.attachOffering(creator, post.id, { offeringId: service.id }), /does not let others recommend/);
  assert.ok((await content.servicesToRecommend(creator, 'unrelated account')).items.every((item: any) => item.accountId !== outsider.accountId));
  // Their own posts are not touched.
  const mine = await offering();
  await content.setRecommendationSettings(creator, { open: false });
  const own = await publishedPost();
  await engagement.attachOffering(creator, own.post.id, { offeringId: mine.id });
  assert.equal((await content.getPost(own.post.id)).post.attached?.id, mine.id);
  await content.setRecommendationSettings(creator, { open: true });

  // On again: what was there is there again, and the choice is on record.
  await content.setRecommendationSettings(outsider, { open: true });
  assert.equal((await content.getPost(post.id)).post.attached?.id, service.id);
  const kept = (await sql.query("SELECT metadata FROM audit_events WHERE account_id=$1 AND action='recommendations.permission' ORDER BY created_at", [outsider.accountId])).rows;
  assert.deepEqual(kept.map((row: any) => row.metadata.open), [false, true]);
  await sql.query("UPDATE content_offerings SET status='archived' WHERE id=$1", [service.id]);
});

test('a post is submitted with a service in it, and the provider hears of it when the post is live (M-220)', async () => {
  const service = await offering(outsider, 'service');
  await assert.rejects(content.createPost(creator, { ...await postInput(), attach: { offeringId: randomUUID() } }), /no longer available/);
  const { post } = await content.createPost(creator, { ...await postInput(), attach: { offeringId: service.id, paid: false } });
  const told = async () => (await sql.query("SELECT 1 FROM notifications WHERE account_id=$1 AND post_id=$2", [outsider.accountId, post.id])).rows.length;
  await tellRecommended(database as any, { postId: post.id });
  assert.equal(await told(), 0);
  // Not for a post the provider cannot open; then once, when everybody can.
  await sql.query("UPDATE posts SET status='published',published_at=now(),visibility='private' WHERE id=$1", [post.id]);
  await tellRecommended(database as any, { postId: post.id });
  assert.equal(await told(), 0);
  await content.setPostVisibility(creator, post.id, { visibility: 'public' });
  await tellRecommended(database as any, { postId: post.id });
  assert.equal(await told(), 1);
  assert.equal((await content.getPost(post.id)).post.attached?.recommended, true);

  // The box where a member looks for a service: other people's, by service or by name.
  const found = (await content.servicesToRecommend(creator, 'unrelated account')).items;
  assert.ok(found.some((item: any) => item.id === service.id));
  assert.ok(found.every((item: any) => item.kind === 'service' && item.accountId !== creator.accountId));
  assert.deepEqual((await content.servicesToRecommend(creator, 'x')).items, []);
  assert.deepEqual((await content.servicesToRecommend(outsider, 'unrelated account')).items, []);

  // A draft keeps the choice.
  const draft = await content.saveDraft(creator, { expectedGeneration: null, expectedVersion: 0, caption: 'Later', privateContext: '', mediaIds: [], narrationId: null, narrationVisibility: 'public', collectionId: null, placeId: null, attach: { offeringId: service.id, paid: true } });
  assert.deepEqual(draft.draft.details.attach, { offeringId: service.id, paid: true });
  await content.discardDraft(creator, { expectedGeneration: draft.draft.generation, expectedVersion: draft.draft.version });
});

test('an enquiry cannot forge an association between a public post and an unattached offering', async () => {
  const { post } = await publishedPost();
  const ownProduct = await offering();
  const body = { clientRequestId: randomUUID(), offeringId: ownProduct.id, postId: post.id, message: 'A question about the offering attached to this post.' };
  await assert.rejects(content.createEnquiry(viewer, body), /not an active eligible attachment/);
  await engagement.attachOffering(creator, post.id, { offeringId: ownProduct.id });
  const sent = await content.createEnquiry(viewer, body);
  assert.equal(sent.enquiry.postId, post.id);
  assert.equal(sent.enquiry.offering.id, ownProduct.id);
  await engagement.removeAttachment(creator, post.id);
  assert.equal((await content.getPost(post.id)).post.ownOfferingKind, undefined);
  assert.equal((await content.getPost(post.id)).post.attached, undefined);
  await assert.rejects(content.createEnquiry(viewer, { ...body, clientRequestId: randomUUID() }), /not an active eligible attachment/);
  // A prior participant receipt remains valid after the placement is withdrawn.
  assert.equal((await content.getEnquiry(creator, sent.enquiry.id)).enquiry.offering.id, ownProduct.id);
});

test('post-referenced enquiries reject pending third-party placements and recheck current geography and creator control', async () => {
  const previous = process.env.MATLAO_ATTACHMENT_LIMIT_PLUS;
  process.env.MATLAO_ATTACHMENT_LIMIT_PLUS = '30';
  try {
    const { post } = await publishedPost();
    const remote = await offering(provider, 'service');
    const placement = await engagement.attachOffering(provider, post.id, { offeringId: remote.id, relevanceNote: 'Reviewed source examples relate to this reference.' });
    const body = { clientRequestId: randomUUID(), offeringId: remote.id, postId: post.id, message: 'Can you provide this service?' };
    await sql.query("UPDATE post_attachments SET status='pending_review' WHERE id=$1", [placement.attachment.id]);
    await assert.rejects(content.createEnquiry(viewer, body), /not an active eligible attachment/);
    // M-037: it goes live without an approval, so people can ask at once.
    await sql.query("UPDATE post_attachments SET status='active' WHERE id=$1", [placement.attachment.id]);
    assert.equal((await content.createEnquiry(viewer, body)).enquiry.postId, post.id);
    await sql.query('INSERT INTO offering_areas(offering_id,place_id) VALUES($1,$2)', [remote.id, firstPlace]);
    await assert.rejects(content.createEnquiry(viewer, { ...body, clientRequestId: randomUUID() }), /needs Max or Ultra/);
    await sql.query('DELETE FROM offering_areas WHERE offering_id=$1 AND place_id=$2', [remote.id, firstPlace]);
    await engagement.setAttachmentPolicy(creator, post.id, { allow: false });
    await assert.rejects(content.createEnquiry(viewer, { ...body, clientRequestId: randomUUID() }), /not an active eligible attachment/);
  } finally {
    if (previous === undefined) delete process.env.MATLAO_ATTACHMENT_LIMIT_PLUS;
    else process.env.MATLAO_ATTACHMENT_LIMIT_PLUS = previous;
  }
});

test('a block between the viewer and a provider hides that attached service from the viewer only', async () => {
  const previousLimit = process.env.MATLAO_ATTACHMENT_LIMIT_PLUS;
  process.env.MATLAO_ATTACHMENT_LIMIT_PLUS = '30';
  try {
    const { post } = await publishedPost();
    const remote = await offering(provider, 'service');
    const response = await engagement.attachOffering(provider, post.id, { offeringId: remote.id, relevanceNote: 'Relevant service examples.' });
    await sql.query("UPDATE post_attachments SET status='active',reviewed_by=$2,reviewed_at=now() WHERE id=$1", [response.attachment.id, creator.identityId]);
    assert.equal((await engagement.attachments(post.id, viewer.accountId)).items.length, 1);
    for (const [blocker, blocked] of [[viewer.accountId, provider.accountId], [provider.accountId, viewer.accountId]]) {
      await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [blocker, blocked]);
      assert.equal((await engagement.attachments(post.id, viewer.accountId)).items.length, 0);
      assert.equal((await engagement.attachments(post.id, outsider.accountId)).items.length, 1);
      assert.equal((await engagement.attachments(post.id)).items.length, 1);
      assert.equal((await engagement.attachments(post.id, provider.accountId)).items.length, 1);
      await sql.query('DELETE FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [blocker, blocked]);
    }
    // M-149: a deactivated provider is left out; the creator's own product stays, and the provider still sees theirs.
    const own = await offering(creator, 'product');
    await engagement.attachOffering(creator, post.id, { offeringId: own.id });
    await sql.query('UPDATE accounts SET deactivated_at=now() WHERE id=$1', [provider.accountId]);
    assert.deepEqual((await engagement.attachments(post.id, viewer.accountId)).items.map((item: any) => item.kind), ['own']);
    assert.equal((await engagement.attachments(post.id, provider.accountId)).items.length, 2);
    await sql.query('UPDATE accounts SET deactivated_at=NULL WHERE id=$1', [provider.accountId]);
    await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [viewer.accountId, creator.accountId]);
    await assert.rejects(engagement.attachments(post.id, viewer.accountId), /Post not found/);
    await sql.query('DELETE FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [viewer.accountId, creator.accountId]);
    await sql.query("UPDATE posts SET status='removed' WHERE id=$1", [post.id]);
  } finally {
    if (previousLimit === undefined) delete process.env.MATLAO_ATTACHMENT_LIMIT_PLUS;
    else process.env.MATLAO_ATTACHMENT_LIMIT_PLUS = previousLimit;
  }
});

test('a remote area does not bypass overlapping coverage and an eligible service goes on the post straight away', async () => {
  const previousLimit = process.env.MATLAO_ATTACHMENT_LIMIT_PLUS;
  process.env.MATLAO_ATTACHMENT_LIMIT_PLUS = '30';
  try {
    const { post } = await publishedPost();
    const overlapping = await offering(provider, 'service', { placeId: secondPlace, serviceAreaIds: [firstPlace, secondPlace] });
    await assert.rejects(engagement.attachOffering(provider, post.id, { offeringId: overlapping.id, relevanceNote: 'Relevant service examples.' }), /needs Max or Ultra/);
    const remote = await offering(provider, 'service');
    const response = await engagement.attachOffering(provider, post.id, { offeringId: remote.id, relevanceNote: 'Relevant service examples.' });
    assert.equal(response.attachment.status, 'active');
    assert.equal((await engagement.attachments(post.id)).items.length, 1);
    await engagement.setAttachmentPolicy(creator, post.id, { allow: false });
    assert.equal((await engagement.attachments(post.id)).items.length, 0);
    await assert.rejects(engagement.attachOffering(provider, post.id, { offeringId: remote.id, relevanceNote: 'Relevant examples.' }), /does not allow/);
    await assert.rejects(engagement.setAttachmentPolicy(viewer, post.id, { allow: false }), /Pro or above/);
  } finally {
    if (previousLimit === undefined) delete process.env.MATLAO_ATTACHMENT_LIMIT_PLUS;
    else process.env.MATLAO_ATTACHMENT_LIMIT_PLUS = previousLimit;
  }
});

test('blocking stops new enquiries and replies without erasing the prior participant record', async () => {
  const offer = await offering(provider, 'service');
  const { enquiry } = await content.createEnquiry(viewer, { clientRequestId: randomUUID(), offeringId: offer.id, message: 'An initial question.' });
  await engagement.block(provider, viewer.accountId);
  try {
    await assert.rejects(content.createEnquiry(viewer, { clientRequestId: randomUUID(), offeringId: offer.id, message: 'Another question.' }), /unavailable/);
    await assert.rejects(content.replyToEnquiry(viewer, enquiry.id, { clientRequestId: randomUUID(), message: 'A blocked reply.' }), /unavailable/);
    assert.equal((await content.getEnquiry(viewer, enquiry.id)).enquiry.messages.length, 1);
  } finally { await engagement.block(provider, viewer.accountId, true); }
});

test('an enquiry says which way it went and stays new until it is opened, answered or its notice is read', async () => {
  const offer = await offering(provider, 'service');
  const ask = async (message: string) => (await content.createEnquiry(viewer, { clientRequestId: randomUUID(), offeringId: offer.id, message })).enquiry;
  const first = await ask('Is Saturday free?');
  const row = async (who: typeof viewer, id: string, box?: string) => (await content.listEnquiries(who, box)).items.find((item) => item.id === id);
  assert.equal((await row(provider, first.id))?.unread, true);
  assert.equal((await row(viewer, first.id))?.unread, undefined, 'not new to the person who wrote it');
  assert.ok(await row(provider, first.id, 'received')); assert.equal(await row(provider, first.id, 'sent'), undefined);
  assert.ok(await row(viewer, first.id, 'sent')); assert.equal(await row(viewer, first.id, 'received'), undefined);
  await assert.rejects(content.listEnquiries(viewer, 'other'), /received or sent/);
  // Opened: the notice about it is read too.
  await assert.rejects(content.readEnquiryMessages(creator, first.id, { messageId: first.messages[0]!.id }), /not found/, 'only the two people in it');
  await content.readEnquiryMessages(provider, first.id, { messageId: first.messages[0]!.id });
  assert.equal((await row(provider, first.id))?.unread, undefined);
  assert.ok((await sql.query('SELECT read_at FROM notifications WHERE event_key=$1', [`enquiry:${first.id}`])).rows[0].read_at);
  // Two answers, of which the page showed only the first when it said what it had open.
  const reply = async (who: typeof viewer, message: string) => (await content.replyToEnquiry(who, first.id, { clientRequestId: randomUUID(), message })).enquiry;
  const shown = (await reply(provider, 'Yes, at ten.')).messages.at(-1)!;
  await reply(provider, 'Or at two.');
  await content.readEnquiryMessages(viewer, first.id, { messageId: shown.id });
  assert.equal((await row(viewer, first.id))?.unread, true, 'the second one arrived meanwhile');
  await reply(viewer, 'Ten is fine.');
  assert.equal((await row(viewer, first.id))?.unread, undefined, 'they wrote after it');
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM notifications WHERE account_id=$1 AND kind='enquiry_reply' AND split_part(event_key,':',3)=$2 AND read_at IS NULL", [viewer.accountId, first.id])).rows[0].n, 0);
  assert.equal((await row(provider, first.id))?.unread, true);
  // Marking the notice as read in Updates does the same.
  await sql.query("UPDATE notifications SET read_at=now() WHERE account_id=$1 AND kind='enquiry_reply'", [provider.accountId]);
  assert.equal((await content.getEnquiry(provider, first.id)).enquiry.unread, undefined);
});

test('free incoming follows stay closed until 20 outgoing follows, and a block at that threshold opens a 72 hour grace', async () => {
  const free = actor('Free', 'Free member');
  const outsider = actor('Basic', 'Outside member');
  const duringGrace = actor('Basic', 'Grace follower');
  const afterUnfollow = actor('Basic', 'Late follower');
  const targets = Array.from({ length: 20 }, (_, index) => actor('Basic', `Eligible ${index}`));
  for (const account of [free, outsider, duringGrace, afterUnfollow, ...targets]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
  }
  await assert.rejects(engagement.setFollow(outsider, free.accountId, true), /after following 20 people/);
  // M-098: the Free account hears once a day that someone wanted to follow it, and nothing else changes.
  await assert.rejects(engagement.setFollow(outsider, free.accountId, true), /after following 20 people/);
  const nudges = (await sql.query("SELECT title,body FROM notifications WHERE account_id=$1 AND event_key LIKE 'follow-limited:%'", [free.accountId])).rows;
  assert.equal(nudges.length, 1);
  assert.match(nudges[0].body, /You follow 0 of the 20 people .* Follow 20 more, or choose a plan in Membership/);
  const refusal = (target: string) => engagement.setFollow(outsider, target, true).then(() => '', (error: Error) => error.message);
  assert.equal(await refusal(free.accountId), 'This member can receive new followers after following 20 people. They are at 0. We’ve told them someone wants to follow.');
  // Somebody who switched notices about followers off is not said to have been told.
  await sql.query(`INSERT INTO notification_settings(account_id,value) VALUES($1,'{"follows":false}'::jsonb)`, [free.accountId]);
  assert.equal(await refusal(free.accountId), 'This member can receive new followers after following 20 people. They are at 0.');
  // Accounts curated by Matlao welcome new members, so they can be followed from the start (M-225).
  const curated = actor('Free', 'Curated account');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,managed) VALUES($1,'personal',$2,'Free',true)", [curated.accountId, curated.displayName]);
  assert.equal((await engagement.setFollow(outsider, curated.accountId, true)).following, true);
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM account_follows WHERE followee_account_id=$1', [free.accountId])).rows[0].n, 0);
  for (const target of targets) assert.equal((await engagement.setFollow(free, target.accountId, true)).following, true);
  assert.equal((await engagement.setFollow(free, targets[0].accountId, true)).following, true);
  assert.equal((await engagement.setFollow(outsider, free.accountId, true)).following, true);
  await engagement.block(targets[0], free.accountId);
  assert.equal((await engagement.setFollow(duringGrace, free.accountId, true)).following, true);
  await assert.rejects(engagement.setFollow(free, targets[0].accountId, true), /unavailable/);
  await engagement.setFollow(free, targets[1].accountId, false);
  await assert.rejects(engagement.setFollow(afterUnfollow, free.accountId, true), /after following 20 people/);
  await assert.rejects(engagement.setFollow(free, free.accountId, true), /your account/);
});

test('likes are idempotent and real, and saves stay private to the account that kept them', async () => {
  const { post } = await publishedPost();
  assert.equal((await engagement.setLike(viewer, post.id, true)).likeCount, 1);
  assert.equal((await engagement.setLike(viewer, post.id, true)).likeCount, 1);
  assert.equal((await engagement.setLike(viewer, post.id, false)).likeCount, 0);
  assert.equal((await engagement.setLike(viewer, post.id, true)).liked, true);
  assert.equal((await engagement.setSave(viewer, post.id, true)).saved, true);
  assert.equal((await engagement.setSave(viewer, post.id, true)).saved, true);
  const asViewer = (await content.getPost(post.id, viewer.accountId)).post;
  const asOther = (await content.getPost(post.id, outsider.accountId)).post;
  const asGuest = (await content.getPost(post.id)).post;
  assert.equal(asViewer.likeCount, 1);
  assert.equal(asViewer.liked, true);
  assert.equal(asViewer.saved, true);
  assert.equal(asOther.likeCount, 1);
  assert.equal(asOther.saved, false);
  assert.equal(asGuest.saved, false);
  assert.equal('saveCount' in asGuest, false);
  assert.equal('privateContext' in asGuest, false);
  const saved = await content.listSaved(viewer, {});
  assert.equal(saved.items.some((item: { id: string }) => item.id === post.id), true);
  assert.equal((await content.listSaved(outsider, {})).items.some((item: { id: string }) => item.id === post.id), false);
});

test('related posts group the creator, similar and different work, and respect privacy and blocks', async () => {
  const other = actor('Free', 'Related other creator');
  for (const account of [other]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [account.identityId, 'https://identity.example.test', account.identityId, account.accountId, account.displayName]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  const otherCollection = (await content.createCollection(other, { name: 'Other related collection' })).collection.id;
  const base = await publishedPost(creator, { caption: 'Related base' });
  await sql.query("UPDATE posts SET hashtags=ARRAY['relatedtag'] WHERE id=$1", [base.post.id]);
  const mine = await publishedPost(creator, { caption: 'Related same creator' });
  const alike = await publishedPost(other, { caption: 'Related alike', collectionId: otherCollection, placeId: secondPlace });
  await sql.query("UPDATE posts SET hashtags=ARRAY['RelatedTag'] WHERE id=$1", [alike.post.id]);
  const unlike = await publishedPost(other, { caption: 'Related unlike', collectionId: otherCollection, placeId: secondPlace });
  const hidden = await publishedPost(other, { caption: 'Related private', collectionId: otherCollection, placeId: secondPlace });
  await sql.query("UPDATE posts SET visibility='private', hashtags=ARRAY['relatedtag'] WHERE id=$1", [hidden.post.id]);
  const related = await content.relatedPosts(base.post.id, viewer.accountId);
  const ids = (kind: string) => (related.groups.find((group: any) => group.kind === kind)?.items ?? []).map((item: any) => item.id);
  assert.ok(ids('creator').includes(mine.post.id));
  assert.ok(!ids('creator').includes(base.post.id));
  assert.ok(ids('similar').includes(alike.post.id));
  assert.ok(ids('different').includes(unlike.post.id));
  const all = related.groups.flatMap((group: any) => group.items.map((item: any) => item.id));
  assert.ok(!all.includes(hidden.post.id));
  for (const item of related.groups.flatMap((group: any) => group.items)) assert.equal('privateContext' in item, false);
  await engagement.block(viewer, other.accountId);
  try {
    const blocked = await content.relatedPosts(base.post.id, viewer.accountId);
    assert.ok(!blocked.groups.flatMap((group: any) => group.items).some((item: any) => item.account_id === other.accountId || item.author?.id === other.accountId));
    await assert.rejects(content.relatedPosts(alike.post.id, viewer.accountId), /Post not found/);
  } finally { await engagement.block(viewer, other.accountId, true); }
  await assert.rejects(content.relatedPosts(hidden.post.id, viewer.accountId), /Post not found/);
  // Keep later feed tests independent of these fixtures.
  await sql.query("UPDATE posts SET status='removed' WHERE id = ANY($1::uuid[])", [[base, mine, alike, unlike, hidden].map(item => item.post.id)]);
});

test('saved search matches visible text across every page, counts all matches and never searches private narration', async () => {
  const searcher = actor('Free', 'Saved search viewer');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [searcher.accountId, searcher.displayName, searcher.plan]);
  const created: string[] = [];
  const match = await publishedPost(creator, { caption: 'Zigzag cornrows for the weekend' });
  created.push(match.post.id);
  await sql.query("UPDATE posts SET narration_transcript='secretword only in narration', hashtags=ARRAY['zigzag'] WHERE id=$1", [match.post.id]);
  await engagement.setSave(searcher, match.post.id, true);
  // Newer saves fill the first page so the only match sits on a later page.
  for (let index = 0; index < 3; index++) {
    const other = await publishedPost(creator, { caption: 'Plain braids ' + index });
    created.push(other.post.id);
    await engagement.setSave(searcher, other.post.id, true);
  }
  const unfiltered = await content.listSaved(searcher, { limit: '2' });
  assert.equal(unfiltered.total, 4);
  assert.equal(unfiltered.items.some((item: { id: string }) => item.id === match.post.id), false);
  const found = await content.listSaved(searcher, { q: 'ZIGZAG  weekend', limit: '2' });
  assert.deepEqual(found.items.map((item: { id: string }) => item.id), [match.post.id]);
  assert.equal(found.total, 1);
  assert.equal(found.nextCursor, null);
  assert.equal((await content.listSaved(searcher, { q: '#zigzag Test neighbourhood' })).total, 1);
  assert.equal((await content.listSaved(searcher, { q: 'secretword' })).total, 0);
  assert.equal((await content.listSaved(searcher, { q: '100%_' })).total, 0);
  assert.equal((await content.listSaved(outsider, { q: 'zigzag' })).total, 0);
  await assert.rejects(content.listSaved(searcher, { q: ['zigzag'] }), /Search must be text/);
  // Keep later feed tests independent of these fixtures.
  await sql.query("UPDATE posts SET status='removed' WHERE id = ANY($1::uuid[])", [created]);
});

test('an account can remove only its own save after publication is removed or its creator blocks it', async () => {
  const removed = await publishedPost();
  for (const account of [viewer, outsider]) await engagement.setSave(account, removed.post.id, true);
  await sql.query("UPDATE posts SET status='removed' WHERE id=$1", [removed.post.id]);
  assert.deepEqual(await engagement.setSave(viewer, removed.post.id, false), { saved: false });
  assert.deepEqual(await engagement.setSave(viewer, removed.post.id, false), { saved: false });
  assert.deepEqual((await sql.query('SELECT account_id FROM post_saves WHERE post_id=$1', [removed.post.id])).rows,
    [{ account_id: outsider.accountId }]);
  await assert.rejects(engagement.setSave(viewer, removed.post.id, true), /Post not found/);

  const blocked = await publishedPost();
  for (const account of [viewer, outsider]) await engagement.setSave(account, blocked.post.id, true);
  await engagement.block(creator, viewer.accountId);
  try {
    assert.deepEqual(await engagement.setSave(viewer, blocked.post.id, false), { saved: false });
    assert.deepEqual(await engagement.setSave(viewer, blocked.post.id, false), { saved: false });
    assert.deepEqual((await sql.query('SELECT account_id FROM post_saves WHERE post_id=$1', [blocked.post.id])).rows,
      [{ account_id: outsider.accountId }]);
    await assert.rejects(engagement.setSave(viewer, blocked.post.id, true), /unavailable/);
    assert.deepEqual(await engagement.setSave(viewer, randomUUID(), false), { saved: false });
  } finally { await engagement.block(creator, viewer.accountId, true); }
});

test('For you ranks followed accounts ahead, Following is chronological, and Surprise me keeps one seed', async () => {
  const followed = await publishedPost(creator, { caption: 'Followed look #locs' });
  const other = await publishedPost(provider, { caption: 'Newer look' });
  await sql.query('UPDATE posts SET published_at=$2 WHERE id=$1', [followed.post.id, '2026-12-01T00:00:00.000Z']);
  await sql.query('UPDATE posts SET published_at=$2 WHERE id=$1', [other.post.id, '2026-12-08T00:00:00.000Z']);
  await engagement.setFollow(viewer, creator.accountId, true);
  const discover = await content.listPosts({ mode: 'discover', limit: '50' }, undefined, viewer.accountId);
  const discoverIds = discover.items.map((item: { id: string }) => item.id);
  assert.ok(discoverIds.indexOf(followed.post.id) < discoverIds.indexOf(other.post.id));
  assert.equal(discover.mode, 'discover');
  const chronological = await content.listPosts({ limit: '50' });
  const chronologicalIds = chronological.items.map((item: { id: string }) => item.id);
  assert.ok(chronologicalIds.indexOf(other.post.id) < chronologicalIds.indexOf(followed.post.id));
  const following = await content.listPosts({ mode: 'following', limit: '50' }, undefined, viewer.accountId);
  assert.equal(following.items.some((item: { id: string }) => item.id === other.post.id), false);
  assert.equal(following.items.some((item: { id: string }) => item.id === followed.post.id), true);
  assert.deepEqual((await content.listPosts({ mode: 'following' })).items, []);
  const tagged = await content.listPosts({ mode: 'discover', tag: 'locs' }, undefined, viewer.accountId);
  assert.equal(tagged.items.some((item: { id: string }) => item.id === followed.post.id), true);
  assert.equal(tagged.items.some((item: { id: string }) => item.id === other.post.id), false);
  assert.deepEqual((await content.listPosts({ mode: 'discover', style: 'Braids' })).items, []);
  const first = await content.listPosts({ mode: 'surprise', seed: '11', limit: '50' });
  const second = await content.listPosts({ mode: 'surprise', seed: '11', limit: '50' });
  assert.deepEqual(first.items.map((item: { id: string }) => item.id), second.items.map((item: { id: string }) => item.id));
  const guest = (await content.getPost(followed.post.id)).post;
  assert.equal('privateContext' in guest, false);
  assert.equal(guest.author.displayName, creator.displayName);
  assert.equal('handle' in guest.author, false);
});

test('public profiles and collections expose published work only', async () => {
  const hidden = await content.createCollection(creator, { name: 'Unpublished collection' });
  const draft = await content.createPost(creator, await postInput(creator, { collectionId: hidden.collection.id, caption: 'Still private', privateContext: 'HIDDEN CONTEXT' }));
  await assert.rejects(content.publicCollection(hidden.collection.id, {}, viewer.accountId), /not found/);
  const visible = await publishedPost(creator, { caption: 'Public collection item', privateContext: 'OWNER ONLY CONTEXT' });
  const listed = await content.publicCollection(visible.input.collectionId, {}, outsider.accountId);
  assert.equal(listed.items.some((item: { id: string }) => item.id === visible.post.id), true);
  assert.equal(listed.items.some((item: { id: string }) => item.id === draft.post.id), false);
  assert.equal(listed.items.some((item: { privateContext?: string }) => 'privateContext' in item), false);
  const profile = await content.publicProfile(creator.accountId, outsider.accountId);
  assert.equal(profile.account.displayName, creator.displayName);
  assert.equal('email' in profile.account, false);
  assert.equal(profile.collections.some((collection: { id: string }) => collection.id === hidden.collection.id), false);
  assert.equal(profile.collections.some((collection: { id: string }) => collection.id === visible.input.collectionId), true);
  await assert.rejects(content.publicProfile(outsider.accountId), /not found/);
});

test('a style filters Feed and Explore, and only the creator sets it (M-146)', async () => {
  const locs = await publishedPost(creator, { caption: 'Style filter first', styleCategory: 'Locs' });
  const locsToo = await publishedPost(creator, { caption: 'Style filter second', styleCategory: 'Locs' });
  const wig = await publishedPost(creator, { caption: 'Style filter third', styleCategory: 'Wigs' });
  const plain = await publishedPost(creator, { caption: 'Style filter fourth' });
  const ids = (page: any) => page.items.map((post: { id: string }) => post.id);
  const mine = (page: any) => ids(page).filter((id: string) => [locs, locsToo, wig, plain].some((entry) => entry.post.id === id)).sort();
  const both = [locs.post.id, locsToo.post.id].sort();

  assert.deepEqual(mine(await content.searchPublic({ style: 'locs' }, outsider.accountId)), both);
  assert.deepEqual(mine(await content.searchPublic({ style: 'Locs', q: 'Style filter' }, outsider.accountId)), both);
  assert.deepEqual(mine(await content.searchPublic({ style: 'All styles', q: 'Style filter' }, outsider.accountId)).length, 4);
  assert.equal((await content.searchPublic({ style: 'Locs' }, outsider.accountId)).styleAvailable, true);

  assert.deepEqual(mine(await content.listPosts({ mode: 'discover', style: 'Locs' }, undefined, outsider.accountId)), both);
  assert.equal(mine(await content.listPosts({ mode: 'discover', style: 'All styles', limit: '50' }, undefined, outsider.accountId)).length, 4);
  assert.deepEqual(ids(await content.listPosts({ mode: 'discover', style: 'Box braids' }, undefined, outsider.accountId)), []);
  // Paging stays inside the style, and a cursor from one style is refused in another.
  const first = await content.listPosts({ mode: 'discover', style: 'Locs', limit: '1' }, undefined, outsider.accountId) as any;
  const second = await content.listPosts({ mode: 'discover', style: 'Locs', limit: '1', cursor: first.nextCursor }, undefined, outsider.accountId) as any;
  assert.deepEqual([...ids(first), ...ids(second)].sort(), both);
  await assert.rejects(content.listPosts({ mode: 'discover', style: 'Wigs', cursor: first.nextCursor }, undefined, outsider.accountId), /cursor is invalid/);
  await engagement.setFollow(outsider, creator.accountId, true);
  assert.deepEqual(mine(await content.listPosts({ mode: 'following', style: 'Locs' }, undefined, outsider.accountId)), both);
  await engagement.setFollow(outsider, creator.accountId, false);

  await assert.rejects(content.setPostStyle(outsider, plain.post.id, { styleCategory: 'Locs' }), /not found/);
  await assert.rejects(content.setPostStyle(creator, plain.post.id, { styleCategory: 'Box braids' }), /from the list/);
  await assert.rejects(content.setPostStyle(creator, plain.post.id, {}), /from the list/);
  await content.setPostStyle(creator, plain.post.id, { styleCategory: 'Locs' });
  assert.equal(mine(await content.searchPublic({ style: 'Locs' }, outsider.accountId)).length, 3);
  await content.setPostStyle(creator, plain.post.id, { styleCategory: null });
  assert.deepEqual(mine(await content.searchPublic({ style: 'Locs' }, outsider.accountId)), both);
  // Later tests count posts by style.
  for (const entry of [locs, locsToo, wig, plain]) await content.setPostStyle(creator, entry.post.id, { styleCategory: null });
});

test('search finds people by @handle, and not a hidden profile (M-146)', async () => {
  const post = await publishedPost(creator, { caption: 'Handle search post' });
  await sql.query("UPDATE accounts SET handle='ama_braids' WHERE id=$1", [creator.accountId]);
  const crowd: string[] = [];
  const find = async (q: string) => content.searchPublic({ q, limit: '50' }, outsider.accountId) as any;
  try {
    for (const q of ['@ama_braids', '@AMA', 'ama_braids']) {
      const found = await find(q);
      assert.deepEqual(found.people.map((person: any) => [person.id, person.handle]), [[creator.accountId, 'ama_braids']], q);
      assert.ok(found.items.some((item: any) => item.id === post.post.id), q);
    }
    // An underscore is a letter here, never a wildcard; words in posts do not match an @search.
    assert.deepEqual((await find('@am__braids')).people, []);
    assert.deepEqual((await find('@handle')).items, []);
    // The exact handle comes first, however many others start with it and sort before it by name.
    for (let n = 0; n < 24; n++) {
      const id = randomUUID();
      await sql.query("INSERT INTO accounts(id,kind,display_name,handle,plan) VALUES($1,'personal',$2,$3,'Free')", [id, 'Aba ' + n, 'ama_braids_' + n]);
      await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,domain_id,place_id,status,caption,private_context,narration_visibility,rights_confirmed_at,published_at)
        SELECT $1,$2,$3,'x',collection_id,domain_id,place_id,'published','Crowd','',narration_visibility,now(),now() FROM posts WHERE id=$4`, [randomUUID(), id, randomUUID(), post.post.id]);
      crowd.push(id);
    }
    for (const q of ['@ama_braids', 'ama_braids']) assert.equal((await find(q)).people[0].id, creator.accountId, q);
    assert.equal((await find('@ama_braids')).people.length, 20);
    await sql.query('DELETE FROM posts WHERE account_id=ANY($1::uuid[])', [crowd]);
    await sql.query("UPDATE accounts SET profile_status='hidden' WHERE id=$1", [creator.accountId]);
    assert.deepEqual((await find('@ama_braids')).people, []);
    assert.equal((await find('Test creator')).people[0].handle, undefined);
  } finally {
    await sql.query("UPDATE accounts SET handle=NULL,profile_status='visible' WHERE id=$1", [creator.accountId]);
  }
});

test('explore lists published posts by default and continues after its anchor', async () => {
  const older = await publishedPost(creator, { caption: 'Older explore discovery post', privateContext: 'OLDER PRIVATE NOTE' });
  const newer = await publishedPost(creator, { caption: 'Newer explore discovery post', privateContext: 'NEWER PRIVATE NOTE' });
  const hidden = await content.createPost(creator, await postInput(creator, { caption: 'Unpublished explore discovery post' }));
  await sql.query("UPDATE posts SET published_at=$2 WHERE id=$1", [older.post.id, '2098-01-01T00:00:00.000Z']);
  await sql.query("UPDATE posts SET published_at=$2 WHERE id=$1", [newer.post.id, '2099-01-01T00:00:00.000Z']);
  const open = await content.searchPublic({ limit: '50' }, outsider.accountId);
  const ids = open.posts.map((post: { id: string }) => post.id);
  assert.equal(ids.includes(newer.post.id), true);
  assert.equal(ids.includes(older.post.id), true);
  assert.equal(ids.includes(hidden.post.id), false);
  assert.ok(ids.indexOf(newer.post.id) < ids.indexOf(older.post.id));
  assert.equal(open.posts.some((post: { privateContext?: string }) => 'privateContext' in post), false);
  const cursor = Buffer.from(JSON.stringify({ createdAt: '2099-01-01T00:00:00.000Z', id: newer.post.id })).toString('base64url');
  const next = await content.searchPublic({ cursor, limit: '50' }, outsider.accountId);
  assert.equal(next.posts.some((post: { id: string }) => post.id === newer.post.id), false);
  assert.equal(next.posts.some((post: { id: string }) => post.id === older.post.id), true);
  const named = await content.searchPublic({ q: 'Newer explore discovery' }, outsider.accountId);
  assert.deepEqual(named.posts.map((post: { id: string }) => post.id), [newer.post.id]);
  const styled = await content.searchPublic({ style: 'Box braids' }, outsider.accountId);
  assert.equal(styled.styleAvailable, false);
  assert.deepEqual(styled.posts, [], 'an unknown style never shows every post');
  const measured = open.posts.find((post: { id: string; media: { id: string }[] }) => post.id === newer.post.id);
  await sql.query('UPDATE media_assets SET width=1122, height=1402 WHERE id=$1', [measured.media[0].id]);
  const sized = await content.searchPublic({ q: 'Newer explore discovery' }, outsider.accountId);
  assert.equal(sized.posts[0].media[0].width, 1122);
  assert.equal(sized.posts[0].media[0].height, 1402);
  assert.equal('privateContext' in sized.posts[0], false);
  const nails = await publishedPost(creator, { caption: 'Nails explore discovery post' });
  await sql.query("UPDATE posts SET domain_id='nails' WHERE id=$1", [nails.post.id]);
  assert.equal((await content.searchPublic({ limit: '50' }, outsider.accountId)).posts.some((post: { id: string }) => post.id === nails.post.id), false);
  assert.equal((await content.searchPublic({ domain: 'all', limit: '50' }, outsider.accountId)).posts.some((post: { id: string }) => post.id === nails.post.id), true);
  assert.equal((await content.searchPublic({ domain: 'nails' }, outsider.accountId)).posts.some((post: { id: string }) => post.id === newer.post.id), false);
  await sql.query("UPDATE posts SET domain_id='hair' WHERE id=$1", [nails.post.id]);
  assert.equal((await content.searchPublic({ area: 'Test neighbourhood A', q: 'Newer explore discovery' }, outsider.accountId)).posts.some((post: { id: string }) => post.id === newer.post.id), true);
  assert.equal((await content.searchPublic({ area: 'Missing neighbourhood' }, outsider.accountId)).posts.some((post: { id: string }) => post.id === newer.post.id), false);
  assert.equal(open.places.some((place: { name: string }) => place.name === 'Test neighbourhood A'), true);
  await sql.query("UPDATE posts SET status='removed' WHERE id=$1", [older.post.id]);
  const withoutOlder = await content.searchPublic({ q: 'Older explore discovery' }, outsider.accountId);
  assert.equal(withoutOlder.posts.some((post: { id: string }) => post.id === older.post.id), false);
  assert.deepEqual(withoutOlder.note, { leftOut: ['older'] }, 'M-173: the word nothing matches is left out, and named');
  await sql.query("UPDATE posts SET status='failed' WHERE id=$1", [hidden.post.id]);
  assert.equal((await content.searchPublic({ q: 'Unpublished explore discovery' }, outsider.accountId)).posts.some((post: { id: string }) => post.id === hidden.post.id), false);
  await sql.query("UPDATE posts SET status='published' WHERE id=$1", [older.post.id]);
  await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [creator.accountId, outsider.accountId]);
  try {
    assert.equal((await content.searchPublic({ q: 'Newer explore discovery' }, outsider.accountId)).posts.length, 0);
  } finally {
    await sql.query('DELETE FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [creator.accountId, outsider.accountId]);
  }
  await assert.rejects(content.searchPublic({ domain: 'not-a-domain' }), /not available/);
});

test('a cursor cannot reveal an unpublished collection, while an exhausted public page remains readable', async () => {
  const { collection } = await content.createCollection(creator, { name: 'Private collection cursor regression' });
  const cursor = Buffer.from(JSON.stringify({ createdAt: '2000-01-01T00:00:00.000Z', id: randomUUID() })).toString('base64url');
  for (const reader of [undefined, viewer.accountId]) {
    await assert.rejects(content.publicCollection(collection.id, {}, reader), /Collection not found/);
    await assert.rejects(content.publicCollection(collection.id, { cursor }, reader), /Collection not found/);
  }
  const owner = await content.publicCollection(collection.id, { cursor }, creator.accountId);
  assert.equal(owner.collection.name, collection.name);
  assert.deepEqual(owner.items, []);

  const { post } = await publishedPost(creator, { collectionId: collection.id });
  const exhausted = await content.publicCollection(collection.id, { cursor }, viewer.accountId);
  assert.equal(exhausted.collection.id, collection.id);
  assert.deepEqual(exhausted.items, []);
  assert.equal(exhausted.nextCursor, null);
  await sql.query("UPDATE posts SET status='removed' WHERE id=$1", [post.id]);
  for (const reader of [undefined, viewer.accountId]) {
    await assert.rejects(content.publicCollection(collection.id, { cursor }, reader), /Collection not found/);
  }
});

test('reusing one video ten times consumes ten lower-tier publication reservations and retry does not consume eleven', async () => {
  const base = await postInput(viewer, { mediaIds: [await media(viewer, 'video', 40)] });
  let first: any;
  for (let index = 0; index < 10; index++) {
    // Each post needs its own narration (M-015); only the video is reused.
    const input = { ...base, clientRequestId: `video-reservation-${index}`, narrationId: await media(viewer, 'audio', 60) };
    const result = await content.createPost(viewer, input);
    if (index === 0) first = { input, result };
  }
  assert.equal((await content.createPost(viewer, first.input)).post.id, first.result.post.id);
  const eleventh = { ...base, clientRequestId: 'eleventh-video', narrationId: await media(viewer, 'audio', 60) };
  await assert.rejects(content.createPost(viewer, eleventh), /allows 10 post video uses/);
  await sql.query("UPDATE posts SET status='failed' WHERE id=$1", [first.result.post.id]);
  assert.equal((await content.createPost(viewer, eleventh)).post.status, 'processing');
});

test('narration minutes are a monthly allowance; a deleted post gives its minutes back (M-146)', async () => {
  const member = actor('Free', 'Narration member');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [member.accountId, member.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [member.identityId, 'https://identity.example.test', member.identityId, member.accountId, member.displayName]);
  const long = (await content.createPost(member, await postInput(member, { narrationId: await media(member, 'audio', 38 * 60) }))).post;
  const next = await postInput(member, { narrationId: await media(member, 'audio', 150) });
  await assert.rejects(content.createPost(member, next), /40 minutes of narration a month, and about 2 minutes are left/);
  const use = await monthlyUse(sql as any, member.accountId);
  assert.deepEqual(use?.narrationMinutes, { used: 38, limit: 40 });
  assert.equal((await content.createPost(member, await postInput(member, { narrationId: await media(member, 'audio', 90) }))).post.status, 'processing', 'a shorter one still fits');
  await sql.query("UPDATE posts SET status='deleted' WHERE id=$1", [long.id]);
  assert.equal((await content.createPost(member, next)).post.status, 'processing');
  await sql.query('UPDATE accounts SET managed=true WHERE id=$1', [member.accountId]);
  assert.equal(await monthlyUse(sql as any, member.accountId), null, 'curated accounts have no monthly limit');
});

function pageIds(page: { items: { id: string }[] }) {
  return page.items.map((item) => item.id);
}

async function datedPost(account: typeof creator, caption: string, publishedAt: string) {
  const { post } = await publishedPost(account, { caption });
  await sql.query('UPDATE posts SET published_at=$2 WHERE id=$1', [post.id, publishedAt]);
  return post.id;
}

test('ranked continuation stays after its anchor when posts, follows and blocks change', async () => {
  await engagement.setFollow(viewer, creator.accountId, true);
  await engagement.setFollow(viewer, provider.accountId, true);
  const removal = 'feedrm';
  const removed = await datedPost(creator, `Returned #${removal}`, '2024-04-04T00:00:00.000Z');
  const anchor = await datedPost(provider, `Anchor #${removal}`, '2024-03-03T00:00:00.000Z');
  const third = await datedPost(creator, `Kept #${removal}`, '2024-02-02T00:00:00.000Z');
  const fourth = await datedPost(provider, `Last #${removal}`, '2024-01-01T00:00:00.000Z');
  const following = { mode: 'following', tag: removal, limit: '2' };
  const first = await content.listPosts(following, undefined, viewer.accountId);
  assert.deepEqual(pageIds(first), [removed, anchor]);
  await sql.query("UPDATE posts SET status='removed' WHERE id=$1", [removed]);
  assert.deepEqual(pageIds(await content.listPosts({ ...following, cursor: first.nextCursor }, undefined, viewer.accountId)), [third, fourth]);
  await sql.query("UPDATE posts SET status='removed' WHERE id=$1", [anchor]);
  assert.deepEqual(pageIds(await content.listPosts({ ...following, cursor: first.nextCursor }, undefined, viewer.accountId)), [third, fourth]);

  const arrival = 'feednew';
  const boundary = await datedPost(creator, `Boundary #${arrival}`, '2024-04-04T00:00:00.000Z');
  const older = await datedPost(provider, `Older #${arrival}`, '2024-01-01T00:00:00.000Z');
  const opened = await content.listPosts({ mode: 'following', tag: arrival, limit: '1' }, undefined, viewer.accountId);
  assert.deepEqual(pageIds(opened), [boundary]);
  const ahead = await datedPost(creator, `Ahead #${arrival}`, '2024-05-05T00:00:00.000Z');
  const behind = await datedPost(provider, `Behind #${arrival}`, '2024-02-02T00:00:00.000Z');
  const continued = await content.listPosts({ mode: 'following', tag: arrival, limit: '2', cursor: opened.nextCursor }, undefined, viewer.accountId);
  assert.equal(pageIds(continued).includes(ahead), false);
  assert.deepEqual(pageIds(continued), [behind, older]);

  const blocking = 'feedblk';
  const blockedPost = await datedPost(provider, `Blocked #${blocking}`, '2024-05-05T00:00:00.000Z');
  const kept = await datedPost(creator, `Kept #${blocking}`, '2024-04-04T00:00:00.000Z');
  const blockedLater = await datedPost(provider, `Later blocked #${blocking}`, '2024-01-01T00:00:00.000Z');
  const beforeBlock = await content.listPosts({ mode: 'following', tag: blocking, limit: '1' }, undefined, viewer.accountId);
  assert.deepEqual(pageIds(beforeBlock), [blockedPost]);
  await engagement.block(viewer, provider.accountId);
  const blockedPage = await content.listPosts({ mode: 'following', tag: blocking, limit: '2', cursor: beforeBlock.nextCursor }, undefined, viewer.accountId);
  assert.deepEqual(pageIds(blockedPage), [kept]);
  assert.equal(pageIds(blockedPage).includes(blockedLater), false);
  await engagement.block(viewer, provider.accountId, true);

  await engagement.setFollow(viewer, provider.accountId, false);
  const followTag = 'feedfol';
  const followed = await datedPost(creator, `Followed #${followTag}`, '2024-01-01T00:00:00.000Z');
  const boosted = await datedPost(provider, `Boosted #${followTag}`, '2024-06-01T00:00:00.000Z');
  const unfollowed = await datedPost(outsider, `Unfollowed #${followTag}`, '2024-03-01T00:00:00.000Z');
  const discoverFirst = await content.listPosts({ mode: 'discover', tag: followTag, limit: '1' }, undefined, viewer.accountId);
  assert.deepEqual(pageIds(discoverFirst), [followed]);
  await engagement.setFollow(viewer, provider.accountId, true);
  const discoverNext = await content.listPosts({ mode: 'discover', tag: followTag, limit: '2', cursor: discoverFirst.nextCursor }, undefined, viewer.accountId);
  assert.deepEqual(pageIds(discoverNext), [unfollowed]);
  assert.deepEqual(pageIds(await content.listPosts({ mode: 'discover', tag: followTag, limit: '3' }, undefined, viewer.accountId)).slice(0, 2), [boosted, followed]);
  const followedNewest = await datedPost(provider, `Newest followed #${followTag}`, '2024-08-08T00:00:00.000Z');
  const followedOlder = await datedPost(creator, `Older followed #${followTag}`, '2024-02-02T00:00:00.000Z');
  const openFollowing = await content.listPosts({ mode: 'following', tag: followTag, limit: '1' }, undefined, viewer.accountId);
  assert.deepEqual(pageIds(openFollowing), [followedNewest]);
  await engagement.setFollow(viewer, provider.accountId, false);
  const afterUnfollow = await content.listPosts({ mode: 'following', tag: followTag, limit: '2', cursor: openFollowing.nextCursor }, undefined, viewer.accountId);
  assert.equal(pageIds(afterUnfollow).includes(boosted), false);
  assert.deepEqual(pageIds(afterUnfollow), [followedOlder, followed]);

  const surpriseTag = 'feedsur';
  const surpriseIds = [
    await datedPost(creator, `One #${surpriseTag}`, '2024-01-01T00:00:00.000Z'),
    await datedPost(provider, `Two #${surpriseTag}`, '2024-02-02T00:00:00.000Z'),
    await datedPost(outsider, `Three #${surpriseTag}`, '2024-03-03T00:00:00.000Z'),
    await datedPost(creator, `Four #${surpriseTag}`, '2024-04-04T00:00:00.000Z'),
  ];
  const surprise = await content.listPosts({ mode: 'surprise', tag: surpriseTag, seed: '11', limit: '2' });
  const surpriseNext = await content.listPosts({ mode: 'surprise', tag: surpriseTag, seed: '11', limit: '2', cursor: surprise.nextCursor });
  assert.equal(pageIds(surpriseNext).some((id) => pageIds(surprise).includes(id)), false);
  const surpriseAnchor = surprise.items[1].id as string;
  await sql.query("UPDATE posts SET status='removed' WHERE id = ANY($1::uuid[])", [[surprise.items[0].id, surpriseAnchor]]);
  assert.deepEqual(pageIds(await content.listPosts({ mode: 'surprise', tag: surpriseTag, seed: '11', limit: '2', cursor: surprise.nextCursor })), pageIds(surpriseNext));
  const extra = await datedPost(outsider, `Arrival #${surpriseTag}`, '2024-07-07T00:00:00.000Z');
  const draw = feedDraw(extra, 11);
  const anchorDraw = feedDraw(surpriseAnchor, 11);
  const belongsAfter = draw > anchorDraw || (draw === anchorDraw && extra.localeCompare(surpriseAnchor) > 0);
  const surpriseAfter = await content.listPosts({ mode: 'surprise', tag: surpriseTag, seed: '11', limit: '10', cursor: surprise.nextCursor });
  assert.equal(pageIds(surpriseAfter).includes(extra), belongsAfter);
  assert.equal(pageIds(surpriseNext).every((id) => pageIds(surpriseAfter).includes(id)), true);
  assert.equal(surpriseIds.length, 4);

  const legacy = Buffer.from(JSON.stringify({
    rankOffset: 2, mode: 'following', seed: 1, authorId: null, placeId: null, tag: removal, domainId: 'hair', style: '',
  })).toString('base64url');
  await assert.rejects(content.listPosts({ mode: 'following', tag: removal, cursor: legacy }, undefined, viewer.accountId), /feed cursor is invalid/);
  await assert.rejects(content.listPosts({ mode: 'following', tag: removal, cursor: first.nextCursor }, undefined, outsider.accountId), /feed cursor is invalid/);
  await assert.rejects(content.listPosts({ mode: 'following', tag: removal, cursor: first.nextCursor }), /feed cursor is invalid/);
  await assert.rejects(content.listPosts({ mode: 'discover', tag: removal, cursor: first.nextCursor }, undefined, viewer.accountId), /feed cursor is invalid/);
  await assert.rejects(content.listPosts({ mode: 'following', tag: 'other', cursor: first.nextCursor }, undefined, viewer.accountId), /feed cursor is invalid/);
  const changed = JSON.parse(Buffer.from(String(first.nextCursor), 'base64url').toString('utf8')) as { anchor: { publishedAt: number } };
  changed.anchor.publishedAt = 0;
  const rewound = Buffer.from(JSON.stringify(changed)).toString('base64url');
  assert.deepEqual(pageIds(await content.listPosts({ mode: 'following', tag: removal, cursor: rewound }, undefined, viewer.accountId)), []);
});

test('a For you post that falls behind its anchor is not served again by the next cursor', async () => {
  await engagement.setFollow(viewer, creator.accountId, true);
  await engagement.setFollow(viewer, provider.accountId, true);
  const tag = 'feedback';
  const returned = await datedPost(creator, `Returned #${tag}`, '2024-08-01T00:00:00.000Z');
  const anchor = await datedPost(provider, `Anchor #${tag}`, '2024-07-01T00:00:00.000Z');
  const older = await datedPost(creator, `Older #${tag}`, '2024-01-01T00:00:00.000Z');
  const first = await content.listPosts({ mode: 'discover', tag, limit: '2' }, undefined, viewer.accountId);
  assert.deepEqual(pageIds(first), [returned, anchor]);
  await engagement.setFollow(viewer, creator.accountId, false);
  const second = await content.listPosts({ mode: 'discover', tag, limit: '1', cursor: first.nextCursor }, undefined, viewer.accountId);
  assert.deepEqual(pageIds(second), [returned]);
  assert.ok(second.nextCursor);
  assert.notEqual(second.nextCursor, first.nextCursor);
  const third = await content.listPosts({ mode: 'discover', tag, limit: '2', cursor: second.nextCursor }, undefined, viewer.accountId);
  assert.deepEqual(pageIds(third), [older]);
  assert.equal(pageIds(third).includes(returned), false);
  assert.equal(pageIds(third).includes(anchor), false);
  const seen = new Set<string>();
  const cards = [...pageIds(first), ...pageIds(second), ...pageIds(third)].filter((id) => !seen.has(id) && Boolean(seen.add(id)));
  assert.deepEqual(cards, [returned, anchor, older]);
  assert.deepEqual(pageIds(await content.listPosts({ mode: 'discover', tag, limit: '2', cursor: second.nextCursor }, undefined, viewer.accountId)), [older]);
  await engagement.setFollow(viewer, creator.accountId, true);
});

function serviceThatChangesOnHydration(change: () => Promise<void>) {
  let armed = true;
  return new ContentService({
    query: async (text: string, params: unknown[] = []) => {
      if (armed && text.includes('p.id = ANY($1::uuid[])') && text.includes("p.status='published'")) {
        armed = false;
        await change();
      }
      return database.query(text, params);
    },
    transaction: (fn: (client: typeof database) => Promise<unknown>) => database.transaction(fn),
  } as any);
}

test('hydration rechecks publication, blocks and follows without skipping the next eligible post', async () => {
  await engagement.setFollow(viewer, creator.accountId, true);
  await engagement.setFollow(viewer, provider.accountId, true);
  async function pageAfter(tag: string, change: (dropped: string) => Promise<void>) {
    const boundary = await datedPost(creator, `Boundary #${tag}`, '2024-04-04T00:00:00.000Z');
    const dropped = await datedPost(provider, `Dropped #${tag}`, '2024-03-03T00:00:00.000Z');
    const kept = await datedPost(creator, `Kept #${tag}`, '2024-02-02T00:00:00.000Z');
    const extra = await datedPost(creator, `Extra #${tag}`, '2024-01-01T00:00:00.000Z');
    const query = { mode: 'following' as const, tag, limit: '1' };
    const opened = await content.listPosts(query, undefined, viewer.accountId);
    assert.deepEqual(pageIds(opened), [boundary]);
    const racing = serviceThatChangesOnHydration(() => change(dropped));
    const filled = await racing.listPosts({ ...query, cursor: opened.nextCursor }, undefined, viewer.accountId);
    assert.deepEqual(pageIds(filled), [kept]);
    assert.equal(pageIds(filled).includes(dropped), false);
    assert.deepEqual(pageIds(await content.listPosts({ ...query, cursor: filled.nextCursor }, undefined, viewer.accountId)), [extra]);
  }
  await pageAfter('feedhyd', async (dropped) => {
    await sql.query("UPDATE posts SET status='removed' WHERE id=$1", [dropped]);
  });
  await pageAfter('feedhblk', async () => {
    await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [viewer.accountId, provider.accountId]);
  });
  await sql.query('DELETE FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [viewer.accountId, provider.accountId]);
  await pageAfter('feedhfol', async () => {
    await sql.query('DELETE FROM account_follows WHERE follower_account_id=$1 AND followee_account_id=$2', [viewer.accountId, provider.accountId]);
  });
  await engagement.setFollow(viewer, provider.accountId, true);
});

test('a first post without a collection goes in "My work", made once and only with the post (M-174)', async () => {
  const starter = actor('Free', 'First poster');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [starter.accountId, starter.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [starter.identityId, 'https://identity.example.test', starter.identityId, starter.accountId, starter.displayName]);
  const input = async (extra: Record<string, unknown> = {}) => ({
    clientRequestId: randomUUID(), collectionId: null, domainId: 'hair', placeId: firstPlace, mediaIds: [await media(starter)],
    narrationId: await media(starter, 'audio', 60), narrationVisibility: 'public', caption: '', rightsConfirmed: true, ...extra,
  });
  const names = async () => (await content.listCollections(starter)).items.map((item: { name: string }) => item.name);
  assert.deepEqual((await content.readDraft(starter)).start, { collectionId: null, place: null });
  // The 60-second rule still holds, and a refused post leaves no collection behind.
  await assert.rejects(async () => content.createPost(starter, await input({ narrationId: await media(starter, 'audio', 20) })));
  assert.deepEqual(await names(), []);

  const first = await input();
  const { post } = await content.createPost(starter, first);
  assert.equal((await content.createPost(starter, first)).post.id, post.id);
  const { collectionId: _none, ...without } = await input();
  await content.createPost(starter, without);
  assert.deepEqual(await names(), ['My work']);
  const own = (await content.listCollections(starter)).items[0]!.id;
  const used = await sql.query<{ collection_id: string }>('SELECT DISTINCT collection_id FROM posts WHERE account_id=$1', [starter.accountId]);
  assert.deepEqual(used.rows.map((row: any) => row.collection_id), [own]);
  // Someone else's collection is still refused.
  await assert.rejects(async () => content.createPost(starter, await input({ collectionId })), /collection owned/);
});

test('a new draft starts with the collection and place of the newest post, while both can be used (M-174)', async () => {
  const maker = actor('Free', 'Returning poster');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [maker.accountId, maker.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [maker.identityId, 'https://identity.example.test', maker.identityId, maker.accountId, maker.displayName]);
  const older = await publishedPost(maker, { placeId: firstPlace });
  await sql.query("UPDATE posts SET created_at=now()-interval '1 day' WHERE id=$1", [older.post.id]);
  const braids = (await content.createCollection(maker, { name: 'Braids' })).collection.id;
  const newest = await publishedPost(maker, { placeId: secondPlace, collectionId: braids });
  const { draft, start } = await content.readDraft(maker);
  assert.equal(draft, null);
  assert.equal(start.collectionId, braids);
  assert.deepEqual(start.place, { id: secondPlace, name: 'Test neighbourhood B', parentName: 'Test city', countryCode: 'GH' });
  // Another account gets nothing from it.
  assert.notEqual((await content.readDraft(outsider)).start.collectionId, braids);
  // A place that can no longer be used is not offered.
  await sql.query("UPDATE places SET status='retired' WHERE id=$1", [secondPlace]);
  assert.equal((await content.readDraft(maker)).start.place, null);
  await sql.query("UPDATE places SET status='approved' WHERE id=$1", [secondPlace]);
  // A collection that is not public is not filled in, because a new post in it is public.
  await sql.query("UPDATE collections SET visibility='private' WHERE id=$1", [braids]);
  assert.equal((await content.readDraft(maker)).start.collectionId, null);
  const inPrivate = await content.createPost(maker, await postInput(maker, { collectionId: braids }));
  assert.equal((await sql.query<{ visibility: string }>('SELECT visibility FROM posts WHERE id=$1', [inPrivate.post.id])).rows[0].visibility, 'public');
  await content.deletePost(maker, inPrivate.post.id);
  await sql.query("UPDATE collections SET visibility='public',deleted_at=now() WHERE id=$1", [braids]);
  assert.equal((await content.readDraft(maker)).start.collectionId, null);
  // A deleted post no longer decides.
  await content.deletePost(maker, newest.post.id);
  assert.equal((await content.readDraft(maker)).start.place?.id, firstPlace);
});

test('a studio draft stays with its owner, conflicts by generation, and discard leaves media in place', async () => {
  const image = await media(creator);
  const secondImage = await media(creator);
  const narration = await media(creator, 'audio', 90);
  const before = Number((await sql.query<{ count: string }>('SELECT count(*)::text AS count FROM media_assets')).rows[0].count);
  const blank = { expectedGeneration: null, expectedVersion: 0, privateContext: '', mediaIds: [] as string[], narrationVisibility: 'public' as const };
  assert.equal((await content.readDraft(creator)).draft, null);
  const saved = await content.saveDraft(creator, {
    ...blank, caption: 'Kept caption', privateContext: 'Private note',
    mediaIds: [image, secondImage], narrationId: narration, collectionId, placeId: firstPlace,
  });
  assert.equal(saved.draft.version, 1);
  assert.equal(typeof saved.draft.generation, 'string');
  assert.deepEqual(saved.draft.mediaIds, [image, secondImage]);
  assert.equal(saved.draft.narrationVisibility, 'public');
  assert.equal(saved.draft.privateContext, 'Private note');
  assert.equal(Object.hasOwn(saved.draft, 'rightsConfirmed'), false);
  const viewerDraft = await content.saveDraft(viewer, { ...blank, caption: 'Viewer only', privateContext: 'Viewer secret' });
  assert.equal(viewerDraft.draft.caption, 'Viewer only');
  assert.equal((await content.readDraft(creator)).draft?.caption, 'Kept caption');
  assert.equal((await content.readDraft(viewer)).draft?.privateContext, 'Viewer secret');
  await assert.rejects(() => content.saveDraft(viewer, {
    ...blank, caption: 'Borrowed', mediaIds: [image],
  }), /owned by your current account/);
  await assert.rejects(() => content.saveDraft(creator, {
    ...blank, caption: 'Stale tab',
  }), (error: any) => error.code === 'draft_conflict' && error.draft.generation === saved.draft.generation);
  const newer = await content.saveDraft(creator, {
    expectedGeneration: saved.draft.generation, expectedVersion: 1, caption: 'Newer caption', privateContext: 'Private note',
    mediaIds: [secondImage, image], narrationId: narration, narrationVisibility: 'private', collectionId, placeId: firstPlace,
  });
  assert.equal(newer.draft.version, 2);
  assert.equal(newer.draft.generation, saved.draft.generation);
  assert.equal(newer.draft.narrationVisibility, 'private');
  assert.deepEqual(newer.draft.mediaIds, [secondImage, image]);
  await assert.rejects(() => content.saveDraft(creator, {
    expectedGeneration: saved.draft.generation, expectedVersion: 1, caption: 'Old tab', privateContext: '', mediaIds: [image], narrationVisibility: 'public',
  }), (error: any) => error.draft.caption === 'Newer caption' && error.draft.narrationVisibility === 'private');
  await assert.rejects(() => content.saveDraft(creator, {
    expectedGeneration: saved.draft.generation, expectedVersion: 2, caption: 'No consent stored', privateContext: '', mediaIds: [], narrationVisibility: 'public', rightsConfirmed: true,
  }), /not stored in the draft/);
  const raced = await Promise.allSettled([
    content.saveDraft(outsider, { ...blank, caption: 'Outsider first' }),
    content.saveDraft(outsider, { ...blank, caption: 'Outsider second' }),
  ]);
  const created = raced.filter((item): item is PromiseFulfilledResult<any> => item.status === 'fulfilled');
  const refused = raced.filter(item => item.status === 'rejected');
  assert.equal(created.length, 1);
  assert.equal(refused.length, 1);
  assert.equal((refused[0] as PromiseRejectedResult).reason.code, 'draft_conflict');
  assert.equal((await content.readDraft(outsider)).draft?.caption, created[0].value.draft.caption);
  await assert.rejects(() => content.discardDraft(creator, { expectedGeneration: saved.draft.generation, expectedVersion: 1 }), (error: any) => error.code === 'draft_conflict' && error.draft.version === 2);
  assert.equal((await content.readDraft(creator)).draft?.caption, 'Newer caption');
  await content.discardDraft(creator, { expectedGeneration: newer.draft.generation, expectedVersion: newer.draft.version });
  assert.equal((await content.readDraft(creator)).draft, null);
  const replacement = await content.saveDraft(creator, { ...blank, caption: 'Replacement', narrationVisibility: 'private' });
  await assert.rejects(() => content.saveDraft(creator, {
    expectedGeneration: newer.draft.generation, expectedVersion: newer.draft.version, caption: 'Resurrected', privateContext: '', mediaIds: [], narrationVisibility: 'public',
  }), (error: any) => error.code === 'draft_conflict' && error.draft.generation === replacement.draft.generation);
  assert.equal((await content.readDraft(creator)).draft?.caption, 'Replacement');
  assert.equal((await content.readDraft(creator)).draft?.narrationVisibility, 'private');
  await content.discardDraft(creator, { expectedGeneration: replacement.draft.generation, expectedVersion: replacement.draft.version });
  assert.equal((await content.readDraft(viewer)).draft?.caption, 'Viewer only');
  assert.equal((await sql.query('SELECT id FROM media_assets WHERE id=$1', [image])).rows.length, 1);
  assert.equal(Number((await sql.query<{ count: string }>('SELECT count(*)::text AS count FROM media_assets')).rows[0].count), before);
  await content.discardDraft(viewer, { expectedGeneration: viewerDraft.draft.generation, expectedVersion: viewerDraft.draft.version });
  await content.discardDraft(outsider, { expectedGeneration: created[0].value.draft.generation, expectedVersion: created[0].value.draft.version });
});

test('members name themselves once every 14 days, and a freed handle is held 30 days (M-109)', async () => {
  const owner = actor('Free', 'Kwame From AccessLobby');
  const other = actor('Free', 'Handle hunter');
  for (const account of [owner, other]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [account.identityId, 'https://identity.example.test', account.identityId, account.accountId, account.displayName]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  await publishedPost(owner, { caption: 'Name test post' });
  const before = await content.publicProfile(owner.accountId, owner.accountId);
  assert.deepEqual([before.editable?.displayName, before.editable?.nameEditable, before.editable?.nameChangeAvailableAt], ['Kwame From AccessLobby', true, undefined]);
  await assert.rejects(() => content.updateProfile(owner, { displayName: 'K' }), /2–60/);
  await assert.rejects(() => content.updateProfile(owner, { displayName: 'x'.repeat(61) }), /2–60/);
  await assert.rejects(() => content.updateProfile(owner, { displayName: 'Mat-lao Support' }), /kept for Matlao/);
  const named = await content.updateProfile(owner, { displayName: '  Kwame   Locs\u0007 ' });
  assert.equal(named.account.displayName, 'Kwame Locs');
  assert.ok(named.editable?.nameChangeAvailableAt);
  const stored: any = (await sql.query('SELECT display_name_source FROM accounts WHERE id=$1', [owner.accountId])).rows[0];
  assert.equal(stored.display_name_source, 'member');
  await assert.rejects(() => content.updateProfile(owner, { displayName: 'Kwame Again' }), /change your name again on/);
  await sql.query("UPDATE accounts SET display_name_changed_at=now()-interval '15 days' WHERE id=$1", [owner.accountId]);
  assert.equal((await content.updateProfile(owner, { displayName: 'Kwame Again' })).account.displayName, 'Kwame Again');

  // Reserved words and the matlao prefix.
  for (const handle of ['staff', 'official', 'help', 'matlao_help']) await assert.rejects(() => content.updateProfile(owner, { handle }), /3–30|kept for Matlao/);
  const first = 'kwame' + owner.accountId.replaceAll('-', '').slice(0, 8);
  await content.updateProfile(owner, { handle: first });
  await content.updateProfile(owner, { handle: first + '_x' });
  await assert.rejects(() => content.updateProfile(other, { handle: first }), /freed recently and stays unavailable until/);
  // The owner takes it back, which ends the hold.
  assert.equal((await content.updateProfile(owner, { handle: first })).account.handle, first);
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM handle_holds WHERE handle=$1', [first])).rows[0].n, 0);
  // An expired hold no longer blocks anyone.
  await content.updateProfile(owner, { handle: null });
  await sql.query("UPDATE handle_holds SET released_at=now()-interval '31 days', held_until=now()-interval '1 day' WHERE handle=$1", [first]);
  assert.equal((await content.updateProfile(other, { handle: first })).account.handle, first);
  const actions = (await sql.query("SELECT action FROM audit_events WHERE account_id=$1 AND action LIKE 'profile.%' ORDER BY created_at", [owner.accountId])).rows.map((r: any) => r.action);
  assert.deepEqual(actions.slice(0, 2), ['profile.display_name_changed', 'profile.display_name_changed']);
});

test('a profile keeps its handle, portrait and plan-limited biography on the acting account', async () => {
  const owner = actor('Pro', 'Profile owner');
  const other = actor('Free', 'Profile stranger');
  for (const account of [owner, other]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [account.identityId, 'https://identity.example.test', account.identityId, account.accountId, account.displayName]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  const published = await publishedPost(owner, { caption: 'Portfolio post', privateContext: 'PROFILE PRIVATE CONTEXT' });
  await sql.query('UPDATE media_assets SET width=1122, height=1402 WHERE id=$1', [published.input.mediaIds[0]]);
  const handle = 'maker' + owner.accountId.replaceAll('-', '').slice(0, 8);
  await assert.rejects(() => content.updateProfile(other, { bio: 'A free account cannot publish this.' }), /Plus and above/);
  await assert.rejects(() => content.updateProfile(owner, { handle: 'ab' }), /3–30/);
  await assert.rejects(() => content.updateProfile(owner, { handle: 'matlao' }), /kept for Matlao/);
  const saved = await content.updateProfile(owner, { handle: '@' + handle.toUpperCase(), bio: 'See https://example.com/studio for the method.' });
  assert.equal(saved.account.handle, handle);
  assert.equal(saved.editable?.bioLimit, 3000);
  assert.equal(saved.bio.some((part: { href?: string }) => part.href), false);
  assert.match(saved.bio.map((part: { text: string }) => part.text).join(''), /https:\/\/example.com\/studio/);
  await assert.rejects(() => content.updateProfile(other, { handle }), /already in use/);
  const portrait = await media(owner);
  await sql.query('UPDATE media_assets SET width=400, height=500 WHERE id=$1', [portrait]);
  const narration = await media(owner, 'audio', 60);
  const foreign = await media(other);
  const pending = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,upload_expires_at)
    VALUES($1,$2,'image','pending','pending',$3,$4,'image/webp',500,now()+interval '1 hour')`, [pending, owner.accountId, 'objects/' + pending, 'uploads/' + pending]);
  await assert.rejects(() => content.updateProfile(owner, { portraitAssetId: narration }), /own library/);
  await assert.rejects(() => content.updateProfile(owner, { portraitAssetId: foreign }), /own library/);
  await assert.rejects(() => content.updateProfile(owner, { portraitAssetId: pending }), /own library/);
  const withPortrait = await content.updateProfile(owner, { portraitAssetId: portrait });
  assert.equal(withPortrait.account.portraitUrl, '/api/media/' + portrait + '/content?size=small');
  assert.equal(withPortrait.editable?.portraitAssetId, portrait);
  const guest = await content.publicProfile(owner.accountId);
  assert.equal(guest.editable, undefined);
  assert.equal(JSON.stringify(guest).includes('PROFILE PRIVATE CONTEXT'), false);
  assert.equal(guest.account.portraitUrl.includes(narration), false);
  const collection = guest.collections.find((item: { id: string }) => item.id === published.input.collectionId);
  assert.equal(collection.covers[0].url.includes(published.input.mediaIds[0]), true);
  assert.equal(collection.covers[0].width, 1122);
  assert.equal(collection.covers[0].height, 1402);
  assert.match(guest.account.location, /Posts from Test neighbourhood A/);
  assert.equal(guest.postCount >= 1, true);
  await assert.rejects(() => content.publicProfile(owner.accountId, other.accountId, { cursor: '%%%' }), /cursor/);
  const later = Buffer.from(JSON.stringify({ name: 'zzzz', id: '00000000-0000-0000-0000-000000000000' }), 'utf8').toString('base64url');
  const emptyPage = await content.publicProfile(owner.accountId, other.accountId, { cursor: later });
  assert.equal(emptyPage.collections.length, 0);
  assert.equal(emptyPage.collectionCount >= 1, true);
  await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [owner.accountId, other.accountId]);
  try { await assert.rejects(() => content.publicProfile(owner.accountId, other.accountId), /not found/); }
  finally { await sql.query('DELETE FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [owner.accountId, other.accountId]); }
  await sql.query("UPDATE accounts SET plan='Max' WHERE id=$1", [owner.accountId]);
  const linked = await content.publicProfile(owner.accountId, other.accountId);
  assert.equal(linked.bio.some((part: { href?: string }) => part.href === 'https://example.com/studio'), true);
  assert.equal(linked.editable, undefined);
  await sql.query("UPDATE accounts SET plan='Free' WHERE id=$1", [owner.accountId]);
  const hidden = await content.publicProfile(owner.accountId, owner.accountId);
  assert.equal(hidden.bio.length, 0);
  assert.equal(hidden.editable.bioHidden, true);
  assert.match(hidden.editable.bio, /example.com/);
  const controller = await readFile(new URL('../src/content/content.controller.ts', import.meta.url), 'utf8');
  assert.match(controller, /account\.accountId !== uuidInput\(id, 'Account'\)/);
  await content.updateProfile({ ...owner, plan: 'Free' }, { bio: '' });
  const cleared = await content.publicProfile(owner.accountId, owner.accountId);
  assert.equal(cleared.editable.bio, '');
});

const SECOND = '9d1f0c52-6a55-4c0e-9a55-0d6e5b8a2201';
test('a provider’s own service stands apart from the author’s: counted in the feed, and the author hears of it and decides (M-220)', async () => {
  const { post } = await publishedPost();
  const seen = async (viewerId?: string) => (await content.getPost(post.id, viewerId)).post as any;
  assert.equal((await seen()).otherServices, undefined);
  assert.equal((await engagement.attachments(post.id) as any).othersMayAdd, undefined);
  assert.equal((await engagement.attachments(post.id, provider.accountId) as any).othersMayAdd, true);
  const remote = await offering(provider, 'service');
  const { attachment } = await engagement.attachOffering(provider, post.id, { offeringId: remote.id, relevanceNote: 'I braid this style.' });
  assert.deepEqual((await seen()).otherServices, { count: 1, name: provider.displayName });
  assert.equal((await seen()).attached, undefined, 'never as the author’s choice');
  const told = async () => (await sql.query("SELECT title,body FROM notifications WHERE account_id=$1 AND event_key=$2", [creator.accountId, `attachment:${attachment.id}:added`])).rows;
  assert.match((await told())[0].title, /added a service to your post/);

  // The feed counts just what the list under the post holds: areas, blocks, a hidden provider, the author's switch.
  const agrees = async (count: number, viewerId?: string) => {
    assert.equal((await seen(viewerId)).otherServices?.count ?? 0, count);
    assert.equal((await engagement.attachments(post.id, viewerId)).items.length, count);
  };
  await agrees(1, viewer.accountId);
  const area = (await sql.query('SELECT place_id FROM offering_areas WHERE offering_id=$1', [remote.id])).rows[0].place_id;
  const placeOfPost = (await sql.query('SELECT place_id FROM posts WHERE id=$1', [post.id])).rows[0].place_id;
  await sql.query('UPDATE offering_areas SET place_id=$2 WHERE offering_id=$1', [remote.id, placeOfPost]);
  await agrees(0);
  await sql.query("UPDATE accounts SET plan='Max' WHERE id=$1", [provider.accountId]);
  await agrees(1);
  await sql.query("UPDATE accounts SET plan='Plus' WHERE id=$1", [provider.accountId]);
  await sql.query('UPDATE offering_areas SET place_id=$2 WHERE offering_id=$1', [remote.id, area]);
  await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [viewer.accountId, provider.accountId]);
  await agrees(0, viewer.accountId);
  await agrees(1);
  await sql.query('DELETE FROM account_blocks WHERE blocker_account_id=$1', [viewer.accountId]);
  await sql.query("UPDATE accounts SET profile_status='hidden' WHERE id=$1", [provider.accountId]);
  await agrees(0);
  await sql.query("UPDATE accounts SET profile_status='visible' WHERE id=$1", [provider.accountId]);

  // Taken off and added again: the author hears of it once.
  await engagement.removeAttachment(provider, post.id);
  await agrees(0);
  await engagement.attachOffering(provider, post.id, { offeringId: remote.id, relevanceNote: 'I braid this style.' });
  assert.equal((await told()).length, 1);

  // Whom nobody would see cannot add a service, so no author is told of one that is not there.
  await engagement.removeAttachment(provider, post.id);
  for (const [off, on] of [["UPDATE accounts SET profile_status='hidden' WHERE id=$1", "UPDATE accounts SET profile_status='visible' WHERE id=$1"],
    ['UPDATE content_offerings SET flagged_at=now() WHERE account_id=$1', 'UPDATE content_offerings SET flagged_at=NULL WHERE account_id=$1']]) {
    await sql.query(off!, [provider.accountId]);
    await assert.rejects(engagement.attachOffering(provider, post.id, { offeringId: remote.id, relevanceNote: 'I braid this style.' }), /cannot be added to a post at the moment/);
    await sql.query(on!, [provider.accountId]);
  }

  // A recommendation the provider's setting hides does not lock them out, and one that went public meanwhile is told when it shows.
  await sql.query("UPDATE accounts SET recommendations_open=true WHERE id=$1", [provider.accountId]);
  await sql.query("UPDATE post_attachments SET kind='recommended',status='active' WHERE post_id=$1", [post.id]);
  const heard = async () => Number((await sql.query("SELECT count(*) AS n FROM notifications WHERE account_id=$1 AND event_key=$2", [provider.accountId, `recommended:${post.id}:${provider.accountId}`])).rows[0].n);
  await assert.rejects(engagement.attachOffering(provider, post.id, { offeringId: remote.id, relevanceNote: 'I braid this style.' }), /already recommends/);
  await content.setRecommendationSettings(provider, { open: false });
  assert.equal(await heard(), 0);
  // Not while it cannot be seen: the author blocked them, or the service is put away.
  for (const [off, on, values] of [['INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', 'DELETE FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [creator.accountId, provider.accountId]],
    ["UPDATE content_offerings SET status='archived' WHERE id=$1", "UPDATE content_offerings SET status='active' WHERE id=$1", [remote.id]]] as [string, string, string[]][]) {
    await sql.query(off, values);
    await content.setRecommendationSettings(provider, { open: true });
    assert.equal(await heard(), 0);
    await content.setRecommendationSettings(provider, { open: false });
    await sql.query(on, values);
  }
  await content.setRecommendationSettings(provider, { open: true });
  await content.setRecommendationSettings(provider, { open: true });
  assert.equal(await heard(), 1);
  await sql.query('DELETE FROM notifications WHERE account_id=$1 AND event_key LIKE $2', [provider.accountId, `recommended:${post.id}:%`]);
  await content.setRecommendationSettings(provider, { open: false });
  await engagement.attachOffering(provider, post.id, { offeringId: remote.id, relevanceNote: 'I braid this style.' });
  await agrees(1);
  await content.setRecommendationSettings(provider, { open: true });

  // Two providers: both counted, the first one named, and another post in the same read keeps its own.
  await sql.query("INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id) SELECT $1,$2,$4,'second','service','Second','Second',place_id FROM content_offerings WHERE id=$3", [SECOND, viewer.accountId, remote.id, SECOND]);
  await sql.query('INSERT INTO offering_areas(offering_id,place_id) VALUES($1,$2)', [SECOND, area]);
  await sql.query("INSERT INTO post_attachments(id,post_id,offering_id,provider_account_id,kind,status,relevance_note) VALUES($1,$2,$4,$3,'third_party_service','active','x')", [SECOND, post.id, viewer.accountId, SECOND]);
  const viewerPlan = (await sql.query('SELECT plan FROM accounts WHERE id=$1', [viewer.accountId])).rows[0].plan;
  await sql.query("UPDATE accounts SET plan='Plus' WHERE id=$1", [viewer.accountId]);
  await agrees(2);
  assert.equal((await seen()).otherServices.name, provider.displayName);
  await sql.query('UPDATE accounts SET plan=$2 WHERE id=$1', [viewer.accountId, viewerPlan]);
  await sql.query("UPDATE content_offerings SET status='archived' WHERE id=$1", [SECOND]);
  await agrees(1);

  await engagement.setAttachmentPolicy(creator, post.id, { allow: false });
  await agrees(0);
  assert.equal((await engagement.attachments(post.id, provider.accountId) as any).othersMayAdd, false);
  await sql.query("UPDATE content_offerings SET status='archived' WHERE id=$1", [remote.id]);
});

test('services go live at once; a report brings the attachment to staff, who can remove it', async () => {
  const previous = process.env.MATLAO_ATTACHMENT_LIMIT_PLUS;
  process.env.MATLAO_ATTACHMENT_LIMIT_PLUS = '30';
  const admin = new AdminService(database as any);
  const staff = actor('Free', 'Attachment reviewer');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [staff.accountId, staff.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [staff.identityId, 'https://identity.example.test', staff.identityId, staff.accountId, staff.displayName]);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator')", [staff.identityId]);
  try {
    const { post } = await publishedPost();
    const remote = await offering(provider, 'service');
    const attached = await engagement.attachOffering(provider, post.id, { offeringId: remote.id, relevanceNote: 'These braiding examples match this style.' });
    assert.equal(attached.attachment.status, 'active');
    assert.equal((await engagement.attachments(post.id, viewer.accountId)).items.length, 1, 'no approval step');
    await assert.rejects(engagement.report(viewer, post.id, { clientRequestId: randomUUID(), reason: 'spam', attachmentId: randomUUID() }), /not on this post/);
    await engagement.report(viewer, post.id, { clientRequestId: randomUUID(), reason: 'spam', details: 'This salon is not related to the post.', attachmentId: attached.attachment.id });
    const queue: any = await admin.reviewQueue(staff);
    const reported = queue.reports.find((item: any) => item.attachment?.id === attached.attachment.id);
    assert.equal(reported.reason, 'spam');
    assert.equal(reported.attachment.relevanceNote, 'These braiding examples match this style.');
    assert.equal(reported.attachment.status, 'active');
    assert.ok(reported.postTitle);
    await assert.rejects(admin.reviewServiceAttachment(viewer, attached.attachment.id, { decision: 'remove' }), /review role is required/);
    await assert.rejects(admin.reviewServiceAttachment(staff, attached.attachment.id, { decision: 'maybe' }), /approve, decline or remove/);
    assert.equal((await admin.reviewServiceAttachment(staff, attached.attachment.id, { decision: 'remove', note: 'Not related to this style.' }) as any).attachment.status, 'inactive');
    assert.equal((await engagement.attachments(post.id, viewer.accountId)).items.length, 0);
    await assert.rejects(admin.reviewServiceAttachment(staff, attached.attachment.id, { decision: 'remove' }), /no longer on the post/);
    const told: any = (await sql.query("SELECT title FROM notifications WHERE account_id=$1 AND kind='service_attachment'", [provider.accountId])).rows;
    assert.deepEqual(told.map((row: any) => row.title), ['Your service was removed from a post']);
    // The same for a service the author recommends (M-220): both hear of it, and it stays off this post.
    const theirs = await offering(outsider, 'service');
    const shared = (await publishedPost()).post;
    const recommended = await engagement.attachOffering(creator, shared.id, { offeringId: theirs.id });
    await admin.reviewServiceAttachment(staff, recommended.attachment.id, { decision: 'remove' });
    assert.equal((await content.getPost(shared.id)).post.attached, undefined);
    const heard: any = (await sql.query("SELECT account_id,title,body FROM notifications WHERE post_id=$1 AND title LIKE '%removed from%'", [shared.id])).rows;
    assert.deepEqual(new Set(heard.map((row: any) => row.account_id)), new Set([creator.accountId, outsider.accountId]));
    assert.ok(heard.every((row: any) => !/allowance/.test(row.body)));
    await assert.rejects(engagement.attachOffering(creator, shared.id, { offeringId: theirs.id }), /cannot be shown on this post any more/);
    // A request left waiting from before M-037 can still be decided, with every rule checked again.
    const second = (await publishedPost()).post;
    const legacy = await engagement.attachOffering(provider, second.id, { offeringId: remote.id, relevanceNote: 'Also relevant examples.' });
    await sql.query("UPDATE post_attachments SET status='pending_review' WHERE id=$1", [legacy.attachment.id]);
    assert.ok((await admin.reviewQueue(staff) as any).serviceAttachments.some((item: any) => item.id === legacy.attachment.id));
    await engagement.setAttachmentPolicy(creator, second.id, { allow: false });
    await sql.query("UPDATE post_attachments SET status='pending_review' WHERE id=$1", [legacy.attachment.id]);
    await assert.rejects(admin.reviewServiceAttachment(staff, legacy.attachment.id, { decision: 'approve' }), /turned off service attachments/);
    assert.equal((await admin.reviewServiceAttachment(staff, legacy.attachment.id, { decision: 'decline' }) as any).attachment.status, 'inactive');
    const actions = (await sql.query("SELECT action FROM audit_events WHERE actor_id=$1 AND action LIKE 'admin.service_attachment_%' ORDER BY created_at", [staff.identityId])).rows.map((row: any) => row.action);
    assert.deepEqual(actions, ['admin.service_attachment_removed', 'admin.service_attachment_removed', 'admin.service_attachment_declined']);
  } finally {
    if (previous === undefined) delete process.env.MATLAO_ATTACHMENT_LIMIT_PLUS;
    else process.env.MATLAO_ATTACHMENT_LIMIT_PLUS = previous;
  }
});

test('a profile picture is a photo everyone can open, and nobody is sent one they cannot', async () => {
  const owner = actor('Pro', 'Portrait owner'), friend = actor('Free', 'Portrait friend');
  for (const account of [owner, friend]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [account.identityId, 'https://identity.example.test', account.identityId, account.accountId, account.displayName]);
  }
  await publishedPost(owner);
  const row = async (id: string) => (await sql.query('SELECT visibility,privacy_from,link_token FROM media_assets WHERE id=$1', [id])).rows[0] as any;
  const setting = (id: string, visibility: string) => sql.query("UPDATE media_assets SET visibility=$2,privacy_from='own',link_token=$3 WHERE id=$1", [id, visibility, visibility === 'link' ? 'k'.repeat(40) : null]);
  const photo = await media(owner), url = `/api/media/${photo}/content?size=small`;
  const inPeople = async (viewerId?: string) => ((await content.listPeople({ q: 'Portrait owner' }, viewerId) as any).items as any[])[0].portraitUrl;
  for (const visibility of ['private', 'person', 'link']) {
    await setting(photo, visibility);
    await assert.rejects(content.updateProfile(owner, { portraitAssetId: photo }), (error: any) => error.code === 'portrait_not_public' && /Make it public/.test(error.message));
    // Only a clear yes counts, and a refusal changes nothing.
    await assert.rejects(content.updateProfile(owner, { portraitAssetId: photo, makePortraitPublic: 'yes' }), /Make it public/);
    assert.equal((await row(photo)).visibility, visibility);
  }
  await setting(photo, 'link');
  await sql.query('INSERT INTO media_shares(asset_id,account_id) VALUES($1,$2)', [photo, friend.accountId]);
  // Anything else that is wrong in the same save leaves the photo as it was.
  await assert.rejects(content.updateProfile(owner, { portraitAssetId: photo, makePortraitPublic: true, handle: 'matlao' }), /kept for Matlao/);
  assert.equal((await row(photo)).visibility, 'link');
  const chosen: any = await content.updateProfile(owner, { portraitAssetId: photo, makePortraitPublic: true });
  assert.equal(chosen.account.portraitUrl, url);
  assert.equal(chosen.editable.portraitHidden, undefined);
  assert.deepEqual(await row(photo), { visibility: 'public', privacy_from: 'own', link_token: null });
  assert.equal((await sql.query('SELECT 1 FROM media_shares WHERE asset_id=$1', [photo])).rows.length, 0);
  assert.equal((await content.publicProfile(owner.accountId) as any).account.portraitUrl, url);
  assert.equal(await inPeople(), url);

  // An older private picture: others see initials, the owner is told, and their other details still save.
  await setting(photo, 'private');
  assert.equal((await content.publicProfile(owner.accountId) as any).account.portraitUrl, undefined);
  assert.equal((await content.publicProfile(owner.accountId, friend.accountId) as any).account.portraitUrl, undefined);
  assert.equal(await inPeople(), undefined);
  assert.equal(await inPeople(friend.accountId), undefined);
  assert.equal(await inPeople(owner.accountId), url);
  const renamed: any = await content.updateProfile(owner, { displayName: 'Portrait owner two', portraitAssetId: photo });
  assert.equal(renamed.account.displayName, 'Portrait owner two');
  assert.equal(renamed.account.portraitUrl, url);
  assert.equal(renamed.editable.portraitHidden, true);
  assert.equal((await row(photo)).visibility, 'private');
  const opened: any = await content.updateProfile(owner, { portraitAssetId: photo, makePortraitPublic: true });
  assert.equal(opened.editable.portraitHidden, undefined);
  assert.equal((await content.publicProfile(owner.accountId) as any).account.portraitUrl, url);

  // Someone the photo is shared with can open it, so they get it.
  await setting(photo, 'person');
  await sql.query('INSERT INTO media_shares(asset_id,account_id) VALUES($1,$2)', [photo, friend.accountId]);
  assert.equal(await inPeople(friend.accountId), url);
  assert.equal(await inPeople(), undefined);

  // A photo that follows its post opens as a profile picture, and keeps following it.
  const following = await media(owner);
  await sql.query("UPDATE media_assets SET visibility='private',privacy_from='post' WHERE id=$1", [following]);
  assert.equal((await content.updateProfile(owner, { portraitAssetId: following, makePortraitPublic: true }) as any).editable.portraitHidden, undefined);
  assert.equal((await row(following)).privacy_from, 'post');

  // An account Matlao deactivated opens nothing (M-193), but a picture deleted from the library is simply gone.
  await setting(photo, 'private');
  await sql.query("UPDATE accounts SET deactivated_at=now(),deactivated_by='moderation' WHERE id=$1", [owner.accountId]);
  await assert.rejects(content.updateProfile(owner, { portraitAssetId: photo, makePortraitPublic: true }), /Matlao deactivated this account/);
  await sql.query('UPDATE accounts SET deactivated_at=NULL,deactivated_by=NULL WHERE id=$1', [owner.accountId]);
  await sql.query("UPDATE media_assets SET status='deleted' WHERE id=$1", [following]);
  const gone: any = await content.publicProfile(owner.accountId, owner.accountId);
  assert.equal(gone.account.portraitUrl, undefined);
  assert.equal(gone.editable.portraitAssetId, null);
  assert.equal(gone.editable.portraitHidden, undefined);
});

test('people and collections lists page past 40, with bounded page links', async () => {
  const { encodeOffsetCursor } = await import('../dist/content/content.policy.js');
  const first: any = await content.listPeople({});
  assert.ok(first.items.length <= 40);
  assert.equal(first.nextCursor, null);
  const collections: any = await content.listPublicCollections(undefined, {});
  assert.equal(collections.nextCursor, null);
  // A later page that is past the end is simply empty.
  assert.deepEqual((await content.listPeople({ cursor: encodeOffsetCursor(40) }) as any).items, []);
  await assert.rejects(content.listPeople({ cursor: encodeOffsetCursor(999999) }), /no longer valid/);
  await assert.rejects(content.listPublicCollections(undefined, { cursor: 'not-a-cursor' }), /no longer valid/);
});

test('people list says who the viewer follows and names public collections only', async () => {
  const { post } = await publishedPost();
  const collectionId = (await sql.query('SELECT collection_id FROM posts WHERE id=$1', [post.id])).rows[0].collection_id as string;
  const name = (await sql.query('SELECT name FROM collections WHERE id=$1', [collectionId])).rows[0].name as string;
  await sql.query('INSERT INTO account_follows (follower_account_id, followee_account_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [viewer.accountId, creator.accountId]);
  try {
    const seen: any = (await content.listPeople({}, viewer.accountId) as any).items.find((item: any) => item.id === creator.accountId);
    assert.equal(seen.followedByViewer, true);
    assert.equal(seen.kind, 'personal');
    assert.equal(seen.curated, false);
    assert.ok(seen.collections.includes(name));
    const guest: any = (await content.listPeople({}) as any).items.find((item: any) => item.id === creator.accountId);
    assert.equal(guest.followedByViewer, false);
    await sql.query("UPDATE collections SET visibility='private' WHERE id=$1", [collectionId]);
    const hidden: any = (await content.listPeople({}) as any).items.find((item: any) => item.id === creator.accountId);
    assert.ok(!hidden || !hidden.collections.includes(name));
  } finally {
    await sql.query("UPDATE collections SET visibility='public' WHERE id=$1", [collectionId]);
    await sql.query('DELETE FROM account_follows WHERE follower_account_id=$1 AND followee_account_id=$2', [viewer.accountId, creator.accountId]);
  }
});

test('people list filters by kind of account, style and area (one People page, EA-017)', async () => {
  const { post } = await publishedPost();
  const place = (await sql.query('SELECT l.name FROM posts p JOIN places l ON l.id=p.place_id WHERE p.id=$1', [post.id])).rows[0].name as string;
  await sql.query("UPDATE posts SET style_category='Braids' WHERE id=$1", [post.id]);
  const has = async (query: Record<string, unknown>) => ((await content.listPeople(query) as any).items as any[]).some((item) => item.id === creator.accountId);
  try {
    assert.equal(await has({ kind: 'personal' }), true);
    assert.equal(await has({ kind: 'business' }), false);
    assert.equal(await has({ style: 'Braids' }), true);
    assert.equal(await has({ style: 'Locs' }), false);
    assert.equal(await has({ area: place }), true);
    assert.equal(await has({ area: 'Nowhere at all' }), false);
    assert.equal(await has({ kind: 'personal', style: 'Braids', area: place }), true);
    await assert.rejects(content.listPeople({ kind: 'robot' }), /business or personal/);
    await assert.rejects(content.listPeople({ style: 'Mohawk' }), /style category/);
  } finally {
    await sql.query('UPDATE posts SET style_category=NULL WHERE id=$1', [post.id]);
  }
});

test('collection visibility follows the plan and limits who can open the collection', async () => {
  const { post } = await publishedPost();
  const collectionId = (await sql.query('SELECT collection_id FROM posts WHERE id=$1', [post.id])).rows[0].collection_id as string;
  const path = (visibility: string, extra: Record<string, unknown> = {}) => content.setCollectionVisibility(creator, collectionId, { visibility, ...extra });
  try {
    await assert.rejects(content.setCollectionVisibility(viewer, collectionId, { visibility: 'private' }), /Basic or above/);
    await sql.query("UPDATE accounts SET plan='Basic' WHERE id=$1", [viewer.accountId]);
    await assert.rejects(content.setCollectionVisibility({ ...viewer, plan: 'Basic' }, collectionId, { visibility: 'private' }), /Collection not found/, 'only the owner');
    await assert.rejects(path('everyone'), /Choose everyone/);
    assert.equal((await path('private')).collection.visibility, 'private');
    await assert.rejects(content.publicCollection(collectionId, {}, viewer.accountId), /not found/);
    await assert.rejects(content.publicCollection(collectionId, {}), /not found/);
    assert.equal((await content.publicCollection(collectionId, {}, creator.accountId)).collection.visibility, 'private');
    assert.ok(!(await content.listPublicCollections()).items.some((item: any) => item.id === collectionId));
    await assert.rejects(path('person'), /at least one person/);
    await assert.rejects(path('person', { sharedWithAccountId: creator.accountId }), /other than yourself/);
    const shared = await path('person', { sharedWithAccountId: viewer.accountId });
    assert.deepEqual(shared.collection.sharedWith.map((person: any) => person.id), [viewer.accountId]);
    assert.ok((await content.publicCollection(collectionId, {}, viewer.accountId)).items.some((item: any) => item.id === post.id));
    await assert.rejects(content.publicCollection(collectionId, {}, provider.accountId), /not found/);
    const linked = await path('link');
    const key = linked.collection.linkKey as string;
    assert.match(key, /^[A-Za-z0-9_-]{32}$/);
    assert.equal((await path('link')).collection.linkKey, key, 'saving again keeps the link');
    assert.ok((await content.publicCollection(collectionId, { key })).items.some((item: any) => item.id === post.id), 'signed out with the link');
    await assert.rejects(content.publicCollection(collectionId, { key: key.slice(1) + 'x' }), /not found/);
    await assert.rejects(content.publicCollection(collectionId, {}, viewer.accountId), /not found/, 'no longer shared with one person');
    const fresh = (await path('link', { newLink: true })).collection.linkKey;
    assert.notEqual(fresh, key);
    await assert.rejects(content.publicCollection(collectionId, { key }), /not found/, 'the old link stops working');
    await sql.query("UPDATE accounts SET plan='Plus' WHERE id=$1", [creator.accountId]);
    await assert.rejects(content.setCollectionVisibility({ ...creator, plan: 'Plus' }, collectionId, { visibility: 'link', newLink: true }), /Pro or above/);
    assert.equal((await content.listCollections(creator)).items.find((item: any) => item.id === collectionId).visibility, 'link', 'a lower plan keeps the stricter setting');
    await sql.query("UPDATE accounts SET plan='Pro' WHERE id=$1", [creator.accountId]);
    assert.equal((await path('public')).collection.visibility, 'public');
    assert.ok((await content.publicCollection(collectionId, {})).items.some((item: any) => item.id === post.id));
  } finally {
    await sql.query("UPDATE accounts SET plan='Pro' WHERE id=$1", [creator.accountId]);
    await sql.query("UPDATE accounts SET plan='Free' WHERE id=$1", [viewer.accountId]);
    await sql.query("UPDATE collections SET visibility='public',shared_with_account_id=NULL,link_token=NULL WHERE id=$1", [collectionId]);
  }
});

test('a post\'s own privacy hides it everywhere except from the people it allows', async () => {
  const { post } = await publishedPost(creator, { caption: 'Privacy check twist out ' + randomUUID().slice(0, 8) });
  const setting = (visibility: string, extra: Record<string, unknown> = {}) => content.setPostVisibility(creator, post.id, { visibility, ...extra });
  const searchFinds = async (viewerId?: string) => (await content.searchPublic({ q: 'Privacy check twist out', domain: 'all' }, viewerId)).items.some((item: any) => item.id === post.id);
  try {
    await assert.rejects(content.setPostVisibility(viewer, post.id, { visibility: 'private' }), /Basic or above/);
    assert.equal(await searchFinds(viewer.accountId), true);
    assert.equal((await setting('private')).post.visibility, 'private');
    assert.equal(await searchFinds(viewer.accountId), false);
    await assert.rejects(content.getPost(post.id, viewer.accountId), /Post not found/);
    await assert.rejects(content.getPost(post.id), /Post not found/);
    assert.equal((await content.getPost(post.id, creator.accountId)).post.privacy.visibility, 'private');
    assert.ok(!(await content.publicProfile(creator.accountId, viewer.accountId)).posts?.some?.((item: any) => item.id === post.id));
    await assert.rejects(engagement.setLike(viewer, post.id, true), /Post not found/);
    await setting('person', { sharedWithAccountId: viewer.accountId });
    assert.equal((await content.getPost(post.id, viewer.accountId)).post.visibility, 'person');
    assert.equal((await content.getPost(post.id, viewer.accountId)).post.privacy, undefined, 'only the owner sees with whom');
    await engagement.setLike(viewer, post.id, true);
    assert.equal(await searchFinds(viewer.accountId), false, 'still not listed in search');
    await assert.rejects(content.getPost(post.id, provider.accountId), /Post not found/);
    const key = (await setting('link')).post.linkKey as string;
    const opened = (await content.getPost(post.id, undefined, key)).post;
    assert.ok(opened.media.every((item: any) => !item.url || item.url.includes('key=' + encodeURIComponent(key))), 'media links carry the key');
    await assert.rejects(content.getPost(post.id, undefined, 'x'.repeat(32)), /Post not found/);
    await assert.rejects(engagement.comments(post.id, {}, undefined), /Post not found/);
    assert.ok((await engagement.comments(post.id, { key }, undefined)).items);
    // The combined page answers exactly what each part's own endpoint does, with the link too (M-111).
    const page = await engagement.postPage(post.id, provider.accountId, key);
    assert.ok(page.comments && page.attachments);
    assert.deepEqual(page.comments, await engagement.comments(post.id, { limit: '50', key }, provider.accountId));
    assert.deepEqual(page.attachments, await engagement.attachments(post.id, provider.accountId, key));
    // Someone holding the link takes part like any other viewer; without it, or with a wrong one, nothing is written.
    for (const wrong of [undefined, 'x'.repeat(32), key + 'a', [key]]) {
      await assert.rejects(engagement.setLike(provider, post.id, true, wrong), /Post not found/);
      await assert.rejects(engagement.createComment(provider, post.id, { message: 'No link', clientRequestId: randomUUID() }, wrong), /Post not found/);
      await assert.rejects(engagement.report(provider, post.id, { reason: 'privacy', clientRequestId: randomUUID() }, wrong), /Post not found/);
    }
    assert.equal((await engagement.setLike(provider, post.id, true, key)).liked, true);
    assert.equal((await engagement.setLike(provider, post.id, false, key)).liked, false);
    const written = (await engagement.createComment(provider, post.id, { message: 'Seen with the link', clientRequestId: randomUUID() }, key)).comment;
    assert.equal(written.message, 'Seen with the link');
    await assert.rejects(engagement.reportMember(viewer, 'comment', written.id, { reason: 'spam' }), /Post not found/);
    assert.ok(await engagement.reportMember(viewer, 'comment', written.id, { reason: 'spam' }, key));
    assert.equal((await engagement.report(provider, post.id, { reason: 'privacy', clientRequestId: randomUUID() }, key)).report.status, 'pending');
    await assert.rejects(engagement.setSave(provider, post.id, true), /Post not found/, 'Saved keeps no link, so it stays closed');
    await sql.query("UPDATE accounts SET plan='Plus' WHERE id=$1", [creator.accountId]);
    await assert.rejects(content.setPostVisibility({ ...creator, plan: 'Plus' }, post.id, { visibility: 'link', newLink: true }), /Pro or above/);
  } finally {
    await sql.query("UPDATE accounts SET plan='Pro' WHERE id=$1", [creator.accountId]);
    await engagement.setLike(viewer, post.id, false).catch(() => undefined);
    await sql.query("UPDATE posts SET visibility='public',shared_with_account_id=NULL,link_token=NULL WHERE id=$1", [post.id]);
  }
});

test('a library item set to private drops out of a public post for everyone but its owner', async () => {
  const { post } = await publishedPost(creator, { caption: 'Media privacy check ' + randomUUID().slice(0, 8) });
  const before = (await content.getPost(post.id, viewer.accountId)).post;
  const photo = before.media[0];
  assert.ok(photo, 'the fixture post has a photo');
  try {
    await sql.query("UPDATE media_assets SET visibility='private' WHERE id=$1", [photo.id]);
    assert.equal((await content.getPost(post.id, viewer.accountId)).post.media.some((item: any) => item.id === photo.id), false);
    assert.equal((await content.getPost(post.id)).post.media.some((item: any) => item.id === photo.id), false);
    assert.equal((await content.getPost(post.id, creator.accountId)).post.media.some((item: any) => item.id === photo.id), true);
    await sql.query("UPDATE media_assets SET visibility='person' WHERE id=$1", [photo.id]);
    await sql.query('INSERT INTO media_shares(asset_id,account_id) VALUES($1,$2)', [photo.id, viewer.accountId]);
    assert.equal((await content.getPost(post.id, viewer.accountId)).post.media.some((item: any) => item.id === photo.id), true);
    assert.equal((await content.getPost(post.id, provider.accountId)).post.media.some((item: any) => item.id === photo.id), false);
  } finally {
    await sql.query("UPDATE media_assets SET visibility='public' WHERE id=$1", [photo.id]);
    await sql.query('DELETE FROM media_shares WHERE asset_id=$1', [photo.id]);
  }
});

test('a collection, post or file can be shared with a list of people found by name or username', async () => {
  const { post } = await publishedPost(creator, { caption: 'Share list check ' + randomUUID().slice(0, 8) });
  const collectionId = (await sql.query('SELECT collection_id FROM posts WHERE id=$1', [post.id])).rows[0].collection_id as string;
  try {
    const found = await content.findPeopleToShare(creator, { q: 'Test view' });
    assert.ok(found.items.some((person: any) => person.id === viewer.accountId));
    assert.ok(!found.items.some((person: any) => person.id === creator.accountId), 'never yourself');
    assert.deepEqual((await content.findPeopleToShare(creator, { q: 'x' })).items, []);
    const shared = await content.setPostVisibility(creator, post.id, { visibility: 'person', sharedWithAccountIds: [viewer.accountId, provider.accountId] });
    assert.deepEqual(shared.post.sharedWith.map((person: any) => person.id).sort(), [viewer.accountId, provider.accountId].sort());
    assert.ok((await content.getPost(post.id, viewer.accountId)).post);
    assert.ok((await content.getPost(post.id, provider.accountId)).post);
    await content.setPostVisibility(creator, post.id, { visibility: 'person', sharedWithAccountIds: [viewer.accountId] });
    await assert.rejects(content.getPost(post.id, provider.accountId), /Post not found/, 'removed from the list');
    // Each person added is told once per item (M-086); being removed and added again does not repeat it.
    await content.setPostVisibility(creator, post.id, { visibility: 'person', sharedWithAccountIds: [viewer.accountId, provider.accountId] });
    const told = (await sql.query("SELECT account_id,post_id FROM notifications WHERE kind='share' AND event_key LIKE $1", [`share:post:${post.id}:%`])).rows;
    assert.deepEqual(told.map((row: any) => row.account_id).sort(), [viewer.accountId, provider.accountId].sort());
    assert.ok(told.every((row: any) => row.post_id === post.id));
    await content.setPostVisibility(creator, post.id, { visibility: 'person', sharedWithAccountIds: [viewer.accountId] });
    await assert.rejects(content.setPostVisibility(creator, post.id, { visibility: 'person', sharedWithAccountIds: Array.from({ length: 101 }, () => randomUUID()) }), /up to 100/);
    // The collection's setting reaches every post and file only when the owner chooses it.
    await content.setPostVisibility(creator, post.id, { visibility: 'public' });
    await content.setCollectionVisibility(creator, collectionId, { visibility: 'private', applyTo: 'each' });
    assert.ok((await content.getPost(post.id, viewer.accountId)).post, 'each post keeps its own setting');
    const before = await content.collectionPrivacyImpact(creator, collectionId);
    assert.ok(before.posts >= 1 && before.postsWithOtherSettings >= 1 && before.postsFollowing === 0);
    const applied = await content.setCollectionVisibility(creator, collectionId, { visibility: 'person', sharedWithAccountIds: [viewer.accountId], applyTo: 'everything' });
    assert.ok(applied.postsFollowing >= 1);
    const followed = (await content.getPost(post.id, viewer.accountId)).post;
    assert.equal(followed.visibility, 'person');
    await assert.rejects(content.getPost(post.id, provider.accountId), /Post not found/);
    assert.equal((await content.getPost(post.id, creator.accountId)).post.privacy.follows, 'collection');
    assert.ok((await sql.query("SELECT count(*)::int AS n FROM media_assets m JOIN post_media pm ON pm.asset_id=m.id WHERE pm.post_id=$1 AND m.privacy_from<>'post'", [post.id])).rows[0].n === 0, 'its files follow the post');
    // A link on the collection opens following posts too, with the collection's key.
    const key = (await content.setCollectionVisibility(creator, collectionId, { visibility: 'link' })).collection.linkKey as string;
    const viaCollection = await content.publicCollection(collectionId, { key });
    const card = viaCollection.items.find((item: any) => item.id === post.id);
    assert.ok(card, 'the following post is listed for link holders');
    assert.ok(card.media.every((item: any) => !item.url || item.url.includes('key=' + encodeURIComponent(key))));
    assert.ok((await content.getPost(post.id, undefined, key)).post);
    // Changing the post itself stops it following; 'each' lets its files keep their own.
    await content.setPostVisibility(creator, post.id, { visibility: 'private', applyTo: 'each' });
    const impact = await content.postPrivacyImpact(creator, post.id);
    assert.equal(impact.followsCollection, false);
    assert.equal(impact.filesFollowing, 0);
    await assert.rejects(content.getPost(post.id, undefined, key), /Post not found/);
  } finally {
    await sql.query("UPDATE collections SET visibility='public',link_token=NULL WHERE id=$1", [collectionId]);
    await sql.query('DELETE FROM collection_shares WHERE collection_id=$1', [collectionId]);
    await sql.query("UPDATE posts SET visibility='public',link_token=NULL,privacy_from='own' WHERE collection_id=$1", [collectionId]);
    await sql.query('DELETE FROM post_shares WHERE post_id=$1', [post.id]);
    await sql.query("UPDATE media_assets SET privacy_from='own' WHERE id IN (SELECT asset_id FROM post_media WHERE post_id=$1)", [post.id]);
  }
});

test('an owner deletes an empty collection; its name is free again and posts can no longer use it (M-042)', async () => {
  const owner = actor('Free', 'Collection deletion owner');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [owner.accountId, owner.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [owner.identityId, 'https://test.example', owner.identityId, owner.accountId, owner.displayName]);
  await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [owner.identityId, owner.accountId]);
  const { post, input } = await publishedPost(owner);
  const id = input.collectionId as string;
  await assert.rejects(content.deleteCollection(viewer, id), /Collection not found/);
  await assert.rejects(content.deleteCollection(owner, id), /still has 1 post/);
  await content.deletePost(owner, post.id);
  assert.deepEqual(await content.deleteCollection(owner, id), { deleted: true });
  assert.equal((await content.listCollections(owner)).items.some((item: any) => item.id === id), false);
  await assert.rejects(content.deleteCollection(owner, id), /Collection not found/);
  await assert.rejects(content.createPost(owner, { ...(await postInput(owner)), collectionId: id }), /Choose a collection owned/);
  const again = (await content.createCollection(owner, { name: 'Test collection' })).collection;
  assert.notEqual(again.id, id);
  const audit = await sql.query("SELECT actor_id FROM audit_events WHERE action IN ('collection.deleted_by_owner','post.deleted_by_owner') AND account_id=$1", [owner.accountId]);
  assert.equal(audit.rows.length, 2);
});

test('plan allowances from Admin > Plans limit active products, relisting and bios', async () => {
  const seller = actor('Basic', 'Test allowance seller');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Basic')", [seller.accountId, seller.displayName]);
  const set = (path: string, value: number) => sql.query(`UPDATE commercial_settings SET value=jsonb_set(value::jsonb,'{plans,Basic,allowances,${path}}',$1::jsonb) WHERE key='plans'`, [String(value)]);
  await set('activeProducts', 1);
  await set('bioCharacters', 12);
  try {
    const first = await offering(seller, 'product');
    await assert.rejects(offering(seller, 'product'), /allows 1 active products/);
    await database.transaction((c: any) => archiveOffering(c, seller.accountId, first.id, true));
    const second = await offering(seller, 'product');
    await assert.rejects(database.transaction((c: any) => archiveOffering(c, seller.accountId, first.id, false)), /allows 1 active products/);
    assert.ok(second.id);
    await assert.rejects(() => content.updateProfile(seller, { bio: 'This biography is longer than twelve.' }), /within 12 characters/);
    const saved = await content.updateProfile(seller, { bio: 'Short bio.' });
    assert.equal(saved.editable?.bioLimit, 12);
  } finally {
    await set('activeProducts', 40);
    await set('bioCharacters', 0);
  }
});

test('a service attachment that staff removed cannot be attached again by its provider (M-071)', async () => {
  const previous = process.env.MATLAO_ATTACHMENT_LIMIT_PLUS;
  process.env.MATLAO_ATTACHMENT_LIMIT_PLUS = '30';
  try {
    const { post } = await publishedPost();
    const remote = await offering(provider, 'service');
    const placement = await engagement.attachOffering(provider, post.id, { offeringId: remote.id, relevanceNote: 'Reviewed source examples relate to this reference.' });
    await sql.query("UPDATE post_attachments SET status='inactive',reviewed_by=$2,reviewed_at=now() WHERE id=$1", [placement.attachment.id, creator.identityId]);
    await assert.rejects(engagement.attachOffering(provider, post.id, { offeringId: remote.id, relevanceNote: 'Trying again after staff removed it.' }), /cannot be attached here again/);
    assert.equal((await sql.query('SELECT status FROM post_attachments WHERE id=$1', [placement.attachment.id])).rows[0].status, 'inactive');
    // The provider's own removal is not a staff decision, so attaching again still works.
    const other = await publishedPost();
    await engagement.attachOffering(provider, other.post.id, { offeringId: remote.id, relevanceNote: 'Reviewed source examples relate to this reference.' });
    await engagement.removeAttachment(provider, other.post.id);
    assert.ok((await engagement.attachOffering(provider, other.post.id, { offeringId: remote.id, relevanceNote: 'Back again.' })).attachment.id);
  } finally {
    if (previous === undefined) delete process.env.MATLAO_ATTACHMENT_LIMIT_PLUS;
    else process.env.MATLAO_ATTACHMENT_LIMIT_PLUS = previous;
  }
});

test('v10 Studio details are stored on the post and the draft, and shown publicly (M-105)', async () => {
  const input = await postInput(creator, { title: 'Copper twists', styleCategory: 'Natural', stylingCredit: { kind: 'other', name: 'Ama B.' }, transcript: 'My own words.' });
  const photo = input.mediaIds[0]!;
  const { post } = await publishedPost(creator, { ...input, mediaDescriptions: { [photo]: 'Twists from the side' } });
  const guest = (await content.getPost(post.id)).post as any;
  assert.equal(guest.title, 'Copper twists');
  assert.equal(guest.styleCategory, 'Natural');
  assert.equal(guest.stylingCredit, 'Ama B.');
  assert.equal(guest.media[0].description, 'Twists from the side');
  const stored = (await sql.query('SELECT creator_transcript FROM posts WHERE id=$1', [post.id])).rows[0] as { creator_transcript: string };
  assert.equal(stored.creator_transcript, 'My own words.');
  await assert.rejects(content.createPost(creator, await postInput(creator, { styleCategory: 'Mohawks' })), /style category/);
  await assert.rejects(content.createPost(creator, await postInput(creator, { stylingCredit: { kind: 'other', name: ' ' } })), /name for the credit/);
  const self = await publishedPost(creator, { stylingCredit: { kind: 'self' } });
  assert.equal(((await content.getPost(self.post.id)).post as any).stylingCredit, 'Test creator');

  const draftPhoto = await media(viewer);
  const saved = await content.saveDraft(viewer, { expectedGeneration: null, expectedVersion: 0, mediaIds: [draftPhoto], caption: '', privateContext: '',
    title: 'Half done', stylingCredit: { kind: 'other', name: '' }, mediaDescriptions: { [draftPhoto]: 'Front view', [randomUUID()]: 'dropped' } });
  const details = (saved.draft as any).details;
  assert.equal(details.title, 'Half done');
  assert.deepEqual(details.stylingCredit, { kind: 'other', name: '' });
  assert.deepEqual(details.mediaDescriptions, { [draftPhoto]: 'Front view' });
  assert.equal(((await content.readDraft(viewer)).draft as any).details.title, 'Half done');
});

test('a place is found anywhere in the world, by its city, region, country or part of the world, and looked around step by step (M-171)', async () => {
  type Row = [name: string, parent: string | null, region: string, country: string, lat: number | null, lng: number | null, extra?: { fine?: boolean; population?: number; kind?: string; aliases?: string[] }];
  const place = async ([name, parent, region, country, lat, lng, extra = {}]: Row) => {
    const id = randomUUID();
    await sql.query(`INSERT INTO places(id,name,aliases,parent_name,region_name,country_code,kind,is_fine,status,source,latitude,longitude,population)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,'approved','geonames',$9,$10,$11)`,
    [id, name, extra.aliases ?? [], parent, region, country, extra.kind ?? 'town', extra.fine ?? true, lat, lng, extra.population ?? null]);
    return id;
  };
  await place(['Testema', 'Capital Region', 'Capital Region', 'GH', 5.66, -0.01, { fine: false, kind: 'city' }]);
  await place(['Testema', 'Border Region', 'Border Region', 'GH', 6.78, -2.91]);
  const suburb = await place(['Testema Harbour', 'Testema', 'Capital Region', 'GH', 5.64, 0.02]);
  const village = await place(['Farmbridge', 'Capital Region', 'Capital Region', 'GH', 5.80, 0.10]);
  await place(['Lomété', 'Maritimo', 'Maritimo', 'TG', 6.13, 1.22, { population: 800_000 }]);
  const lomeArea = await place(['Bèkpota', 'Agoeve Test', 'Maritimo', 'TG', 6.17, 1.25]);
  await place(['Grandville', 'Thames Region', 'Thames Region', 'GB', 51.5, -0.12, { fine: false, population: 9_000_000 }]);
  await place(['Grandville', 'Border Region', 'Border Region', 'GH', 6.7, -2.8]);
  const peck = await place(['Peckingham', 'Camber Test', 'Thames Region', 'GB', 51.47, -0.07]);
  await place(['Westlagoon', 'Fiji West', 'Fiji West', 'FJ', -17.0, 179.95]);
  const eastFiji = await place(['Eastlagoon', 'Fiji East', 'Fiji East', 'FJ', -17.0, -179.9]);
  await place(['Lonelyrock', 'Island Region', 'Island Region', 'SH', -15.9, -5.7, { population: 4_500 }]);
  await place(['Mapless', 'Island Region', 'Island Region', 'SH', null, null, { population: 4_500 }]);
  await place(['Qz', 'Island Region', 'Island Region', 'SH', -15.9, -5.6, { population: 4_500 }]);
  await place(['Hometest', 'Island Region', 'Island Region', 'SH', -15.8, -5.7, { aliases: ['xq'] }]);
  const yoruba = await place(['Ọ̀yọ́test', 'Ọyọ Region', 'Ọyọ Region', 'NG', 7.85, 3.93, { population: 400_000 }]);
  // A fresh service: the names of regions are kept for ten minutes.
  const worldwide = new ContentService(database as any);
  const caption = 'Zanzitwist feathers, waist length';
  const post = await publishedPost(viewer, { caption });
  await sql.query('UPDATE posts SET style_category=NULL WHERE id=$1', [post.post.id]);
  const at = (id: string) => sql.query('UPDATE posts SET place_id=$2 WHERE id=$1', [post.post.id, id]);
  const search = async (q: string, context?: any) => {
    const found = await worldwide.searchPublic({ q: `zanzitwist ${q}`, limit: '50' }, outsider.accountId, context) as any;
    return { found: found.posts.length === 1 && found.posts[0].id === post.post.id, nearby: found.nearby, nothingNear: found.nothingNear };
  };
  const inside = { found: true, nearby: undefined, nothingNear: undefined };

  // The city, not the village with its name; its own area is in it, not near it.
  await at(suburb);
  assert.deepEqual(await search('testema'), inside);
  // The city without anyone: what is around the city, not around the village.
  await at(village);
  assert.deepEqual(await search('testema'), { found: true, nearby: { place: 'Testema' }, nothingNear: undefined });
  // By its region, country and part of the world.
  for (const q of ['capital region', 'in ghana', 'west africa', 'Africa']) assert.deepEqual(await search(q), inside, q);
  assert.equal((await search('nigeria')).found, false);
  assert.deepEqual(await search('europe'), { found: false, nearby: undefined, nothingNear: { place: 'Europe' } });
  // Accents do not matter, and a large city holds what lies within its reach, whatever its parent is.
  await at(lomeArea);
  for (const q of ['lomete', 'Lomété', 'bekpota', 'bekpota togo', 'togo']) assert.deepEqual(await search(q), inside, q);
  await at(peck);
  for (const q of ['grandville', 'peckingham grandville', 'peckingham uk', 'thames region']) assert.deepEqual(await search(q), inside, q);
  // Someone in the visitor's own country is meant only when the names weigh about the same.
  await at(suburb);
  assert.deepEqual((await search('grandville')).nothingNear, { place: 'Grandville, United Kingdom', withinKm: 140 });
  assert.deepEqual((await search('grandville', { edgeCountry: 'GB' })).nothingNear, { place: 'Grandville', withinKm: 140 });
  // Across the date line, and nowhere near anyone.
  await at(eastFiji);
  assert.deepEqual(await search('westlagoon'), { found: true, nearby: { place: 'Westlagoon, Fiji', withinKm: 30 }, nothingNear: undefined });
  assert.deepEqual(await search('lonelyrock'), { found: false, nearby: undefined, nothingNear: { place: 'Lonelyrock, St. Helena', withinKm: 100 } });
  // No distance is claimed without a map position, and nothing at all about a hamlet that may be an ordinary word.
  assert.deepEqual((await search('mapless')).nothingNear, { place: 'Mapless, St. Helena' });
  assert.ok((await search('qz')).nothingNear);
  for (const q of ['hometest', 'xq', 'qz naangtest']) assert.equal((await search(q)).nothingNear, undefined, q);
  // Letters written with marks of their own, however the marks are stored.
  await at(yoruba);
  for (const q of ['oyotest', 'Ọ̀yọ́test', 'Ọ̀yọ́test'.normalize('NFD')]) assert.deepEqual(await search(q), inside, q);
  // And a post that only says the name, written plainly, from somewhere else.
  await at(suburb);
  await sql.query('UPDATE posts SET caption=$2 WHERE id=$1', [post.post.id, `${caption}, the way Oyotest does it`]);
  for (const q of ['oyotest', 'Ọ̀yọ́test']) assert.deepEqual(await search(q), inside, q);
  await sql.query('UPDATE posts SET caption=$2 WHERE id=$1', [post.post.id, caption]);
  // Letters without a plain form and emoji never fail a search or hide what is there.
  for (const q of ['Sacré-Cœur', 'Aʋegame', 'Đà Nẵng', 'Gießen', 'constructor', '__proto__', '\u0301', '\uFE0F']) await worldwide.searchPublic({ q: `braids ${q}` }, outsider.accountId);
  assert.deepEqual(await search('✂️ testema ❤️'), inside);
  // With a word nothing has (M-173): results say what was left out, an empty page where was looked, never both.
  // The place itself is never the word left out, also when it is a country or has small words in its name.
  await place(['Isle of Testing', 'Island Region', 'Island Region', 'SH', -15.7, -5.7, { population: 9_000 }]);
  const both = async (q: string) => { const { posts, note, nothingNear } = await worldwide.searchPublic({ q: `zanzitwist ${q}`, limit: '50' }, outsider.accountId) as any; return [posts.length, note, nothingNear?.place]; };
  await at(suburb);
  for (const q of ['qqwwxx testema', 'qqwwxx in ghana']) assert.deepEqual(await both(q), [1, { leftOut: ['qqwwxx'] }, undefined], q);
  for (const [q, name] of [['grandville', 'Grandville, United Kingdom'], ['nigeria', 'Nigeria'], ['isle of testing', 'Isle of Testing, St. Helena']]) assert.deepEqual(await both(`qqwwxx ${q}`), [0, undefined, name], q);
  // "Ghana braids" is a style; a place alone finds what is in it and is never widened.
  await at(suburb);
  const alone = async (q: string) => (await worldwide.searchPublic({ q, limit: '50' }, outsider.accountId) as any);
  assert.ok((await alone('testema')).posts.some((item: any) => item.id === post.post.id));
  assert.equal((await alone('ghana braids')).posts.some((item: any) => item.id === post.post.id), false);
  assert.deepEqual([(await alone('lonelyrock')).nearby, (await alone('lonelyrock')).nothingNear], [undefined, undefined]);
  await sql.query("UPDATE posts SET status='removed' WHERE id=$1", [post.post.id]);
});

test('EA-239: a town with nothing in or near it offers the same look in the whole country, only when there is some', async () => {
  const add = async (name: string, region: string, country: string, latitude: number, longitude: number) => {
    const id = randomUUID();
    await sql.query(`INSERT INTO places(id,name,aliases,parent_name,region_name,country_code,kind,is_fine,status,source,latitude,longitude,population)
      VALUES($1,$2,'{}',$3,$3,$4,'neighbourhood',true,'approved','test-fixture',$5,$6,5000)`, [id, name, region, country, latitude, longitude]);
    return id;
  };
  const south = await add('Widersouth', 'Wider Coast', 'GH', 5.2, -1.2);
  await add('Widernorth', 'Wider North', 'GH', 10.7, -1.0);
  await add('Widerabroad', 'Wider Abroad', 'SH', -15.9, -5.7);
  const service = new ContentService(database as any);
  const post = await publishedPost(viewer, { caption: 'Quillotwist feathers, knotless, waist length, golden beads, swirls, home service' });
  await sql.query("UPDATE posts SET style_category='Locs', place_id=$2 WHERE id=$1", [post.post.id, south]);
  const search = async (query: Record<string, string>) => await service.searchPublic(query, outsider.accountId) as any;
  const wider = async (query: Record<string, string>) => (await search(query)).wider;

  const empty = await search({ q: 'quillotwist widernorth' });
  assert.deepEqual([empty.posts.length, empty.nothingNear.place, empty.wider], [0, 'Widernorth', { place: 'Ghana', look: 'quillotwist', q: 'quillotwist in Ghana' }]);
  // What the button opens really holds the post.
  assert.deepEqual((await search({ q: empty.wider.q })).posts.map((item: any) => item.id), [post.post.id]);
  // The place chosen as a filter instead of typed, with words or with a style alone.
  assert.deepEqual(await wider({ q: 'quillotwist', area: 'Widernorth' }), { place: 'Ghana', look: 'quillotwist', q: 'quillotwist in Ghana' });
  assert.deepEqual(await wider({ style: 'Locs', area: 'Widernorth' }), { place: 'Ghana', look: '', q: 'Ghana' });
  assert.ok((await search({ q: 'Ghana', style: 'Locs' })).posts.some((item: any) => item.id === post.post.id));
  // Nothing is offered that would be empty too, or that repeats what was asked.
  for (const query of [{ q: 'quillotwist widerabroad' }, { q: 'qqwwxxzz widernorth' }, { q: 'qqwwxxzz in ghana' }, { q: 'widernorth' }, { area: 'Widernorth' }, { q: 'qqwwxxzz' }] as Record<string, string>[]) assert.equal(await wider(query), undefined, JSON.stringify(query));
  // Spelled right or with fewer words, as the search itself would be; and a country typed beside a town chosen as the filter.
  assert.deepEqual(await wider({ q: 'knotlss widernorth' }), { place: 'Ghana', look: 'knotless', q: 'knotless in Ghana' });
  assert.deepEqual(await wider({ q: 'quillotwist qqwwxxzz widernorth' }), { place: 'Ghana', look: 'quillotwist', q: 'quillotwist in Ghana' });
  assert.deepEqual(await wider({ q: 'quillotwist in Ghana', area: 'Widernorth' }), { place: 'Ghana', look: 'quillotwist', q: 'quillotwist in Ghana' });
  // What is left must still be a look, and what is found must be in the country, not only name it.
  for (const q of ['ghana qqwwxxzz widernorth', 'cheap widernorth']) assert.equal(await wider({ q }), undefined, q);
  assert.equal(await wider({ q: 'cheap', area: 'Widernorth' }), undefined);
  const abroad = await publishedPost(viewer, { caption: 'Zebrabun, trained in Ghana' });
  await sql.query('UPDATE posts SET style_category=NULL, place_id=(SELECT id FROM places WHERE name=$2) WHERE id=$1', [abroad.post.id, 'Widerabroad']);
  assert.equal((await search({ q: 'zebrabun in ghana' })).posts.length, 1);
  assert.equal(await wider({ q: 'zebrabun widernorth' }), undefined);
  await sql.query("UPDATE posts SET status='removed' WHERE id=$1", [abroad.post.id]);
  // The page reads only eight words, and may read a price or a visit that the town kept apart.
  const eight = 'quillotwist feathers knotless waist length golden beads swirls';
  assert.equal((await search({ q: eight })).posts.length, 1);
  assert.notEqual((await wider({ q: eight, area: 'Widernorth' }))?.look, eight);
  assert.notEqual((await wider({ q: 'quillotwist home widernorth service' }))?.look, 'quillotwist home service');
  // An unknown word is not dropped to offer a style alone.
  assert.equal(await wider({ q: 'qqwwxxzz widernorth', style: 'Locs' }), undefined);
  // A visitor from abroad is offered the country the page will read for them: "georgia" in the US is the state.
  await add('Widergeorgia', 'Wider Caucasus', 'GE', 41.7, 44.8); await add('Widerstate', 'Georgia', 'US', 32.8, -83.6);
  await sql.query('UPDATE posts SET place_id=$2 WHERE id=$1', [post.post.id, await add('Widercaucasus', 'Wider Far', 'GE', 43.4, 40.1)]);
  assert.equal((await service.searchPublic({ q: 'quillotwist widergeorgia' }, undefined, { edgeCountry: 'US' } as any) as any).wider, undefined);
  await sql.query('UPDATE posts SET place_id=$2 WHERE id=$1', [post.post.id, south]);
  // A style and a home visit stay in force; a person's handle is not dropped; a later page offers nothing.
  assert.deepEqual(await wider({ q: 'quillotwist widernorth', style: 'Locs' }), { place: 'Ghana', look: 'quillotwist', q: 'quillotwist in Ghana' });
  for (const query of [{ q: 'quillotwist widernorth', style: 'Braids' }, { q: 'quillotwist widernorth', domain: 'nails' }, { q: 'quillotwist widernorth', home: '1' }, { q: '@nobodyhere', area: 'Widernorth', style: 'Locs' },
    { q: 'quillotwist widernorth', cursor: Buffer.from(JSON.stringify({ createdAt: new Date().toISOString(), id: post.post.id })).toString('base64url') }] as Record<string, string>[]) assert.equal(await wider(query), undefined, JSON.stringify(query));
  // A plan shows only its number of services, and this account may have some from other tests.
  const plan = (await sql.query<{ plan: string }>('SELECT plan FROM accounts WHERE id=$1', [viewer.accountId])).rows[0].plan;
  await sql.query("UPDATE accounts SET plan='Ultra' WHERE id=$1", [viewer.accountId]);
  const terms = await sql.query<{ id: string }>(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id,price_minor,price_currency,duration_minutes,home_visits)
    VALUES($1,$2,gen_random_uuid()::text,'test','service','Quillotwist set','Feathers at your home.',$3,15000,'GHS',60,true) RETURNING id`, [randomUUID(), viewer.accountId, south]);
  const priced = await search({ q: 'quillotwist home service widernorth under 200 cedis' });
  assert.deepEqual([priced.wider, priced.filters], [{ place: 'Ghana', look: 'quillotwist', q: 'quillotwist in Ghana' }, { maxPrice: 200, homeVisits: true }]);
  assert.equal((await search({ q: priced.wider.q, maxPrice: '200', home: '1' })).services[0].id, terms.rows[0].id);
  await sql.query('DELETE FROM content_offerings WHERE id=$1', [terms.rows[0].id]);
  await sql.query('UPDATE accounts SET plan=$2 WHERE id=$1', [viewer.accountId, plan]);
  // A chosen town whose name is found in two countries is read as the visitor's own.
  await add('Widertwin', 'Wider North', 'GH', 10.6, -1.0); await add('Widertwin', 'Wider Abroad', 'SH', -15.8, -5.6);
  assert.equal((await wider({ style: 'Locs', area: 'Widertwin' }))?.place, 'Ghana');
  assert.equal((await service.searchPublic({ style: 'Locs', area: 'Widertwin' }, outsider.accountId, { edgeCountry: 'SH' } as any) as any).wider, undefined);
  // Nor when there is something to show, and a price in force stays in force.
  assert.equal(await wider({ q: 'quillotwist widersouth' }), undefined);
  assert.equal(await wider({ q: 'quillotwist widernorth under 200 cedis' }), undefined);
  // Somebody the visitor blocked is not offered.
  await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [outsider.accountId, viewer.accountId]);
  assert.equal(await wider({ q: 'quillotwist widernorth' }), undefined);
  await sql.query('DELETE FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [outsider.accountId, viewer.accountId]);
  await sql.query("UPDATE posts SET status='removed' WHERE id=$1", [post.post.id]);
});

test('a search for work in a place finds the posts, services and people there, or nearby (M-168)', async () => {
  const place = async (name: string, parent: string, region = 'Searchregion') => {
    const id = randomUUID();
    await sql.query("INSERT INTO places(id,name,parent_name,region_name,country_code,kind,is_fine,status,source) VALUES($1,$2,$3,$4,'GH','neighbourhood',true,'approved','test-fixture')", [id, name, parent, region]);
    return id;
  };
  const near = await place('Zoxville', 'Searchtown'), next = await place('Upper Quayside', 'Searchtown'), far = await place('Farawayton', 'Othertown');
  await sql.query("UPDATE accounts SET plan='Free' WHERE id=$1", [viewer.accountId]);
  const braids = await publishedPost(viewer, { caption: 'Small knotless braids, waist length' });
  const locs = await publishedPost(viewer, { caption: 'Fresh retwist' });
  await sql.query("UPDATE posts SET place_id=$2, style_category=NULL WHERE id=$1", [braids.post.id, near]);
  await sql.query("UPDATE posts SET place_id=$2, style_category='Locs' WHERE id=$1", [locs.post.id, near]);
  const old = (await sql.query("SELECT id FROM content_offerings WHERE account_id=$1 AND kind='service' AND status='active'", [viewer.accountId])).rows.map((row: any) => row.id);
  await sql.query("UPDATE content_offerings SET status='archived' WHERE id=ANY($1::uuid[])", [old]);
  const service = await offering(viewer, 'service', { name: 'Knotless braiding', description: 'Neat parting and light tension.' });
  await sql.query('UPDATE content_offerings SET place_id=$2 WHERE id=$1', [service.id, near]);
  await sql.query('DELETE FROM offering_areas WHERE offering_id=$1', [service.id]);
  const search = async (q: string, extra: Record<string, unknown> = {}, who: string | undefined = outsider.accountId) => {
    const found = await content.searchPublic({ q, limit: '50', ...extra }, who) as any;
    return { posts: found.posts.map((post: any) => post.id), services: found.services.map((item: any) => item.id), people: found.people.map((person: any) => person.id), nearby: found.nearby };
  };
  const all = { posts: [braids.post.id], services: [service.id], people: [viewer.accountId], nearby: undefined };
  for (const q of ['braider zoxville', 'Zoxville braiders', 'braiding in Zoxville', 'who braids near me in zoxville?', 'BRAIDED zox', 'braider zoxville searchtown']) {
    assert.deepEqual(await search(q), all, q);
  }
  // A style counts as a word of the post, and a trade word finds its style.
  assert.deepEqual((await search('loctician zoxville')).posts, [locs.post.id]);
  assert.deepEqual((await search('locs zoxville')).posts, [locs.post.id]);
  // Every word still has to match something.
  assert.deepEqual(await search('barber zoxville'), { posts: [], services: [], people: [], nearby: undefined });
  assert.deepEqual((await search('braider farawayton')).posts, [], 'a place far away does not borrow results');
  // Nothing in the place asked for: the places around it, labelled.
  assert.deepEqual(await search('braider upper quayside'), { ...all, nearby: { place: 'Upper Quayside' } });
  assert.equal((await search('upper quayside')).nearby, undefined, 'a place alone is not widened');
  // "braider" also starts like Braidu, a shorter name than the place that was typed whole.
  await place('Braidu', 'Othertown'); await place('Spinquayside', 'Searchtown');
  assert.deepEqual(await search('braider spinquayside'), { ...all, nearby: { place: 'Spinquayside' } });
  // A half-typed name still means the place most words name, with or without its town.
  await place('Upper Qa', 'Othertown');
  assert.deepEqual(await search('braider upper quays'), { ...all, nearby: { place: 'Upper Quayside' } });
  assert.deepEqual(await search('braider spinq searchtown'), { ...all, nearby: { place: 'Spinquayside' } });
  assert.equal((await search('upper quays')).nearby, undefined, 'a half-typed place alone is not widened');
  // "zox" names Zoxville only while no place is called Zox; then it is that place alone, and nearby is said.
  await place('Zox', 'Searchtown');
  assert.deepEqual(await search('braider zox'), { ...all, nearby: { place: 'Zox' } });
  // A place is found by its own name even when a shorter form of the word names another place.
  const plural = await place('Zebrivers', 'Othertown'); await place('Zebriver', 'Othertown');
  await sql.query('UPDATE posts SET place_id=$2 WHERE id=$1', [braids.post.id, plural]);
  assert.deepEqual((await search('zebrivers')).posts, [braids.post.id]);
  assert.deepEqual((await search('braider zebrivers')).posts, [braids.post.id]);
  // Two towns of one region are not nearby.
  await place('Lakeside', 'Wideregion', 'Wideregion'); const other = await place('Hillside', 'Wideregion', 'Wideregion');
  await sql.query('UPDATE posts SET place_id=$2 WHERE id=$1', [braids.post.id, other]); await sql.query('UPDATE content_offerings SET place_id=$2 WHERE id=$1', [service.id, other]);
  assert.deepEqual(await search('braider lakeside'), { posts: [], services: [], people: [], nearby: undefined });
  await sql.query('UPDATE posts SET place_id=$2 WHERE id=$1', [braids.post.id, near]); await sql.query('UPDATE content_offerings SET place_id=$2 WHERE id=$1', [service.id, near]);
  // A service is found by each area it is offered in.
  await sql.query('INSERT INTO offering_areas(offering_id,place_id) VALUES($1,$2)', [service.id, far]);
  assert.deepEqual((await search('braider farawayton')).services, [service.id]);
  assert.deepEqual((await search('braiding', { area: 'Farawayton' })).services, [service.id]);
  assert.deepEqual((await search('braiding', { area: 'Upper Quayside' })).services, []);
  // The service page a result opens is readable: Free shows its first services.
  assert.equal((await content.getOffering(service.id, outsider.accountId) as any).offering.id, service.id);
  // Paging repeats the same answer without the lists that belong to the first page.
  const page = await content.searchPublic({ q: 'braider zoxville', cursor: Buffer.from(JSON.stringify({ createdAt: '2099-01-01T00:00:00.000Z', id: braids.post.id })).toString('base64url') }, outsider.accountId) as any;
  assert.deepEqual([page.posts.length, page.services.length], [1, 0]);
  // Never shown: blocked, archived, flagged, hidden or deactivated.
  const gone = async (change: string, undo: string, values: unknown[]) => {
    await sql.query(change, values);
    try { assert.deepEqual((await search('braider zoxville')).services, [], change); } finally { await sql.query(undo, values); }
  };
  await gone("INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)", 'DELETE FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [viewer.accountId, outsider.accountId]);
  await gone("UPDATE content_offerings SET status='archived' WHERE id=$1", "UPDATE content_offerings SET status='active' WHERE id=$1", [service.id]);
  await gone('UPDATE content_offerings SET flagged_at=now() WHERE id=$1', 'UPDATE content_offerings SET flagged_at=NULL WHERE id=$1', [service.id]);
  await gone("UPDATE accounts SET profile_status='hidden' WHERE id=$1", "UPDATE accounts SET profile_status='visible' WHERE id=$1", [viewer.accountId]);
  await gone('UPDATE accounts SET deactivated_at=now() WHERE id=$1', 'UPDATE accounts SET deactivated_at=NULL WHERE id=$1', [viewer.accountId]);
  await sql.query("UPDATE content_offerings SET status='archived' WHERE id=$1", [service.id]);
  await sql.query("UPDATE content_offerings SET status='active' WHERE id=ANY($1::uuid[])", [old]);
  await sql.query("UPDATE posts SET status='removed' WHERE id=ANY($1::uuid[])", [[braids.post.id, locs.post.id]]);
});

test('search matches words, their start, collection, place and author names, and never a private transcript (M-116)', async () => {
  const words = await publishedPost(creator, { caption: 'Zebrawave knotless bob for wash day' });
  await sql.query("UPDATE posts SET narration_transcript='Public quillfeather transcript words' WHERE id=$1", [words.post.id]);
  const secret = await publishedPost(creator, { caption: 'A post with a private narration', narrationVisibility: 'private' });
  await sql.query("UPDATE posts SET narration_transcript='Hidden marmalade transcript' WHERE id=$1", [secret.post.id]);
  const ids = async (q: string, extra: Record<string, unknown> = {}) =>
    (await content.searchPublic({ q, limit: '50', ...extra }, outsider.accountId)).posts.map((post: { id: string }) => post.id);
  assert.deepEqual(await ids('zebrawave'), [words.post.id]);
  assert.deepEqual(await ids('ZEBRA'), [words.post.id], 'the start of a word matches, any case');
  assert.deepEqual(await ids('zebrawave wash'), [words.post.id], 'every word must match');
  // M-173: a word nothing matches is left out and named; a private transcript still gives nothing away.
  assert.deepEqual((await content.searchPublic({ q: 'zebrawave marmalade' }, outsider.accountId)).note, { leftOut: ['marmalade'] });
  assert.deepEqual(await ids('quillfeather'), [words.post.id], 'a public transcript is searched');
  assert.deepEqual(await ids('marmalade'), [], 'a private transcript never is');
  assert.ok((await ids('Test collection')).includes(words.post.id), 'collection names match');
  assert.ok((await ids('neighbourhood A')).includes(words.post.id), 'place names match');
  assert.ok((await ids('Test creator')).includes(words.post.id), 'author names match');
  assert.ok((await ids('zebrawave', { area: 'Test city' })).includes(words.post.id), 'an area narrows by place or parent');
  assert.deepEqual(await ids('zebrawave', { area: 'Nowhere at all' }), []);
  assert.deepEqual(await ids('%_'), [], 'punctuation alone matches nothing');
});

test('people and public collections keep their newest-post order when read from recent posts (M-116)', async () => {
  const before = await content.listPeople({}, outsider.accountId);
  const fresh = await publishedPost(provider, { caption: 'Freshest post for ordering' });
  await sql.query("UPDATE posts SET published_at='2100-01-01T00:00:00Z' WHERE id=$1", [fresh.post.id]);
  const after = await content.listPeople({}, outsider.accountId);
  assert.equal(after.items[0].id, provider.accountId);
  assert.equal(after.items.length, Math.min(40, new Set([provider.accountId, ...before.items.map((item: { id: string }) => item.id)]).size));
  const collections = await content.listPublicCollections(outsider.accountId);
  assert.equal(collections.items[0].id, fresh.input.collectionId);
  // A block removes the person, as before.
  await sql.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [outsider.accountId, provider.accountId]);
  assert.equal((await content.listPeople({}, outsider.accountId)).items.some((item: { id: string }) => item.id === provider.accountId), false);
  await sql.query('DELETE FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [outsider.accountId, provider.accountId]);
});

test('search finds an old post behind thousands of newer ones, by words, price and page, and forgets erased words (M-198)', async () => {
  const old = await publishedPost(creator, { caption: 'Quokkabraid ombre finish' });
  const older = await publishedPost(creator, { caption: 'Quokkabraid ombre finish, the first one' });
  await sql.query("UPDATE posts SET published_at='2001-02-01T00:00:00Z' WHERE id=$1", [old.post.id]);
  await sql.query("UPDATE posts SET published_at='2001-01-01T00:00:00Z' WHERE id=$1", [older.post.id]);
  const service = randomUUID();
  await sql.query("INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,place_id,kind,name,description,price_minor,price_currency,status) VALUES($1,$2,$4,'x',$3,'service','Quiet service','A service.',9000,'GHS','active')", [service, creator.accountId, firstPlace, randomUUID()]);
  await sql.query("INSERT INTO post_attachments(id,post_id,offering_id,provider_account_id,kind,status) VALUES($1,$2,$3,$4,'own','active')", [randomUUID(), old.post.id, service, creator.accountId]);
  const crowd = "caption LIKE 'Newer crowd post %'";
  const find = async (query: Record<string, unknown>) => await content.searchPublic({ domain: 'all', ...query }, outsider.accountId) as any;
  const ids = async (query: Record<string, unknown>) => (await find(query)).items.map((item: any) => item.id);
  try {
    // More newer posts than the search looks through first.
    await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,domain_id,place_id,status,caption,private_context,narration_visibility,rights_confirmed_at,published_at)
      SELECT gen_random_uuid(),account_id,gen_random_uuid(),'x',collection_id,domain_id,place_id,'published','Newer crowd post ' || n || CASE WHEN n % 700 = 0 THEN ' ombre' ELSE '' END,'','private',now(),now() - n * interval '1 minute'
      FROM posts, generate_series(1,2100) n WHERE id=$1`, [old.post.id]);
    assert.deepEqual(await ids({ q: 'quokkabraid' }), [old.post.id, older.post.id], 'newest first');
    assert.deepEqual(await ids({ q: 'ombre quokka' }), [old.post.id, older.post.id], 'a word that is common now, with one that is not');
    const first = await find({ q: 'quokkabraid', limit: '1' });
    assert.deepEqual(first.items.map((item: any) => item.id), [old.post.id]);
    assert.deepEqual(await ids({ q: 'quokkabraid', limit: '1', cursor: first.nextCursor }), [older.post.id], 'the next page goes on where the first ended');
    assert.equal((await ids({ q: 'ombre', limit: '3' })).length, 3, 'a page from the newest posts');
    const all = await ids({ q: 'ombre', limit: '50' });
    assert.deepEqual(all.slice(-2), [old.post.id, older.post.id], 'and what the newest posts lack is added');
    assert.deepEqual(await ids({ q: 'quokkabraid', maxPrice: '100' }), [old.post.id], 'only the post with a service at that price');
    assert.deepEqual(await ids({ q: 'quokkabraid', maxPrice: '80' }), []);
    await sql.query("UPDATE posts SET caption='Nothing left here' WHERE id=$1", [old.post.id]);
    assert.deepEqual(await ids({ q: 'quokkabraid' }), [older.post.id], 'words that were taken out are no longer found');
  } finally {
    await sql.query(`DELETE FROM posts WHERE ${crowd}`);
    await sql.query('DELETE FROM post_attachments WHERE offering_id=$1', [service]);
    await sql.query('DELETE FROM content_offerings WHERE id=$1', [service]);
  }
});

test('people are found by a filter however old their matching post is (M-198)', async () => {
  const match = await publishedPost(provider, { caption: 'An old post in another style' });
  await sql.query("UPDATE posts SET style_category='Locs', published_at='2001-01-01T00:00:00Z' WHERE id=$1", [match.post.id]);
  try {
    const found = await content.listPeople({ style: 'Locs' }, outsider.accountId) as any;
    assert.deepEqual(found.items.map((item: any) => item.id), [provider.accountId]);
    const everyone = (await content.listPeople({}, outsider.accountId) as any).items;
    assert.deepEqual(found.items[0], everyone.find((item: any) => item.id === provider.accountId), 'the same card with and without a filter');
  } finally {
    await sql.query('UPDATE posts SET style_category=NULL WHERE id=$1', [match.post.id]);
  }
});

test('lists leave the article to the post page (M-198)', async () => {
  const { post } = await publishedPost(creator, { caption: 'Wordy article post for lists' });
  await sql.query("UPDATE posts SET article='The full explanation, only on the page of the post.', published_at='2101-01-01T00:00:00Z' WHERE id=$1", [post.id]);
  const lists: Record<string, any[]> = {
    search: (await content.searchPublic({ q: 'wordy article' }, outsider.accountId)).items,
    feed: (await content.listPosts({ mode: 'discover', domainId: 'hair' }, undefined, outsider.accountId) as any).items,
  };
  for (const [name, items] of Object.entries(lists)) {
    assert.ok(items.some((item) => item.id === post.id), name);
    assert.ok(items.every((item) => !('article' in item)), name);
  }
  assert.match((await content.getPost(post.id, outsider.accountId) as any).post.article, /full explanation/);
});
