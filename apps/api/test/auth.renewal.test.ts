import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { AuthService, QuietReturnDeclined } from '../dist/auth/auth.service.js';
import { hash, pkceChallenge, unseal } from '../dist/auth/auth.crypto.js';

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
};
const refused = (status: number) => (error: any) => error?.getStatus?.() === status;

test('online renewal uses signed tokens, one-use database claims and fresh receipt/admission within a fixed deadline', async t => {
  const keys = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(keys.publicKey), kid: 'renewal-fixture', alg: 'RS256', use: 'sig' };
  const pg = new PGlite();
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) {
    await pg.exec(await readFile(new URL(file, migrations), 'utf8'));
  }
  let afterClaim: (() => void) | undefined;
  let failFinalTransaction = false;
  const database = {
    query: async (sql: string, params: unknown[] = []) => {
      const result = await pg.query(sql, params);
      if (sql.startsWith('UPDATE auth_sessions SET refresh_token_ciphertext=NULL,renewal_attempt_id=') && result.affectedRows === 1) afterClaim?.();
      return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
    },
    transaction: async (fn: (client: any) => Promise<unknown>) => pg.transaction(async tx => {
      const result = await fn({ query: async (sql: string, params: unknown[] = []) => {
        const value = await tx.query(sql, params);
        return { rows: value.rows, rowCount: value.affectedRows ?? value.rows.length };
      } });
      if (failFinalTransaction) throw new Error('Owned transaction failure');
      return result;
    }),
  };
  const realNow = Date.now;
  let now = realNow();
  Date.now = () => now;
  let origin = '';
  let issuer = '';
  let mode = 'normal';
  let refreshPosts = 0;
  let replayPosts = 0;
  let onRefresh: (() => Promise<void>) | undefined;
  let onStatus: ((receipt: string, snapshot: { expiresAt: number; active: boolean }) => Promise<{ expiresAt: number; active: boolean }>) | undefined;
  const personId = '234627c4-b203-4ea6-9511-3a11e4f448cd';
  type Flow = { nonce: string; challenge: string; authTime: number; sub: string; sid: string };
  const codes = new Map<string, Flow>();
  const refreshes = new Map<string, Flow>();
  const bearers = new Map<string, { flow: Flow; expiresAt: number; refreshed: boolean }>();
  const receipts = new Map<string, { expiresAt: number; active: boolean }>();
  const issuedRefreshHashes: string[] = [];
  const bundles = async (flow: Flow, refreshed = false) => {
    const seconds = Math.floor(now / 1000);
    const common = { iss: issuer, sub: flow.sub, sid: flow.sid, iat: seconds, exp: seconds + 300 };
    const id: Record<string, any> = { ...common, aud: 'matlao-renewal', nonce: flow.nonce, auth_time: flow.authTime,
      email_verified: true, email: 'fixture@example.test', name: 'Renewal member' };
    const access: Record<string, any> = { ...common, aud: 'accesslobby-api', azp: 'matlao-renewal' };
    if (refreshed) {
      if (mode === 'nonce_missing') delete id.nonce;
      if (mode === 'wrong_nonce') id.nonce = 'unrelated';
      if (mode === 'wrong_sub') { id.sub = 'unrelated-person'; access.sub = id.sub; }
      if (mode === 'wrong_sid') { id.sid = 'unrelated-browser'; access.sid = id.sid; }
      if (mode === 'wrong_access_sub') access.sub = 'unrelated-person';
      if (mode === 'wrong_access_sid') access.sid = 'unrelated-browser';
      if (mode === 'wrong_azp') access.azp = 'unrelated-client';
      if (mode === 'wrong_audience') id.aud = ['matlao-renewal', 'unrelated-client'];
      if (mode === 'wrong_issuer') { id.iss = issuer + '-other'; access.iss = id.iss; }
      if (mode === 'unverified') id.email_verified = false;
      if (mode === 'wrong_auth_time') id.auth_time = flow.authTime - 1;
      if (mode === 'later_auth_time') id.auth_time = seconds;
    }
    const sign = (payload: Record<string, any>) => new SignJWT(payload).setProtectedHeader({ alg: 'RS256', kid: jwk.kid }).sign(keys.privateKey);
    const id_token = await sign(id);
    const access_token = await sign(access);
    const refresh_token = randomBytes(32).toString('base64url');
    refreshes.set(refresh_token, flow);
    issuedRefreshHashes.push(hash(refresh_token));
    bearers.set(access_token, { flow, expiresAt: access.exp, refreshed });
    return {
      ...(refreshed && mode === 'missing_id' ? {} : { id_token }), access_token, token_type: 'Bearer', expires_in: 300,
      ...(mode === 'missing_refresh' ? {} : { refresh_token, refresh_expires_in: mode === 'unbounded_refresh' ? 0 : 1800 }),
      scope: mode === 'offline_refresh' ? 'openid profile email offline_access' : 'openid profile email',
    };
  };
  const server = createServer(async (req, res) => {
    const reply = (status: number, data: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data));
    };
    try {
      const path = new URL(req.url!, origin).pathname;
      if (path === '/realm/.well-known/openid-configuration') return reply(200, {
        issuer, authorization_endpoint: issuer + '/auth', token_endpoint: issuer + '/token', jwks_uri: issuer + '/keys',
        end_session_endpoint: issuer + '/logout', code_challenge_methods_supported: ['S256'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
      });
      if (path === '/realm/keys') return reply(200, { keys: [jwk] });
      if (path === '/realm/token') {
        const chunks: Buffer[] = [];
        for await (const part of req) chunks.push(Buffer.from(part));
        const body = new URLSearchParams(Buffer.concat(chunks).toString());
        assert.equal(body.get('client_id'), 'matlao-renewal');
        assert.equal(req.headers.authorization, undefined);
        if (body.get('grant_type') === 'authorization_code') {
          const flow = codes.get(body.get('code') ?? '');
          if (!flow || pkceChallenge(body.get('code_verifier') ?? '') !== flow.challenge ||
              body.get('redirect_uri') !== origin + '/api/auth/callback') return reply(400, { error: 'invalid_grant' });
          codes.delete(body.get('code')!);
          return reply(200, await bundles(flow));
        }
        assert.deepEqual([...body.keys()].sort(), ['client_id', 'grant_type', 'refresh_token']);
        assert.equal(body.get('grant_type'), 'refresh_token');
        refreshPosts++;
        const credential = body.get('refresh_token')!;
        const flow = refreshes.get(credential);
        if (!flow) { replayPosts++; return reply(400, { error: 'invalid_grant' }); }
        refreshes.delete(credential); // This fixture enforces single use, including uncertain outcomes.
        await onRefresh?.();
        // The provider issues the new tokens in the next whole second after the request.
        if (mode === 'second_turns') now = Math.floor(now / 1000) * 1000 + 1000;
        if (mode === 'refresh_disconnect') { req.socket.destroy(); return; }
        if (mode === 'refresh_rejected') return reply(400, { error: 'invalid_grant' });
        if (mode === 'refresh_outage') return reply(503, { error: 'unavailable' });
        return reply(200, await bundles(flow, true));
      }
      if (path === '/identity/v1/me') {
        const bearer = bearers.get((req.headers.authorization ?? '').replace(/^Bearer /, ''));
        if (!bearer || bearer.expiresAt <= now / 1000) return reply(401, { error: 'invalid_token' });
        if (bearer.refreshed && mode === 'erase_old_receipt') for (const value of receipts.values()) value.active = false;
        const receipt = randomBytes(32).toString('base64url');
        receipts.set(receipt, { expiresAt: bearer.expiresAt, active: true });
        return reply(200, { contract: 'accesslobby.identity.v0.1',
          person: { id: bearer.refreshed && mode === 'wrong_person' ? 'a3c05b98-3ff7-438f-b279-b8eae5c14577' : personId, status: 'active' },
          peerSession: { contract: 'accesslobby.peer-session.v0.1', receipt, expiresAt: bearer.expiresAt,
            checkAfterSeconds: 30, offlineGraceSeconds: 90 } });
      }
      if (path === '/identity/v1/application-entry') {
        if (mode === 'deny_admission') return reply(403, { error: 'application_entry_denied' });
        return reply(200, { contract: 'accesslobby.app-entry.v0.1', clientId: 'matlao-renewal', admitted: true,
          applicationId: '0e43baa1-03ab-4a3c-b479-2870c36b7a15' });
      }
      if (path === '/identity/v1/peer-sessions/status') {
        assert.equal(req.headers['x-accesslobby-client-id'], 'matlao-renewal');
        const receipt = (req.headers.authorization ?? '').replace(/^PeerSession /, '');
        const stored = receipts.get(receipt);
        if (mode === 'status_outage') return reply(503, { error: 'unavailable' });
        if (!stored || mode === 'receipt_missing') return reply(401, { error: 'invalid_peer_session' });
        let snapshot = { ...stored, active: stored.active && stored.expiresAt > now / 1000 };
        if (onStatus) snapshot = await onStatus(receipt, snapshot);
        return reply(200, { contract: 'accesslobby.peer-session.v0.1', ...snapshot, checkAfterSeconds: 30 });
      }
      if (path === '/identity/v1/session/end') return reply(200, { contract: 'accesslobby.browser-session.v0.1', ended: true });
      reply(404, { error: 'not_found' });
    } catch { reply(500, { error: 'owned_fixture_error' }); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  issuer = origin + '/realm';
  const previous = { ...process.env };
  const encryptionKey = randomBytes(32);
  Object.assign(process.env, {
    NODE_ENV: 'test', AUTH_MODE: 'accesslobby', APP_ORIGIN: origin, ACCESSLOBBY_ISSUER: issuer,
    ACCESSLOBBY_API_URL: origin + '/identity', ACCESSLOBBY_CLIENT_ID: 'matlao-renewal',
    AUTH_ENCRYPTION_KEY: encryptionKey.toString('base64'), SESSION_LIFETIME_SECONDS: '3600', ACCESSLOBBY_SESSION_RENEWAL_ENABLED: 'true',
  });
  delete process.env.ACCESSLOBBY_CLIENT_SECRET;
  t.after(async () => {
    Date.now = realNow;
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await pg.close();
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key];
    Object.assign(process.env, previous);
  });
  const newService = () => new AuthService(database as any);
  const anonymous = { headers: {}, socket: { remoteAddress: '127.0.0.1' } };
  const row = async (req: { headers: { cookie: string } }) =>
    (await pg.query<any>('SELECT * FROM auth_sessions WHERE token_hash=$1', [hash(req.headers.cookie.split('=')[1]!)])).rows[0]!;
  const login = async (options: { enabled?: boolean; tokenMode?: string } = {}) => {
    now = realNow(); mode = options.tokenMode ?? 'normal'; onRefresh = undefined; onStatus = undefined;
    afterClaim = undefined; failFinalTransaction = false;
    process.env.ACCESSLOBBY_SESSION_RENEWAL_ENABLED = options.enabled === false ? 'false' : 'true';
    const service = newService();
    const start = await service.start(anonymous, '/compose', false, false, false, undefined, true);
    const url = new URL(start.url);
    assert.equal(url.searchParams.get('scope'), 'openid profile email');
    const code = randomBytes(12).toString('hex');
    codes.set(code, { nonce: url.searchParams.get('nonce')!, challenge: url.searchParams.get('code_challenge')!,
      authTime: Math.floor(now / 1000), sub: 'renewal-person', sid: randomBytes(12).toString('hex') });
    const complete = await service.callback({ headers: { cookie: start.setCookie.split(';')[0]! } },
      { state: url.searchParams.get('state')!, code, iss: issuer });
    const cookie = complete.cookies.find(value => value.startsWith('matlao_session='))!;
    const req = { headers: { cookie: cookie.split(';')[0]! } };
    const me = await service.me(req);
    return { service, req, cookie, me, original: await row(req), started: now };
  };
  const due = (f: Awaited<ReturnType<typeof login>>) => { now = new Date(f.original.expires_at).getTime() - 80000; };

  await t.test('a new online credential is encrypted; repeated renewal replaces it and the receipt without moving the original deadline', async () => {
    const f = await login();
    assert.match(f.cookie, /Max-Age=3600/);
    assert.match(f.original.refresh_token_ciphertext, /^v1\./);
    const firstSecret = unseal(f.original.refresh_token_ciphertext, encryptionKey, 'refresh-token');
    assert.equal(hash(firstSecret), issuedRefreshHashes.at(-1));
    assert.throws(() => unseal(f.original.refresh_token_ciphertext, encryptionKey, 'access-token'));
    const before = refreshPosts;
    for (let cycle = 0; cycle < 3; cycle++) {
      const old = await row(f.req);
      now = new Date(old.expires_at).getTime() - 80000;
      mode = cycle === 1 ? 'nonce_missing' : 'normal';
      const me = await f.service.me(f.req);
      const updated = await row(f.req);
      assert.equal(updated.credential_generation, cycle + 1);
      assert.equal(me.user.id, f.me.user.id);
      assert.equal(new Date(me.expiresAt).getTime(), new Date(updated.expires_at).getTime());
      assert.ok(new Date(updated.expires_at).getTime() > new Date(old.expires_at).getTime());
      assert.equal(new Date(updated.absolute_expires_at).getTime(), new Date(f.original.absolute_expires_at).getTime());
      assert.notEqual(updated.refresh_token_ciphertext, old.refresh_token_ciphertext);
      assert.notEqual(updated.receipt_ciphertext, old.receipt_ciphertext);
      assert.equal(updated.renewal_attempt_id, null);
    }
    assert.equal(refreshPosts - before, 3);
    assert.equal(replayPosts, 0);
  });

  await t.test('a renewal whose tokens are issued in the next second keeps the session (staging, 12 December)', async () => {
    const f = await login();
    const old = await row(f.req);
    now = Math.floor((new Date(old.expires_at).getTime() - 80000) / 1000) * 1000 + 960;
    mode = 'second_turns';
    try {
      await f.service.me(f.req);
      const updated = await row(f.req);
      assert.equal(updated.revoked_at, null);
      assert.equal(updated.credential_generation, old.credential_generation + 1);
      assert.equal(new Date(updated.expires_at).getTime(), new Date(updated.receipt_expires_at).getTime());
    } finally { mode = 'normal'; }
  });
  await t.test('renewal starts early enough for a background tab, but not on every request', async () => {
    // Test tokens last five minutes, so the window is half of that: 150 seconds.
    const f = await login();
    const old = await row(f.req);
    const before = refreshPosts;
    now = new Date(old.expires_at).getTime() - 160 * 1000;
    await f.service.me(f.req);
    assert.equal(refreshPosts, before, 'not due with more than half the token left');
    now = new Date(old.expires_at).getTime() - 140 * 1000;
    await f.service.me(f.req);
    const updated = await row(f.req);
    assert.equal(refreshPosts - before, 1, 'due well before the old 90-second window');
    assert.equal(updated.credential_generation, old.credential_generation + 1);
    assert.ok(new Date(updated.expires_at).getTime() > new Date(old.expires_at).getTime());
  });
  await t.test('disabled, missing, offline and unbounded refresh credentials keep short legacy sessions', async () => {
    for (const options of [{ enabled: false }, { tokenMode: 'missing_refresh' }, { tokenMode: 'offline_refresh' }, { tokenMode: 'unbounded_refresh' }]) {
      const f = await login(options);
      assert.equal(f.original.refresh_token_ciphertext, null);
      assert.equal(f.original.absolute_expires_at, null);
      assert.ok(Number(f.cookie.match(/Max-Age=(\d+)/)![1]) <= 300);
      const before = refreshPosts;
      due(f); mode = 'normal';
      await f.service.me(f.req);
      now = new Date(f.original.expires_at).getTime();
      await assert.rejects(() => f.service.me(f.req), refused(401));
      assert.equal(refreshPosts, before);
    }
  });

  await t.test('refreshed identity, session, audience and nonce failures require reauthentication and never retry the token', async () => {
    for (const rejected of ['wrong_nonce', 'wrong_sub', 'wrong_sid', 'wrong_access_sub', 'wrong_access_sid', 'wrong_azp',
      'wrong_audience', 'wrong_issuer', 'wrong_auth_time', 'missing_id', 'wrong_person', 'deny_admission', 'refresh_rejected']) {
      const f = await login(); due(f); mode = rejected;
      const before = refreshPosts;
      await assert.rejects(() => f.service.me(f.req), refused(401));
      const ended = await row(f.req);
      assert.ok(ended.revoked_at);
      assert.equal(ended.refresh_token_ciphertext, null);
      assert.equal(ended.credential_generation, 0);
      mode = 'normal';
      await assert.rejects(() => newService().me(f.req), refused(401));
      assert.equal(refreshPosts - before, 1);
    }
    assert.equal(replayPosts, 0);
  });

  await t.test('M-219: a password entered for another app does not end the session, and does not count as one entered here', async () => {
    const f = await login(); due(f); mode = 'later_auth_time';
    await f.service.me(f.req);
    const kept = await row(f.req);
    assert.equal(kept.revoked_at, null);
    assert.equal(kept.credential_generation, 1);
    assert.equal(Number(kept.provider_auth_time), Number(f.original.provider_auth_time));
    assert.ok(Number(kept.provider_auth_time) < Math.floor(now / 1000), 'the later time is not stored');
    assert.equal(kept.deletion_check_at, null);
    mode = 'normal';
  });

  await t.test('M-219: a session that never had a password time still refuses one at a renewal', async () => {
    const f = await login(); due(f);
    await pg.query('UPDATE auth_sessions SET provider_auth_time=NULL WHERE id=$1', [f.original.id]);
    await assert.rejects(() => f.service.me(f.req), refused(401));
    assert.ok((await row(f.req)).revoked_at);
  });

  await t.test('an inactive or expired old receipt cannot acquire a new receipt via refresh', async () => {
    for (const condition of ['inactive', 'missing', 'expired']) {
      const f = await login(); due(f);
      const receipt = unseal(f.original.receipt_ciphertext, encryptionKey, 'peer-receipt');
      if (condition === 'inactive') receipts.get(receipt)!.active = false;
      if (condition === 'missing') mode = 'receipt_missing';
      if (condition === 'expired') now = new Date(f.original.receipt_expires_at).getTime();
      const before = refreshPosts;
      await assert.rejects(() => f.service.me(f.req), refused(401));
      assert.equal(refreshPosts, before);
    }
  });

  await t.test('receipt deletion during renewal is observed after fresh receipt issuance', async () => {
    const f = await login(); due(f); mode = 'erase_old_receipt';
    const before = refreshPosts;
    await assert.rejects(() => f.service.me(f.req), refused(401));
    assert.equal(refreshPosts - before, 1);
    const ended = await row(f.req);
    assert.ok(ended.revoked_at);
    assert.equal(ended.credential_generation, 0);
  });

  await t.test('pre-refresh outage retains bounded read grace, denies writes, and never sends a refresh request', async () => {
    const f = await login(); due(f); mode = 'status_outage';
    await pg.query('UPDATE auth_sessions SET last_verified_at=$1 WHERE id=$2', [new Date(now - 40000), f.original.id]);
    const before = refreshPosts;
    assert.equal((await f.service.me(f.req)).user.id, f.me.user.id);
    await assert.rejects(() => f.service.assertMutation({ headers: { ...f.req.headers, origin, 'x-csrf-token': f.me.csrfToken } }), refused(503));
    assert.equal(refreshPosts, before);
    assert.ok((await row(f.req)).refresh_token_ciphertext);
  });

  await t.test('uncertain token responses and database rollback never restore a possibly consumed credential', async () => {
    for (const failure of ['refresh_disconnect', 'refresh_outage', 'commit_failure']) {
      const f = await login(); due(f);
      mode = failure === 'commit_failure' ? 'normal' : failure;
      failFinalTransaction = failure === 'commit_failure';
      const before = refreshPosts;
      await assert.rejects(() => f.service.me(f.req), refused(401));
      failFinalTransaction = false; mode = 'normal';
      assert.equal((await row(f.req)).refresh_token_ciphertext, null);
      await assert.rejects(() => newService().me(f.req), refused(401));
      assert.equal(refreshPosts - before, 1);
    }
    assert.equal(replayPosts, 0);
  });

  await t.test('an execution lost after the committed claim cannot replay that token on a new service instance', async () => {
    const f = await login(); due(f);
    afterClaim = () => { throw new Error('Owned execution stops after committed claim'); };
    const before = refreshPosts;
    await assert.rejects(() => f.service.me(f.req), /Owned execution stops/);
    afterClaim = undefined;
    const claimed = await row(f.req);
    assert.equal(claimed.refresh_token_ciphertext, null);
    assert.ok(claimed.renewal_attempt_id);
    await newService().me(f.req); // Only the still-valid old authority can be used.
    assert.equal(refreshPosts, before);
    now = new Date(f.original.expires_at).getTime();
    await assert.rejects(() => newService().me(f.req), refused(401));
  });

  await t.test('two independent service instances consume one generation only once', async () => {
    const f = await login(); due(f);
    const other = newService();
    const entered = deferred(), release = deferred();
    onRefresh = async () => { entered.resolve(); await release.promise; };
    const before = refreshPosts;
    const first = f.service.me(f.req);
    await entered.promise;
    const pending = await row(f.req);
    assert.equal(pending.refresh_token_ciphertext, null);
    assert.ok(pending.renewal_attempt_id);
    const second = await other.me(f.req);
    release.resolve();
    assert.equal((await first).user.id, second.user.id);
    assert.equal(refreshPosts - before, 1);
    assert.equal((await row(f.req)).credential_generation, 1);
    assert.equal(replayPosts, 0);
  });

  await t.test('late old status success or denial cannot shorten or revoke a renewed generation', async () => {
    for (const active of [true, false]) {
      const f = await login(); due(f);
      const entered = deferred(), release = deferred();
      let first = true;
      onStatus = async (_receipt, snapshot) => {
        if (!first) return snapshot;
        first = false; entered.resolve(); await release.promise;
        return { ...snapshot, active };
      };
      const delayed = f.service.me(f.req);
      await entered.promise;
      const fresh = await newService().me(f.req);
      release.resolve();
      assert.equal((await delayed).expiresAt, fresh.expiresAt);
      const current = await row(f.req);
      assert.equal(current.credential_generation, 1);
      assert.equal(current.revoked_at, null);
      assert.ok(new Date(current.expires_at).getTime() > new Date(f.original.expires_at).getTime());
    }
  });

  await t.test('logout during a claimed refresh wins and prevents late credential installation', async () => {
    const f = await login(); due(f);
    const entered = deferred(), release = deferred();
    onRefresh = async () => { entered.resolve(); await release.promise; };
    const renewing = f.service.me(f.req);
    const denial = assert.rejects(() => renewing, refused(401));
    await entered.promise;
    await newService().logout({ headers: { ...f.req.headers, origin, 'x-csrf-token': f.me.csrfToken } }, 'this_app');
    release.resolve();
    await denial;
    const current = await row(f.req);
    assert.ok(current.revoked_at);
    assert.equal(current.refresh_token_ciphertext, null);
    assert.equal(current.credential_generation, 0);
  });

  await t.test('a late old denial forces a current receipt check before accepting the replacement generation', async () => {
    const f = await login(); due(f);
    const entered = deferred(), release = deferred();
    let first = true;
    onStatus = async (_receipt, snapshot) => {
      if (!first) return snapshot;
      first = false; entered.resolve(); await release.promise;
      return { ...snapshot, active: false };
    };
    const delayed = f.service.me(f.req);
    await entered.promise;
    await newService().me(f.req);
    const updated = await row(f.req);
    receipts.get(unseal(updated.receipt_ciphertext, encryptionKey, 'peer-receipt'))!.active = false;
    const denial = assert.rejects(() => delayed, refused(401));
    release.resolve();
    await denial;
    assert.ok((await row(f.req)).revoked_at);
  });

  await t.test('clock reversal and deadline crossing during completion cannot install new credentials', async () => {
    for (const boundary of ['backward', 'old_receipt', 'absolute']) {
      const f = await login(); due(f);
      const renewalStarted = now;
      let statusCalls = 0;
      onStatus = async (_receipt, snapshot) => {
        if (++statusCalls === 2) now = boundary === 'backward' ? renewalStarted - 1 :
          new Date(boundary === 'old_receipt' ? f.original.receipt_expires_at : f.original.absolute_expires_at).getTime();
        return snapshot;
      };
      await assert.rejects(() => f.service.me(f.req), refused(401));
      const current = await row(f.req);
      assert.equal(current.credential_generation, 0);
      assert.equal(current.refresh_token_ciphertext, null);
      assert.ok(current.revoked_at);
    }
  });

  await t.test('repeated active renewal cannot move the original one-hour horizon', async () => {
    const f = await login();
    const absolute = new Date(f.original.absolute_expires_at).getTime();
    assert.equal(absolute, f.started + 3600000);
    for (let cycle = 0; cycle < 20; cycle++) {
      const current = await row(f.req);
      if (new Date(current.expires_at).getTime() === absolute) break;
      now = new Date(current.expires_at).getTime() - 80000;
      await f.service.me(f.req);
    }
    assert.equal(new Date((await row(f.req)).expires_at).getTime(), absolute);
    const before = refreshPosts;
    now = absolute - 1;
    assert.equal(new Date((await f.service.me(f.req)).expiresAt).getTime(), absolute);
    now = absolute;
    await assert.rejects(() => f.service.me(f.req), refused(401));
    assert.equal(refreshPosts, before);
    assert.equal(replayPosts, 0);
  });
  await t.test('M-051: a session that ran out may quietly return through AccessLobby, once, and never after sign-out', async () => {
    const f = await login();
    const service = f.service;
    // Still signed in: nothing to resume.
    assert.equal(await service.quietReturnPossible(f.req), false);
    // The token ran out while the computer slept; the overall limit has not.
    now = new Date(f.original.expires_at).getTime() + 1000;
    await assert.rejects(() => service.me(f.req), refused(401));
    assert.equal(await service.quietReturnPossible(f.req), true);
    const browser = { headers: { cookie: f.req.headers.cookie }, socket: { remoteAddress: '127.0.0.1' } };
    const quiet = await service.start(browser, '/saved/', false, false, true);
    const url = new URL(quiet.url);
    assert.equal(url.searchParams.get('prompt'), 'none');
    assert.match(quiet.setCookie, /Max-Age=600;/, 'a quiet return waits 10 minutes, unlike an ordinary sign-in (M-188)');
    const flowCookie = quiet.setCookie.split(';')[0]!;
    // AccessLobby no longer remembers the person: back to the page, session cookie removed.
    await assert.rejects(() => service.callback({ headers: { cookie: flowCookie + '; ' + f.req.headers.cookie } },
      { state: url.searchParams.get('state')!, error: 'login_required', iss: issuer }), (error: any) => {
      assert.ok(error instanceof QuietReturnDeclined);
      assert.equal(error.returnTo, '/saved/');
      assert.ok(error.cookies.some((value: string) => value.startsWith('matlao_session=;') && /Max-Age=0/.test(value)));
      return true;
    });
    // Without the cookie the page asks no more: an ordinary sign-in is offered.
    assert.equal(await service.quietReturnPossible(anonymous), false);
    // A quiet request without an ended session is an ordinary sign-in.
    assert.equal(new URL((await service.start(anonymous, '/', false, false, true)).url).searchParams.get('prompt'), null);
    // Past the overall limit, nothing quiet happens.
    now = new Date(f.original.absolute_expires_at).getTime() + 1000;
    assert.equal(await service.quietReturnPossible(f.req), false);
    // After a sign-out, never.
    const g = await login();
    await service.logout({ headers: { ...g.req.headers, origin, 'x-csrf-token': g.me.csrfToken } }, 'this_app');
    now = new Date(g.original.expires_at).getTime() + 1000;
    assert.equal(await service.quietReturnPossible(g.req), false, 'a signed-out session is revoked');
  });
  await t.test('M-225: a session that ran out during the two-step set-up brings back the same person to the same account, and nobody else', async () => {
    const f = await login();
    const cookies = f.req.headers.cookie;
    const answer = (address: string, sub: string) => {
      const url = new URL(address);
      const code = randomBytes(12).toString('hex');
      codes.set(code, { nonce: url.searchParams.get('nonce')!, challenge: url.searchParams.get('code_challenge')!,
        authTime: Math.floor(now / 1000), sub, sid: randomBytes(12).toString('hex') });
      return { state: url.searchParams.get('state')!, code, iss: issuer };
    };
    const browser = (setCookie?: string) => ({ headers: { cookie: (setCookie ? setCookie.split(';')[0] + '; ' : '') + cookies }, socket: { remoteAddress: '127.0.0.1' } });
    const acting = '5d0b7c1e-7a5e-4c0f-9a57-3f1f6e1f2a10';
    await pg.query("INSERT INTO accounts(id,kind,display_name,plan,accesslobby_organization_id) VALUES($1,'organization','Osu Braid Bar','Free',gen_random_uuid())", [acting]);
    await pg.query("INSERT INTO account_memberships(identity_id,account_id,role) VALUES($1,$2,'owner')", [f.original.identity_id, acting]);
    await pg.query('UPDATE auth_sessions SET active_account_id=i.account_id FROM identities i WHERE i.id=identity_id AND token_hash=$1', [hash(cookies.split('=')[1]!)]);
    const setUp = await f.service.startTwoStep(browser(), '/account/');
    await pg.query('UPDATE auth_sessions SET active_account_id=$2 WHERE token_hash=$1', [hash(cookies.split('=')[1]!), acting]);
    // Installing an app took longer than the session.
    now = new Date(f.original.expires_at).getTime() + 1000;
    const finished = await f.service.callback(browser(setUp.setCookie), { ...answer(setUp.url, 'renewal-person'), kc_action_status: 'success' });
    assert.ok(finished.location.endsWith('/account/?two_step=on'));
    assert.equal(await f.service.quietReturnPossible(browser()), true);

    const other = await f.service.start(browser(), '/account/?two_step=other', false, false, true);
    const people = async () => (await pg.query('SELECT count(*)::int AS n FROM identities')).rows[0];
    const before = await people();
    await assert.rejects(() => f.service.callback(browser(other.setCookie), answer(other.url, 'somebody-else')),
      (error: any) => error instanceof QuietReturnDeclined && error.returnTo === '/account/?two_step=other');
    assert.deepEqual(await people(), before);

    const same = await f.service.start(browser(), '/account/?two_step=on', false, false, true);
    process.env.MATLAO_ORGANIZATIONS = 'true';
    const done = await f.service.callback(browser(same.setCookie), answer(same.url, 'renewal-person')).finally(() => { delete process.env.MATLAO_ORGANIZATIONS; });
    assert.ok(done.location.endsWith('/account/?two_step=on'));
    const token = done.cookies.find(value => value.startsWith('matlao_session='))!.split(';')[0]!.split('=')[1]!;
    assert.equal((await pg.query<{ id: string }>('SELECT active_account_id AS id FROM auth_sessions WHERE token_hash=$1', [hash(token)])).rows[0]!.id, acting);
  });
  await t.test('M-225: a quiet return still works days later, and in two tabs at once', async () => {
    for (const late of [false, true]) {
      const f = await login();
      const cookies = f.req.headers.cookie;
      now = new Date(f.original.expires_at).getTime() + 1000;
      // The clean-up goes by the database's clock: a day and more after this session ran out.
      if (late) await pg.query("UPDATE auth_sessions SET created_at=now()-interval '3 days',receipt_expires_at=now()-interval '2 days',expires_at=now()-interval '2 days' WHERE id=$1", [f.original.id]);
      const go = async () => f.service.start({ headers: { cookie: cookies }, socket: { remoteAddress: '127.0.0.1' } }, '/saved/', false, false, true);
      const come = async (started: { url: string; setCookie: string }) => {
        const url = new URL(started.url);
        assert.equal(url.searchParams.get('prompt'), 'none');
        const code = randomBytes(12).toString('hex');
        codes.set(code, { nonce: url.searchParams.get('nonce')!, challenge: url.searchParams.get('code_challenge')!,
          authTime: Math.floor(now / 1000), sub: 'renewal-person', sid: randomBytes(12).toString('hex') });
        const done = await f.service.callback({ headers: { cookie: started.setCookie.split(';')[0] + '; ' + cookies } }, { state: url.searchParams.get('state')!, code, iss: issuer });
        assert.ok(done.cookies.some(value => /^matlao_session=[^;]/.test(value)));
      };
      const tabs = [await go(), await go()];
      for (const tab of tabs) await come(tab);
    }
  });
});
