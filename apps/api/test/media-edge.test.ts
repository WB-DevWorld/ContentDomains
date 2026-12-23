import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { UnauthorizedException } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { MediaService } from '../dist/media.js';
import { backfillPlacements, edgeConfig, embedEdgeUrls, IMMUTABLE_CACHE, MediaEdgeInterceptor, parseContentPath, r2PlacementStore, recordEdgeState, runPlacementChecks, syncPlacements } from '../dist/media-edge.js';
import { retryStorageDeletions } from '../dist/storage-deletions.js';

const R2_ENV = {
  R2_ENDPOINT: 'https://r2.fixture.invalid', R2_BUCKET: 'public-media', R2_ACCESS_KEY_ID: 'fixture-r2', R2_SECRET_ACCESS_KEY: 'fixture-r2-secret',
  MATLAO_MEDIA_PUBLIC_BASE_URL: 'https://media.fixture.invalid',
};

test('edge settings: off unless every R2 value and an https base are set', () => {
  assert.equal(edgeConfig({}), null);
  assert.equal(edgeConfig({ ...R2_ENV, R2_BUCKET: '' }), null);
  assert.equal(edgeConfig({ ...R2_ENV, MATLAO_MEDIA_PUBLIC_BASE_URL: 'http://media.fixture.invalid' }), null);
  const config = edgeConfig({ ...R2_ENV, MATLAO_MEDIA_PUBLIC_BASE_URL: 'https://media.fixture.invalid/' })!;
  assert.equal(config.publicBase, 'https://media.fixture.invalid');
  assert.equal(config.purge, null);
  assert.deepEqual(edgeConfig({ ...R2_ENV, CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_ZONE_ID: 'z' })!.purge, { token: 't', zoneId: 'z' });
  assert.deepEqual(parseContentPath('/api/media/0b8c6f0e-8a43-4d1c-9a51-6f3e1f1f7a10/content?postId=x&size=small'), { assetId: '0b8c6f0e-8a43-4d1c-9a51-6f3e1f1f7a10', rendition: 'small' });
  assert.equal(parseContentPath('/api/media/0b8c6f0e-8a43-4d1c-9a51-6f3e1f1f7a10/content?postId=x&key=secret'), null);
  assert.equal(parseContentPath('/api/media/0b8c6f0e-8a43-4d1c-9a51-6f3e1f1f7a10/content?reviewPostId=x'), null);
});

test('answers written by the handler itself (@Res, e.g. /api/health/ready) pass through untouched and fast', async () => {
  // Express's Response is a huge circular graph; walking it pinned the API at 100% CPU on staging.
  const res: any = { statusCode: 200, socket: {}, app: {}, url: '/api/media/0b8c6f0e-8a43-4d1c-9a51-6f3e1f1f7a10/content' };
  res.socket.res = res; res.app.res = res; res.req = { res, socket: res.socket, app: res.app };
  for (let i = 0; i < 12; i++) res['link' + i] = res; // many back-references: exponential without a guard
  Object.setPrototypeOf(res, { json() {} });
  const config = edgeConfig(R2_ENV)!;
  const db = { query: async () => { throw new Error('must not query'); } };
  const started = Date.now();
  assert.equal(await embedEdgeUrls(db as any, config, res), res);
  // A plain answer that refers to itself is walked once, not forever.
  const loop: any = { items: [] }; loop.items.push(loop); loop.self = loop;
  assert.equal(await embedEdgeUrls(db as any, config, loop), loop);
  const interceptor = new MediaEdgeInterceptor(db as any, () => config);
  const context = { switchToHttp: () => ({ getRequest: () => ({ method: 'GET', originalUrl: '/api/health/ready' }) }) } as any;
  assert.equal(await lastValueFrom(interceptor.intercept(context, { handle: () => of(res) })), res);
  assert.ok(Date.now() - started < 1000);
});

test('public renditions are copied to R2, embedded, redirected to, and removed with a purge when the post goes private (M-118)', async t => {
  const pg = new PGlite();
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) await pg.exec(await readFile(new URL(file, migrations), 'utf8'));
  const db = {
    query: async (sql: string, params: unknown[] = []) => { const r = await pg.query(sql, params); return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length }; },
    transaction: async (fn: (client: any) => Promise<unknown>) => pg.transaction(async tx => fn({ query: async (sql: string, params: unknown[] = []) => { const r = await tx.query(sql, params); return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }; } })),
  };
  const env = { NODE_ENV: 'test', B2_ENDPOINT: 'https://s3.fixture.invalid', B2_REGION: 'us-west-004', B2_BUCKET: 'private-test-bucket', B2_ACCESS_KEY_ID: 'fixture-access', B2_SECRET_ACCESS_KEY: 'fixture-secret' };
  const saved = Object.fromEntries([...Object.keys(env), ...Object.keys(R2_ENV), 'MATLAO_MEDIA_CACHE_DIR'].map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  delete process.env.MATLAO_MEDIA_CACHE_DIR;
  for (const key of Object.keys(R2_ENV)) delete process.env[key];
  t.after(async () => { for (const [key, value] of Object.entries(saved)) value === undefined ? delete process.env[key] : process.env[key] = value; await pg.close(); });

  // Fake B2 (source) and fake R2 (sink).
  const b2 = new Map<string, Uint8Array>();
  const source = { bucket: 'private-test-bucket', s3: { send: async (command: any) => {
    const bytes = b2.get(command.input.Key);
    if (!bytes) throw Object.assign(new Error('missing'), { $metadata: { httpStatusCode: 404 } });
    return { ContentLength: bytes.byteLength, Body: { transformToByteArray: async () => bytes, transformToWebStream: () => new ReadableStream() } };
  } } };
  const r2 = new Map<string, { bytes: Uint8Array; contentType: string; cacheControl: string }>();
  let failR2Delete = false;
  const r2Calls: string[] = [];
  const r2s3 = { send: async (command: any) => {
    const name = command.constructor.name, input = command.input;
    r2Calls.push(name + ' ' + input.Bucket + ' ' + input.Key);
    if (name === 'PutObjectCommand') { r2.set(input.Key, { bytes: input.Body, contentType: input.ContentType, cacheControl: input.CacheControl }); return {}; }
    if (name === 'DeleteObjectCommand') { if (failR2Delete) throw new Error('R2 outage'); r2.delete(input.Key); return {}; }
    throw new Error('unexpected ' + name);
  } };
  const purged: string[][] = [];
  const fetcher = async (url: string, init: any) => {
    assert.match(url, /^https:\/\/api\.cloudflare\.com\/client\/v4\/zones\/zone-1\/purge_cache$/);
    assert.equal(init.headers.Authorization, 'Bearer purge-token');
    purged.push(JSON.parse(init.body).files); return { ok: true, status: 200 };
  };
  const config = edgeConfig({ ...R2_ENV, CLOUDFLARE_API_TOKEN: 'purge-token', CLOUDFLARE_ZONE_ID: 'zone-1' })!;
  const store = r2PlacementStore(config, { s3: r2s3, fetch: fetcher });

  const owner = randomUUID(), identity = randomUUID();
  await db.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','Fixture member','Pro')", [owner]);
  await db.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1::uuid,'https://issuer.fixture.invalid',$1::text,$2,'Fixture member')", [identity, owner]);
  async function asset(kind = 'image') {
    const id = randomUUID(), base = `rendered/${owner}/${id}/lease`;
    const keys = kind === 'audio' ? { full: base + '.m4a' } : { full: base + '.webp', small: base + '-sm.webp', share: kind === 'image' ? base + '-og.jpg' : null };
    await db.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,derivative_key,small_key,share_key,content_type,rendered_content_type,byte_length,duration_seconds,upload_expires_at)
      VALUES($1,$2,$3,'ready','fixture',$4,$5,$6,$7,$8,$9,$9,10,90,now())`,
    [id, owner, kind, 'originals/' + id, 'incoming/' + id, keys.full, (keys as any).small ?? null, (keys as any).share ?? null, kind === 'audio' ? 'audio/mp4' : 'image/webp']);
    for (const key of Object.values(keys)) if (key) b2.set(key, new TextEncoder().encode('bytes of ' + key));
    return { id, keys };
  }
  async function post(narration: string, visuals: string[]) {
    const id = randomUUID(), collection = randomUUID(), place = randomUUID();
    await db.query("INSERT INTO collections(id,account_id,name) VALUES($1::uuid,$2,$1::text)", [collection, owner]);
    await db.query("INSERT INTO places(id,name,country_code,is_fine,status) VALUES($1,'Fixture locality','GH',true,'approved')", [place]);
    await db.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,narration_asset_id,status,narration_visibility)
      VALUES($1::uuid,$2,$1::text,'fixture',$3,$4,$5,'published','public')`, [id, owner, collection, place, narration]);
    for (const [position, visual] of visuals.entries()) await db.query('INSERT INTO post_media(post_id,asset_id,position) VALUES($1,$2,$3)', [id, visual, position]);
    return id;
  }
  const auth = { requireAccount: async () => { throw new UnauthorizedException(); } };
  const media = new MediaService(db as any, auth as any);
  const response = () => ({ headers: new Map(), setHeader(k: string, v: string) { this.headers.set(k, v); }, redirect(status: number, url: string) { return { status, url }; } }) as any;
  const checks = async () => (await db.query('SELECT count(*)::int AS n FROM media_placement_checks')).rows[0].n;

  const photo = await asset('image'), voice = await asset('audio'), clip = await asset('video');
  const postId = await post(voice.id, [photo.id, clip.id]);

  await t.test('off: nothing is queued, answers and reads are exactly as before', async () => {
    assert.equal(await checks(), 0);
    const body = { media: [{ url: `/api/media/${photo.id}/content?postId=${postId}` }] };
    const interceptor = new MediaEdgeInterceptor(db as any);
    const context = { switchToHttp: () => ({ getRequest: () => ({ method: 'GET', originalUrl: '/api/feed' }) }) } as any;
    assert.equal(await lastValueFrom(interceptor.intercept(context, { handle: () => of(body) })), body);
    const read = await media.content({ headers: {} } as any, response(), photo.id, undefined, 'small');
    assert.equal(read.status, 302);
    assert.match(read.url, /^https:\/\/s3\.fixture\.invalid\/private-test-bucket\//);
  });

  await t.test('backfill queues public files in resumable batches and placements are written to R2', async () => {
    await recordEdgeState(db as any, true);
    assert.equal(await backfillPlacements(db as any, 2), 2);
    assert.equal((await db.query("SELECT value FROM platform_settings WHERE key='media_edge_backfill'")).rows[0].value.done, false);
    assert.equal(await backfillPlacements(db as any, 2), 1);
    assert.equal(await backfillPlacements(db as any, 2), 0);
    assert.equal((await db.query("SELECT value FROM platform_settings WHERE key='media_edge_backfill'")).rows[0].value.done, true);
    assert.equal(await backfillPlacements(db as any, 2), 0);
    assert.deepEqual(await runPlacementChecks(db as any, store, source), { checked: 3, failed: 0 });
    assert.equal(await checks(), 0);
    const rows = (await db.query('SELECT asset_id,rendition,provider,object_key,public_url FROM media_placements WHERE removed_at IS NULL ORDER BY asset_id,rendition')).rows;
    assert.equal(rows.length, 3 + 1 + 2); // photo full/small/share, voice full, clip full/poster
    const small = rows.find(r => r.asset_id === photo.id && r.rendition === 'small');
    assert.equal(small.object_key, photo.keys.small);
    assert.equal(small.public_url, 'https://media.fixture.invalid/' + photo.keys.small);
    assert.equal(r2.get(photo.keys.small!)!.cacheControl, IMMUTABLE_CACHE);
    assert.equal(r2.get(photo.keys.small!)!.contentType, 'image/webp');
    assert.equal(r2.get(photo.keys.share!)!.contentType, 'image/jpeg');
    assert.equal(r2.get(voice.keys.full)!.contentType, 'audio/mp4');
    assert.ok(rows.some(r => r.asset_id === clip.id && r.rendition === 'poster'));
    // Running again changes nothing.
    assert.deepEqual(await syncPlacements(db as any, store, source, photo.id), { placed: 0, removed: 0 });
  });

  await t.test('answers embed the fixed address; link keys and staff review keep the API path', async () => {
    Object.assign(process.env, R2_ENV);
    const body = { items: [{ media: [{ url: `/api/media/${photo.id}/content?postId=${postId}`, smallUrl: `/api/media/${photo.id}/content?postId=${postId}&size=small` },
      { url: `/api/media/${clip.id}/content?postId=${postId}&key=secret-link`, posterUrl: `/api/media/${clip.id}/content?postId=${postId}&size=poster` }],
      narration: { url: `/api/media/${voice.id}/content?postId=${postId}` }, review: `/api/media/${photo.id}/content?reviewPostId=${postId}` }] };
    const frozen = JSON.stringify(body);
    const out: any = await embedEdgeUrls(db as any, config, body);
    assert.equal(JSON.stringify(body), frozen, 'the original answer is never changed');
    assert.equal(out.items[0].media[0].url, 'https://media.fixture.invalid/' + photo.keys.full);
    assert.equal(out.items[0].media[0].smallUrl, 'https://media.fixture.invalid/' + photo.keys.small);
    assert.equal(out.items[0].media[1].url, body.items[0].media[1].url);
    assert.equal(out.items[0].media[1].posterUrl, 'https://media.fixture.invalid/' + clip.keys.small);
    assert.equal(out.items[0].narration.url, 'https://media.fixture.invalid/' + voice.keys.full);
    assert.equal(out.items[0].review, body.items[0].review);
    const interceptor = new MediaEdgeInterceptor(db as any);
    const context = (path: string) => ({ switchToHttp: () => ({ getRequest: () => ({ method: 'GET', originalUrl: path }) }) }) as any;
    const viaFeed: any = await lastValueFrom(interceptor.intercept(context('/api/feed'), { handle: () => of(body) }));
    assert.equal(viaFeed.items[0].narration.url, 'https://media.fixture.invalid/' + voice.keys.full);
    assert.equal(await lastValueFrom(interceptor.intercept(context('/api/share/posts/x'), { handle: () => of(body) })), body);
    // The content endpoint sends a public read to the fixed address.
    const res = response();
    const read = await media.content({ headers: {} } as any, res, photo.id, undefined, 'small');
    assert.deepEqual(read, { status: 302, url: 'https://media.fixture.invalid/' + photo.keys.small });
  });

  await t.test('making the post private removes the copies, purges the addresses and stops embedding', async () => {
    await db.query("UPDATE posts SET visibility='private' WHERE id=$1", [postId]);
    assert.equal(await checks(), 3);
    // While the check is pending the API already falls back to its own path.
    const pending: any = await embedEdgeUrls(db as any, config, { url: `/api/media/${photo.id}/content` });
    assert.equal(pending.url, `/api/media/${photo.id}/content`);
    failR2Delete = true;
    assert.deepEqual(await runPlacementChecks(db as any, store, source), { checked: 3, failed: 0 });
    assert.equal((await db.query('SELECT count(*)::int AS n FROM media_placements WHERE removed_at IS NULL')).rows[0].n, 0);
    // The R2 outage queued every delete with its purge address in storage_deletions.
    const queued = (await db.query("SELECT object_key,purge_url FROM storage_deletions WHERE provider='r2'")).rows;
    assert.equal(queued.length, 6);
    assert.ok(queued.every(r => r.purge_url === 'https://media.fixture.invalid/' + r.object_key));
    // The B2 retry sweep leaves R2 rows alone.
    assert.deepEqual(await retryStorageDeletions(db as any, { send: async () => { throw new Error('must not run'); } } as any), { deleted: 0, failed: 0 });
    failR2Delete = false;
    await db.query("UPDATE storage_deletions SET next_at=now()-interval '1 second'");
    assert.deepEqual(await store.retry(db as any), { deleted: 6, failed: 0 });
    assert.equal(r2.size, 0);
    assert.deepEqual(purged.flat().sort(), queued.map(r => r.purge_url).sort());
    const res = response();
    Object.assign(process.env, R2_ENV);
    await assert.rejects(media.content({ headers: {} } as any, res, photo.id));
  });

  await t.test('an account deactivated before migration 0117, or after it, has its copies checked (M-149)', async () => {
    const offering = randomUUID(), goods = await asset();
    await db.query("INSERT INTO content_offerings(id,account_id,kind,name,description,place_id,client_request_id,request_fingerprint) SELECT $1::uuid,$2,'product','Fixture product','Fixture',id,$1::text,'fixture' FROM places LIMIT 1", [offering, owner]);
    await db.query("INSERT INTO offering_media(offering_id,asset_id,kind,position) VALUES($1,$2,'image',0)", [offering, goods.id]);
    await runPlacementChecks(db as any, store, source);
    const placed = async () => (await db.query('SELECT count(*)::int AS n FROM media_placements WHERE asset_id=$1 AND removed_at IS NULL', [goods.id])).rows[0].n;
    assert.ok(await placed() > 0);
    await db.query('UPDATE accounts SET deactivated_at=now() WHERE id=$1', [owner]);
    assert.ok(await checks() > 0, 'the change itself queues the copies');
    // As before 0117: nothing queued, the copies still up. Running the migration again queues them.
    await db.query('DELETE FROM media_placement_checks');
    await pg.exec(await readFile(new URL('0117_accesslobby_suspension.sql', migrations), 'utf8'));
    assert.ok(await checks() > 0);
    await runPlacementChecks(db as any, store, source);
    assert.equal(await placed(), 0);
    await db.query('UPDATE accounts SET deactivated_at=NULL WHERE id=$1', [owner]);
    await db.query('DELETE FROM content_offerings WHERE id=$1', [offering]);
    await runPlacementChecks(db as any, store, source);
    assert.equal(await placed(), 0);
  });

  await t.test('public again: placed again; deleting the post removes them with an immediate purge', async () => {
    await db.query("UPDATE posts SET visibility='public' WHERE id=$1", [postId]);
    await runPlacementChecks(db as any, store, source);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM media_placements WHERE removed_at IS NULL')).rows[0].n, 6);
    purged.length = 0;
    await db.query("UPDATE posts SET status='deleted',deleted_at=now() WHERE id=$1", [postId]);
    await runPlacementChecks(db as any, store, source);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM media_placements WHERE removed_at IS NULL')).rows[0].n, 0);
    assert.equal(r2.size, 0);
    assert.equal(purged.flat().length, 6);
  });

  await t.test('a finished check is removed even when its queued time has microseconds (staging: the same checks ran for ever)', async () => {
    await db.query(`INSERT INTO media_placement_checks(asset_id,queued_at,next_at) VALUES($1,'2026-12-18 16:18:15.123456+00','2026-12-18 16:18:15+00')
      ON CONFLICT (asset_id) DO UPDATE SET queued_at=excluded.queued_at,next_at=excluded.next_at,attempts=0`, [photo.id]);
    assert.equal(await checks(), 1);
    assert.deepEqual(await runPlacementChecks(db as any, store, source), { checked: 1, failed: 0 });
    assert.equal(await checks(), 0);
    assert.deepEqual(await runPlacementChecks(db as any, store, source), { checked: 0, failed: 0 });
  });

  await t.test('purge is skipped with a log line when Cloudflare is not configured', async () => {
    const quiet = r2PlacementStore(edgeConfig(R2_ENV)!, { s3: r2s3, fetch: async () => { throw new Error('must not call'); } });
    const lines: string[] = [];
    const write = t.mock.method(process.stderr, 'write', (line: string) => { lines.push(String(line)); return true; });
    try { assert.equal(await quiet.remove(db as any, [{ key: 'rendered/x', url: 'https://media.fixture.invalid/rendered/x' }]), 0); } finally { write.mock.restore(); }
    assert.ok(lines.some(line => line.includes('media_edge_purge_skipped')));
  });

  await t.test('with the feature off and no copies left, changes queue nothing', async () => {
    await recordEdgeState(db as any, false);
    await db.query('DELETE FROM media_placement_checks');
    await db.query("UPDATE media_assets SET visibility='private' WHERE id=$1", [photo.id]);
    assert.equal(await checks(), 0);
  });
});
