import 'reflect-metadata';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { HttpException } from '@nestjs/common';
import { ContentService } from '../dist/content/content.service.js';
import { ContentEngagementService } from '../dist/content/content.engagement.js';
import { SafeErrorFilter } from '../dist/errors.js';
import {
  DAY_LIMITED_MESSAGE, DEFAULT_WRITE_LIMITS, RATE_LIMITED_MESSAGE, RateLimitedException, WriteLimitsService, enforceWriteLimit, nextUtcDay,
  parseWriteLimits, pruneWriteLimits, reserveAiArticle, unlimitedWrites, windowStart,
} from '../dist/content/write-limits.js';
import { DailyAiCapReached, failJob, writeLiveArticle } from '../dist/worker.js';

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
const limits = new WriteLimitsService(database as any);
const placeId = randomUUID();
const DAY = 86_400_000;

async function person(name: string, ageHours = 72, role?: string) {
  const who = { identityId: randomUUID(), accountId: randomUUID(), plan: 'Pro', displayName: name };
  await sql.query("INSERT INTO accounts(id,kind,display_name,plan,created_at) VALUES($1,'personal',$2,'Pro',now()-make_interval(hours=>$3))", [who.accountId, name, ageHours]);
  await sql.query('INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1,$2,$3,$4,$5)', [who.identityId, 'https://limits.example.test', who.identityId, who.accountId, name]);
  if (role) await sql.query('INSERT INTO staff_roles(identity_id,role) VALUES($1,$2)', [who.identityId, role]);
  return who;
}
async function publishedPost(owner: { accountId: string }, articleStatus: string | null = null) {
  const collection = randomUUID(), asset = randomUUID(), id = randomUUID();
  await sql.query('INSERT INTO collections(id,account_id,name) VALUES($1,$2,$3)', [collection, owner.accountId, 'Collection ' + id.slice(0, 6)]);
  await sql.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,rendered_content_type,byte_length,duration_seconds,upload_expires_at)
    VALUES($1,$2,'audio','ready','fixture.mp3',$3,$4,'audio/mpeg','audio/mpeg',500,61,now()+interval '1 hour')`, [asset, owner.accountId, 'originals/' + asset, 'incoming/' + asset]);
  await sql.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,caption,private_context,narration_asset_id,status,published_at,article_status)
    VALUES($1,$2,$3,'f',$4,$5,'Knotless braids at Osu','',$6,'published',now(),$7)`, [id, owner.accountId, randomUUID(), collection, placeId, asset, articleStatus]);
  return id;
}
async function setLimits(value: unknown) {
  await sql.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(value)]);
}
const tight = () => {
  const settings = unlimitedWrites();
  settings.newAccountHours = 24;
  settings.standard.comment = { minute: 3, hour: null, day: 5 };
  settings.newAccount.comment = { minute: 1, hour: null, day: 2 };
  return settings;
};

before(async () => {
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) await pg.exec(await readFile(new URL(file, migrations), 'utf8'));
  await sql.query("INSERT INTO places(id,name,country_code,kind,is_fine,status,source) VALUES($1,'Limits test neighbourhood','GH','neighbourhood',true,'approved','test-fixture')", [placeId]);
});
after(async () => { await pg.close(); });

test('migration 0043 stores the agent defaults in commercial_settings and the parser keeps them', async () => {
  const stored = (await sql.query("SELECT value FROM commercial_settings WHERE key='limits'")).rows[0] as any;
  assert.deepEqual(parseWriteLimits(stored.value), DEFAULT_WRITE_LIMITS);
  assert.equal(DEFAULT_WRITE_LIMITS.standard.comment.minute, 10);
  assert.equal(DEFAULT_WRITE_LIMITS.aiArticlesPerDay, 5);
  assert.throws(() => parseWriteLimits({ standard: { comment: { minute: 0 } } }), /whole number from 1/);
  assert.throws(() => parseWriteLimits({ newAccountHours: -1 }), /0 to 720/);
  assert.throws(() => parseWriteLimits({ aiArticlesPerDay: 5000 }), /1,000/);
  assert.equal(parseWriteLimits({ aiArticlesPerDay: null }).aiArticlesPerDay, null);
});

test('fixed windows: the next minute and the next UTC day start fresh', async () => {
  await setLimits(tight());
  const member = await person('Established member');
  // The windows below use fixed 13 December times, so the account's age is fixed too:
  // created relative to the real clock, it became "new" at those times from 15 December.
  await sql.query("UPDATE accounts SET created_at='2026-12-01T00:00:00Z' WHERE id=$1", [member.accountId]);
  const at = (iso: string) => new Date(iso);
  const minute = '2026-12-13T10:15:';
  for (const second of ['01', '20', '40']) await enforceWriteLimit(sql, member, 'comment', at(minute + second + 'Z'));
  await assert.rejects(enforceWriteLimit(sql, member, 'comment', at(minute + '59Z')), RateLimitedException);
  // Next minute: the per-minute window rolls over; the day still counts.
  await enforceWriteLimit(sql, member, 'comment', at('2026-12-13T10:16:00Z'));
  await enforceWriteLimit(sql, member, 'comment', at('2026-12-13T10:17:00Z'));
  await assert.rejects(enforceWriteLimit(sql, member, 'comment', at('2026-12-13T10:18:00Z')), RateLimitedException, 'five a day');
  // A new UTC day starts fresh.
  await enforceWriteLimit(sql, member, 'comment', at('2026-12-14T00:00:00Z'));
  // Other kinds and other accounts keep their own counts.
  await enforceWriteLimit(sql, member, 'follow', at(minute + '59Z'));
  assert.equal(windowStart('day', at('2026-12-13T23:59:59Z')).toISOString(), '2026-12-13T00:00:00.000Z');
  assert.equal(nextUtcDay(at('2026-12-13T23:59:59Z')).toISOString(), '2026-12-14T00:00:00.000Z');
});

test('accounts younger than 24 hours get the stricter numbers, and staff are exempt', async () => {
  await setLimits(tight());
  const now = new Date('2026-12-13T12:00:30Z');
  const fresh = await person('Brand new member', 1);
  await enforceWriteLimit(sql, fresh, 'comment', now);
  await assert.rejects(enforceWriteLimit(sql, fresh, 'comment', now), RateLimitedException);
  // The same account a day later uses the standard numbers.
  await sql.query("UPDATE accounts SET created_at=$2::timestamptz-interval '30 hours' WHERE id=$1", [fresh.accountId, '2026-12-13T12:05:00Z']);
  const later = new Date('2026-12-13T12:05:00Z');
  for (let i = 0; i < 3; i++) await enforceWriteLimit(sql, fresh, 'comment', later);
  await assert.rejects(enforceWriteLimit(sql, fresh, 'comment', later), RateLimitedException);

  // A stricter setting can never loosen a standard one for new accounts.
  const looser = tight();
  looser.newAccount.comment = { minute: 50, hour: null, day: 50 };
  await setLimits(looser);
  const other = await person('Another new member', 2);
  for (let i = 0; i < 3; i++) await enforceWriteLimit(sql, other, 'comment', now);
  await assert.rejects(enforceWriteLimit(sql, other, 'comment', now), RateLimitedException);

  for (const role of ['moderator', 'admin', 'account_manager']) {
    const staff = await person('Staff ' + role, 1, role);
    for (let i = 0; i < 12; i++) await enforceWriteLimit(sql, staff, 'comment', now);
  }
});

test('over the limit a comment is refused with 429 rate_limited, nothing is saved and a retry is not counted', async () => {
  // By the hour: these comments use the real clock, and with one a minute the next minute could begin between two of them.
  const limits = tight();
  limits.newAccount.comment = { minute: null, hour: 1, day: null };
  await setLimits(limits);
  const author = await person('Post author');
  const member = await person('Busy commenter', 1);
  const postId = await publishedPost(author);
  const reference = randomUUID();
  await engagement.createComment(member, postId, { message: 'First comment', clientRequestId: reference });
  // The same submission again returns the saved comment and uses no allowance.
  await engagement.createComment(member, postId, { message: 'First comment', clientRequestId: reference });
  const refused = await engagement.createComment(member, postId, { message: 'Second comment', clientRequestId: randomUUID() }).catch(error => error);
  assert.ok(refused instanceof HttpException);
  assert.equal(refused.getStatus(), 429);
  assert.deepEqual(refused.getResponse(), { error: 'rate_limited', message: RATE_LIMITED_MESSAGE });
  assert.doesNotMatch(RATE_LIMITED_MESSAGE, /\d/, 'members never see the numbers');
  const saved = (await sql.query('SELECT count(*)::int AS n FROM post_comments WHERE account_id=$1', [member.accountId])).rows[0] as any;
  assert.equal(saved.n, 1);
  // The error filter passes the fixed code through to the app.
  let status = 0; let body: any;
  const host = { switchToHttp: () => ({ getRequest: () => undefined, getResponse: () => ({ status(code: number) { status = code; return this; }, json(value: unknown) { body = value; } }) }) };
  new SafeErrorFilter().catch(refused, host as any);
  assert.equal(status, 429);
  assert.deepEqual(body, { error: 'rate_limited', message: RATE_LIMITED_MESSAGE });
});

test('a daily limit says tomorrow, not a few minutes (M-196)', async () => {
  const settings = unlimitedWrites();
  settings.standard.comment.day = 1;
  await setLimits(settings);
  const member = await person('Daily commenter', 100);
  await enforceWriteLimit(sql, member, 'comment');
  const refused: any = await enforceWriteLimit(sql, member, 'comment').catch(error => error);
  assert.deepEqual(refused.getResponse(), { error: 'rate_limited', message: DAY_LIMITED_MESSAGE, period: 'day' });
  // The filter rebuilds every answer, so what the app receives is checked, not only the exception.
  let body: any;
  const response = { status: () => response, json: (value: unknown) => { body = value; } } as any;
  new SafeErrorFilter().catch(refused, { switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({}) }) } as any);
  assert.deepEqual(body, { error: 'rate_limited', message: DAY_LIMITED_MESSAGE, period: 'day' });
  assert.doesNotMatch(DAY_LIMITED_MESSAGE, /\d/);
});

test('follows, likes, saves and reports each count against their own kind', async () => {
  const settings = unlimitedWrites();
  settings.standard.follow = { minute: null, hour: 1, day: null };
  settings.standard.reaction = { minute: 2, hour: null, day: null };
  settings.standard.report = { minute: null, hour: null, day: 1 };
  await setLimits(settings);
  const member = await person('Active member');
  const [a, b] = [await person('First creator'), await person('Second creator')];
  await engagement.setFollow(member, a.accountId, true);
  await engagement.setFollow(member, a.accountId, true); // already following: not counted
  await assert.rejects(engagement.setFollow(member, b.accountId, true), RateLimitedException);
  await engagement.setFollow(member, a.accountId, false); // unfollowing is never limited
  const post = await publishedPost(a);
  await engagement.setLike(member, post, true);
  await engagement.setSave(member, post, true);
  await assert.rejects(engagement.setLike(member, await publishedPost(b), true), RateLimitedException);
  await engagement.setSave(member, post, false);
  await engagement.reportMember(member, 'profile', b.accountId, { reason: 'spam' });
  await assert.rejects(engagement.report(member, post, { clientRequestId: randomUUID(), reason: 'spam' }), RateLimitedException);
});

test('a service between two people is limited: neither authors nor providers hear from one account all day (M-220)', async () => {
  const settings = unlimitedWrites();
  settings.standard.attachment = { minute: null, hour: null, day: 2 };
  await setLimits(settings);
  const offers = async (owner: { accountId: string }) => {
    const id = randomUUID();
    await sql.query("INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id) VALUES($1,$2,$3,'x','service','Braids','By hand.',$4)", [id, owner.accountId, randomUUID(), placeId]);
    await sql.query('INSERT INTO offering_areas(offering_id,place_id) VALUES($1,$2)', [id, placeId]);
    return id;
  };
  const rows = async (postId: string) => Number((await sql.query("SELECT count(*) AS n FROM post_attachments WHERE post_id=$1 AND status='active'", [postId])).rows[0].n);
  const told = async (who: { accountId: string }) => Number((await sql.query("SELECT count(*) AS n FROM notifications WHERE account_id=$1 AND kind='service_attachment'", [who.accountId])).rows[0].n);

  // One's own service on other people's posts. Taking it off gives nothing back.
  const provider = await person('Busy provider');
  await sql.query("UPDATE accounts SET plan='Max' WHERE id=$1", [provider.accountId]);
  const authors = [await person('First author'), await person('Second author'), await person('Third author')];
  const service = await offers(provider);
  const posts = [];
  for (const author of authors) posts.push(await publishedPost(author));
  const add = (postId: string) => engagement.attachOffering(provider, postId, { offeringId: service, relevanceNote: 'I do this style.' });
  for (const postId of posts.slice(0, 2)) { await add(postId); await engagement.removeAttachment(provider, postId); }
  await assert.rejects(add(posts[2]!), RateLimitedException);
  assert.deepEqual([await rows(posts[2]!), await told(authors[0]!), await told(authors[2]!)], [0, 1, 0], 'a refused one leaves nothing and tells nobody');

  // Somebody else's service on one's own post, changed again and again. One's own service is not counted here.
  const sharer = await person('Busy sharer');
  const mine = await publishedPost(sharer);
  const theirs = [];
  for (const other of authors) theirs.push(await offers(other));
  for (const offeringId of theirs.slice(0, 2)) await engagement.attachOffering(sharer, mine, { offeringId });
  await assert.rejects(engagement.attachOffering(sharer, mine, { offeringId: theirs[2]! }), RateLimitedException);
  assert.equal(await told(authors[2]!), 0);
  assert.equal((await engagement.attachOffering(sharer, mine, { offeringId: theirs[1]!, paid: true })).attachment.kind, 'recommended', 'saying that it is paid is never refused for this');
  assert.equal((await engagement.attachments(mine)).items[0]!.offering.id, theirs[1], 'the choice before stays');
  await engagement.attachOffering(sharer, mine, { offeringId: await offers(sharer) });
  assert.ok(DEFAULT_WRITE_LIMITS.newAccount.attachment.day! < DEFAULT_WRITE_LIMITS.standard.attachment.day!);
});

test('area requests and new collections have their own limits, and stored settings from 0043 gain the later kinds', async () => {
  // A limits row saved before these kinds existed falls back to their defaults.
  const legacy = structuredClone(DEFAULT_WRITE_LIMITS) as any;
  for (const table of [legacy.standard, legacy.newAccount]) for (const key of ['place_request', 'collection', 'draft', 'review', 'push_device', 'attachment']) delete table[key];
  assert.deepEqual(parseWriteLimits(legacy), DEFAULT_WRITE_LIMITS);
  assert.equal(DEFAULT_WRITE_LIMITS.newAccount.place_request.day, 3);
  const settings = unlimitedWrites();
  settings.standard.place_request = { minute: null, hour: null, day: 1 };
  settings.standard.collection = { minute: null, hour: null, day: 1 };
  await setLimits(settings);
  const member = await person('Area requester');
  await content.requestPlace(member, { name: 'Akweley Close', parentName: 'Dansoman', countryCode: 'GH' });
  await assert.rejects(content.requestPlace(member, { name: 'Second Close', parentName: 'Dansoman', countryCode: 'GH' }), RateLimitedException);
  const queued = (await sql.query('SELECT count(*)::int AS n FROM place_requests WHERE account_id=$1', [member.accountId])).rows[0] as any;
  assert.equal(queued.n, 1, 'the refused request never reaches the staff queue');
  await content.createCollection(member, { name: 'Braids' });
  await assert.rejects(content.createCollection(member, { name: 'Locs' }), RateLimitedException);
  const staff = await person('Staff curator', 72, 'moderator');
  await content.requestPlace(staff, { name: 'Staff Close', parentName: 'Dansoman', countryCode: 'GH' });
  await content.requestPlace(staff, { name: 'Staff Lane', parentName: 'Dansoman', countryCode: 'GH' });
});

test('admins change the limits after a password check, staff read them, and expired counts are pruned', async () => {
  await setLimits(DEFAULT_WRITE_LIMITS);
  const moderator = await person('Limits moderator', 72, 'moderator');
  const admin = await person('Limits admin', 72, 'admin');
  const member = await person('Curious member');
  await assert.rejects(limits.overview(member), /review role/);
  const view: any = await limits.overview(moderator);
  assert.ok(view.settings.standard.comment);
  await assert.rejects(limits.updateSettings(moderator, DEFAULT_WRITE_LIMITS), /admin role/);
  await assert.rejects(limits.updateSettings(admin, { standard: { post: { day: 1.5 } } }), /whole number/);
  const changed = structuredClone(DEFAULT_WRITE_LIMITS);
  changed.standard.post.day = 30;
  changed.aiArticlesPerDay = 8;
  const saved: any = await limits.updateSettings(admin, changed);
  assert.equal(saved.settings.standard.post.day, 30);
  const audit = (await sql.query("SELECT metadata FROM audit_events WHERE action='admin.limits_settings'")).rows[0] as any;
  assert.equal(audit.metadata.before.standard.post.day, 20);
  assert.equal(audit.metadata.after.aiArticlesPerDay, 8);

  await sql.query("UPDATE write_limit_counts SET expires_at=now()-interval '1 second' WHERE window_start < $1", [new Date('2026-12-14T00:00:00Z').toISOString()]);
  const before = (await sql.query('SELECT count(*)::int AS n FROM write_limit_counts')).rows[0] as any;
  assert.ok(await pruneWriteLimits(sql) > 0);
  const remaining = (await sql.query('SELECT count(*)::int AS n FROM write_limit_counts WHERE expires_at < now()')).rows[0] as any;
  assert.equal(remaining.n, 0);
  assert.ok(before.n > 0);
});

test('AI articles: over the daily cap the post stays live and writing, and the job waits for the next UTC day', async () => {
  const settings = unlimitedWrites();
  settings.aiArticlesPerDay = 1;
  await setLimits(settings);
  const now = new Date('2026-12-13T09:00:00Z');
  const capped = await person('AI member');
  assert.equal(await reserveAiArticle(sql, capped.accountId, now), true);
  assert.equal(await reserveAiArticle(sql, capped.accountId, now), false);
  assert.equal(await reserveAiArticle(sql, capped.accountId, new Date(now.getTime() + DAY)), true, 'a new day');
  const curated = await person('Curated account');
  await sql.query('UPDATE accounts SET managed=true WHERE id=$1', [curated.accountId]);
  const staffAccount = await person('Staff writer', 72, 'moderator');
  for (let i = 0; i < 3; i++) {
    assert.equal(await reserveAiArticle(sql, curated.accountId, now), true);
    assert.equal(await reserveAiArticle(sql, staffAccount.accountId, now), true);
  }

  // Through the worker, with a stand-in writer.
  const words = (count: number) => Array.from({ length: count }, (_, index) => 'word' + index).join(' ');
  let calls = 0;
  const writer = { transcribe: async () => { calls++; return 'A spoken explanation of the knotless braids.'; }, write: async () => ({ article: words(320), grounded: true }) };
  const readNarration = async () => new Uint8Array([1, 2, 3]);
  const job = async (payload: Record<string, string>, attempts = 1) => {
    const value = { id: randomUUID(), kind: 'write-article', payload, attempts, lease_token: randomUUID() };
    await sql.query("INSERT INTO jobs(id,kind,payload,status,attempts,lease_token,locked_until) VALUES($1,'write-article',$2,'running',$3,$4,now()+interval '6 minutes')",
      [value.id, JSON.stringify(payload), attempts, value.lease_token]);
    return value;
  };
  const owner = await person('Prolific member');
  const first = await publishedPost(owner, 'writing');
  const second = await publishedPost(owner, 'writing');
  await writeLiveArticle(database as any, await job({ postId: first }), { enrichment: writer as any, readNarration });
  assert.equal(((await sql.query('SELECT article_status FROM posts WHERE id=$1', [first])).rows[0] as any).article_status, 'ready');
  const waiting = await job({ postId: second }, 1);
  const stop = await writeLiveArticle(database as any, waiting, { enrichment: writer as any, readNarration }).catch(error => error);
  assert.ok(stop instanceof DailyAiCapReached);
  assert.equal(calls, 1, 'the writer was not called over the cap');
  await failJob(database as any, waiting, stop);
  const row = (await sql.query('SELECT status,attempts,available_at,last_error FROM jobs WHERE id=$1', [waiting.id])).rows[0] as any;
  assert.equal(row.status, 'pending');
  assert.equal(row.attempts, 0, 'waiting uses no attempt');
  assert.equal(new Date(row.available_at).toISOString(), nextUtcDay().toISOString());
  assert.match(row.last_error, /^daily_ai_cap/);
  const still = (await sql.query('SELECT status,article_status FROM posts WHERE id=$1', [second])).rows[0] as any;
  assert.deepEqual([still.status, still.article_status], ['published', 'writing']);

  // Staff-requested articles are exempt.
  await writeLiveArticle(database as any, await job({ postId: second, requestedBy: staffAccount.identityId }), { enrichment: writer as any, readNarration });
  assert.equal(((await sql.query('SELECT article_status FROM posts WHERE id=$1', [second])).rows[0] as any).article_status, 'ready');

  // A job that already reserved today (for example after a provider error) does not reserve again.
  const third = await publishedPost(owner, 'writing');
  await writeLiveArticle(database as any, await job({ postId: third, aiDay: new Date().toISOString().slice(0, 10) }, 2), { enrichment: writer as any, readNarration });
  assert.equal(((await sql.query('SELECT article_status FROM posts WHERE id=$1', [third])).rows[0] as any).article_status, 'ready');
});
