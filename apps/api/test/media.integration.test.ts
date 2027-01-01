import { articleWords, TranscriptService, keepVersion } from '../dist/content/transcripts.js';
import { ContentService } from '../dist/content/content.service.js';
import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, readdir, mkdtemp } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { UnusableMedia } from '../dist/media-policy.js';
import { S3Client } from '@aws-sdk/client-s3';
import { HttpException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { DEFAULT_PLAN_SETTINGS } from '../dist/billing/plan-settings.js';
import { unlimitedWrites } from '../dist/content/write-limits.js';
import { MediaService } from '../dist/media.js';
import { ProviderLimitError } from '../dist/enrichment/enrichment.js';
import { CLIP_SHORT_SIDE, expirePendingUploads, failJob, LostJobLease, probeFile, processMedia, publishPost, regenerateArticle, transcribeNarration, writeLiveArticle, reportArticleServices, withJobLease, resumeBlockedJobs, limitBackoffMinutes, generateImage, makeSmallRendition, queueSmallRenditions, makeShareRendition, othersWaiting, queueShareRenditions, SMALL_WIDTH } from '../dist/worker.js';

test('media custody, private source authorization, retained quotas and worker fencing', async t => {
  const db = new PGlite();
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) {
    await db.exec(await readFile(new URL(file, migrations), 'utf8'));
  }
  // Write limits (M-065) have their own tests; these fixtures write far more than one member would.
  await db.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='limits'", [JSON.stringify(unlimitedWrites())]);
  const database = {
    query: async (sql: string, params: unknown[] = []) => {
      const r = await db.query(sql, params);
      return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
    },
    transaction: async (fn: (client: any) => Promise<unknown>) => db.transaction(async tx => fn({
      query: async (sql: string, params: unknown[] = []) => {
        const r = await tx.query(sql, params);
        return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
      },
    })),
  };
  const env = {
    NODE_ENV: 'test', B2_ENDPOINT: 'https://s3.fixture.invalid', B2_REGION: 'us-west-004',
    B2_BUCKET: 'private-test-bucket', B2_ACCESS_KEY_ID: 'fixture-access', B2_SECRET_ACCESS_KEY: 'fixture-secret',
    MEDIA_STORAGE_QUOTA_BYTES: '100',
  };
  const original = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(async () => {
    for (const [key, value] of Object.entries(original)) value === undefined ? delete process.env[key] : process.env[key] = value;
    await db.close();
  });
  const identities = new Map<string, string>();
  let freshReads = 0;
  const auth = {
    requireAccount: async (req: any) => {
      const accountId = req.accountId;
      if (!accountId || !identities.has(accountId)) throw new UnauthorizedException('Sign in to continue');
      return { identityId: identities.get(accountId), accountId, plan: 'Pro', displayName: 'Fixture member' };
    },
    requireFreshAccount: async (req: any) => { freshReads++; return auth.requireAccount(req); },
    assertMutation: async (req: any) => auth.requireAccount(req),
    withDeletionCheck: async (req: any, work: any) => {
      if (req.unconfirmed) throw new HttpException({ message: 'Confirm', error: 'deletion_check_required' }, 403);
      return work(await auth.requireAccount(req));
    },
  };
  const media = new MediaService(database as any, auth as any);
  const req = (accountId?: string) => ({ accountId, headers: {} } as any);
  async function account(plan = 'Pro') {
    const id = randomUUID(), identity = randomUUID();
    await db.query("INSERT INTO accounts(id,kind,display_name,plan) VALUES($1,'personal','Fixture member',$2)", [id, plan]);
    await db.query("INSERT INTO identities(id,issuer,subject,account_id,display_name) VALUES($1::uuid,'https://issuer.fixture.invalid',$1::text,$2,'Fixture member')", [identity, id]);
    identities.set(id, identity);
    return id;
  }
  async function asset(owner: string, options: { kind?: string; status?: string; bytes?: number; expires?: Date } = {}) {
    const id = randomUUID();
    await db.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,
      derivative_key,content_type,rendered_content_type,byte_length,duration_seconds,upload_expires_at)
      VALUES($1,$2,$3,$4,'fixture media',$5,$6,$7,$8,$8,$9,90,$10)`,
    [id, owner, options.kind ?? 'image', options.status ?? 'ready', 'originals/' + owner + '/' + id,
      'incoming/' + owner + '/' + id, 'rendered/' + owner + '/' + id,
      options.kind === 'audio' ? 'audio/mpeg' : options.kind === 'video' ? 'video/mp4' : 'image/webp',
      options.bytes ?? 10, options.expires ?? new Date(Date.now() + 900000)]);
    return id;
  }
  async function post(owner: string, narrationId: string, visualIds: string[] = [], status = 'processing', visibility = 'private') {
    const id = randomUUID(), collection = randomUUID(), place = randomUUID();
    await db.query("INSERT INTO collections(id,account_id,name) VALUES($1::uuid,$2,$1::text)", [collection, owner]);
    await db.query("INSERT INTO places(id,name,country_code,is_fine,status) VALUES($1,'Fixture locality','GH',true,'approved')", [place]);
    await db.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,narration_asset_id,status,narration_visibility)
      VALUES($1::uuid,$2,$1::text,'fixture',$3,$4,$5,$6,$7)`, [id, owner, collection, place, narrationId, status, visibility]);
    for (const [position, visual] of visualIds.entries()) await db.query('INSERT INTO post_media(post_id,asset_id,position) VALUES($1,$2,$3)', [id, visual, position]);
    return { id, place };
  }
  async function job(kind: string, payload: Record<string, string>, attempts = 1) {
    const value = { id: randomUUID(), kind, payload, attempts, lease_token: randomUUID() };
    await db.query("INSERT INTO jobs(id,kind,payload,status,attempts,lease_token,locked_until) VALUES($1,$2,$3,'running',$4,$5,now()+interval '6 minutes')",
      [value.id, kind, JSON.stringify(payload), attempts, value.lease_token]);
    return value;
  }
  function response() {
    return { headers: new Map(), setHeader(key: string, value: string) { this.headers.set(key, value); }, redirect(status: number, url: string) { return { status, url }; } } as any;
  }
  function storageFixture() {
    const objects = new Map<string, { bytes: Buffer; version: string }>();
    const versions = new Map<string, Buffer>();
    const fixture = {
      objects, versions, calls: [] as string[], copies: 0, failCopiedHead: false, failDelete: false,
      headFailure: undefined as undefined | { $metadata?: { httpStatusCode: number }; name?: string },
      put(key: string, value: string, version = randomUUID()) { const bytes = Buffer.from(value); objects.set(key, { bytes, version }); versions.set(version, bytes); },
      restore() { mock.mock.restore(); },
    };
    const mock = t.mock.method(S3Client.prototype, 'send', async (command: any) => {
      const name = command.constructor.name, input = command.input;
      fixture.calls.push(name);
      if (name === 'HeadObjectCommand') {
        if (fixture.headFailure) throw fixture.headFailure;
        if (fixture.failCopiedHead && fixture.copies && input.Key.startsWith('originals/')) throw Object.assign(new Error('Lost storage response'), { name: 'TimeoutError' });
        const stored = objects.get(input.Key);
        if (!stored) throw Object.assign(new Error('Missing fixture object'), { $metadata: { httpStatusCode: 404 }, name: 'NotFound' });
        return { ContentLength: stored.bytes.length, VersionId: stored.version };
      }
      if (name === 'CopyObjectCommand') {
        fixture.copies++;
        const source = decodeURIComponent(input.CopySource).slice(env.B2_BUCKET.length + 1);
        fixture.put(input.Key, objects.get(source)!.bytes.toString());
        return { VersionId: objects.get(input.Key)!.version };
      }
      if (name === 'DeleteObjectCommand') {
        if (fixture.failDelete) throw new Error('Cleanup interrupted');
        objects.delete(input.Key); return {};
      }
      throw new Error('Unexpected fixture storage operation');
    });
    return fixture;
  }
  async function reserved(owner: string, kind = 'image') {
    const reservation = await media.begin(req(owner), { kind, fileName: kind === 'audio' ? 'narration.wav' : 'photo.png', contentType: kind === 'audio' ? 'audio/wav' : 'image/png', byteLength: 4 });
    const row: any = (await db.query('SELECT * FROM media_assets WHERE id=$1', [reservation.id])).rows[0];
    return { reservation, row };
  }
  async function jobsFor(id: string) {
    return (await db.query("SELECT count(*)::int AS count FROM jobs WHERE kind='process-media' AND payload->>'assetId'=$1", [id])).rows[0].count;
  }

  await t.test('the library marks a narration that already belongs to a post', async () => {
    const owner = await account();
    const free = await asset(owner, { kind: 'audio' });
    const used = await asset(owner, { kind: 'audio' });
    const failedOnly = await asset(owner, { kind: 'audio' });
    const photo = await asset(owner);
    await post(owner, used, [photo]);
    await post(owner, failedOnly, [], 'failed');
    const items = new Map((await media.list(req(owner))).items.map((item: any) => [item.id, item]));
    assert.equal(items.get(free).usedAsNarration, false);
    assert.equal(items.get(used).usedAsNarration, true);
    assert.equal(items.get(failedOnly).usedAsNarration, false);
    assert.equal('usedAsNarration' in items.get(photo), false);
  });
  await t.test('each library item keeps its own privacy setting, within the plan rules', async () => {
    const owner = await account('Pro'), friend = await account('Free'), stranger = await account('Free'), basic = await account('Basic');
    const narration = await asset(owner, { kind: 'audio' });
    const photo = await asset(owner);
    await post(owner, narration, [photo], 'published', 'public');
    const listed = (await media.list(req(owner))).items.find((item: any) => item.id === photo);
    assert.deepEqual(listed.privacy, { visibility: 'public' });
    assert.equal((await media.content(req(), response(), photo)).status, 302);
    // M-059: a public photo stays in the browser for a day; its signed link outlives that.
    const kept = response(); const keptRead = await media.content(req(stranger), kept, photo);
    assert.equal(kept.headers.get('Cache-Control'), 'private, max-age=86400');
    assert.match(keptRead.url, /X-Amz-Expires=172800/);
    assert.match(decodeURIComponent(keptRead.url), /response-cache-control=private, max-age=86400, immutable/);
    // Plan rules: Basic may go private but not share; Free keeps public only.
    const basicPhoto = await asset(basic);
    await assert.rejects(media.setVisibility(req(basic), basicPhoto, { visibility: 'person', sharedWithAccountId: friend }), /Plus or above/);
    assert.equal((await media.setVisibility(req(basic), basicPhoto, { visibility: 'private' })).media.privacy.visibility, 'private');
    await assert.rejects(media.setVisibility(req(friend), photo, { visibility: 'public' }), NotFoundException);
    // Private: hidden from everyone but the owner, even inside a public post.
    await media.setVisibility(req(owner), photo, { visibility: 'private' });
    await assert.rejects(media.content(req(), response(), photo), NotFoundException);
    await assert.rejects(media.content(req(stranger), response(), photo), NotFoundException);
    const ownerRead = response(); assert.equal((await media.content(req(owner), ownerRead, photo)).status, 302);
    assert.equal(ownerRead.headers.get('Cache-Control'), 'private, no-store');
    // One person: only that account, and it opens on its own.
    const shared = await media.setVisibility(req(owner), photo, { visibility: 'person', sharedWithAccountId: friend });
    assert.deepEqual(shared.media.privacy.sharedWith.map((person: any) => person.id), [friend]);
    const sharedRead = response(); const sharedUrl = await media.content(req(friend), sharedRead, photo);
    assert.equal(sharedUrl.status, 302);
    assert.equal(sharedRead.headers.get('Cache-Control'), 'private, no-store');
    assert.match(sharedUrl.url, /X-Amz-Expires=60/);
    await assert.rejects(media.content(req(stranger), response(), photo), NotFoundException);
    // Link: anyone with the item's own link, signed in or not; a new link retires the old one.
    const linked = await media.setVisibility(req(owner), narration, { visibility: 'link' });
    const firstKey = linked.media.privacy.linkKey;
    assert.match(firstKey, /^[A-Za-z0-9_-]{32,64}$/);
    await assert.rejects(media.content(req(), response(), narration), NotFoundException);
    assert.equal((await media.content(req(), response(), narration, undefined, undefined, undefined, firstKey)).status, 302);
    // M-149: the link stops while the owner is deactivated, and works again afterwards.
    await db.query('UPDATE accounts SET deactivated_at=now() WHERE id=$1', [owner]);
    await assert.rejects(media.content(req(), response(), narration, undefined, undefined, undefined, firstKey));
    await db.query('UPDATE accounts SET deactivated_at=NULL WHERE id=$1', [owner]);
    assert.equal((await media.content(req(), response(), narration, undefined, undefined, undefined, firstKey)).status, 302);
    const renewed = await media.setVisibility(req(owner), narration, { visibility: 'link', newLink: true });
    assert.notEqual(renewed.media.privacy.linkKey, firstKey);
    await assert.rejects(media.content(req(), response(), narration, undefined, undefined, undefined, firstKey), NotFoundException);
    assert.equal((await media.list(req(owner))).items.find((item: any) => item.id === narration).privacy.linkKey, renewed.media.privacy.linkKey);
    await assert.rejects(media.setVisibility(req(owner), photo, { visibility: 'everyone' }), /Choose everyone/);
  });
  await t.test('a narration, photo or video can be deleted only once no live post uses it, and then never plays again (M-015, M-042)', async () => {
    const owner = await account(), stranger = await account();
    const storage = storageFixture();
    try {
      const narration = await asset(owner, { kind: 'audio' });
      const photo = await asset(owner);
      const live = await post(owner, narration, [photo], 'published', 'public');
      storage.put('rendered/' + owner + '/' + narration, 'rendered audio');
      storage.put('originals/' + owner + '/' + narration, 'original audio');
      await assert.rejects(media.remove(req(stranger), narration), NotFoundException);
      await assert.rejects(media.remove(req(owner), photo), (error: any) => error.getResponse().error === 'media_in_use');
      await assert.rejects(media.remove(req(owner), narration), (error: any) => error.getResponse().error === 'narration_in_use');
      const before: any = await media.list(req(owner));
      assert.equal(before.items.find((item: any) => item.id === narration).usedAsNarration, true);
      assert.equal(before.items.find((item: any) => item.id === photo).usedOnPost, true);
      await db.query("UPDATE posts SET status='deleted' WHERE id=$1", [live.id]);
      // M-042: once the post is deleted the library no longer says the recording is on a post.
      const after: any = await media.list(req(owner));
      assert.equal(after.items.find((item: any) => item.id === narration).usedAsNarration, false);
      assert.equal(after.items.find((item: any) => item.id === photo).usedOnPost, false);
      assert.deepEqual(await media.remove(req(owner), narration), { deleted: true });
      assert.deepEqual(await media.remove(req(owner), photo), { deleted: true });
      assert.equal((await db.query("SELECT count(*)::int AS n FROM audit_events WHERE action='media.deleted_by_owner' AND resource_id IN ($1,$2)", [narration, photo])).rows[0].n, 2);
      assert.equal(storage.objects.has('rendered/' + owner + '/' + narration), false);
      assert.equal(storage.objects.has('originals/' + owner + '/' + narration), false);
      assert.equal((await db.query('SELECT status FROM media_assets WHERE id=$1', [narration])).rows[0].status, 'deleted');
      assert.equal((await media.list(req(owner))).items.some((item: any) => item.id === narration), false);
      await assert.rejects(media.content(req(owner), response(), narration), NotFoundException);
      await assert.rejects(media.remove(req(owner), narration), NotFoundException);
    } finally {
      storage.restore();
    }
  });

  await t.test('a wrong upload goes with the sign-in alone; an older or used file waits for the check (M-186, M-219)', async () => {
    const owner = await account(), stranger = await account();
    const storage = storageFixture();
    const needsCheck = (error: any) => error.getStatus() === 403 && error.getResponse().error === 'deletion_check_required';
    const old = (id: string) => ({ ...req(id), unconfirmed: true });
    try {
      const fresh = await asset(owner);
      await assert.rejects(media.remove(old(stranger), fresh), needsCheck);
      assert.deepEqual(await media.remove(old(owner), fresh), { deleted: true });
      const aged = await asset(owner);
      await db.query("UPDATE media_assets SET created_at=now()-interval '25 hours' WHERE id=$1", [aged]);
      const portrait = await asset(owner);
      await db.query('UPDATE accounts SET portrait_asset_id=$2 WHERE id=$1', [owner, portrait]);
      const photo = await asset(owner), narration = await asset(owner, { kind: 'audio' });
      const shown = async () => (await media.list(req(owner))).items.filter((item: any) => item.id === photo && item.shownPublicly).length;
      assert.equal(await shown(), 0, 'uploaded, but nobody has been shown it');
      const was = await post(owner, narration, [photo], 'published', 'public');
      assert.equal(await shown(), 1);
      await db.query("UPDATE posts SET visibility='private' WHERE id=$1", [was.id]);
      assert.equal(await shown(), 0);
      await db.query("UPDATE posts SET status='deleted' WHERE id=$1", [was.id]);
      assert.deepEqual((await media.list(req(owner))).items.filter((item: any) => item.usedElsewhere).map((item: any) => item.id), [portrait]);
      assert.deepEqual((await media.list(req(owner))).items.filter((item: any) => item.profilePicture).map((item: any) => item.id), [portrait]);
      for (const id of [aged, portrait, photo, narration]) {
        await assert.rejects(media.remove(old(owner), id), needsCheck);
        assert.equal((await db.query('SELECT status FROM media_assets WHERE id=$1', [id])).rows[0].status, 'ready');
      }
      assert.deepEqual(await media.remove(req(owner), aged), { deleted: true });
    } finally { storage.restore(); }
  });
  await t.test('a deleted file gives its storage back at once, and leaves nothing in the draft (EA-178)', async () => {
    const owner = await account();
    const storage = storageFixture();
    const upload = (byteLength: number) => media.begin(req(owner), { kind: 'image', fileName: 'next.png', contentType: 'image/png', byteLength });
    try {
      const photo = await asset(owner, { bytes: 60 }), narration = await asset(owner, { kind: 'audio', bytes: 40 });
      await db.query(`INSERT INTO post_drafts(account_id,generation,version,narration_asset_id,media_ids,details) VALUES($1,$2,1,$3,$4,'{"transcript":"Its words","title":"Kept"}')`, [owner, randomUUID(), narration, [photo]]);
      assert.equal((await media.usage(req(owner))).usedBytes, 100);
      await assert.rejects(upload(1), /storage allowance/);
      await media.remove(req(owner), narration);
      assert.equal((await media.usage(req(owner))).usedBytes, 60);
      await assert.rejects(upload(41), /storage allowance/);
      assert.ok((await upload(40)).id);
      const draft = (await db.query('SELECT narration_asset_id,media_ids,details FROM post_drafts WHERE account_id=$1', [owner])).rows[0];
      assert.deepEqual(draft, { narration_asset_id: null, media_ids: [photo], details: { title: 'Kept' } });
      // A late upload to the address that was given out is cleared after the address ends.
      assert.equal((await db.query('SELECT count(*)::int AS n FROM storage_deletions d JOIN media_assets m ON m.upload_key=d.object_key WHERE d.object_key=$1 AND d.next_at>m.upload_expires_at', ['incoming/' + owner + '/' + narration])).rows[0].n, 1);
    } finally { storage.restore(); }
  });
  await t.test('a file can be deleted while it is still being checked, and the worker loses its lease (M-186)', async () => {
    const owner = await account(), stranger = await account();
    const storage = storageFixture();
    try {
      const photo = await asset(owner, { status: 'processing' });
      const running = await job('process-media', { assetId: photo });
      await assert.rejects(media.remove(req(stranger), photo), NotFoundException);
      assert.equal((await db.query('SELECT status FROM jobs WHERE id=$1', [running.id])).rows[0].status, 'running');
      assert.deepEqual(await media.remove(req(owner), photo), { deleted: true });
      await assert.rejects(withJobLease(database as any, running as any, async () => assert.fail('the lease must be gone')), LostJobLease);
      assert.equal((await db.query('SELECT status FROM media_assets WHERE id=$1', [photo])).rows[0].status, 'deleted');
      // The copies that worker may have made are removed later even if it stops now.
      assert.deepEqual((await db.query('SELECT object_key FROM storage_deletions WHERE object_key LIKE $1 ORDER BY 1', ['%' + running.lease_token + '%'])).rows.map((row: any) => row.object_key),
        ['-og.jpg', '-sm.webp', '.webp'].map(end => `rendered/${owner}/${photo}/${running.lease_token}${end}`));
      const waiting = await asset(owner, { status: 'pending' });
      await assert.rejects(media.remove(req(owner), waiting), /not finished uploading/);
    } finally { storage.restore(); }
  });

  await t.test('failed and expired reservations remain charged while their objects may be retained', async () => {
    const owner = await account();
    await asset(owner, { status: 'failed', bytes: 80 });
    await asset(owner, { status: 'pending', bytes: 10, expires: new Date(Date.now() - 1000) });
    await assert.rejects(media.begin(req(owner), { kind: 'image', contentType: 'image/png', byteLength: 11 }), /storage allowance/);
    const permitted = await media.begin(req(owner), { kind: 'image', contentType: 'image/png', byteLength: 10 });
    const target = new URL(permitted.uploadUrl);
    assert.ok(target.pathname.includes('/incoming/' + owner + '/'));
    assert.ok(!target.pathname.includes('/originals/'));
    assert.equal(target.searchParams.get('X-Amz-Expires'), '600');
  });

  await t.test('completion copies custody once and cannot be changed by overwriting the incoming key', async () => {
    const owner = await account();
    const reservation = await media.begin(req(owner), { kind: 'image', contentType: 'image/png', byteLength: 4 });
    const row: any = (await db.query('SELECT * FROM media_assets WHERE id=$1', [reservation.id])).rows[0];
    const objects = new Map<string, Buffer>([[row.upload_key, Buffer.from('safe')]]);
    let copies = 0;
    const mock = t.mock.method(S3Client.prototype, 'send', async (command: any) => {
      const input = command.input;
      if (command.constructor.name === 'HeadObjectCommand') {
        if (!objects.has(input.Key)) throw { $metadata: { httpStatusCode: 404 } };
        return { ContentLength: objects.get(input.Key)!.length };
      }
      if (command.constructor.name === 'CopyObjectCommand') {
        copies++;
        const source = decodeURIComponent(input.CopySource).slice(env.B2_BUCKET.length + 1);
        objects.set(input.Key, Buffer.from(objects.get(source)!));
        return {};
      }
      if (command.constructor.name === 'DeleteObjectCommand') { objects.delete(input.Key); return {}; }
      throw new Error('Unexpected fixture storage operation');
    });
    try {
      await media.complete(req(owner), reservation.id);
      objects.set(row.upload_key, Buffer.from('evil'));
      await media.complete(req(owner), reservation.id);
      assert.equal(objects.get(row.object_key)?.toString(), 'safe');
      assert.equal(copies, 1);
      assert.equal((await db.query("SELECT count(*)::int AS count FROM jobs WHERE kind='process-media' AND payload->>'assetId'=$1", [reservation.id])).rows[0].count, 1);
      await assert.rejects(media.complete(req(await account()), reservation.id));
    } finally { mock.mock.restore(); }
  });

  await t.test('repeating a reservation request keeps one charge and rejects changed metadata', async () => {
    const owner = await account(), clientRequestId = randomUUID();
    const input = { kind: 'audio', fileName: 'narration.wav', contentType: 'audio/wav', byteLength: 4, clientRequestId };
    const first = await media.begin(req(owner), input);
    const again = await media.begin(req(owner), { ...input, contentType: 'AUDIO/WAV; codecs=pcm' });
    assert.equal(again.id, first.id);
    assert.equal('resumeRequired' in again && again.resumeRequired, true);
    assert.ok(!('uploadUrl' in again));
    await assert.rejects(media.begin(req(owner), { ...input, byteLength: 5 }), /different file/);
    await assert.rejects(media.begin(req(owner), { ...input, fileName: 'another.wav' }), /different file/);
    const retained: any = (await db.query('SELECT count(*)::int AS count,sum(byte_length)::int AS bytes FROM media_assets WHERE account_id=$1', [owner])).rows[0];
    assert.deepEqual(retained, { count: 1, bytes: 4 });
    assert.notEqual((await media.begin(req(await account()), input)).id, first.id);
    await assert.rejects(media.begin(req(owner), { ...input, clientRequestId: 'invalid' }), /identified/);
  });

  await t.test('expired uploads with incoming bytes recover the same asset, quota and single job', async () => {
    for (const status of ['pending', 'failed']) {
      const owner = await account(), { row } = await reserved(owner, 'audio'), storage = storageFixture();
      try {
        await db.query("UPDATE media_assets SET status=$2,upload_expires_at=now()-interval '1 minute' WHERE id=$1", [row.id, status]);
        const before = await media.list(req(owner));
        assert.equal(before.items[0].uploadRecovery, 'expired');
        storage.put(row.upload_key, 'safe');
        const result = await media.resume(req(owner), row.id);
        assert.equal(result.action, 'received');
        assert.equal(result.action === 'received' && result.media.id, row.id);
        assert.equal(result.action === 'received' && result.media.status, 'uploaded');
        assert.equal(result.action === 'received' && result.media.durationSeconds, null);
        await Promise.all([media.resume(req(owner), row.id), media.complete(req(owner), row.id)]);
        assert.equal(storage.copies, 1);
        assert.equal(await jobsFor(row.id), 1);
        const retained: any = (await db.query('SELECT count(*)::int AS count,sum(byte_length)::int AS bytes FROM media_assets WHERE account_id=$1', [owner])).rows[0];
        assert.deepEqual(retained, { count: 1, bytes: 4 });
        assert.equal((await media.list(req(owner))).items[0].uploadRecovery, undefined);
      } finally { storage.restore(); }
    }
  });

  await t.test('a copied original survives ambiguous confirmation, incoming overwrite and late copy versions', async () => {
    const owner = await account(), { row } = await reserved(owner), storage = storageFixture();
    try {
      storage.put(row.upload_key, 'safe'); storage.failCopiedHead = true;
      await assert.rejects(media.complete(req(owner), row.id), /could not check/);
      assert.equal((await db.query('SELECT status FROM media_assets WHERE id=$1', [row.id])).rows[0].status, 'pending');
      assert.equal(await jobsFor(row.id), 0);
      const originalVersion = storage.objects.get(row.object_key)!.version;
      storage.put(row.upload_key, 'evil'); storage.failCopiedHead = false;
      const result = await media.resume(req(owner), row.id);
      assert.equal(result.action, 'received'); assert.equal(storage.copies, 1);
      let saved: any = (await db.query('SELECT * FROM media_assets WHERE id=$1', [row.id])).rows[0];
      assert.equal(saved.original_version_id, originalVersion);
      assert.equal(storage.versions.get(saved.original_version_id)!.toString(), 'safe');
      // A previous storage-side operation can finish after a timeout. Its new
      // current version must not replace the immutable version selected for decode.
      storage.put(row.object_key, 'late');
      await media.resume(req(owner), row.id);
      saved = (await db.query('SELECT * FROM media_assets WHERE id=$1', [row.id])).rows[0];
      assert.equal(saved.original_version_id, originalVersion);
      assert.equal(storage.versions.get(saved.original_version_id)!.toString(), 'safe');
      assert.equal(await jobsFor(row.id), 1);
    } finally { storage.restore(); }
  });

  await t.test('missing or wrong-size incoming bytes renew only the same stored reservation', async () => {
    const owner = await account(), { row } = await reserved(owner, 'audio'), storage = storageFixture();
    try {
      await db.query("UPDATE media_assets SET upload_expires_at=now()-interval '1 minute' WHERE id=$1", [row.id]);
      for (const incoming of [undefined, 'wrong size']) {
        if (incoming) storage.put(row.upload_key, incoming);
        const result = await media.resume(req(owner), row.id);
        assert.equal(result.action, 'upload');
        if (result.action !== 'upload') throw new Error('Expected renewal');
        assert.equal(result.id, row.id); assert.equal(result.byteLength, 4); assert.equal(result.contentType, 'audio/wav');
        assert.equal(result.headers['Content-Type'], 'audio/wav');
        assert.ok(new URL(result.uploadUrl).pathname.endsWith(row.upload_key));
        const saved: any = (await db.query('SELECT * FROM media_assets WHERE id=$1', [row.id])).rows[0];
        assert.ok(new Date(saved.upload_expires_at).getTime() > Date.now());
        assert.equal(saved.status, 'pending'); assert.equal(Number(saved.byte_length), 4);
      }
      assert.equal(storage.copies, 0); assert.equal(await jobsFor(row.id), 0);
      assert.equal((await db.query('SELECT count(*)::int AS count FROM media_assets WHERE account_id=$1', [owner])).rows[0].count, 1);
      storage.put(row.object_key, 'invalid original');
      await assert.rejects(media.resume(req(owner), row.id), /saved original could not be verified/);
      assert.equal(storage.copies, 0);
    } finally { storage.restore(); }
  });

  await t.test('storage denial and timeouts never become missing bytes or renewed permission', async () => {
    const owner = await account(), { row } = await reserved(owner), storage = storageFixture();
    try {
      await db.query("UPDATE media_assets SET upload_expires_at=now()-interval '1 minute' WHERE id=$1", [row.id]);
      const before: any = (await db.query('SELECT status,upload_expires_at FROM media_assets WHERE id=$1', [row.id])).rows[0];
      for (const failure of [{ $metadata: { httpStatusCode: 403 } }, { name: 'TimeoutError' }, { name: 'NotFound' }]) {
        storage.headFailure = failure;
        await assert.rejects(media.resume(req(owner), row.id), /could not check/);
        assert.deepEqual((await db.query('SELECT status,upload_expires_at FROM media_assets WHERE id=$1', [row.id])).rows[0], before);
      }
      assert.equal(await jobsFor(row.id), 0); assert.equal(storage.copies, 0);
    } finally { storage.restore(); }
  });

  await t.test('foreign owners and previously processed failures cannot reopen an upload', async () => {
    const owner = await account(), stranger = await account(), { row } = await reserved(owner), storage = storageFixture();
    try {
      await assert.rejects(media.resume(req(stranger), row.id));
      assert.equal(storage.calls.length, 0);
      await db.query("UPDATE media_assets SET status='failed',upload_expires_at=now()-interval '1 minute' WHERE id=$1", [row.id]);
      await job('process-media', { assetId: row.id });
      await assert.rejects(media.resume(req(owner), row.id), /could not be processed/);
      assert.equal((await media.list(req(owner))).items[0].uploadRecovery, undefined);
      assert.equal(storage.calls.length, 0);
      for (const property of ['derivative_key', 'duration_seconds']) {
        const another = await reserved(owner);
        await db.query(`UPDATE media_assets SET status='failed',upload_expires_at=now()-interval '1 minute',${property}=$2 WHERE id=$1`, [another.row.id, property === 'derivative_key' ? 'rendered/fixture' : 90]);
        await assert.rejects(media.resume(req(owner), another.row.id), /could not be processed/);
      }
      assert.equal(storage.calls.length, 0);
    } finally { storage.restore(); }
  });

  await t.test('incoming cleanup failure does not reverse acceptance or create another job', async () => {
    const owner = await account(), { row } = await reserved(owner), storage = storageFixture();
    try {
      storage.put(row.upload_key, 'safe'); storage.failDelete = true;
      assert.equal((await media.resume(req(owner), row.id)).action, 'received');
      assert.equal((await media.complete(req(owner), row.id)).media.status, 'uploaded');
      assert.equal(await jobsFor(row.id), 1); assert.equal(storage.copies, 1);
      assert.equal(Number((await db.query('SELECT byte_length FROM media_assets WHERE id=$1', [row.id])).rows[0].byte_length), 4);
    } finally { storage.restore(); }
  });

  await t.test('photos get a 720-pixel Data Saver rendition, and older photos are backfilled', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'matlao-test-'));
    const png = join(dir, 'tall.png');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x7a4b3a:s=2000x2500', '-frames:v', '1', '-y', png]);
    const source = await readFile(png);
    const owner = await account(), upload = await asset(owner, { status: 'uploaded', bytes: source.byteLength });
    await db.query('UPDATE media_assets SET derivative_key=NULL WHERE id=$1', [upload]);
    const put = new Map<string, Buffer>();
    const mock = t.mock.method(S3Client.prototype, 'send', async (command: any) => {
      const name = command.constructor.name, input = command.input;
      if (name === 'GetObjectCommand') { const bytes = input.Key.startsWith('originals/') ? source : put.get(input.Key)!; return { Body: { transformToByteArray: async () => new Uint8Array(bytes) } }; }
      if (name === 'PutObjectCommand') { put.set(input.Key, Buffer.from(input.Body)); return {}; }
      return {};
    });
    try {
      await processMedia(database as any, await job('process-media', { assetId: upload }));
      const ready: any = (await db.query('SELECT status,width,height,small_key,small_width,small_height FROM media_assets WHERE id=$1', [upload])).rows[0];
      assert.equal(ready.status, 'ready');
      assert.deepEqual([ready.width, ready.height], [2000, 2500]);
      assert.deepEqual([ready.small_width, ready.small_height], [SMALL_WIDTH, 900]);
      assert.match(ready.small_key, /-sm\.webp$/);
      assert.ok(put.get(ready.small_key)!.byteLength < put.get([...put.keys()].find(key => !key.endsWith('-sm.webp') && !key.endsWith('-og.jpg'))!)!.byteLength);
      // M-085: a JPEG copy of the small rendition for link previews.
      const shareKey = (await db.query('SELECT share_key FROM media_assets WHERE id=$1', [upload])).rows[0].share_key as string;
      assert.match(shareKey, /-og\.jpg$/);
      assert.deepEqual([...put.get(shareKey)!.subarray(0, 3)], [0xff, 0xd8, 0xff], 'the link-preview copy is a JPEG');
      // A photo processed before link-preview copies existed is queued once and backfilled.
      await db.query('UPDATE media_assets SET share_key=NULL WHERE id=$1', [upload]);
      assert.ok(await queueShareRenditions(database as any) >= 1);
      await queueShareRenditions(database as any);
      assert.equal((await db.query("SELECT count(*)::int AS n FROM jobs WHERE kind='share-rendition' AND payload->>'assetId'=$1", [upload])).rows[0].n, 1);
      await makeShareRendition(database as any, await job('share-rendition', { assetId: upload }));
      assert.match((await db.query('SELECT share_key FROM media_assets WHERE id=$1', [upload])).rows[0].share_key, /-og\.jpg$/);
      // An older photo without a small rendition is queued once and backfilled.
      await db.query('UPDATE media_assets SET small_key=NULL,small_width=NULL,small_height=NULL WHERE id=$1', [upload]);
      assert.ok(await queueSmallRenditions(database as any) >= 1);
      await queueSmallRenditions(database as any);
      assert.equal((await db.query("SELECT count(*)::int AS n FROM jobs WHERE kind='small-rendition' AND payload->>'assetId'=$1", [upload])).rows[0].n, 1);
      await makeSmallRendition(database as any, await job('small-rendition', { assetId: upload }));
      assert.equal((await db.query('SELECT small_width FROM media_assets WHERE id=$1', [upload])).rows[0].small_width, SMALL_WIDTH);
    } finally { mock.mock.restore(); }
  });

  await t.test('every size of a photo keeps the "made with AI" mark and nothing else of its metadata (M-162)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'matlao-test-'));
    const plain = join(dir, 'plain.jpg');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=0x7a4b3a:s=1800x1200', '-frames:v', '1', '-pix_fmt', 'yuvj420p', '-c:v', 'mjpeg', '-y', plain]);
    const jpeg = await readFile(plain);
    const xmp = (type: string) => Buffer.from(`http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmlns:dc="http://purl.org/dc/elements/1.1/" dc:creator="PRIVATE-NAME" Iptc4xmpExt:City="PRIVATE-PLACE" Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/${type}"/></rdf:RDF></x:xmpmeta>`, 'latin1');
    const withXmp = (type: string) => { const data = xmp(type), head = Buffer.from([0xff, 0xe1, 0, 0]); head.writeUInt16BE(data.length + 2, 2); return Buffer.concat([jpeg.subarray(0, 2), head, data, jpeg.subarray(2)]); };
    const MARK = 'digitalsourcetype/trainedAlgorithmicMedia';
    let source: Buffer = jpeg;
    const put = new Map<string, Buffer>();
    const mock = t.mock.method(S3Client.prototype, 'send', async (command: any) => {
      const name = command.constructor.name, input = command.input;
      if (name === 'GetObjectCommand') { const bytes = input.Key.startsWith('originals/') ? source : put.get(input.Key)!; return { Body: { transformToByteArray: async () => new Uint8Array(bytes) } }; }
      if (name === 'PutObjectCommand') { put.set(input.Key, Buffer.from(input.Body)); return {}; }
      return {};
    });
    const process = async (bytes: Buffer, origin: string) => {
      source = bytes; put.clear();
      const owner = await account(), upload = await asset(owner, { status: 'uploaded', bytes: bytes.byteLength });
      await db.query('UPDATE media_assets SET derivative_key=NULL,source=$2 WHERE id=$1', [upload, origin]);
      await processMedia(database as any, await job('process-media', { assetId: upload }));
      assert.equal((await db.query('SELECT status FROM media_assets WHERE id=$1', [upload])).rows[0].status, 'ready');
      assert.equal(put.size, 3, 'large, small and link-preview copies');
      return { upload, copies: [...put.values()].map(copy => copy.toString('latin1')) };
    };
    try {
      const marked = await process(withXmp('trainedAlgorithmicMedia'), 'upload');
      for (const copy of marked.copies) { assert.ok(copy.includes(MARK)); assert.ok(!copy.includes('PRIVATE')); }
      // A photo Matlao made itself says so although the provider's file does not.
      for (const copy of (await process(jpeg, 'ai_generated')).copies) assert.ok(copy.includes(MARK));
      // A camera photo gains nothing and loses everything, as before.
      for (const copy of (await process(withXmp('digitalCapture'), 'upload')).copies) { assert.ok(!copy.includes('digitalsourcetype')); assert.ok(!copy.includes('PRIVATE')); }
      // Copies made later from a marked size keep the mark too.
      const later = await process(withXmp('trainedAlgorithmicMedia'), 'upload');
      await db.query('UPDATE media_assets SET share_key=NULL,small_key=NULL WHERE id=$1', [later.upload]);
      await makeSmallRendition(database as any, await job('small-rendition', { assetId: later.upload }));
      await makeShareRendition(database as any, await job('share-rendition', { assetId: later.upload }));
      const keys: any = (await db.query('SELECT small_key,share_key FROM media_assets WHERE id=$1', [later.upload])).rows[0];
      for (const key of [keys.small_key, keys.share_key]) assert.ok(put.get(key)!.toString('latin1').includes(MARK));
    } finally { mock.mock.restore(); }
  });

  await t.test('clips get a first-frame poster for Explore tiles, and older clips are backfilled', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'matlao-test-'));
    const mp4 = join(dir, 'clip.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=1080x1920:d=2:r=10', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-y', mp4]);
    const source = await readFile(mp4);
    const owner = await account(), clip = await asset(owner, { kind: 'video', status: 'uploaded', bytes: source.byteLength });
    await db.query('UPDATE media_assets SET derivative_key=NULL WHERE id=$1', [clip]);
    const put = new Map<string, Buffer>();
    const mock = t.mock.method(S3Client.prototype, 'send', async (command: any) => {
      const name = command.constructor.name, input = command.input;
      if (name === 'GetObjectCommand') { const bytes = input.Key.startsWith('originals/') ? source : put.get(input.Key)!; return { Body: { transformToByteArray: async () => new Uint8Array(bytes) } }; }
      if (name === 'PutObjectCommand') { put.set(input.Key, Buffer.from(input.Body)); return {}; }
      return {};
    });
    try {
      await processMedia(database as any, await job('process-media', { assetId: clip }));
      const ready: any = (await db.query('SELECT status,small_key,small_width,small_height,share_key FROM media_assets WHERE id=$1', [clip])).rows[0];
      assert.equal(ready.status, 'ready');
      assert.match(ready.small_key, /-poster\.webp$/);
      assert.deepEqual([ready.small_width, ready.small_height], [SMALL_WIDTH, 1280]);
      assert.equal(ready.share_key, null, 'clips get no link-preview JPEG');
      assert.equal(put.get(ready.small_key)!.subarray(8, 12).toString(), 'WEBP');
      // An older clip without a poster is queued once and backfilled from its rendered MP4.
      await db.query('UPDATE media_assets SET small_key=NULL,small_width=NULL,small_height=NULL WHERE id=$1', [clip]);
      assert.ok(await queueSmallRenditions(database as any) >= 1);
      await queueSmallRenditions(database as any);
      assert.equal((await db.query("SELECT count(*)::int AS n FROM jobs WHERE kind='small-rendition' AND payload->>'assetId'=$1", [clip])).rows[0].n, 1);
      await makeSmallRendition(database as any, await job('small-rendition', { assetId: clip }));
      assert.match((await db.query('SELECT small_key FROM media_assets WHERE id=$1', [clip])).rows[0].small_key, /-poster\.webp$/);
    } finally { mock.mock.restore(); }
  });

  await t.test('a clip is shown 720 pixels across whichever way it was filmed, and never heavy (M-237)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'matlao-test-'));
    const make = (name: string, size: string, ...args: string[]) => { const path = join(dir, name); execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-f', 'lavfi', '-i', `testsrc2=s=${size}:d=4:r=10`, '-t', name === 'busy.mp4' ? '4' : '1', '-c:v', 'libx264', '-preset', 'ultrafast', ...args, '-y', path]); return path; };
    const show = async (path: string) => {
      const source = await readFile(path), owner = await account(), clip = await asset(owner, { kind: 'video', status: 'uploaded', bytes: source.byteLength });
      let shown: Buffer | undefined;
      const mock = t.mock.method(S3Client.prototype, 'send', async (command: any) => {
        if (command.constructor.name === 'GetObjectCommand') return { Body: { transformToByteArray: async () => new Uint8Array(source) } };
        if (command.constructor.name === 'PutObjectCommand' && command.input.Key.endsWith('.mp4')) shown = Buffer.from(command.input.Body);
        return {};
      });
      try { await processMedia(database as any, await job('process-media', { assetId: clip })); } finally { mock.mock.restore(); }
      const out = join(dir, 'shown.mp4'); await writeFile(out, shown!);
      const probe = await probeFile(out), picture = probe.streams.find((s: any) => s.codec_type === 'video');
      return { size: [picture.width, picture.height], colours: picture.pix_fmt, bits: shown!.byteLength * 8 };
    };
    const wide = make('wide.mp4', '1920x1080', '-pix_fmt', 'yuv420p');
    // A phone stores an upright clip lying down, with a note to turn it.
    const turned = join(dir, 'turned.mp4');
    execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-display_rotation', '90', '-i', wide, '-c', 'copy', '-y', turned]);
    assert.deepEqual((await show(turned)).size, [CLIP_SHORT_SIDE, 1280]);
    assert.deepEqual((await show(wide)).size, [1280, CLIP_SHORT_SIDE]);
    assert.deepEqual((await show(make('square.mp4', '1080x1080'))).size, [CLIP_SHORT_SIDE, CLIP_SHORT_SIDE]);
    assert.deepEqual((await show(make('tall.mp4', '1080x2400'))).size, [CLIP_SHORT_SIDE, 1600]);
    assert.deepEqual((await show(make('small.mp4', '480x854'))).size, [480, 854], 'never enlarged');
    // A newer phone's ten-bit colours would not play on many others.
    const rich = await show(make('rich.mp4', '1080x1920', '-pix_fmt', 'yuv420p10le'));
    assert.deepEqual([rich.size, rich.colours], [[CLIP_SHORT_SIDE, 1280], 'yuv420p']);
    // The busiest picture there is stays near the ceiling: four seconds at 2 Mbit/s, and the buffer once.
    const busy = await show(make('busy.mp4', '720x1280', '-vf', 'noise=alls=100:allf=t', '-pix_fmt', 'yuv420p'));
    assert.ok(busy.bits < 12_500_000, String(busy.bits));
  });

  await t.test('a file is judged by what it is, not by what its header says (M-193)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'matlao-test-'));
    const run = async (kind: string, path: string) => {
      const source = await readFile(path), owner = await account(), upload = await asset(owner, { kind, status: 'uploaded', bytes: source.byteLength });
      const mock = t.mock.method(S3Client.prototype, 'send', async (command: any) => command.constructor.name === 'GetObjectCommand' ? { Body: { transformToByteArray: async () => new Uint8Array(source) } } : {});
      try { await processMedia(database as any, await job('process-media', { assetId: upload })); } finally { mock.mock.restore(); }
      return (await db.query('SELECT duration_seconds,width,height FROM media_assets WHERE id=$1', [upload])).rows[0] as any;
    };
    // A five-second recording whose header is changed to say 90 seconds.
    const webm = join(dir, 'voice.webm');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=5', '-c:a', 'libopus', '-y', webm]);
    const bytes = await readFile(webm), at = bytes.indexOf(Buffer.from([0x44, 0x89, 0x88]));
    assert.ok(at > 0);
    bytes.writeDoubleBE(90_000, at + 3);
    await writeFile(webm, bytes);
    assert.equal(Number((await probeFile(webm)).format.duration), 90);
    const voice = await run('audio', webm);
    assert.ok(Number(voice.duration_seconds) < 6, String(voice.duration_seconds));
    // Two pictures in one file: the one that was checked is the one that is kept.
    const pair = join(dir, 'pair.mkv');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=64x64', '-f', 'lavfi', '-i', 'color=blue:s=900x900', '-map', '0', '-map', '1', '-frames:v', '1', '-c:v', 'png', '-f', 'matroska', '-y', pair]);
    const photo = await run('image', pair);
    assert.deepEqual([photo.width, photo.height], [64, 64]);
  });

  await t.test('a member past their share lets other members go first, never their own post, and not for long (M-193)', async () => {
    await db.query("UPDATE jobs SET status='completed'");
    const owner = await account(), other = await account();
    const file = await job('process-media', { assetId: await asset(owner, { status: 'uploaded' }) }) as any;
    const waits = () => othersWaiting(database as any, file, owner);
    await job('publish-post', { postId: randomUUID() });
    await job('process-media', { assetId: await asset(owner, { status: 'uploaded' }) });
    await db.query("UPDATE jobs SET status='pending',available_at=now() WHERE status<>'completed' AND id<>$1", [file.id]);
    assert.equal(await waits(), false, 'their own post and files');
    const theirs = await job('process-media', { assetId: await asset(other, { status: 'uploaded' }) }) as any;
    await db.query("UPDATE jobs SET status='pending',available_at=now() WHERE id=$1", [theirs.id]);
    assert.equal(await waits(), true);
    await db.query("UPDATE jobs SET created_at=now()-interval '11 minutes' WHERE id=$1", [file.id]);
    assert.equal(await waits(), false, 'a post gives its files 30 minutes');
    await db.query("UPDATE jobs SET status='completed'");
  });

  await t.test('an account Matlao deactivated shares no file (M-193)', async () => {
    const held = await account(), photo = await asset(held);
    await db.query("UPDATE accounts SET deactivated_at=now(),deactivated_by='moderation' WHERE id=$1", [held]);
    await assert.rejects(media.setVisibility(req(held), photo, { visibility: 'public' }), /cannot contact other members/);
  });

  await t.test('workers fetch the accepted immutable version while legacy null versions remain readable', async () => {
    for (const version of ['accepted-version', null]) {
      const owner = await account(), upload = await asset(owner, { status: 'uploaded' }), running = await job('process-media', { assetId: upload });
      await db.query('UPDATE media_assets SET original_version_id=$2 WHERE id=$1', [upload, version]);
      let observed: string | undefined;
      const sentinel = new Error('Fixture stops before decoding');
      const mock = t.mock.method(S3Client.prototype, 'send', async (command: any) => {
        assert.equal(command.constructor.name, 'GetObjectCommand');
        observed = command.input.VersionId;
        throw sentinel;
      });
      try { await assert.rejects(processMedia(database as any, running), error => error === sentinel); assert.equal(observed, version ?? undefined); }
      finally { mock.mock.restore(); }
    }
  });

  await t.test('private sources require ownership; review reads require a fresh granted identity and exact post linkage', async () => {
    const owner = await account(), stranger = await account(), staff = await account('Free');
    const narration = await asset(owner, { kind: 'audio' }), visual = await asset(owner), unrelated = await asset(owner);
    const published = await post(owner, narration, [visual], 'published');
    await assert.rejects(media.content(req(), response(), narration));
    await assert.rejects(media.content(req(stranger), response(), narration));
    assert.equal((await media.content(req(owner), response(), narration)).status, 302);
    assert.equal((await media.content(req(), response(), visual)).status, 302);
    await db.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [owner, stranger]);
    await assert.rejects(media.content(req(stranger), response(), visual));
    assert.equal((await media.content(req(), response(), visual)).status, 302);
    assert.equal((await media.content(req(owner), response(), visual)).status, 302);
    await db.query('DELETE FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [owner, stranger]);
    const portrait = await asset(owner);
    const privateLibrary = await asset(owner);
    await assert.rejects(media.content(req(), response(), portrait));
    await assert.rejects(media.content(req(), response(), privateLibrary));
    await db.query('UPDATE accounts SET portrait_asset_id=$2 WHERE id=$1', [owner, portrait]);
    assert.equal((await media.content(req(), response(), portrait)).status, 302);
    await assert.rejects(media.content(req(), response(), privateLibrary));
    await db.query('INSERT INTO account_blocks(blocker_account_id,blocked_account_id) VALUES($1,$2)', [owner, stranger]);
    await assert.rejects(media.content(req(stranger), response(), portrait));
    assert.equal((await media.content(req(owner), response(), portrait)).status, 302);
    await db.query('DELETE FROM account_blocks WHERE blocker_account_id=$1 AND blocked_account_id=$2', [owner, stranger]);
    await assert.rejects(media.content(req(staff), response(), narration, published.id));
    await db.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator')", [identities.get(staff)]);
    const reviewed = await media.content(req(staff), response(), narration, published.id);
    assert.equal(reviewed.status, 302);
    assert.equal(new URL(reviewed.url).searchParams.get('X-Amz-Expires'), '60');
    await assert.rejects(media.content(req(staff), response(), unrelated, published.id));
    await assert.rejects(media.content(req(staff), response(), unrelated));
    await db.query('DELETE FROM staff_roles WHERE identity_id=$1', [identities.get(staff)]);
    await assert.rejects(media.content(req(staff), response(), narration, published.id));
    const audit: any[] = (await db.query("SELECT * FROM audit_events WHERE action='admin.review_media_read'")).rows;
    assert.equal(audit.length, 1);
    assert.equal(audit[0].actor_id, identities.get(staff));
    assert.equal(audit[0].resource_id, narration);
    assert.equal(audit[0].metadata.postId, published.id);
    assert.ok(freshReads >= 4);
  });

  await t.test('downgraded services past the Free limit and listing videos lose public asset access without losing owner access', async () => {
    const owner = await account('Pro'), narration = await asset(owner, { kind: 'audio' });
    const fixturePost = await post(owner, narration), photo = await asset(owner), video = await asset(owner, { kind: 'video' });
    const offering = randomUUID();
    await db.query("INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id) VALUES($1::uuid,$2,$1::text,'fixture','service','Service','Description',$3)", [offering, owner, fixturePost.place]);
    await db.query("INSERT INTO offering_media(offering_id,asset_id,kind,position) VALUES($1,$2,'image',0),($1,$3,'video',1)", [offering, photo, video]);
    assert.equal((await media.content(req(), response(), video)).status, 302);
    await db.query("UPDATE accounts SET plan='Basic' WHERE id=$1", [owner]);
    await assert.rejects(media.content(req(), response(), video));
    assert.equal((await media.content(req(), response(), photo)).status, 302);
    await db.query("UPDATE accounts SET plan='Free' WHERE id=$1", [owner]);
    // M-131: Free shows its first three active services, so this one stays public.
    assert.equal((await media.content(req(), response(), photo)).status, 302);
    for (let n = 0; n < 3; n++) {
      const older = randomUUID();
      await db.query("INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id,created_at) VALUES($1::uuid,$2,$1::text,'fixture','service','Older','Description',$3,now() - interval '1 day')", [older, owner, fixturePost.place]);
    }
    await assert.rejects(media.content(req(), response(), photo));
    assert.equal((await media.content(req(owner), response(), video)).status, 302);
  });

  await t.test('expiry sweep is bounded and preserves the reservation charge', async () => {
    const owner = await account();
    for (let n = 0; n < 103; n++) await asset(owner, { status: 'pending', expires: new Date(Date.now() - 1000) });
    const active = await asset(owner, { status: 'pending' });
    assert.equal(await expirePendingUploads(database), 100);
    // One expired reservation from the first test is also eligible; every sweep is capped.
    assert.ok(await expirePendingUploads(database) <= 100);
    const remaining: any = (await db.query('SELECT status FROM media_assets WHERE id=$1', [active])).rows[0];
    assert.equal(remaining.status, 'pending');
    const retained: any = (await db.query('SELECT sum(byte_length)::int AS bytes FROM media_assets WHERE account_id=$1', [owner])).rows[0];
    assert.equal(retained.bytes, 1040);
  });

  await t.test('an expired upload fails its dependent post once with a useful diagnostic', async () => {
    const owner = await account(), narration = await asset(owner, { kind: 'audio', status: 'pending', expires: new Date(Date.now() - 1000) });
    const pending = await post(owner, narration), queued = await job('publish-post', { postId: pending.id });
    let error: unknown;
    try { await publishPost(database as any, queued); } catch (failure) { error = failure; }
    assert.ok(error instanceof Error && /expired/.test(error.message));
    await failJob(database as any, queued, error);
    const saved: any = (await db.query('SELECT status,processing_message FROM posts WHERE id=$1', [pending.id])).rows[0];
    assert.equal(saved.status, 'failed');
    assert.ok(saved.processing_message.includes(queued.id));
    assert.equal((await db.query('SELECT status FROM jobs WHERE id=$1', [queued.id])).rows[0].status, 'failed');
  });

  await t.test('files refused within the last hour are counted from the saved jobs, and only those (M-172)', async () => {
    const owner = await account(), sent: string[] = [];
    await db.query("UPDATE jobs SET updated_at=now()-interval '2 hours' WHERE status='failed'");
    // Failures for another reason, or of another kind of job, do not count.
    for (const [kind, reason] of [['process-media', 'processing_error'], ['process-media', 'invalid_media'], ['publish-post', 'file_refused']]) {
      const other = await job(kind, { assetId: owner });
      await db.query("UPDATE jobs SET status='failed',last_error=$2 WHERE id=$1", [other.id, reason + ': x']);
    }
    const alerts = { send: async (_key: string, text: string) => { sent.push(text); return true; } };
    const refuse = async () => {
      const file = await asset(owner, { kind: 'audio', status: 'uploaded' }), queued = await job('process-media', { assetId: file });
      await failJob(database as any, { ...queued, attempts: 3 }, new UnusableMedia('The recording has no decodable audio.'), { alerts } as any);
      await new Promise(resolve => setTimeout(resolve, 50));
      assert.equal((await db.query('SELECT status FROM media_assets WHERE id=$1', [file])).rows[0].status, 'failed');
    };
    await refuse(); await refuse();
    assert.equal(sent.length, 0);
    await refuse();
    assert.equal(sent.length, 1);
    assert.match(sent[0], /refused 3 uploaded files/);
  });

  await t.test('a post held back by its own voice note alerts nobody, one that Matlao left waiting does (M-172)', async () => {
    const owner = await account(), sent: string[] = [];
    await db.query("UPDATE jobs SET updated_at=now()-interval '2 hours' WHERE status='failed'");
    const alerts = { send: async (_key: string, text: string) => { sent.push(text); return true; } };
    const fail = async (narration: string, before?: string) => {
      const held = await post(owner, narration), queued = await job('publish-post', { postId: held.id });
      if (before) await db.query(before, [held.id]);
      const error = await publishPost(database as any, queued).then(() => null, (failure: unknown) => failure);
      assert.ok(error instanceof Error);
      await failJob(database as any, queued, error, { alerts } as any);
      await new Promise(resolve => setTimeout(resolve, 50));
      assert.equal((await db.query('SELECT status FROM posts WHERE id=$1', [held.id])).rows[0].status, 'failed');
    };
    const short = await asset(owner, { kind: 'audio' });
    await db.query('UPDATE media_assets SET duration_seconds=12 WHERE id=$1', [short]);
    await fail(short);
    await fail(await asset(owner, { kind: 'audio', status: 'failed' }));
    assert.deepEqual(sent, []);
    await fail(await asset(owner, { kind: 'audio', status: 'uploaded' }), "UPDATE posts SET created_at=now()-interval '31 minutes' WHERE id=$1");
    assert.equal(sent.length, 1);
    assert.match(sent[0], /publish-post job failed permanently/);
  });

  await t.test('non-expiring media dependencies also have a finite wait', async () => {
    const owner = await account(), narration = await asset(owner, { kind: 'audio', status: 'uploaded' });
    const pending = await post(owner, narration), queued = await job('publish-post', { postId: pending.id });
    await db.query("UPDATE posts SET created_at=now()-interval '31 minutes' WHERE id=$1", [pending.id]);
    let error: unknown;
    try { await publishPost(database as any, queued); } catch (failure) { error = failure; }
    assert.ok(error instanceof Error && /30 minutes/.test(error.message));
    await failJob(database as any, queued, error);
    assert.equal((await db.query('SELECT status FROM posts WHERE id=$1', [pending.id])).rows[0].status, 'failed');
  });

  await t.test('with automatic articles off the post still goes live, staff write its article, and nothing is fabricated (M-025)', async () => {
    const owner = await account(), narration = await asset(owner, { kind: 'audio' }), visual = await asset(owner);
    const pending = await post(owner, narration, [visual]), queued = await job('publish-post', { postId: pending.id });
    await publishPost(database as any, queued);
    const saved: any = (await db.query('SELECT status,article,article_status,narration_transcript,narration_visibility FROM posts WHERE id=$1', [pending.id])).rows[0];
    assert.equal(saved.status, 'published');
    assert.equal(saved.article_status, 'needs_staff');
    assert.equal(saved.article, null);
    assert.equal(saved.narration_transcript, null);
    assert.equal(saved.narration_visibility, 'private');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM jobs WHERE kind='write-article' AND payload->>'postId'=$1", [pending.id])).rows[0].n, 0);
  });

  await t.test('the worker makes an AI photo, stores it like an upload and hands it to the media pipeline (M-030)', async () => {
    const owner = await account();
    await db.query('UPDATE accounts SET managed=true WHERE id=$1', [owner]);
    const id = randomUUID();
    await db.query(`INSERT INTO media_assets(id,account_id,kind,file_name,object_key,upload_key,content_type,byte_length,upload_expires_at,source,generation_prompt,generation_options)
      VALUES($1,$2,'image','ai.png',$3,$4,'image/png',4000000,now()+interval '7 days','ai_generated','A realistic photo of short locs in Cape Coast at golden hour.','{"size":"1024x1024","quality":"high"}')`,
    [id, owner, `originals/${owner}/${id}`, `incoming/${owner}/${id}`]);
    let stored = '';
    const generator = { generate: async (request: any) => { assert.equal(request.size, '1024x1024'); return { bytes: new Uint8Array(5000), contentType: 'image/png', model: 'gpt-image-2.5-flare', inputTokens: 100, outputTokens: 6000 }; } };
    await generateImage(database as any, await job('generate-image', { assetId: id }), { generator, store: async (key: string) => { stored = key; } });
    assert.equal(stored, `originals/${owner}/${id}`);
    const saved: any = (await db.query('SELECT status,byte_length,generation_model,generation_tokens FROM media_assets WHERE id=$1', [id])).rows[0];
    assert.deepEqual([saved.status, Number(saved.byte_length), saved.generation_model, saved.generation_tokens], ['uploaded', 5000, 'gpt-image-2.5-flare', 6100]);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM jobs WHERE kind='process-media' AND payload->>'assetId'=$1", [id])).rows[0].n, 1);
    // Without a key the job waits for the operator instead of failing.
    const other = randomUUID();
    await db.query(`INSERT INTO media_assets(id,account_id,kind,file_name,object_key,upload_key,content_type,byte_length,upload_expires_at,source,generation_prompt)
      VALUES($1,$2,'image','ai.png',$3,$4,'image/png',4000000,now()+interval '7 days','ai_generated','Another realistic photo prompt for testing.')`, [other, owner, `originals/${owner}/${other}`, `incoming/${owner}/${other}`]);
    const waiting = await job('generate-image', { assetId: other });
    const failure = await generateImage(database as any, waiting, { generator: null, store: async () => {} }).catch(error => error);
    assert.match(failure.message, /OPENAI_API_KEY/);
    await failJob(database as any, waiting, failure);
    assert.equal((await db.query('SELECT status FROM jobs WHERE id=$1', [waiting.id])).rows[0].status, 'blocked');
    assert.equal((await db.query('SELECT status FROM media_assets WHERE id=$1', [other])).rows[0].status, 'pending');
  });

  await t.test('a provider limit or empty credit pauses the article and resumes it by itself (M-027)', async () => {
    const words = (count: number) => Array.from({ length: count }, (_, index) => 'word' + index).join(' ');
    const readNarration = async () => new Uint8Array([1, 2, 3]);
    const owner = await account();
    const paused = await post(owner, await asset(owner, { kind: 'audio' }), [await asset(owner)]);
    await db.query("UPDATE posts SET status='published',article_status='writing' WHERE id=$1", [paused.id]);
    const limited = { transcribe: async () => { throw new ProviderLimitError('openai', 'credit', 'OpenAI credit has run out.'); }, write: async () => ({ article: '', grounded: false }) };
    const queued = await job('write-article', { postId: paused.id }, 3);
    // Even on the last attempt, a limit never hands the article to staff.
    const failure = await writeLiveArticle(database as any, queued, { enrichment: limited as any, readNarration }).catch(error => error);
    assert.ok(failure instanceof ProviderLimitError);
    await failJob(database as any, queued, failure);
    const waiting: any = (await db.query("SELECT status,attempts,payload,available_at>now()+interval '4 minutes' AS later FROM jobs WHERE id=$1", [queued.id])).rows[0];
    assert.equal(waiting.status, 'pending');
    assert.equal(waiting.attempts, 2, 'the paused try does not count');
    assert.equal(waiting.payload.limitPauses, 1);
    assert.equal(waiting.later, true);
    assert.equal((await db.query('SELECT article_status FROM posts WHERE id=$1', [paused.id])).rows[0].article_status, 'writing');
    const notice: any = (await db.query("SELECT value FROM platform_settings WHERE key='provider_limit'")).rows[0].value;
    assert.equal(notice.provider, 'openai');
    assert.equal(notice.reason, 'credit');
    assert.deepEqual([0, 1, 2, 3, 9].map(limitBackoffMinutes), [5, 10, 20, 30, 30]);

    // Credit restored: the next try writes the article and clears the notice.
    const restored = { transcribe: async () => 'A spoken explanation of the knotless braids.', write: async () => ({ article: words(320), grounded: true }) };
    await writeLiveArticle(database as any, await job('write-article', { postId: paused.id }, 2), { enrichment: restored as any, readNarration });
    assert.equal((await db.query('SELECT article_status FROM posts WHERE id=$1', [paused.id])).rows[0].article_status, 'ready');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM platform_settings WHERE key='provider_limit'")).rows[0].n, 0);

    // Jobs blocked by a missing key are tried again after a few minutes.
    const blocked = randomUUID();
    await db.query("INSERT INTO jobs(id,kind,payload,status,attempts,updated_at) VALUES($1,'write-article',$2,'blocked',1,now()-interval '10 minutes')", [blocked, JSON.stringify({ postId: paused.id })]);
    assert.ok(await resumeBlockedJobs(database as any) >= 1);
    assert.equal((await db.query('SELECT status FROM jobs WHERE id=$1', [blocked])).rows[0].status, 'pending');
    await db.query('DELETE FROM jobs WHERE id=$1', [blocked]);
  });

  await t.test('automatic articles: the post goes live first, the AI article follows, and staff write anything thin or failing', async () => {
    const words = (count: number) => Array.from({ length: count }, (_, index) => 'word' + index).join(' ');
    const fake = (article: string, grounded = true, failure?: Error) => ({
      transcribe: async () => { if (failure) throw failure; return 'A spoken explanation of the knotless braids.'; },
      write: async (source: any) => { assert.equal(source.privateContext, ''); assert.match(source.transcript, /knotless/); return { article, grounded }; },
    });
    const readNarration = async () => new Uint8Array([1, 2, 3]);
    const owner = await account();

    const live = await post(owner, await asset(owner, { kind: 'audio' }), [await asset(owner)], 'processing', 'public');
    // Publish first, then write: both steps run as the worker would (M-023).
    const goLive = async (id: string, enrichment: any, attempts = 1) => {
      await publishPost(database as any, await job('publish-post', { postId: id }), { enrichment, readNarration });
      return writeLiveArticle(database as any, await job('write-article', { postId: id }, attempts), { enrichment, readNarration });
    };
    await publishPost(database as any, await job('publish-post', { postId: live.id }), { enrichment: fake(words(320)), readNarration });
    const early: any = (await db.query('SELECT status,article,article_status FROM posts WHERE id=$1', [live.id])).rows[0];
    assert.equal(early.status, 'published');
    assert.equal(early.article, null);
    assert.equal(early.article_status, 'writing');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM jobs WHERE kind='write-article' AND payload->>'postId'=$1", [live.id])).rows[0].n, 1);
    const liveNotice: any = (await db.query("SELECT body FROM notifications WHERE post_id=$1 AND kind='post_published'", [live.id])).rows[0];
    assert.match(liveNotice.body, /being written/);
    await writeLiveArticle(database as any, await job('write-article', { postId: live.id }), { enrichment: fake(words(320)), readNarration });
    // M-146: past the plan's monthly articles a post still goes live, without one and without waiting for staff.
    const plans = structuredClone(DEFAULT_PLAN_SETTINGS); for (const entry of Object.values(plans.plans)) entry.allowances.articleGenerations = 1;
    const before = (await db.query("SELECT value FROM commercial_settings WHERE key='plans'")).rows[0] as any;
    await db.query("INSERT INTO commercial_settings(key,value) VALUES('plans',$1::jsonb) ON CONFLICT (key) DO UPDATE SET value=excluded.value", [JSON.stringify(plans)]);
    const over = await post(owner, await asset(owner, { kind: 'audio' }), [await asset(owner)], 'processing', 'public');
    await publishPost(database as any, await job('publish-post', { postId: over.id }), { enrichment: fake(words(320)), readNarration });
    const overRow: any = (await db.query('SELECT status,article_status,processing_message FROM posts WHERE id=$1', [over.id])).rows[0];
    assert.deepEqual([overRow.status, overRow.article_status], ['published', null]);
    assert.match(overRow.processing_message, /AI-written articles for this month are used \(1\)/);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM jobs WHERE kind='write-article' AND payload->>'postId'=$1", [over.id])).rows[0].n, 0);
    if (before) await db.query("UPDATE commercial_settings SET value=$1::jsonb WHERE key='plans'", [JSON.stringify(before.value)]);
    else await db.query("DELETE FROM commercial_settings WHERE key='plans'");
    const published: any = (await db.query('SELECT status,article_origin,article_status,narration_transcript,article FROM posts WHERE id=$1', [live.id])).rows[0];
    assert.equal(published.status, 'published');
    assert.equal(published.article_status, 'ready');
    assert.equal(published.article_origin, 'ai_assisted');
    assert.match(published.narration_transcript, /knotless/);
    const notice: any = (await db.query("SELECT title,body FROM notifications WHERE post_id=$1 AND kind='article_ready'", [live.id])).rows[0];
    assert.match(notice.body, /check it/);
    // The article is the AI writer's action, with no staff member attached.
    const aiVersion: any = (await db.query("SELECT source,actor_identity_id FROM article_versions WHERE post_id=$1", [live.id])).rows[0];
    assert.equal(aiVersion.source, 'ai');
    assert.equal(aiVersion.actor_identity_id, null);

    for (const enrichment of [fake(words(120)), fake(words(400), false), fake('<p>' + words(400) + '</p>')]) {
      const thin = await post(owner, await asset(owner, { kind: 'audio' }), [await asset(owner)]);
      await goLive(thin.id, enrichment);
      const held: any = (await db.query('SELECT status,article,article_status,narration_transcript FROM posts WHERE id=$1', [thin.id])).rows[0];
      assert.equal(held.status, 'published', 'the post stays live while staff write the article');
      assert.equal(held.article, null);
      assert.equal(held.article_status, 'needs_staff');
      assert.match(held.narration_transcript, /knotless/);
    }

    const outage = await post(owner, await asset(owner, { kind: 'audio' }), [await asset(owner)]);
    const broken = fake(words(400), true, new Error('provider down'));
    await assert.rejects(goLive(outage.id, broken, 1), /provider down/);
    assert.equal((await db.query('SELECT status,article_status FROM posts WHERE id=$1', [outage.id])).rows[0].article_status, 'writing');
    await writeLiveArticle(database as any, await job('write-article', { postId: outage.id }, 3), { enrichment: broken, readNarration });
    const stalled: any = (await db.query('SELECT status,article_status FROM posts WHERE id=$1', [outage.id])).rows[0];
    assert.equal(stalled.status, 'published');
    assert.equal(stalled.article_status, 'needs_staff');

    // The cost ledger records which services ran and an estimate at the admin's prices.
    const costed = await post(owner, await asset(owner, { kind: 'audio' }), [await asset(owner)]);
    const labelled = { ...fake(words(330)), labels: { transcribeProvider: 'openai', transcribeModel: 'gpt-transcribe', writerProvider: 'anthropic', writerModel: 'claude-opus-5-5' } };
    labelled.write = async () => ({ article: words(330), grounded: true, usage: { inputTokens: 1000000, outputTokens: 0 } }) as any;
    await goLive(costed.id, labelled);
    const run: any = (await db.query('SELECT outcome,writer_provider,writer_model,input_tokens,estimated_cost_usd FROM article_runs WHERE post_id=$1', [costed.id])).rows[0];
    assert.equal(run.outcome, 'published');
    assert.equal(run.writer_model, 'claude-opus-5-5');
    assert.ok(Number(run.estimated_cost_usd) >= 4 && Number(run.estimated_cost_usd) < 4.1);

    await reportArticleServices(database as any, { MATLAO_AUTO_ARTICLES: 'true', OPENAI_API_KEY: 'secret-test-key' });
    const status: any = (await db.query("SELECT value FROM platform_settings WHERE key='article_worker'")).rows[0].value;
    assert.deepEqual(status.writers, { openai: true, anthropic: false });
    assert.ok(!JSON.stringify(status).includes('secret-test-key'));

    // Staff regeneration rewrites from the stored transcript with staff keywords, and
    // keeps the current article when the writer cannot ground a new one.
    let seen: any;
    const rewriter = (text: string, grounded = true) => ({ transcribe: async () => { throw new Error('must not transcribe again'); }, write: async (source: any) => { seen = source; return { article: text, grounded, keywords: ['ai keyword'] }; } });
    await db.query("UPDATE posts SET article_regeneration='pending' WHERE id=$1", [live.id]);
    await regenerateArticle(database as any, await job('regenerate-article', { postId: live.id, keywords: ['staff keyword'] } as any), { enrichment: rewriter(words(350)) });
    assert.deepEqual(seen.keywords, ['staff keyword']);
    assert.match(seen.transcript, /knotless/);
    const rewritten: any = (await db.query('SELECT article,article_keywords,article_regeneration FROM posts WHERE id=$1', [live.id])).rows[0];
    assert.equal(rewritten.article_regeneration, 'done');
    assert.deepEqual(rewritten.article_keywords, ['staff keyword']);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM article_versions WHERE post_id=$1 AND source='regenerated'", [live.id])).rows[0].n, 1);
    await db.query("UPDATE posts SET article_regeneration='pending' WHERE id=$1", [live.id]);
    await regenerateArticle(database as any, await job('regenerate-article', { postId: live.id }), { enrichment: rewriter(words(40)) });
    const kept: any = (await db.query('SELECT article,article_regeneration FROM posts WHERE id=$1', [live.id])).rows[0];
    assert.equal(kept.article, rewritten.article);
    assert.equal(kept.article_regeneration, 'failed');

    // Curated accounts publish without narration, from captions, media descriptions and
    // hashtags, on their original date (M-020).
    const curatedOwner = await account();
    await db.query('UPDATE accounts SET managed=true WHERE id=$1', [curatedOwner]);
    const photo = await asset(curatedOwner);
    const curatedPost = await post(curatedOwner, null as any, [photo]);
    const original = new Date(Date.now() - 250 * 86400000);
    await db.query("UPDATE posts SET caption='Knotless braids',hashtags=ARRAY['knotless'],requested_published_at=$2 WHERE id=$1", [curatedPost.id, original]);
    await db.query("UPDATE post_media SET description='Side view of knotless braids' WHERE post_id=$1", [curatedPost.id]);
    let curatedSource: any;
    const silentWriter = { transcribe: async () => { throw new Error('no audio to transcribe'); }, write: async (source: any) => { curatedSource = source; return { article: words(320), grounded: true }; } };
    await publishPost(database as any, await job('publish-post', { postId: curatedPost.id }), { enrichment: silentWriter, readNarration: async () => { throw new Error('no narration'); } });
    await writeLiveArticle(database as any, await job('write-article', { postId: curatedPost.id }), { enrichment: silentWriter, readNarration: async () => { throw new Error('no narration'); } });
    const curatedLive: any = (await db.query('SELECT status,published_at,narration_transcript FROM posts WHERE id=$1', [curatedPost.id])).rows[0];
    assert.equal(curatedLive.status, 'published');
    assert.equal(new Date(curatedLive.published_at).toISOString(), original.toISOString());
    assert.equal(curatedLive.narration_transcript, null);
    assert.equal(curatedSource.transcript, '');
    assert.deepEqual(curatedSource.mediaDescriptions, ['Side view of knotless braids']);
    assert.deepEqual(curatedSource.hashtags, ['knotless']);
    // An ordinary account without narration still fails.
    const plainOwner = await account();
    const unnarrated = await post(plainOwner, null as any, [await asset(plainOwner)]);
    await assert.rejects(publishPost(database as any, await job('publish-post', { postId: unnarrated.id }), { enrichment: silentWriter, readNarration }), /minimum duration/);

    const previous = process.env.MATLAO_AUTO_ARTICLES;
    process.env.MATLAO_AUTO_ARTICLES = 'yes';
    try {
      const misconfigured = await post(owner, await asset(owner, { kind: 'audio' }), [await asset(owner)]);
      await assert.rejects(publishPost(database as any, await job('publish-post', { postId: misconfigured.id })), /must be true or false/);
    } finally {
      if (previous === undefined) delete process.env.MATLAO_AUTO_ARTICLES; else process.env.MATLAO_AUTO_ARTICLES = previous;
    }
  });

  await t.test('the AI’s words and its creator’s corrections are both kept, and both reach the article that starts after them (M-233)', async () => {
    const words = (count: number) => Array.from({ length: count }, (_, index) => 'word' + index).join(' ');
    const readNarration = async () => new Uint8Array([1, 2, 3]), owner = await account(), other = await account();
    const transcripts = new TranscriptService(database as any), content = new ContentService(database as any);
    const actor = (id: string) => ({ accountId: id, identityId: identities.get(id)!, plan: 'Pro', displayName: 'Fixture member', kind: 'personal' }) as any;
    const heard = 'I did these naughtless braids in Ocean, call me on 020.', corrected = 'I did these knotless braids in Osu.';
    const labels = { transcribeProvider: 'openai', transcribeModel: 'gpt-transcribe', writerProvider: 'openai', writerModel: 'w' };
    const seen: any[] = [];
    let listened = 0, during: (() => Promise<unknown>) | null = null;
    const ai = { labels, transcribe: async () => { listened++; return heard; }, write: async (source: any) => { seen.push(source); await during?.(); during = null; return { article: words(320), grounded: true }; } } as any;
    const kinds = async (id: string) => (await db.query("SELECT v.source,v.transcript FROM transcript_versions v JOIN posts p ON p.narration_asset_id=v.asset_id WHERE p.id=$1 ORDER BY v.created_at NULLS FIRST", [id])).rows.map((row: any) => [row.source, row.transcript]);
    const read = async (id: string) => (await content.getPost(id, owner)).post as any;
    const version = async (id: string) => (await read(id)).version as number;
    const mark = async (id: string) => (await transcripts.read(actor(owner), id)).mark;

    // In Studio, before there is a post: heard once, and only by its owner.
    const recording = await asset(owner, { kind: 'audio' });
    assert.deepEqual(await transcripts.heard(actor(owner), recording), { state: 'none' });
    await assert.rejects(transcripts.listen(actor(other), recording), /not found/);
    await assert.rejects(transcripts.heard(actor(other), recording), /not found/);
    assert.deepEqual(await transcripts.listen(actor(owner), recording), { state: 'working' });
    assert.deepEqual(await transcripts.listen(actor(owner), recording), { state: 'working' });
    assert.equal((await db.query("SELECT count(*)::int AS n FROM jobs WHERE kind='transcribe-narration' AND payload->>'assetId'=$1", [recording])).rows[0].n, 1);
    await transcribeNarration(database as any, await job('transcribe-narration', { assetId: recording }), { enrichment: ai, readNarration });
    await transcribeNarration(database as any, await job('transcribe-narration', { assetId: recording }), { enrichment: ai, readNarration });
    assert.equal(listened, 1);
    assert.deepEqual(await transcripts.heard(actor(owner), recording), { state: 'ready', transcript: heard });
    assert.ok(Number((await db.query('SELECT estimated_cost_usd AS cost FROM transcript_versions WHERE asset_id=$1', [recording])).rows[0].cost) > 0, 'the cost counts towards the month');

    // Corrected before posting: the article gets both, and nothing is heard twice.
    const first = await post(owner, recording, [await asset(owner)], 'processing', 'public');
    await db.query('UPDATE posts SET creator_transcript=$2 WHERE id=$1', [first.id, corrected]);
    await keepVersion(database as any, first.id, recording, 'creator', corrected, identities.get(owner)!);
    await publishPost(database as any, await job('publish-post', { postId: first.id }), { enrichment: ai, readNarration });
    assert.equal((await read(first.id)).narration.transcript, corrected);
    // Corrected again while the writer works: that article is not changed under way, and its author is told it is older.
    during = async () => transcripts.correct(actor(owner), first.id, { mark: await mark(first.id), transcript: corrected + ' It took five hours.' });
    await writeLiveArticle(database as any, await job('write-article', { postId: first.id }), { enrichment: ai, readNarration });
    assert.equal(listened, 1);
    assert.deepEqual([seen[0].transcript, seen[0].correctedTranscript], [heard, corrected]);
    const live = await read(first.id);
    assert.equal(live.narration.transcript, corrected + ' It took five hours.', 'the correction is not overwritten by the article job');
    assert.equal(live.words.writtenBy, 'creator');
    assert.equal(live.words.articleBehind, true);
    const used: any = (await db.query('SELECT o.transcript AS original,t.transcript AS shown FROM article_versions a JOIN transcript_versions o ON o.id=a.original_transcript_id JOIN transcript_versions t ON t.id=a.transcript_id WHERE a.post_id=$1', [first.id])).rows[0];
    assert.deepEqual([used.original, used.shown], [heard, corrected]);
    assert.deepEqual(await kinds(first.id), [['ai', heard], ['creator', corrected], ['creator', corrected + ' It took five hours.']]);
    const everyone: any = (await content.getPost(first.id, other)).post;
    assert.equal(everyone.narration.transcript, corrected + ' It took five hours.');
    assert.equal(everyone.words, undefined);
    assert.equal(JSON.stringify(everyone).includes('naughtless'), false, 'what the AI misheard is never shown to others');
    await assert.rejects(transcripts.read(actor(other), first.id), /not found/);
    await assert.rejects(transcripts.correct(actor(other), first.id, { mark: '', transcript: 'x' }), /not found/);
    await assert.rejects(transcripts.rewriteArticle(actor(other), first.id, { version: 1 }), /not found/);

    // A new article only when its creator asks, and never over one they changed meanwhile.
    await db.query("UPDATE posts SET creator_locked_at=now() WHERE id=$1", [first.id]);
    await assert.rejects(transcripts.rewriteArticle(actor(owner), first.id, { version: 1 }), /changed in another tab/);
    await transcripts.rewriteArticle(actor(owner), first.id, { version: await version(first.id) });
    await assert.rejects(transcripts.rewriteArticle(actor(owner), first.id, { version: await version(first.id) }), /already being written/);
    assert.equal((await read(first.id)).words.articleRewriting, true);
    const asked = async () => ((await db.query("SELECT payload FROM jobs WHERE kind='regenerate-article' AND payload->>'postId'=$1 ORDER BY created_at DESC LIMIT 1", [first.id])).rows[0] as any).payload;
    const mine = words(310) + ' mine';
    during = async () => content.editArticle(actor(owner), first.id, { version: await version(first.id), article: mine });
    await regenerateArticle(database as any, await job('regenerate-article', await asked()), { enrichment: ai });
    const stayed = await read(first.id);
    assert.equal(stayed.article, mine);
    assert.deepEqual([stayed.words.articleBehind, stayed.words.articleRewriteFailed], [true, true]);
    await transcripts.rewriteArticle(actor(owner), first.id, { version: stayed.version });
    assert.equal((await db.query("SELECT count(*)::int AS n FROM usage_events WHERE event_key LIKE $1", ['post:' + first.id + ':ai-rewrite:%'])).rows[0].n, 1, 'trying again uses one article of the month');
    await regenerateArticle(database as any, await job('regenerate-article', await asked()), { enrichment: ai });
    const fresh = await read(first.id);
    assert.equal(fresh.article, words(320));
    assert.equal(fresh.articleApprovedAt, undefined, 'the new one is theirs to check');
    assert.equal(fresh.words.articleBehind, undefined);
    assert.equal(seen.at(-1).correctedTranscript, corrected + ' It took five hours.');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM article_versions WHERE post_id=$1 AND article=$2', [first.id, mine])).rows[0].n, 1, 'the article before it is kept');
    await assert.rejects(transcripts.rewriteArticle(actor(owner), first.id, { version: fresh.version }), /already uses your newest words/);

    // A post from before versions were kept: its text becomes the original at the first correction, without a time.
    const old = await post(owner, await asset(owner, { kind: 'audio' }), [await asset(owner)], 'published', 'public');
    await db.query("UPDATE posts SET narration_transcript=$2,article='Old',article_origin='ai_assisted',article_status='ready' WHERE id=$1", [old.id, heard]);
    const before = await mark(old.id);
    await transcripts.correct(actor(owner), old.id, { mark: before, transcript: corrected });
    await transcripts.correct(actor(owner), old.id, { mark: before, transcript: corrected });
    await assert.rejects(transcripts.correct(actor(owner), old.id, { mark: before, transcript: 'Other words.' }), /changed since/);
    await assert.rejects(transcripts.correct(actor(owner), old.id, { mark: before, transcript: '  ' }), /must contain/);
    assert.deepEqual(await kinds(old.id), [['ai', heard], ['creator', corrected]]);
    const page = await transcripts.read(actor(owner), old.id);
    assert.deepEqual([page.transcript, page.original?.transcript, page.original?.createdAt], [corrected, heard, null]);

    // A new article that failed for staff cost the creator nothing yet, so nothing says that trying is free.
    await db.query("UPDATE posts SET article_regeneration='failed' WHERE id=$1", [old.id]);
    assert.deepEqual(await read(old.id).then(({ words }) => [words.articleBehind, words.articleRewriteFailed]), [true, undefined]);

    // Staff published other words than the creator had typed: those are the ones an article follows.
    const reviewed = await post(owner, await asset(owner, { kind: 'audio' }), [await asset(owner)], 'published', 'public');
    await db.query('UPDATE posts SET creator_transcript=$2,narration_transcript=$3 WHERE id=$1', [reviewed.id, heard, corrected]);
    assert.equal((await articleWords(database as any, reviewed.id)).transcript, corrected);
    await keepVersion(database as any, reviewed.id, (await db.query<{ id: string }>('SELECT narration_asset_id AS id FROM posts WHERE id=$1', [reviewed.id])).rows[0]!.id, 'creator', heard, identities.get(owner)!);
    await db.query("UPDATE posts SET article='New',article_origin='ai_assisted',article_status='ready' WHERE id=$1", [reviewed.id]);
    assert.equal((await read(reviewed.id)).words.articleBehind, undefined, 'no new article is offered for words that are not shown');
    await transcripts.correct(actor(owner), reviewed.id, { mark: await mark(reviewed.id), transcript: 'Newest words.' });
    assert.deepEqual((await kinds(reviewed.id)).map(([, text]) => text).sort(), [heard, corrected, 'Newest words.'].sort(), 'both earlier texts are kept');

    // The service is out of credit for a while and then goes on: pressing again never starts a second one beside it.
    const paused = await asset(owner, { kind: 'audio' });
    await transcripts.listen(actor(owner), paused);
    await db.query("UPDATE jobs SET payload=payload||'{\"limitPauses\":1}'::jsonb WHERE kind='transcribe-narration' AND payload->>'assetId'=$1", [paused]);
    assert.deepEqual(await transcripts.heard(actor(owner), paused), { state: 'unavailable' });
    await db.query("UPDATE jobs SET status='running' WHERE kind='transcribe-narration' AND payload->>'assetId'=$1", [paused]);
    assert.deepEqual(await transcripts.listen(actor(owner), paused), { state: 'working' });
    assert.equal((await db.query("SELECT count(*)::int AS n FROM jobs WHERE kind='transcribe-narration' AND payload->>'assetId'=$1", [paused])).rows[0].n, 1);
    const listening = await post(owner, paused, [await asset(owner)], 'published', 'public');
    const writing = await job('write-article', { postId: listening.id });
    await assert.rejects(transcribeNarration(database as any, await job('transcribe-narration', { assetId: paused }), { enrichment: ai, readNarration }), /Waiting for the article/);
    await db.query("UPDATE jobs SET status='completed' WHERE id=$1", [writing.id]);

    // Nobody speaks.
    const quiet = await asset(owner, { kind: 'audio' }), quietJob = await job('transcribe-narration', { assetId: quiet });
    await transcribeNarration(database as any, quietJob, { enrichment: { ...ai, transcribe: async () => '[Music]' }, readNarration });
    assert.deepEqual(await transcripts.heard(actor(owner), quiet), { state: 'no_speech' });
    const silent = await post(owner, quiet, [await asset(owner)], 'processing', 'public'), soFar = listened;
    await publishPost(database as any, await job('publish-post', { postId: silent.id }), { enrichment: ai, readNarration });
    await writeLiveArticle(database as any, await job('write-article', { postId: silent.id }), { enrichment: ai, readNarration });
    assert.equal(listened, soFar, 'a recording without a voice is not listened to again');
  });

  await t.test('the words show while the article is written, are paid for once, and a voice note without a voice tells its author (M-221)', async () => {
    const owner = await account(), readNarration = async () => new Uint8Array([1, 2, 3]);
    const labels = { transcribeProvider: 'openai', transcribeModel: 'gpt-transcribe', writerProvider: 'anthropic', writerModel: 'claude-opus-5-5' };
    const spoken = await post(owner, await asset(owner, { kind: 'audio' }), [await asset(owner)], 'processing', 'public');
    let transcriptions = 0;
    const down = { labels, transcribe: async () => { transcriptions++; return 'I did these knotless braids at home on Sunday.'; }, write: async () => { throw new Error('writer down'); } };
    await publishPost(database as any, await job('publish-post', { postId: spoken.id }), { enrichment: down as any, readNarration });
    const first = await job('write-article', { postId: spoken.id });
    await assert.rejects(writeLiveArticle(database as any, first, { enrichment: down as any, readNarration }), /writer down/);
    const waiting: any = (await db.query('SELECT article_status,narration_transcript FROM posts WHERE id=$1', [spoken.id])).rows[0];
    assert.deepEqual([waiting.article_status, waiting.narration_transcript], ['writing', 'I did these knotless braids at home on Sunday.']);
    const payload = ((await db.query('SELECT payload FROM jobs WHERE id=$1', [first.id])).rows[0] as any).payload;
    await writeLiveArticle(database as any, await job('write-article', payload, 3), { enrichment: down as any, readNarration });
    assert.equal(transcriptions, 1);
    const kept: any = (await db.query('SELECT article_status,narration_transcript FROM posts WHERE id=$1', [spoken.id])).rows[0];
    assert.deepEqual([kept.article_status, kept.narration_transcript], ['needs_staff', 'I did these knotless braids at home on Sunday.']);
    assert.equal(Number(((await db.query('SELECT audio_seconds FROM article_runs WHERE post_id=$1', [spoken.id])).rows[0] as any).audio_seconds), 90);

    // The author's own words do not make a repeated attempt pay again.
    const own = await post(owner, await asset(owner, { kind: 'audio' }), [await asset(owner)], 'processing', 'public');
    await db.query("UPDATE posts SET creator_transcript='My own words about these braids.' WHERE id=$1", [own.id]);
    await publishPost(database as any, await job('publish-post', { postId: own.id }), { enrichment: down as any, readNarration });
    const again = await job('write-article', { postId: own.id });
    await assert.rejects(writeLiveArticle(database as any, again, { enrichment: down as any, readNarration }), /writer down/);
    const kind = ((await db.query('SELECT payload FROM jobs WHERE id=$1', [again.id])).rows[0] as any).payload;
    await assert.rejects(writeLiveArticle(database as any, await job('write-article', kind, 2), { enrichment: down as any, readNarration }), /writer down/);
    assert.equal(transcriptions, 2);
    assert.equal(((await db.query('SELECT narration_transcript FROM posts WHERE id=$1', [own.id])).rows[0] as any).narration_transcript, 'My own words about these braids.');

    // A curated post keeps the article that was paid for, after its manager worked on it; a creator's own lock costs nothing.
    const text = Array.from({ length: 320 }, (_, index) => 'word' + index).join(' ');
    let written = 0;
    const writer = { labels, transcribe: async () => 'I did these knotless braids at home on Sunday.', write: async () => { written++; return { article: text, grounded: true, keywords: ['from the writer'], usage: { inputTokens: 10, outputTokens: 900 } }; } };
    const locked = async (managed: boolean) => {
      const by = await account();
      await db.query('UPDATE accounts SET managed=$2 WHERE id=$1', [by, managed]);
      const row = await post(by, await asset(by, { kind: 'audio' }), [await asset(by)], 'published', 'public');
      await db.query("UPDATE posts SET article_status='writing',creator_locked_at=now(),article_keywords=ARRAY['osu braids'] WHERE id=$1", [row.id]);
      await writeLiveArticle(database as any, await job('write-article', { postId: row.id }), { enrichment: writer as any, readNarration });
      return (await db.query('SELECT article,article_status,article_keywords,(SELECT array_agg(outcome) FROM article_runs WHERE post_id=posts.id) AS runs FROM posts WHERE id=$1', [row.id])).rows[0] as any;
    };
    assert.deepEqual(await locked(true), { article: text, article_status: 'ready', article_keywords: ['osu braids'], runs: ['published'] });
    assert.deepEqual(await locked(false), { article: null, article_status: 'needs_staff', article_keywords: ['osu braids'], runs: null });
    assert.equal(written, 1);

    // A new article asked for on a post that has none ends its wait and tells the author.
    await db.query("UPDATE posts SET article_regeneration='pending' WHERE id=$1", [spoken.id]);
    await regenerateArticle(database as any, await job('regenerate-article', { postId: spoken.id }), { enrichment: writer as any });
    const finished: any = (await db.query('SELECT article_status,processing_message FROM posts WHERE id=$1', [spoken.id])).rows[0];
    assert.deepEqual([finished.article_status, finished.processing_message], ['ready', null]);
    assert.equal(((await db.query("SELECT count(*)::int AS n FROM notifications WHERE post_id=$1 AND kind='article_ready'", [spoken.id])).rows[0] as any).n, 1);

    const music = await post(owner, await asset(owner, { kind: 'audio' }), [await asset(owner)], 'processing', 'public');
    const song = { labels, transcribe: async () => '[Music]', write: async () => { throw new Error('must not write'); } };
    await publishPost(database as any, await job('publish-post', { postId: music.id }), { enrichment: song as any, readNarration });
    await writeLiveArticle(database as any, await job('write-article', { postId: music.id }), { enrichment: song as any, readNarration });
    const live: any = (await db.query('SELECT status,article_status,narration_transcript FROM posts WHERE id=$1', [music.id])).rows[0];
    assert.deepEqual([live.status, live.article_status, live.narration_transcript], ['published', 'needs_staff', null]);
    const told: any = (await db.query("SELECT account_id,title FROM notifications WHERE post_id=$1 AND kind='narration_unclear'", [music.id])).rows;
    assert.equal(told.length, 1);
    assert.equal(told[0].account_id, owner);
  });

  await t.test('an expired or replaced worker cannot fail assets or replace a moderator decision', async () => {
    const owner = await account(), upload = await asset(owner, { status: 'uploaded' });
    const stale = await job('process-media', { assetId: upload }, 3);
    await db.query('UPDATE jobs SET lease_token=$2 WHERE id=$1', [stale.id, randomUUID()]);
    await assert.rejects(withJobLease(database as any, stale, async () => { throw new Error('Must not run'); }), LostJobLease);
    await failJob(database as any, stale, new Error('old worker failure'));
    assert.equal((await db.query('SELECT status FROM media_assets WHERE id=$1', [upload])).rows[0].status, 'uploaded');
    const expired = await job('process-media', { assetId: upload }, 3);
    await db.query("UPDATE jobs SET locked_until=now()-interval '1 second' WHERE id=$1", [expired.id]);
    await assert.rejects(withJobLease(database as any, expired, async () => null), LostJobLease);
    const narration = await asset(owner, { kind: 'audio' }), removed = await post(owner, narration, [], 'removed');
    const publishing = await job('publish-post', { postId: removed.id }, 3);
    await failJob(database as any, publishing, new Error('late failure'));
    assert.equal((await db.query('SELECT status FROM posts WHERE id=$1', [removed.id])).rows[0].status, 'removed');
  });
  await t.test('admin AI switches and the monthly budget pause AI work, which resumes by itself (M-032)', async () => {
    const words = (count: number) => Array.from({ length: count }, (_, index) => 'word' + index).join(' ');
    const readNarration = async () => new Uint8Array([1, 2, 3]);
    const fake = { transcribe: async () => 'A spoken explanation of the knotless braids.', write: async () => ({ article: words(320), grounded: true }) };
    const controls = async (value: unknown) => db.query(`INSERT INTO platform_settings(key,value) VALUES('ai_controls',$1::jsonb)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,version=platform_settings.version+1`, [JSON.stringify(value)]);
    const owner = await account();
    try {
      // Automatic articles off: the post still goes live and no AI job is queued.
      await controls({ features: { articles: false } });
      const quiet = await post(owner, await asset(owner, { kind: 'audio' }), [await asset(owner)], 'processing', 'public');
      await publishPost(database as any, await job('publish-post', { postId: quiet.id }), { enrichment: fake as any, readNarration });
      assert.deepEqual(Object.values((await db.query('SELECT status,article_status FROM posts WHERE id=$1', [quiet.id])).rows[0]), ['published', 'needs_staff']);
      assert.equal((await db.query("SELECT count(*)::int AS n FROM jobs WHERE kind='write-article' AND payload->>'postId'=$1", [quiet.id])).rows[0].n, 0);

      // Budget spent: the article waits, keeps "writing" and is not handed to staff.
      await controls({ monthlyBudgetUsd: 0 });
      const waiting = await post(owner, await asset(owner, { kind: 'audio' }), [await asset(owner)]);
      await db.query("UPDATE posts SET status='published',article_status='writing' WHERE id=$1", [waiting.id]);
      const queued = await job('write-article', { postId: waiting.id }, 3);
      const stopped = await writeLiveArticle(database as any, queued, { enrichment: fake as any, readNarration }).catch(error => error);
      assert.match(stopped.message, /budget has been reached/);
      await failJob(database as any, queued, stopped);
      assert.equal((await db.query('SELECT status FROM jobs WHERE id=$1', [queued.id])).rows[0].status, 'blocked');
      assert.equal((await db.query('SELECT article_status FROM posts WHERE id=$1', [waiting.id])).rows[0].article_status, 'writing');
      // Budget raised: the resumed job writes the article.
      await controls({ monthlyBudgetUsd: 1000 });
      await db.query("UPDATE jobs SET status='running',locked_until=now()+interval '6 minutes' WHERE id=$1", [queued.id]);
      await writeLiveArticle(database as any, queued, { enrichment: fake as any, readNarration });
      assert.equal((await db.query('SELECT article_status FROM posts WHERE id=$1', [waiting.id])).rows[0].article_status, 'ready');

      // Photos off: the job waits; turned on, the photo is made and its cost recorded at the admin's price.
      await db.query('UPDATE accounts SET managed=true WHERE id=$1', [owner]);
      const id = randomUUID();
      await db.query(`INSERT INTO media_assets(id,account_id,kind,file_name,object_key,upload_key,content_type,byte_length,upload_expires_at,source,generation_prompt)
        VALUES($1,$2,'image','ai.png',$3,$4,'image/png',4000000,now()+interval '7 days','ai_generated','A realistic photo of cornrows in Accra on a bright morning.')`, [id, owner, `originals/${owner}/${id}`, `incoming/${owner}/${id}`]);
      const generator = { generate: async () => ({ bytes: new Uint8Array(5000), contentType: 'image/png', model: 'gpt-image-2.5-flare', inputTokens: 1000, outputTokens: 10000 }) };
      await controls({ features: { images: false } });
      const photo = await job('generate-image', { assetId: id });
      const off = await generateImage(database as any, photo, { generator, store: async () => {} }).catch(error => error);
      assert.match(off.message, /turned off/);
      await failJob(database as any, photo, off);
      assert.deepEqual([(await db.query('SELECT status FROM jobs WHERE id=$1', [photo.id])).rows[0].status, (await db.query('SELECT status FROM media_assets WHERE id=$1', [id])).rows[0].status], ['blocked', 'pending']);
      await controls({ imagePrices: { 'gpt-image-2.5-flare': { textInputPerMillion: 4, imageOutputPerMillion: 20 } } });
      await generateImage(database as any, await job('generate-image', { assetId: id }), { generator, store: async () => {} });
      assert.equal(Number((await db.query('SELECT generation_cost_usd FROM media_assets WHERE id=$1', [id])).rows[0].generation_cost_usd), 0.204);
    } finally { await db.query("DELETE FROM platform_settings WHERE key='ai_controls'"); }
  });
  await t.test('the Library pages past 200 files, newest first', async () => {
    const owner = await account();
    await db.query(`INSERT INTO media_assets(id,account_id,kind,status,file_name,object_key,upload_key,content_type,byte_length,upload_expires_at,created_at)
      SELECT gen_random_uuid(),$1::uuid,'image','ready','f'||n||'.webp','o/'||n||'/'||$1::text,'u/'||n||'/'||$1::text,'image/webp',100,now()+interval '1 hour',now()-make_interval(secs=>n)
      FROM generate_series(1,201) AS n`, [owner]);
    const first: any = await media.list(req(owner));
    assert.equal(first.items.length, 200);
    assert.ok(first.nextCursor);
    const second: any = await media.list(req(owner), first.nextCursor);
    assert.equal(second.items.length, 1);
    assert.equal(second.nextCursor, null);
    assert.equal(new Set([...first.items, ...second.items].map((item: any) => item.id)).size, 201);
    await assert.rejects(media.list(req(owner), 'garbage'), /cursor|page/i);
  });
});
