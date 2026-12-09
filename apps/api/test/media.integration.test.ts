import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { S3Client } from '@aws-sdk/client-s3';
import { MediaService } from '../dist/media.js';
import { expirePendingUploads, failJob, LostJobLease, publishPost, withJobLease } from '../dist/worker.js';

test('media custody, private source authorization, retained quotas and worker fencing', async t => {
  const db = new PGlite();
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) {
    await db.exec(await readFile(new URL(file, migrations), 'utf8'));
  }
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
      if (!accountId || !identities.has(accountId)) throw new Error('Anonymous fixture');
      return { identityId: identities.get(accountId), accountId, plan: 'Pro', displayName: 'Fixture member' };
    },
    requireFreshAccount: async (req: any) => { freshReads++; return auth.requireAccount(req); },
    assertMutation: async (req: any) => auth.requireAccount(req),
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
      if (command.constructor.name === 'HeadObjectCommand') return { ContentLength: objects.get(input.Key)?.length };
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

  await t.test('private sources require ownership; review reads require a fresh granted identity and exact post linkage', async () => {
    const owner = await account(), stranger = await account(), staff = await account('Free');
    const narration = await asset(owner, { kind: 'audio' }), visual = await asset(owner), unrelated = await asset(owner);
    const published = await post(owner, narration, [visual], 'published');
    await assert.rejects(media.content(req(), response(), narration));
    await assert.rejects(media.content(req(stranger), response(), narration));
    assert.equal((await media.content(req(owner), response(), narration)).status, 302);
    assert.equal((await media.content(req(), response(), visual)).status, 302);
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

  await t.test('downgraded services and listing videos lose public asset access without losing owner access', async () => {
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

  await t.test('validated media enters staff review without fabricating content or making the post public', async () => {
    const owner = await account(), narration = await asset(owner, { kind: 'audio' }), visual = await asset(owner);
    const pending = await post(owner, narration, [visual]), queued = await job('publish-post', { postId: pending.id });
    await publishPost(database as any, queued);
    const saved: any = (await db.query('SELECT status,article,narration_transcript,narration_visibility FROM posts WHERE id=$1', [pending.id])).rows[0];
    assert.equal(saved.status, 'needs_review');
    assert.equal(saved.article, null);
    assert.equal(saved.narration_transcript, null);
    assert.equal(saved.narration_visibility, 'private');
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
});
