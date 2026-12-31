import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { AdminService } from '../dist/admin/admin.service.js';
import { ContentService } from '../dist/content/content.service.js';
import { ContentEngagementService } from '../dist/content/content.engagement.js';
import { ContentReviewService } from '../dist/content/content.reviews.js';
import { SeedService } from '../dist/admin/seed.service.js';
import { oldestBackdate } from '../dist/content/content.policy.js';
import { StaffRequestsService } from '../dist/admin/staff-requests.js';
import { PushService } from '../dist/push/push.service.js';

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
const author = actor('Pro', 'Review test publisher');
const reader = actor('Free', 'Review test reader');
const moderator = actor('Free', 'Review test moderator');
const administrator = actor('Free', 'Review test administrator');
const placeId = randomUUID();
const broadPlaceId = randomUUID();
// Text is synthetic solely inside an isolated test database. Production has no
// automatic text filler, fixtures, staff grant or seeded publication path.
const article = Array.from({ length: 45 }, (_, index) => `This isolated test paragraph ${index + 1} exercises a reviewed publication record and preserves its source relationship.`).join('\n\n');
const reviewBody = (extra: Record<string, unknown> = {}) => ({
  version: 1, transcript: 'A faithful transcript provided by the reviewer for this isolated test recording.',
  article, factsChecked: true, rightsReviewed: true, transcriptChecked: true, ...extra,
});

before(async () => {
  const dir = new URL('../migrations/', import.meta.url);
  for (const name of (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort()) {
    await pg.exec(await readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8'));
  }
  // Write limits (M-065) have their own tests; these fixtures write far more than one member would.
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  for (const account of [author, reader, moderator, administrator]) {
    await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [account.accountId, account.displayName, account.plan]);
    await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [account.identityId, 'https://review.example.test', account.identityId, account.accountId, account.displayName]);
    await sql.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [account.identityId, account.accountId]);
  }
  // Only the operator/fixture SQL grants roles. No public API grants them.
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator'),($2,'admin')", [moderator.identityId, administrator.identityId]);
  await sql.query(`INSERT INTO places(id,name,parent_name,country_code,kind,is_fine,status,source)
    VALUES($1,'Review test neighbourhood','Review test city','GH','neighbourhood',true,'approved','test-fixture'),
          ($2,'Review test city',NULL,'GH','city',false,'approved','test-fixture')`, [placeId, broadPlaceId]);
});
after(async () => { await pg.close(); });

async function readyAsset(kind: string) {
  const id = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,$3,'ready',$4,$5,$6,$7,$8,500,$9,now()+interval '1 hour')`,
  [id, author.accountId, kind, `fixture-${id}`, `original/${id}`, `upload/${id}`, `review/${id}`, kind === 'audio' ? 'audio/mp4' : 'image/webp', kind === 'audio' ? 61 : null]);
  return id;
}
async function submittedPost(extra: Record<string, unknown> = {}) {
  const collection = (await content.createCollection(author, { name: `Review fixture ${randomUUID()}` })).collection;
  const input = {
    clientRequestId: randomUUID(), collectionId: collection.id, domainId: 'hair', placeId,
    mediaIds: [await readyAsset('image')], narrationId: await readyAsset('audio'),
    narrationVisibility: 'public', caption: 'A submitted review fixture.', privateContext: 'PRIVATE OWNER NOTES SENTINEL',
    rightsConfirmed: true, ...extra,
  };
  const { post } = await content.createPost(author, input);
  await sql.query("UPDATE posts SET status='needs_review' WHERE id=$1", [post.id]);
  return { post, input };
}

test('only operator-granted identity roles can read review sources or publish', async () => {
  const { post } = await submittedPost();
  await assert.rejects(admin.reviewQueue(author), /operator-assigned/);
  await assert.rejects(admin.postSource(author, post.id), /operator-assigned/);
  await assert.rejects(admin.publishReviewedPost({ ...reader, plan: 'Ultra', role: 'admin' } as any, post.id, reviewBody()), /operator-assigned/);
  assert.equal((await sql.query('SELECT status FROM posts WHERE id=$1', [post.id])).rows[0].status, 'needs_review');
});

test('staff queue omits private bodies, while authorized detail is audited and uses scoped review-media URLs', async () => {
  const { post } = await submittedPost({ narrationVisibility: 'private' });
  await sql.query('UPDATE posts SET narration_transcript=$2 WHERE id=$1', [post.id, 'PRIVATE TRANSCRIPT SENTINEL']);
  const queue = await admin.reviewQueue(moderator);
  assert.ok(queue.posts.some((item: any) => item.id === post.id));
  assert.equal(JSON.stringify(queue.posts).includes('PRIVATE OWNER'), false);
  assert.equal(JSON.stringify(queue.posts).includes('PRIVATE TRANSCRIPT'), false);
  const source = (await admin.postSource(moderator, post.id)).post;
  assert.equal(source.privateContext, 'PRIVATE OWNER NOTES SENTINEL');
  assert.equal(source.narration?.transcript, 'PRIVATE TRANSCRIPT SENTINEL');
  assert.match(source.narration?.url ?? '', new RegExp(`reviewPostId=${post.id}`));
  const audit = await sql.query("SELECT actor_id,metadata FROM audit_events WHERE action='admin.post_source_read' AND resource_id=$1", [post.id]);
  assert.equal(audit.rows[0].actor_id, moderator.identityId);
  assert.equal(JSON.stringify(audit.rows[0].metadata).includes('PRIVATE TRANSCRIPT'), false);
});

test('short, HTML or unattested articles cannot publish and do not create notifications', async () => {
  const { post } = await submittedPost();
  for (const invalid of [
    { article: 'Too little evidence.' }, { article: `<p>${article}</p>` },
    { factsChecked: false }, { rightsReviewed: false }, { transcriptChecked: false },
    { transcript: '' }, { version: '1' },
  ]) await assert.rejects(admin.publishReviewedPost(moderator, post.id, reviewBody(invalid)));
  const stored = (await sql.query('SELECT status,version,narration_transcript FROM posts WHERE id=$1', [post.id])).rows[0];
  assert.equal(stored.status, 'needs_review');
  assert.equal(stored.version, 1);
  assert.equal(stored.narration_transcript, null);
  assert.equal((await sql.query('SELECT id FROM notifications WHERE post_id=$1', [post.id])).rows.length, 0);
});

test('human review publishes a durable post, records provenance, closes stale jobs and notifies only its account', async () => {
  const { post } = await submittedPost();
  const oldLease = randomUUID();
  await sql.query("UPDATE jobs SET status='running',lease_token=$2,locked_until=now()+interval '5 minutes' WHERE payload->>'postId'=$1", [post.id, oldLease]);
  const result = await admin.publishReviewedPost(moderator, post.id, reviewBody());
  assert.equal(result.post.status, 'published');
  assert.equal(result.post.version, 2);
  assert.equal(result.post.articleOrigin, 'human_reviewed');
  const publicPost = (await content.getPost(post.id, reader.accountId)).post;
  assert.equal(publicPost.article, article);
  assert.equal(publicPost.articleOrigin, 'human_reviewed');
  assert.equal(publicPost.narration?.transcript, reviewBody().transcript);
  assert.equal('privateContext' in publicPost, false);
  const stored = (await sql.query('SELECT article_origin,private_context,reviewed_by FROM posts WHERE id=$1', [post.id])).rows[0];
  assert.equal(stored.article_origin, 'human_reviewed');
  assert.equal(stored.private_context, 'PRIVATE OWNER NOTES SENTINEL');
  assert.equal(stored.reviewed_by, moderator.identityId);
  const snapshot = (await sql.query('SELECT * FROM post_reviews WHERE post_id=$1', [post.id])).rows[0];
  assert.ok(snapshot.article_word_count >= 300);
  assert.equal(snapshot.transcript_checked, true);
  assert.equal((await admin.notifications(author)).items.some((item: any) => item.id === result.notificationId), true);
  assert.equal((await admin.notifications(reader)).items.some((item: any) => item.id === result.notificationId), false);
  const job = (await sql.query("SELECT status,lease_token FROM jobs WHERE payload->>'postId'=$1", [post.id])).rows[0];
  assert.equal(job.status, 'completed');
  assert.equal(job.lease_token, null);
  const staleWrite = await sql.query("UPDATE posts SET status='needs_review' WHERE id=$1 AND version=1", [post.id]);
  assert.equal(staleWrite.rowCount, 0);
  const staleJob = await sql.query("UPDATE jobs SET status='blocked' WHERE payload->>'postId'=$1 AND lease_token=$2 AND status='running'", [post.id, oldLease]);
  assert.equal(staleJob.rowCount, 0);
});

test('two reviewers using one version can publish only once', async () => {
  const { post } = await submittedPost();
  const outcomes = await Promise.allSettled([
    admin.publishReviewedPost(moderator, post.id, reviewBody()),
    admin.publishReviewedPost(administrator, post.id, reviewBody()),
  ]);
  assert.equal(outcomes.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(outcomes.filter((result) => result.status === 'rejected').length, 1);
  assert.equal((await sql.query('SELECT id FROM post_reviews WHERE post_id=$1', [post.id])).rows.length, 1);
  assert.equal((await sql.query("SELECT id FROM notifications WHERE post_id=$1 AND kind='post_published'", [post.id])).rows.length, 1);
});

test('private narration remains private after reviewed publication', async () => {
  const { post } = await submittedPost({ narrationVisibility: 'private' });
  const body = reviewBody({ transcript: 'PRIVATE AUDIO TRANSCRIPT SENTINEL' });
  await admin.publishReviewedPost(moderator, post.id, body);
  const publicPost = (await content.getPost(post.id)).post;
  assert.equal('narration' in publicPost, false);
  assert.equal(JSON.stringify(publicPost).includes('PRIVATE AUDIO'), false);
  assert.equal((await content.getPost(post.id, author.accountId)).post.narration?.transcript, body.transcript);
});

test('review revalidates media readiness, decoded duration, locality, ownership and original permission', async () => {
  for (const mutation of ['media-not-ready', 'short-audio', 'unknown-duration', 'broad-place', 'foreign-media', 'missing-rights']) {
    const { post, input } = await submittedPost();
    if (mutation === 'media-not-ready') await sql.query("UPDATE media_assets SET status='processing' WHERE id=$1", [input.mediaIds[0]]);
    if (mutation === 'short-audio') await sql.query('UPDATE media_assets SET duration_seconds=59 WHERE id=$1', [input.narrationId]);
    if (mutation === 'unknown-duration') await sql.query("UPDATE media_assets SET duration_seconds='NaN'::numeric WHERE id=$1", [input.narrationId]);
    if (mutation === 'broad-place') await sql.query('UPDATE posts SET place_id=$2 WHERE id=$1', [post.id, broadPlaceId]);
    if (mutation === 'foreign-media') await sql.query('UPDATE media_assets SET account_id=$2 WHERE id=$1', [input.mediaIds[0], reader.accountId]);
    if (mutation === 'missing-rights') await sql.query('UPDATE posts SET rights_confirmed_by=NULL WHERE id=$1', [post.id]);
    await assert.rejects(admin.publishReviewedPost(moderator, post.id, reviewBody()), undefined, mutation);
    assert.equal((await sql.query('SELECT status FROM posts WHERE id=$1', [post.id])).rows[0].status, 'needs_review');
  }
});

test('a plan downgrade cannot turn a new private recording public or bypass its privacy entitlement', async () => {
  const { post } = await submittedPost({ narrationVisibility: 'private' });
  await sql.query("UPDATE accounts SET plan='Free' WHERE id=$1", [author.accountId]);
  try {
    await assert.rejects(admin.publishReviewedPost(moderator, post.id, reviewBody()), /recording remains private/);
    assert.equal((await sql.query('SELECT narration_visibility,status FROM posts WHERE id=$1', [post.id])).rows[0].narration_visibility, 'private');
  } finally { await sql.query("UPDATE accounts SET plan='Pro' WHERE id=$1", [author.accountId]); }
});

test('reviewed fine-place requests become searchable; a known broad city cannot be relabelled a suburb', async () => {
  const requested = await content.requestPlace(reader, { name: 'A requested test locality', parentName: 'Test parent', countryCode: 'GH' });
  const body = { confirmedFine: true, kind: 'neighbourhood', evidence: 'The assigned reviewer checked this isolated place fixture against its test source.', sourceUrl: 'https://example.test/place-evidence' };
  await assert.rejects(admin.approvePlace(reader, requested.request.id, body), /operator-assigned/);
  const approved = await admin.approvePlace(moderator, requested.request.id, body);
  assert.equal(approved.request.status, 'approved');
  assert.equal((await content.searchPlaces({ q: 'A requested test locality' })).items[0]?.id, approved.place.id);
  // The provisional place is approved in place (M-088).
  assert.equal(approved.place.id, requested.place!.id);
  // Asking again for a known name offers it first; the member can still insist.
  assert.equal((await content.requestPlace(author, { name: 'A requested test locality', parentName: 'Test parent', countryCode: 'GH' })).matches[0].id, approved.place.id);
  const duplicate = await content.requestPlace(author, { name: 'A requested test locality', parentName: 'Test parent', countryCode: 'GH', confirmNew: true });
  await assert.rejects(admin.approvePlace(moderator, duplicate.request!.id, body), /already exists/);
  // A post on the provisional place moves with a merge.
  const { post } = await submittedPost({ placeId: duplicate.place!.id });
  const merged = await admin.approvePlace(moderator, duplicate.request!.id, { ...body, existingPlaceId: approved.place.id });
  assert.equal(merged.request.status, 'merged');
  assert.equal(merged.place.id, approved.place.id);
  assert.equal((await sql.query('SELECT place_id FROM posts WHERE id=$1', [post.id])).rows[0].place_id, approved.place.id);
  assert.equal((await sql.query('SELECT status FROM places WHERE id=$1', [duplicate.place!.id])).rows[0].status, 'merged');
  await assert.rejects(content.requestPlace(reader, { name: 'Review test city', parentName: 'Test region', countryCode: 'GH' }), /whole city or region/);
});

test('a rejected place request retires its provisional place; posts on it can still be published (M-088)', async () => {
  const requested = await content.requestPlace(author, { name: 'Somewhere made up', parentName: 'Test parent', countryCode: 'GH' });
  const { post } = await submittedPost({ placeId: requested.place!.id });
  await admin.publishReviewedPost(moderator, post.id, reviewBody());
  await assert.rejects(admin.rejectPlace(reader, requested.request!.id, { note: 'Not a real place.' }), /operator-assigned/);
  await admin.rejectPlace(moderator, requested.request!.id, { note: 'Not a real place.' });
  assert.equal((await sql.query('SELECT status FROM places WHERE id=$1', [requested.place!.id])).rows[0].status, 'retired');
  await assert.rejects(submittedPost({ placeId: requested.place!.id }), /Can’t find your place/);
});

test('likes notify once, and switched-off kinds leave Activity while moderation notices stay (M-062)', async () => {
  const { post } = await submittedPost();
  await admin.publishReviewedPost(moderator, post.id, reviewBody());
  await engagement.setLike(reader, post.id, true);
  await engagement.setLike(reader, post.id, false);
  await engagement.setLike(reader, post.id, true);
  await engagement.setLike(author, post.id, true);
  const likes = (await admin.notifications(author)).items.filter((item: any) => item.kind === 'like' && item.postId === post.id);
  assert.equal(likes.length, 1);
  const push = new PushService(database as any);
  await push.updateSettings(author, { likes: false, updates: false });
  const after = (await admin.notifications(author)).items.filter((item: any) => item.postId === post.id).map((item: any) => item.kind);
  assert.ok(!after.includes('like'));
  assert.ok(!after.includes('post_published'));
  await admin.removePost(moderator, post.id, { version: 2, reason: 'Switch test removal.' });
  assert.ok((await admin.notifications(author)).items.some((item: any) => item.kind === 'post_removed' && item.postId === post.id));
  await push.updateSettings(author, { likes: true, updates: true });
  assert.ok((await admin.notifications(author)).items.some((item: any) => item.kind === 'like' && item.postId === post.id));
});

test('moderation removes public access and resolves reports without exposing private sources', async () => {
  const { post } = await submittedPost();
  await admin.publishReviewedPost(moderator, post.id, reviewBody());
  const { report } = await engagement.report(reader, post.id, { clientRequestId: randomUUID(), reason: 'privacy', details: 'Test removal request.' });
  await assert.rejects(admin.removePost(reader, post.id, { version: 2, reason: 'Unauthorized removal' }), /operator-assigned/);
  const removed = await admin.removePost(moderator, post.id, { version: 2, reason: 'Publication permission needs clarification.' });
  assert.equal(removed.post.status, 'removed');
  await assert.rejects(content.getPost(post.id, reader.accountId), /not found/);
  const result = await admin.resolveReport(moderator, report.id, { resolution: 'resolved', note: 'Removed pending permission review.' });
  assert.equal(result.report.status, 'resolved');
  const notification = (await admin.notifications(reader)).items.find((item: any) => item.kind === 'report_reviewed' && item.postId === post.id)!;
  assert.ok(notification);
  await assert.rejects(admin.markNotificationRead(author, notification.id), /not found/);
  const read = await admin.markNotificationRead(reader, notification.id);
  assert.ok(read.notification.readAt);
  assert.equal((await admin.markNotificationRead(reader, notification.id)).notification.readAt, read.notification.readAt);
});

test('revoked staff grants immediately deny further source reads', async () => {
  await sql.query('DELETE FROM staff_roles WHERE identity_id=$1', [moderator.identityId]);
  await assert.rejects(admin.reviewQueue(moderator), /operator-assigned/);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator')", [moderator.identityId]);
});

test('only an admin chooses the article writer, with prices and a stale-tab guard', async () => {
  await assert.rejects(admin.articleSettings(moderator), /admin role is required/);
  await assert.rejects(admin.articleSettings(author), /admin role is required/);
  const first: any = await admin.articleSettings(administrator);
  assert.equal(first.version, 0);
  assert.equal(first.saved, false);
  assert.equal(first.settings.writer, 'openai');
  assert.ok(first.options.find((option: any) => option.provider === 'anthropic').models.some((model: any) => model.model === 'claude-opus-5-5'));
  await assert.rejects(admin.updateArticleSettings(moderator, { version: 0, settings: { writer: 'anthropic' } }), /admin role is required/);
  await assert.rejects(admin.updateArticleSettings(administrator, { version: 0, settings: { writer: 'gemini' } }), /ChatGPT or Claude/);
  const saved: any = await admin.updateArticleSettings(administrator, { version: 0, settings: { writer: 'anthropic', models: { anthropic: 'claude-sonnet-5-5' } } });
  assert.equal(saved.version, 1);
  assert.equal(saved.settings.writer, 'anthropic');
  assert.equal(saved.settings.models.anthropic, 'claude-sonnet-5-5');
  await assert.rejects(admin.updateArticleSettings(administrator, { version: 0, settings: { writer: 'openai' } }), /another tab/);
  const audit = await sql.query("SELECT action FROM audit_events WHERE action='article_settings.update'");
  assert.equal(audit.rows.length, 1);
});

test('one moderation path flags, hides, returns, restores and deletes posts and offerings with a listed reason', async () => {
  const { post } = await submittedPost();
  await admin.publishReviewedPost(moderator, post.id, reviewBody());
  await assert.rejects(admin.moderate(reader, 'post', post.id, { action: 'hide', reason: 'spam', version: 2 }), /operator-assigned/);
  await assert.rejects(admin.moderate(moderator, 'post', post.id, { action: 'hide', reason: 'made-up', version: 2 }), /reason from the list/);
  await assert.rejects(admin.moderate(moderator, 'post', post.id, { action: 'hide', reason: 'other', version: 2 }), /Explain/);
  const flagged: any = await admin.moderate(moderator, 'post', post.id, { action: 'flag', reason: 'misleading', version: 2 });
  assert.equal(flagged.content.status, 'published');
  assert.equal(flagged.content.flagged, true);
  assert.ok(await content.getPost(post.id, reader.accountId), 'a flag alone keeps the post public');
  const hidden: any = await admin.moderate(moderator, 'post', post.id, { action: 'hide', reason: 'spam', note: 'Posted three times.', version: 3 });
  assert.equal(hidden.content.status, 'hidden');
  assert.equal(hidden.content.flagged, true);
  await assert.rejects(content.getPost(post.id, reader.accountId), /not found/);
  assert.equal((await content.getPost(post.id, author.accountId)).post.status, 'hidden');
  await assert.rejects(admin.moderate(moderator, 'post', post.id, { action: 'restore', reason: 'other', note: 'Checked.', version: 3 }), /changed/);
  const returned: any = await admin.moderate(moderator, 'post', post.id, { action: 'return_to_draft', reason: 'wrong_category', version: 4 });
  assert.equal(returned.content.status, 'returned');
  const restored: any = await admin.moderate(moderator, 'post', post.id, { action: 'restore', reason: 'other', note: 'Category corrected.', version: 5 });
  assert.equal(restored.content.status, 'published');
  const notices = (await admin.notifications(author)).items.filter((item: any) => item.postId === post.id).map((item: any) => item.kind);
  assert.ok(notices.includes('content_hidden') && notices.includes('content_returned') && notices.includes('content_restored'));
  assert.ok(!notices.includes('content_flagged'));
  const deleted: any = await admin.moderate(moderator, 'post', post.id, { action: 'delete', reason: 'intellectual_property', version: 6 });
  assert.equal(deleted.content.status, 'removed');
  await assert.rejects(admin.moderate(moderator, 'post', post.id, { action: 'restore', reason: 'other', note: 'Undo.', version: 7 }), /does not apply/);
  const history: any = await admin.moderationHistory(moderator, 'post', post.id);
  assert.deepEqual(history.items.map((item: any) => item.action), ['delete', 'restore', 'return_to_draft', 'hide', 'flag']);
  assert.equal(history.items[3].reasonLabel, 'Spam or repetitive content');
  assert.equal(history.items[3].note, 'Posted three times.');

  const offeringId = randomUUID();
  await sql.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id)
    VALUES($1,$2,$3,'fixture','product','Moderation fixture','A product used only in this isolated test.',$4)`, [offeringId, author.accountId, randomUUID(), placeId]);
  const offering: any = await admin.moderate(moderator, 'offering', offeringId, { action: 'hide', reason: 'fraud', version: 1 });
  assert.equal(offering.content.status, 'hidden');
  assert.equal((await admin.moderate(moderator, 'offering', offeringId, { action: 'restore', reason: 'other', note: 'Seller verified.', version: 2 }) as any).content.status, 'active');
  const queue: any = await admin.moderationQueue(moderator);
  assert.ok(!queue.items.some((item: any) => item.id === post.id), 'deleted content leaves the queue');
  await admin.moderate(moderator, 'offering', offeringId, { action: 'flag', reason: 'duplicate', version: 3 });
  assert.ok(queue.items.length >= 0 && (await admin.moderationQueue(moderator) as any).items.some((item: any) => item.id === offeringId && item.flagged));
  await assert.rejects(admin.moderationQueue(reader), /operator-assigned/);
  assert.equal(admin.moderationReasons().reasons.length, 9);
});

test('staff edit keywords and the article, regenerate, and lose editing once the creator approves', async () => {
  const { post } = await submittedPost();
  const published: any = await admin.publishReviewedPost(moderator, post.id, reviewBody());
  let version = published.post.version;
  await assert.rejects(admin.staffArticle(reader, post.id), /operator-assigned/);
  const view: any = await admin.staffArticle(moderator, post.id);
  assert.deepEqual(view.post.keywords, []);
  const keyworded: any = await admin.staffEditArticle(moderator, post.id, { version, keywords: ['knotless braids', 'Knotless Braids', ' Osu hair <b> '] });
  assert.deepEqual(keyworded.post.keywords, ['knotless braids', 'Osu hair b']);
  version = keyworded.post.version;
  await assert.rejects(admin.staffEditArticle(moderator, post.id, { version, article: 'Too short.' }), /300/);
  const edited: any = await admin.staffEditArticle(moderator, post.id, { version, article: article + '\n\nStaff clarified the final paragraph.' });
  assert.equal(edited.versions[0].source, 'staff');
  assert.equal(edited.versions[0].staff, 'Review test moderator');
  version = edited.post.version;
  const queued: any = await admin.staffRegenerateArticle(moderator, post.id, { version, keywords: ['knotless braids'] });
  assert.equal(queued.post.regeneration.state, 'pending');
  const job = await sql.query("SELECT payload FROM jobs WHERE kind='regenerate-article' AND payload->>'postId'=$1", [post.id]);
  assert.deepEqual((job.rows[0] as any).payload.keywords, ['knotless braids']);
  await assert.rejects(admin.staffRegenerateArticle(moderator, post.id, { version: queued.post.version }), /already being written/);
  // Members and the public never see keywords.
  const publicPost: any = (await content.getPost(post.id, reader.accountId)).post;
  assert.equal(JSON.stringify(publicPost).includes('knotless braids'), false);
  await sql.query("UPDATE posts SET article_regeneration='done' WHERE id=$1", [post.id]);
  const approved: any = await content.approveArticle(author, post.id, { version: queued.post.version });
  assert.ok(approved.post.articleApprovedAt);
  await assert.rejects(admin.staffEditArticle(moderator, post.id, { version: approved.post.version, keywords: ['other'] }), /can now only moderate/);
  const lockedView: any = await admin.staffArticle(moderator, post.id);
  assert.deepEqual([lockedView.post.lockedBy, lockedView.post.canEdit], ['creator', false]);
  await assert.rejects(admin.staffRegenerateArticle(moderator, post.id, { version: approved.post.version }), /can now only moderate/);
  const hidden: any = await admin.moderate(moderator, 'post', post.id, { action: 'hide', reason: 'misleading', version: approved.post.version });
  assert.equal(hidden.content.status, 'hidden');
});

test('account managers run curated accounts that post without narration, keep backdates and keep editing rights', async () => {
  const manager = actor('Free', 'Review test account manager');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [manager.accountId, manager.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [manager.identityId, 'https://review.example.test', manager.identityId, manager.accountId, manager.displayName]);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'account_manager')", [manager.identityId]);
  await assert.rejects(admin.createManagedAccount(moderator, { displayName: 'Not allowed' }), /account manager role/);
  // M-109: an account manager's new curated account waits for an admin's approval.
  const requests = new StaffRequestsService(database as any);
  const asked: any = await admin.createManagedAccount(manager, { displayName: 'Curated Osu Braids', plan: 'Pro' });
  assert.equal(asked.pending, true);
  await assert.rejects(requests.approve(manager, asked.request.id, {}), /Only an admin/);
  const created: any = await requests.approve(administrator, asked.request.id, {});
  const curated = { identityId: manager.identityId, accountId: created.accountId, plan: 'Pro', displayName: 'Curated Osu Braids' };
  assert.deepEqual((await sql.query('SELECT plan,managed,managed_by FROM accounts WHERE id=$1', [curated.accountId])).rows[0], { plan: 'Pro', managed: true, managed_by: manager.identityId });
  assert.ok((await admin.managedAccounts(manager) as any).items.some((item: any) => item.id === curated.accountId));
  const sample = randomUUID();
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,managed) VALUES($1,'organization','Sample studio','Free',true)", [sample]);
  const canSwitch = new Map((await admin.managedAccounts(manager) as any).items.map((item: any) => [item.id, item.canSwitchIn]));
  assert.deepEqual([canSwitch.get(curated.accountId), canSwitch.get(sample)], [true, false]);
  await sql.query('DELETE FROM accounts WHERE id=$1', [sample]);
  await assert.rejects(admin.managedAccounts(moderator), /account manager role/);
  // M-109: curated accounts start on Basic. An admin's own change applies at once; an account manager's waits.
  const defaulted: any = await admin.createManagedAccount(administrator, { displayName: 'Curated default plan' });
  assert.equal(defaulted.account.plan, 'Basic');
  const planAsk: any = await admin.setManagedAccountPlan(manager, defaulted.account.id, { plan: 'Max' });
  assert.deepEqual([planAsk.pending, planAsk.account.plan], [true, 'Basic']);
  await assert.rejects(admin.setManagedAccountPlan(manager, defaulted.account.id, { plan: 'Pro' }), /already waiting/);
  await requests.approve(administrator, planAsk.request.id, {});
  assert.equal((await sql.query('SELECT plan FROM accounts WHERE id=$1', [defaulted.account.id])).rows[0].plan, 'Max');
  assert.equal(((await admin.setManagedAccountPlan(administrator, defaulted.account.id, { plan: 'Ultra' })) as any).account.plan, 'Ultra');
  // The switch: with creation off, account managers cannot ask for new curated accounts.
  await assert.rejects(requests.setCuratedSettings(manager, { staffCanCreate: false }), /admin role/);
  await requests.setCuratedSettings(administrator, { staffCanCreate: false });
  await assert.rejects(admin.createManagedAccount(manager, { displayName: 'Switched off' }), /turned off/);
  await requests.setCuratedSettings(administrator, { staffCanCreate: true });
  await assert.rejects(admin.setManagedAccountPlan(moderator, defaulted.account.id, { plan: 'Free' }), /account manager role/);
  await assert.rejects(admin.setManagedAccountPlan(manager, manager.accountId, { plan: 'Ultra' }), /not found/);
  await assert.rejects(admin.setManagedAccountPlan(manager, defaulted.account.id, { plan: 'Gold' }), /Choose a plan/);

  const photos = [randomUUID(), randomUUID()];
  for (const id of photos) await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,content_type,byte_length,upload_expires_at)
    VALUES($1,$2,'image','ready',$3,$4,$5,$6,'image/webp',500,now()+interval '1 hour')`, [id, curated.accountId, `curated-${id}`, `original/${id}`, `upload/${id}`, `review/${id}`]);
  const collection = (await content.createCollection(curated, { name: 'Curated braids' })).collection;
  const backdate = new Date(Date.now() - 200 * 86400000).toISOString();
  const input = { clientRequestId: randomUUID(), collectionId: collection.id, placeId, mediaIds: photos, caption: 'Knotless braids, shoulder length.', rightsConfirmed: true,
    hashtags: ['#knotless', 'Osu', 'knotless'], mediaDescriptions: { [photos[0]]: 'Front view of shoulder-length knotless braids.' }, publishedAt: backdate };
  const { post } = await content.createPost(curated, input);
  assert.equal(post.status, 'processing');
  const stored: any = (await sql.query('SELECT narration_asset_id,hashtags,requested_published_at FROM posts WHERE id=$1', [post.id])).rows[0];
  assert.equal(stored.narration_asset_id, null);
  assert.deepEqual(stored.hashtags, ['knotless', 'Osu']);
  assert.equal(new Date(stored.requested_published_at).toISOString(), backdate);
  assert.equal((await sql.query('SELECT description FROM post_media WHERE post_id=$1 AND asset_id=$2', [post.id, photos[0]])).rows[0] && ((await sql.query('SELECT description FROM post_media WHERE post_id=$1 AND asset_id=$2', [post.id, photos[0]])).rows[0] as any).description, 'Front view of shoulder-length knotless braids.');
  // Ordinary members still need narration and cannot backdate.
  const ordinaryCollection = (await content.createCollection(author, { name: `Ordinary ${randomUUID()}` })).collection;
  await assert.rejects(content.createPost(author, { clientRequestId: randomUUID(), collectionId: ordinaryCollection.id, placeId, mediaIds: [await readyAsset('image')], rightsConfirmed: true }), /Narration/);
  await assert.rejects(content.createPost(author, { clientRequestId: randomUUID(), collectionId: ordinaryCollection.id, placeId, mediaIds: [await readyAsset('image')], narrationId: await readyAsset('audio'), rightsConfirmed: true, publishedAt: backdate }), /managed accounts/);
  await assert.rejects(content.createOffering(curated, {}), /cannot list products/);
  await assert.rejects(content.createEnquiry(curated, {}), /cannot send enquiries/);

  await sql.query("UPDATE posts SET status='needs_review' WHERE id=$1", [post.id]);
  const published: any = await admin.publishReviewedPost(moderator, post.id, reviewBody({ version: 1, transcript: 'No narration for this curated post.' }));
  const live: any = (await content.getPost(post.id, reader.accountId)).post;
  assert.equal(live.author.curated, true);
  assert.equal(new Date(live.publishedAt).toISOString(), backdate);
  assert.equal((await sql.query('SELECT narration_transcript FROM posts WHERE id=$1', [post.id])).rows[0] && ((await sql.query('SELECT narration_transcript FROM posts WHERE id=$1', [post.id])).rows[0] as any).narration_transcript, null);

  // Other staff edit keywords until a manager edits; then only the manager can.
  let version = published.post.version;
  version = ((await admin.staffEditArticle(moderator, post.id, { version, keywords: ['knotless braids'] })) as any).post.version;
  version = ((await admin.staffEditArticle(manager, post.id, { version, keywords: ['knotless braids', 'Osu'] })) as any).post.version;
  await assert.rejects(admin.staffEditArticle(moderator, post.id, { version, keywords: ['other'] }), /account manager approved or edited/);
  // What each one is told matches what they may do (G2).
  const forModerator: any = await admin.staffArticle(moderator, post.id), forManager: any = await admin.staffArticle(manager, post.id);
  assert.deepEqual([forModerator.post.lockedBy, forModerator.post.canEdit, forManager.post.lockedBy, forManager.post.canEdit], ['manager', false, 'manager', true]);
  version = ((await admin.staffEditArticle(manager, post.id, { version, keywords: ['knotless braids Osu'] })) as any).post.version;
  // Managers, switched into the account, can change the creator's words at any time.
  const edited: any = await content.editManagedPost(curated, post.id, { version, caption: 'Knotless braids, mid-back length.', hashtags: ['knotless'] });
  assert.equal(edited.post.caption, 'Knotless braids, mid-back length.');
  await assert.rejects(content.editManagedPost(author, post.id, { version: edited.post.version, caption: 'x' }), /Only Matlao-managed accounts/);
  // Moderation still applies to curated content.
  const hidden: any = await admin.moderate(moderator, 'post', post.id, { action: 'hide', reason: 'duplicate', version: edited.post.version });
  assert.equal(hidden.content.status, 'hidden');
});

test('staff write the article for a live post the AI writer could not ground, and the creator is told (M-023)', async () => {
  const { post } = await submittedPost();
  await sql.query("UPDATE posts SET status='published',published_at=now(),article_status='needs_staff',processing_message='A Matlao reviewer will write the article.' WHERE id=$1", [post.id]);
  const queue: any = await admin.reviewQueue(moderator);
  assert.ok(queue.articlesNeeded.some((item: any) => item.id === post.id));
  const version = (await sql.query('SELECT version FROM posts WHERE id=$1', [post.id])).rows[0].version;
  await admin.staffEditArticle(moderator, post.id, { version, article: reviewBody().article });
  const saved: any = (await sql.query('SELECT status,article_status,article_origin,processing_message FROM posts WHERE id=$1', [post.id])).rows[0];
  assert.equal(saved.status, 'published');
  assert.equal(saved.article_status, 'ready');
  assert.equal(saved.article_origin, 'human_reviewed');
  assert.equal(saved.processing_message, null);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM notifications WHERE post_id=$1 AND kind='article_ready'", [post.id])).rows[0].n, 1);
  assert.ok(!((await admin.reviewQueue(moderator)) as any).articlesNeeded.some((item: any) => item.id === post.id));
});

test('staff can write the article for a post past its monthly AI articles, and the creator is told (M-146)', async () => {
  const { post } = await submittedPost();
  await sql.query("UPDATE posts SET status='published',published_at=now(),article=NULL,article_origin=NULL,article_status=NULL,processing_message='Your plan’s AI-written articles for this month are used.' WHERE id=$1", [post.id]);
  const version = (await sql.query('SELECT version FROM posts WHERE id=$1', [post.id])).rows[0].version;
  // Adding the words of the voice note first does not lose that the author is still owed the news (M-221).
  await sql.query('UPDATE posts SET narration_transcript=NULL WHERE id=$1', [post.id]);
  const worded: any = await admin.staffEditArticle(moderator, post.id, { version, transcript: 'I did these braids at home on Sunday.' });
  await admin.staffEditArticle(moderator, post.id, { version: worded.post.version, article: reviewBody().article });
  const saved: any = (await sql.query('SELECT article_status,article_origin,processing_message FROM posts WHERE id=$1', [post.id])).rows[0];
  assert.deepEqual([saved.article_status, saved.article_origin, saved.processing_message], ['ready', 'human_reviewed', null]);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM notifications WHERE post_id=$1 AND title='Your article is ready'", [post.id])).rows[0].n, 1);
});

async function liveWithoutArticle(extra: Record<string, unknown> = {}) {
  const { post } = await submittedPost(extra);
  await sql.query("UPDATE posts SET status='published',published_at=now(),article=NULL,article_status='needs_staff',processing_message='The voice note does not say enough.' WHERE id=$1", [post.id]);
  return post.id as string;
}
const attempt = (id: string, outcome = 'review', tokens = 900, audio = 0) => sql.query(`INSERT INTO article_runs(post_id,outcome,transcribe_provider,transcribe_model,writer_provider,writer_model,audio_seconds,input_tokens,output_tokens,estimated_cost_usd)
  VALUES($1,$2,'openai','gpt-transcribe','anthropic','claude-opus-5-5',$4,100,$3,0.02)`, [id, outcome, tokens, audio]);

test('staff see why a post has no article, and the AI writer stops after three paid attempts (M-221)', async () => {
  const id = await liveWithoutArticle();
  const first: any = await admin.staffArticle(moderator, id);
  assert.deepEqual([first.post.canEdit, first.post.lockedBy, first.post.littleMaterial, first.post.transcriptMissing, first.post.attemptsSpent], [true, null, true, true, null]);
  assert.match(first.post.needsStaff, /does not say enough/);
  await attempt(id); await attempt(id, 'review', 0, 61);
  await attempt(id, 'review', 0, 0); // The provider did not answer: nothing was paid.
  const two: any = await admin.staffArticle(moderator, id);
  assert.equal(two.post.attemptsSpent, null);
  assert.equal(two.attempts.length, 3);
  assert.deepEqual([two.attempts[0].written, two.attempts[0].model, two.attempts[0].estimatedCostUsd], [false, 'claude-opus-5-5', 0.02]);
  await attempt(id);
  const spent: any = await admin.staffArticle(moderator, id);
  assert.match(spent.post.attemptsSpent, /three times/);
  await assert.rejects(admin.staffRegenerateArticle(moderator, id, { version: spent.post.version }), /three times/);
  const bulk: any = await admin.generateArticles(moderator, { postIds: [id] });
  assert.equal(bulk.queued, 0);
  const listed: any = await admin.articleList(moderator, {});
  assert.ok(listed.items.some((item: any) => item.id === id && !item.canGenerate && /three times/.test(item.blockedReason)));
  const settings: any = await admin.articleSettings(administrator);
  const row = settings.lastThirtyDays.find((item: any) => item.model === 'claude-opus-5-5');
  assert.deepEqual([row.runs, row.published, row.withoutArticleUsd], [4, 0, 0.08]);
  // The words of the voice note are new material, so the writer may try again.
  const added: any = await admin.staffEditArticle(moderator, id, { version: spent.post.version, transcript: 'I did these knotless braids at home on Sunday.' });
  assert.deepEqual([added.post.attemptsSpent, added.post.transcriptMissing, added.post.needsStaff], [null, false, null]);
  assert.equal(((await admin.generateArticles(moderator, { postIds: [id] })) as any).queued, 1);
});

test('an article by staff also lets the AI writer try again (M-221)', async () => {
  const id = await liveWithoutArticle();
  for (let i = 0; i < 3; i++) await attempt(id);
  const spent: any = await admin.staffArticle(moderator, id);
  assert.match(spent.post.attemptsSpent, /three times/);
  const saved: any = await admin.staffEditArticle(moderator, id, { version: spent.post.version, article });
  assert.equal(saved.post.attemptsSpent, null);
});

test('staff write down the words of a public voice note that has none, never of a private one (M-221)', async () => {
  const open = await liveWithoutArticle();
  const view: any = await admin.staffArticle(moderator, open);
  await assert.rejects(admin.staffEditArticle(moderator, open, { version: view.post.version, transcript: '   ' }));
  const added: any = await admin.staffEditArticle(moderator, open, { version: view.post.version, transcript: 'I did these knotless braids at home on Sunday.' });
  assert.equal(((await content.getPost(open, reader.accountId)).post as any).narration.transcript, 'I did these knotless braids at home on Sunday.');
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM notifications WHERE post_id=$1 AND title='Your voice note has its words'", [open])).rows[0].n, 1);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM audit_events WHERE resource_id=$1 AND action='staff.transcript_added'", [open])).rows[0].n, 1);
  await assert.rejects(admin.staffEditArticle(moderator, open, { version: added.post.version, transcript: 'Other words.' }), /has none/);

  const closed = await liveWithoutArticle({ narrationVisibility: 'private' });
  const hidden: any = await admin.staffArticle(moderator, closed);
  assert.equal(hidden.post.transcriptMissing, false);
  await assert.rejects(admin.staffEditArticle(moderator, closed, { version: hidden.post.version, transcript: 'Secret words.' }), /public voice note/);
});

test('comments, profiles and reported private messages share the moderation tools', async () => {
  const { post } = await submittedPost();
  await admin.publishReviewedPost(moderator, post.id, reviewBody());
  const commentId = randomUUID();
  await sql.query("INSERT INTO post_comments(id,post_id,account_id,client_request_id,depth,body) VALUES($1,$2,$3,$4,1,'A rude comment')", [commentId, post.id, reader.accountId, randomUUID()]);
  // Comments: hide removes the text for everyone, restore brings it back, no draft step.
  await assert.rejects(admin.moderate(moderator, 'comment', commentId, { action: 'return_to_draft', reason: 'spam', version: 1 }), /does not apply/);
  const hidden: any = await admin.moderate(moderator, 'comment', commentId, { action: 'hide', reason: 'inappropriate', version: 1 });
  assert.equal(hidden.content.status, 'hidden');
  const comments: any = await engagement.comments(post.id, {}, undefined);
  assert.equal(comments.items.find((item: any) => item.id === commentId).message, null);
  assert.ok((await admin.moderationQueue(moderator) as any).items.some((item: any) => item.kind === 'comment' && item.id === commentId && item.postId === post.id));
  await admin.moderate(moderator, 'comment', commentId, { action: 'restore', reason: 'other', note: 'Context checked.', version: 2 });
  assert.equal(((await engagement.comments(post.id, {}, undefined)) as any).items.find((item: any) => item.id === commentId).message, 'A rude comment');
  assert.equal((await admin.moderationHistory(moderator, 'comment', commentId) as any).items.length, 2);

  // Profiles: hiding removes the photo and bio for others; deleting clears them.
  await sql.query("UPDATE accounts SET bio='Bio under review' WHERE id=$1", [author.accountId]);
  await admin.moderate(moderator, 'profile', author.accountId, { action: 'hide', reason: 'inappropriate', version: 1 });
  const publicView: any = await content.publicProfile(author.accountId, reader.accountId);
  assert.deepEqual(publicView.bio, []);
  const ownView: any = await content.publicProfile(author.accountId, author.accountId);
  assert.equal(ownView.editable.hiddenByMatlao, true);
  await admin.moderate(moderator, 'profile', author.accountId, { action: 'delete', reason: 'inappropriate', version: 2 });
  const cleared: any = (await sql.query('SELECT bio,portrait_asset_id,profile_status FROM accounts WHERE id=$1', [author.accountId])).rows[0];
  assert.equal(cleared.bio, '');
  assert.equal(cleared.portrait_asset_id, null);
  assert.equal(cleared.profile_status, 'visible');

  // Private messages: staff cannot touch one until a participant reports it.
  const offeringId = randomUUID(), enquiryId = randomUUID(), messageId = randomUUID();
  await sql.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id)
    VALUES($1,$2,$3,'fixture','product','Message fixture','A product used only in this isolated test.',$4)`, [offeringId, author.accountId, randomUUID(), placeId]);
  await sql.query("INSERT INTO enquiries(id,sender_account_id,recipient_account_id,client_request_id,request_fingerprint,offering_id,offering_snapshot) VALUES($1,$2,$3,$4,'f',$5,'{}'::jsonb)",
    [enquiryId, reader.accountId, author.accountId, randomUUID(), offeringId]);
  await sql.query("INSERT INTO enquiry_messages(id,enquiry_id,account_id,client_request_id,body) VALUES($1,$2,$3,$4,'An abusive private message')", [messageId, enquiryId, reader.accountId, randomUUID()]);
  await assert.rejects(admin.moderate(moderator, 'message', messageId, { action: 'hide', reason: 'inappropriate', version: 1 }), /not found/);
  assert.ok(!(await admin.moderationQueue(moderator) as any).items.some((item: any) => item.id === messageId));
  await assert.rejects(content.reportEnquiryMessage(reader, enquiryId, messageId, { reason: 'inappropriate' }), /someone else sent/);
  await assert.rejects(content.reportEnquiryMessage(outsiderAccount(), enquiryId, messageId, { reason: 'inappropriate' }), /not found/);
  await content.reportEnquiryMessage(author, enquiryId, messageId, { reason: 'inappropriate', details: 'Abusive.' });
  const listed: any = (await admin.moderationQueue(moderator) as any).items.find((item: any) => item.id === messageId);
  assert.deepEqual(listed.reports, ['inappropriate']);
  await admin.moderate(moderator, 'message', messageId, { action: 'hide', reason: 'inappropriate', version: 1 });
  const thread: any = await content.getEnquiry(author, enquiryId);
  const shown = thread.enquiry.messages.find((item: any) => item.id === messageId);
  assert.equal(shown.message, null);
  assert.equal(shown.moderated, true);
  assert.equal((await sql.query("SELECT status FROM message_reports WHERE message_id=$1", [messageId])).rows[0].status, 'resolved');
  await content.reportEnquiryMessage(author, enquiryId, messageId, { reason: 'spam' });
  assert.equal((await admin.dismissMessageReports(moderator, messageId, {}) as any).dismissed, 1);
  await assert.rejects(admin.dismissMessageReports(moderator, messageId, {}), /No open report/);
  await assert.rejects(admin.moderate(reader, 'comment', commentId, { action: 'flag', reason: 'spam', version: 3 }), /operator-assigned/);
});

function outsiderAccount() { return actor('Free', 'Unrelated person'); }

test('members report a comment or a profile, staff see the reasons, and each reporter hears back', async () => {
  const { post } = await submittedPost();
  await admin.publishReviewedPost(moderator, post.id, reviewBody());
  const commentId = randomUUID();
  await sql.query("INSERT INTO post_comments(id,post_id,account_id,client_request_id,depth,body) VALUES($1,$2,$3,$4,1,'A comment someone reports')", [commentId, post.id, author.accountId, randomUUID()]);
  // Only someone else's visible comment or profile, with a listed reason.
  await assert.rejects(engagement.reportMember(author, 'comment', commentId, { reason: 'spam' }), /your own comment/);
  await assert.rejects(engagement.reportMember(reader, 'profile', reader.accountId, { reason: 'spam' }), /your own profile/);
  await assert.rejects(engagement.reportMember(reader, 'comment', commentId, { reason: 'made_up' }), /supported report reason/);
  await assert.rejects(engagement.reportMember(reader, 'comment', randomUUID(), { reason: 'spam' }), /not found/);
  const first: any = await engagement.reportMember(reader, 'comment', commentId, { reason: 'harassment', details: 'Aimed at me.' });
  assert.equal(first.report.status, 'pending');
  // Reporting again updates the same report rather than adding another.
  const again: any = await engagement.reportMember(reader, 'comment', commentId, { reason: 'hate' });
  assert.equal(again.report.id, first.report.id);
  await engagement.reportMember(reader, 'profile', author.accountId, { reason: 'impersonation' });
  const queue: any = await admin.moderationQueue(moderator);
  const comment = queue.items.find((item: any) => item.kind === 'comment' && item.id === commentId);
  assert.deepEqual(comment.reports, ['hate']);
  assert.equal(comment.postId, post.id);
  assert.deepEqual(queue.items.find((item: any) => item.kind === 'profile' && item.id === author.accountId).reports, ['impersonation']);
  // Members cannot read the queue or close reports.
  await assert.rejects(admin.dismissMemberReports(reader, 'comment', commentId, {}), /required|staff|Forbidden/i);
  // Acting on the comment closes its reports and tells the reporter.
  await admin.moderate(moderator, 'comment', commentId, { action: 'hide', reason: 'inappropriate', version: 1 });
  assert.equal((await sql.query("SELECT status FROM member_reports WHERE target_id=$1", [commentId])).rows[0].status, 'resolved');
  await assert.rejects(admin.dismissMemberReports(moderator, 'comment', commentId, {}), /No open report/);
  // Closing a profile report without action also tells the reporter.
  assert.equal((await admin.dismissMemberReports(moderator, 'profile', author.accountId, { note: 'Checked, it is them.' }) as any).dismissed, 1);
  assert.equal((await admin.moderationQueue(moderator) as any).items.some((item: any) => item.kind === 'profile' && item.id === author.accountId && item.reports), false);
  const notices = await sql.query("SELECT count(*)::int AS n FROM notifications WHERE account_id=$1 AND kind='report_reviewed' AND event_key LIKE 'member-report:%'", [reader.accountId]);
  assert.equal(notices.rows[0].n, 2);
  await assert.rejects(admin.dismissMemberReports(moderator, 'post', post.id, {}), /Not found/);
  // A hidden comment can no longer be reported.
  await assert.rejects(engagement.reportMember(moderator, 'comment', commentId, { reason: 'spam' }), /not found/);
});

test('authors delete their own comments, members list their blocks and read their report receipts', async () => {
  const { post } = await submittedPost();
  await admin.publishReviewedPost(moderator, post.id, reviewBody());
  const own: any = await engagement.createComment(reader, post.id, { message: 'I will take this back.', clientRequestId: randomUUID() });
  const ownId = own.comment?.id ?? own.id;
  const other: any = await engagement.createComment(author, post.id, { message: 'Someone else wrote this.', clientRequestId: randomUUID() });
  const otherId = other.comment?.id ?? other.id;
  await engagement.reportMember(author, 'comment', ownId, { reason: 'spam' });
  // Only the author can delete; others get not found.
  await assert.rejects(engagement.deleteComment(reader, otherId), /not found/);
  const deleted: any = await engagement.deleteComment(reader, ownId);
  assert.equal(deleted.comment.status, 'deleted');
  // Deleting again is harmless; the comment keeps its place but loses its text.
  await engagement.deleteComment(reader, ownId);
  const listed: any = await engagement.comments(post.id, {}, author.accountId);
  const row = listed.items.find((item: any) => item.id === ownId);
  assert.equal(row.status, 'deleted');
  assert.equal(row.message, null);
  // Its open report closes, it leaves the staff queue and the reporter's receipt says so.
  assert.equal((await sql.query('SELECT status,resolved_by FROM member_reports WHERE target_id=$1', [ownId])).rows[0].resolved_by, 'author_deleted');
  assert.equal((await admin.moderationQueue(moderator) as any).items.some((item: any) => item.id === ownId), false);
  const receipts: any = await engagement.myReports(author);
  assert.equal(receipts.items.find((item: any) => item.targetId === ownId).state, 'closed');
  assert.equal((await engagement.myReports(reader) as any).items.some((item: any) => item.targetId === ownId), false);
  // Post reports appear too, with only the reporter's own words.
  await engagement.report(reader, post.id, { reason: 'misleading_content', details: 'Wrong place.', clientRequestId: randomUUID() });
  const mine: any = await engagement.myReports(reader);
  assert.deepEqual([mine.items[0].kind, mine.items[0].state, mine.items[0].details], ['post', 'received', 'Wrong place.']);
  assert.ok(mine.items.some((item: any) => item.kind === 'profile' && item.state === 'reviewed'));
  // Blocks are listed newest first and unblocking removes them.
  assert.deepEqual((await engagement.blocks(reader) as any).items, []);
  await engagement.block(reader, author.accountId);
  assert.deepEqual((await engagement.blocks(reader) as any).items.map((item: any) => item.displayName), [author.displayName]);
  await engagement.block(reader, author.accountId, true);
  assert.deepEqual((await engagement.blocks(reader) as any).items, []);
});

test('reviews need a real enquiry, survive the seller archiving the offering, and only staff can remove them (M-025)', async () => {
  const reviews = new ContentReviewService(database as any);
  const seller = actor('Pro', 'Review seller'), buyer = actor('Free', 'Review buyer'), stranger = actor('Free', 'Review stranger');
  for (const person of [seller, buyer, stranger]) await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,$3)", [person.accountId, person.displayName, person.plan]);
  const offeringId = randomUUID(), enquiryId = randomUUID();
  await sql.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id)
    VALUES($1,$2,$3,'fixture','product','Braiding hair pack','A product used only in this isolated test.',$4)`, [offeringId, seller.accountId, randomUUID(), placeId]);
  await sql.query("INSERT INTO enquiries(id,sender_account_id,recipient_account_id,client_request_id,request_fingerprint,offering_id,offering_snapshot) VALUES($1,$2,$3,$4,'f',$5,'{}'::jsonb)",
    [enquiryId, buyer.accountId, seller.accountId, randomUUID(), offeringId]);

  await assert.rejects(reviews.writeReview(stranger, offeringId, { rating: 1, body: 'Never dealt with them.' }), /enquired/);
  await assert.rejects(reviews.writeReview(seller, offeringId, { rating: 5, body: 'Great.' }), /own product/);
  await assert.rejects(reviews.writeReview(buyer, offeringId, { rating: 6, body: 'Too many stars.' }), /1 to 5/);
  const written: any = await reviews.writeReview(buyer, offeringId, { rating: 2, body: 'Slow to reply and the colour was wrong.' });
  assert.equal(written.review.basisLabel, 'Enquired with the seller');
  const listed: any = await reviews.offeringReviews(offeringId, stranger.accountId);
  assert.deepEqual(listed.summary, { count: 1, average: 2 });
  assert.equal(listed.mayReview, false);
  assert.equal((await reviews.offeringReviews(offeringId, buyer.accountId) as any).mayReview, true);

  // The seller replies once publicly, cannot remove the review, and archiving keeps it.
  await assert.rejects(reviews.reply(buyer, written.review.id, { body: 'Not mine to answer.' }), /Only the seller/);
  const replied: any = await reviews.reply(seller, written.review.id, { body: 'Sorry, we have changed suppliers.' });
  assert.equal(replied.review.sellerReply.body, 'Sorry, we have changed suppliers.');
  await reviews.setArchived(seller, offeringId, true);
  await assert.rejects(reviews.setArchived(buyer, offeringId, false), /not found/);
  const kept: any = await reviews.sellerReviews(seller.accountId, stranger.accountId);
  assert.equal(kept.items.length, 1);
  assert.equal(kept.items[0].offeringListed, false);
  assert.deepEqual(kept.summary, { count: 1, average: 2 });
  // Even if Matlao removes the listing, the seller's reviews remain.
  const version = (await sql.query('SELECT version FROM content_offerings WHERE id=$1', [offeringId])).rows[0].version;
  await sql.query("UPDATE content_offerings SET status='active' WHERE id=$1", [offeringId]);
  await admin.moderate(moderator, 'offering', offeringId, { action: 'delete', reason: 'fraud', version });
  assert.equal((await reviews.sellerReviews(seller.accountId) as any).items.length, 1);

  // Only staff remove a review, with a reason, and it leaves the rating.
  await admin.moderate(moderator, 'review', written.review.id, { action: 'hide', reason: 'inappropriate', version: 2 });
  assert.deepEqual((await reviews.sellerReviews(seller.accountId) as any).summary, { count: 0, average: null });
  assert.ok((await admin.moderationQueue(moderator) as any).items.some((item: any) => item.kind === 'review' && item.id === written.review.id));
  await assert.rejects(reviews.writeReview(buyer, offeringId, { rating: 5, body: 'Changing my story.' }), /not found|moderated/);
});

test('staff list live posts by article state and queue AI articles in bulk or one at a time (M-027)', async () => {
  const live = async (articleText: string | null, source?: string, locked = false) => {
    const { post } = await submittedPost();
    await sql.query("UPDATE posts SET status='published',article=$2,article_status=$3,creator_locked_at=$4 WHERE id=$1",
      [post.id, articleText, articleText ? 'ready' : 'needs_staff', locked ? new Date() : null]);
    if (articleText && source) await sql.query('INSERT INTO article_versions(post_id,article,keywords,source) VALUES($1,$2,$3,$4)', [post.id, articleText, [], source]);
    return post.id;
  };
  const missing = await live(null), byStaff = await live(article, 'staff'), byAi = await live(article, 'ai'), locked = await live(article, 'creator', true);
  await assert.rejects(admin.articleList(author, {}), /operator-assigned/);
  const needs: any = await admin.articleList(moderator, {});
  assert.equal(needs.show, 'needs_article');
  assert.ok(needs.items.some((item: any) => item.id === missing && item.writtenBy === 'none' && item.canGenerate));
  assert.ok(!needs.items.some((item: any) => item.id === byAi));
  const other: any = await admin.articleList(moderator, { show: 'not_ai' });
  assert.ok(other.items.some((item: any) => item.id === byStaff && item.writtenBy === 'staff'));
  assert.ok(other.items.some((item: any) => item.id === locked && !item.canGenerate && /creator/.test(item.blockedReason)));
  assert.ok(!other.items.some((item: any) => item.id === byAi || item.id === missing));
  assert.ok((await admin.articleList(moderator, { show: 'ai' }) as any).items.some((item: any) => item.id === byAi));

  await assert.rejects(admin.generateArticles(author, { postIds: [missing] }), /operator-assigned/);
  await assert.rejects(admin.generateArticles(moderator, { postIds: [] }), /between 1 and 100/);
  const result: any = await admin.generateArticles(moderator, { postIds: [missing, byStaff, locked] });
  assert.equal(result.queued, 2);
  assert.deepEqual(result.results.map((item: any) => [item.id, item.queued, item.kind ?? null]), [[missing, true, 'write'], [byStaff, true, 'rewrite'], [locked, false, null]]);
  const written: any = (await sql.query('SELECT article_status FROM posts WHERE id=$1', [missing])).rows[0];
  assert.equal(written.article_status, 'writing');
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM jobs WHERE kind='write-article' AND payload->>'postId'=$1", [missing])).rows[0].n, 1);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM jobs WHERE kind='regenerate-article' AND payload->>'postId'=$1", [byStaff])).rows[0].n, 1);
  // Asking again while the writer works queues nothing more.
  const again: any = await admin.generateArticles(moderator, { postIds: [missing, byStaff] });
  assert.equal(again.queued, 0);
  assert.ok((await admin.articleList(moderator, { show: 'writing' }) as any).items.some((item: any) => item.id === missing));
});

test('account managers import curated accounts and posts through the Studio validation, with natural dates (M-022)', async () => {
  const seed = new SeedService(database as any, content);
  const manager = actor('Free', 'Seed test manager');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [manager.accountId, manager.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [manager.identityId, 'https://review.example.test', manager.identityId, manager.accountId, manager.displayName]);
  await assert.rejects(seed.importAccounts(manager, { accounts: [{ importKey: 'a', displayName: 'A' }] }), /account manager/);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'account_manager')", [manager.identityId]);
  await assert.rejects(seed.importAccounts(manager, { accounts: [{ importKey: 'a', displayName: 'A' }] }), /Only an admin imports/);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin')", [manager.identityId]);
  await assert.rejects(seed.importAccounts(manager, { accounts: [] }), /between 1 and 100/);
  const first: any = await seed.importAccounts(manager, { accounts: [{ importKey: 'seed-1', displayName: 'Accra Braids Studio' }, { importKey: '', displayName: 'No key' }, { importKey: 'seed-2', displayName: 'Kumasi Curls', plan: 'Pro' }] });
  assert.equal(first.created, 2);
  assert.match(first.results[1].error, /import key/);
  const again: any = await seed.importAccounts(manager, { accounts: [{ importKey: 'seed-1', displayName: 'Accra Braids Studio' }] });
  assert.deepEqual([again.created, again.results[0].id, again.results[0].created], [0, first.results[0].id, false]);
  const curated = first.results[0].id;
  const stored: any = (await sql.query('SELECT plan,managed,managed_by FROM accounts WHERE id=$1', [curated])).rows[0];
  assert.deepEqual([stored.plan, stored.managed, stored.managed_by], ['Basic', true, manager.identityId]);

  const image = async () => {
    const id = randomUUID();
    await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,content_type,byte_length,upload_expires_at)
      VALUES($1,$2,'image','ready',$3,$4,$5,$6,'image/webp',500,now()+interval '1 hour')`, [id, curated, `seed-${id}`, `original/${id}`, `upload/${id}`, `review/${id}`]);
    return id;
  };
  // The import checks dates against the real clock, so the test's clock must be the real one:
  // a fixed past date let 1% of random backdates fall outside the real 10-month window.
  const now = new Date();
  const posts = [
    { clientRequestId: 'seed-post-1', collection: 'Knotless braids', placeId, mediaIds: [await image()], caption: 'Waist-length knotless braids.', hashtags: ['knotless'], rightsConfirmed: true },
    { clientRequestId: 'seed-post-2', collection: 'Knotless braids', placeId, mediaIds: [await image()], publishedAt: '2026-11-30T09:00:00Z', rightsConfirmed: true },
    { clientRequestId: 'seed-post-3', collection: 'Knotless braids', placeId, mediaIds: [await image()] },
    { clientRequestId: 'seed-post-4', collection: 'Knotless braids', placeId, mediaIds: [randomUUID()], rightsConfirmed: true },
  ];
  const imported: any = await seed.importPosts(manager, curated, { posts }, () => now);
  assert.equal(imported.created, 2);
  assert.match(imported.results[2].error, /permission/);
  assert.ok(imported.results[3].error);
  const natural = new Date(imported.results[0].publishedAt).getTime();
  assert.ok(natural <= now.getTime() - 14 * 86400000 && natural >= oldestBackdate(new Date()).getTime(), 'a natural date between 10 months and 2 weeks ago');
  assert.equal(imported.results[1].publishedAt, '2026-11-30T09:00:00Z');
  const saved: any = (await sql.query('SELECT account_id,narration_asset_id,hashtags FROM posts WHERE id=$1', [imported.results[0].postId])).rows[0];
  assert.deepEqual([saved.account_id, saved.narration_asset_id, saved.hashtags], [curated, null, ['knotless']]);
  // Retrying the same batch creates nothing new.
  const retried: any = await seed.importPosts(manager, curated, { posts: posts.slice(0, 1) }, () => now);
  assert.deepEqual([retried.created, retried.results[0].postId, retried.results[0].existing], [0, imported.results[0].postId, true]);
  assert.equal((await sql.query('SELECT count(*)::int AS n FROM posts WHERE account_id=$1', [curated])).rows[0].n, 2);
  await assert.rejects(seed.importPosts(manager, author.accountId, { posts: posts.slice(0, 1) }), /Curated account not found/);
});

test('staff have the AI make photos for curated accounts and record where other photos came from (M-030)', async () => {
  const seed = new SeedService(database as any, content);
  const manager = actor('Free', 'Image test manager');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [manager.accountId, manager.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [manager.identityId, 'https://review.example.test', manager.identityId, manager.accountId, manager.displayName]);
  const curated: any = (await (async () => { await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'account_manager'),($1,'admin')", [manager.identityId]); return seed.importAccounts(manager, { accounts: [{ importKey: 'image-1', displayName: 'Tamale Twists' }] }); })()).results[0].id;
  const prompt = 'A young man in Tamale with neat two-strand twists, natural window light, casual shirt, everyday street behind him.';
  await assert.rejects(seed.generateImage(author, curated, { prompt }), /account manager/);
  await assert.rejects(seed.generateImage(manager, curated, { prompt: 'too short' }), /20 to 4,000/);
  await assert.rejects(seed.generateImage(manager, curated, { prompt, size: '9x9' }), /square, portrait or landscape/);
  await assert.rejects(seed.generateImage(manager, author.accountId, { prompt }), /Curated account not found/);
  const made: any = await seed.generateImage(manager, curated, { prompt, size: '1024x1024' });
  const asset: any = (await sql.query('SELECT account_id,status,source,generation_prompt,generation_options FROM media_assets WHERE id=$1', [made.asset.id])).rows[0];
  assert.deepEqual([asset.account_id, asset.status, asset.source, asset.generation_prompt, asset.generation_options.size], [curated, 'pending', 'ai_generated', prompt, '1024x1024']);
  assert.equal((await sql.query("SELECT count(*)::int AS n FROM jobs WHERE kind='generate-image' AND payload->>'assetId'=$1", [made.asset.id])).rows[0].n, 1);
  const listed: any = await seed.generatedImages(manager, curated);
  assert.deepEqual(listed.items.map((item: any) => [item.id, item.status]), [[made.asset.id, 'pending']]);
  await assert.rejects(seed.recordSource(manager, curated, made.asset.id, { source: 'owned' }), /made with AI in Matlao/);

  const upload = randomUUID();
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,upload_expires_at)
    VALUES($1,$2,'image','ready','photo.jpg',$3,$4,'image/jpeg',500,now()+interval '1 hour')`, [upload, curated, `original/${upload}`, `upload/${upload}`]);
  await assert.rejects(seed.recordSource(manager, curated, upload, { source: 'licensed', credit: 'A photographer' }), /licence/);
  await assert.rejects(seed.recordSource(manager, curated, upload, { source: 'creator' }), /credit/);
  await assert.rejects(seed.recordSource(manager, curated, upload, { source: 'stolen' }), /Choose where/);
  assert.deepEqual((await seed.recordSource(manager, curated, upload, { source: 'licensed', credit: 'A photographer', licence: 'Standard stock licence, ref 123' }) as any).asset.source, 'licensed');
  assert.deepEqual((await seed.recordSource(manager, curated, upload, { source: 'ai_external' }) as any).asset, { id: upload, source: 'ai_external', credit: null, licence: null });
});

test('admins turn AI features off, set a monthly budget and apply checked prices (M-032)', async () => {
  await assert.rejects(admin.aiSettings(moderator), /admin role is required/);
  const first: any = await admin.aiSettings(administrator);
  assert.equal(first.version, 0);
  assert.deepEqual(first.features.map((item: any) => [item.feature, item.on]), [['articles', true], ['rewrites', true], ['images', true]]);
  assert.equal(first.spend.budgetUsd, null);
  await assert.rejects(admin.updateAiSettings(moderator, { version: 0, controls: {} }), /admin role is required/);
  await assert.rejects(admin.updateAiSettings(administrator, { version: 0, controls: { features: { images: 'off' } } }), /on or off/);
  const off: any = await admin.updateAiSettings(administrator, { version: 0, controls: { features: { rewrites: false, images: false } } });
  assert.equal(off.version, 1);
  await assert.rejects(admin.updateAiSettings(administrator, { version: 0, controls: {} }), /another tab/);

  // Rewrites off: staff cannot queue AI articles.
  const { post } = await submittedPost();
  await sql.query("UPDATE posts SET status='published',article=NULL,article_status='needs_staff' WHERE id=$1", [post.id]);
  await assert.rejects(admin.generateArticles(moderator, { postIds: [post.id] }), /turned off in admin AI settings/);
  // Images off: account managers cannot ask for AI photos.
  const seed = new SeedService(database as any, content);
  const manager = actor('Free', 'AI controls manager');
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal',$2,'Free')", [manager.accountId, manager.displayName]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [manager.identityId, 'https://review.example.test', manager.identityId, manager.accountId, manager.displayName]);
  await sql.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'account_manager'),($1,'admin')", [manager.identityId]);
  const curated: any = (await seed.importAccounts(manager, { accounts: [{ importKey: 'ai-controls-1', displayName: 'Kumasi Braids' }] })).results[0].id;
  const prompt = 'A woman in Kumasi with neat knotless braids, soft daylight, an ordinary street behind her.';
  await assert.rejects(seed.generateImage(manager, curated, { prompt }), /turned off in admin AI settings/);

  // A budget already spent stops new work even with every feature on.
  await sql.query("INSERT INTO article_runs(post_id,outcome,transcribe_provider,transcribe_model,writer_provider,writer_model,audio_seconds,input_tokens,output_tokens,estimated_cost_usd) VALUES($1,'published','openai','gpt-transcribe','openai','gpt-6.2-sol',60,1000,2000,3)", [post.id]);
  const budget: any = await admin.updateAiSettings(administrator, { version: 1, controls: { monthlyBudgetUsd: 2 } });
  assert.deepEqual([budget.spend.totalUsd >= 3, budget.spend.budgetReached, budget.spend.remainingUsd], [true, true, 0]);
  await assert.rejects(seed.generateImage(manager, curated, { prompt }), /budget has been reached/);
  const raised: any = await admin.updateAiSettings(administrator, { version: 2, controls: { monthlyBudgetUsd: 1000 } });
  assert.equal(raised.spend.budgetReached, false);
  assert.ok((await seed.generateImage(manager, curated, { prompt }) as any).asset.id);

  // Prices from the server's own check are applied; nothing is taken from the browser.
  await assert.rejects(admin.applyAiPrices(administrator, {}), /Check prices first/);
  const check = { checkedAt: new Date().toISOString(), sources: [], items: [
    { key: 'writer:gpt-6.2-sol', kind: 'writer', provider: 'openai', model: 'gpt-6.2-sol', label: 'GPT-6.2 Sol', current: { inputPerMillion: 2, outputPerMillion: 10 }, published: { inputPerMillion: 2.5, outputPerMillion: 11 }, changed: true },
    { key: 'image:gpt-image-2.5-flare', kind: 'image', provider: 'openai', model: 'gpt-image-2.5-flare', label: 'gpt-image-2.5-flare', current: { textInputPerMillion: 5, imageOutputPerMillion: 30 }, published: { textInputPerMillion: 5, imageOutputPerMillion: 33 }, changed: true },
  ] };
  await sql.query("INSERT INTO platform_settings(key,value) VALUES('ai_price_check',$1::jsonb)", [JSON.stringify(check)]);
  const shown: any = await admin.aiSettings(administrator);
  assert.deepEqual(shown.priceCheck.items.map((item: any) => item.changed), [true, true]);
  await assert.rejects(admin.applyAiPrices(moderator, {}), /admin role is required/);
  const applied: any = await admin.applyAiPrices(administrator, { keys: ['writer:gpt-6.2-sol', 'image:gpt-image-2.5-flare'] });
  assert.deepEqual(applied.applied, ['writer:gpt-6.2-sol', 'image:gpt-image-2.5-flare']);
  assert.equal(applied.controls.imagePrices['gpt-image-2.5-flare'].imageOutputPerMillion, 33);
  assert.deepEqual(applied.priceCheck.items.map((item: any) => item.changed), [false, false]);
  assert.equal((await admin.articleSettings(administrator) as any).settings.prices['gpt-6.2-sol'].inputPerMillion, 2.5);
  const actions = (await sql.query("SELECT action FROM audit_events WHERE action LIKE 'ai_settings.%' ORDER BY created_at")).rows.map((row: any) => row.action);
  assert.deepEqual(actions, ['ai_settings.update', 'ai_settings.update', 'ai_settings.update', 'ai_settings.prices_applied']);
});
