import 'reflect-metadata';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID as newId } from 'node:crypto';
import { randomBytes } from 'node:crypto';
import { ForbiddenException } from '@nestjs/common';
import { PGlite } from '@electric-sql/pglite';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { saveContact } from '../dist/content/contacts.js';
import { InvitesController, InvitesService } from '../dist/auth/invites.js';
import { ReferralsService } from '../dist/auth/referrals.js';
import { parseSourceCookie } from '../dist/auth/signup-source.js';
import { deliverInvite, sendDueWaitlistInvites, waitlistInviteMail } from '../dist/auth/waitlist.js';
import { AuthService } from '../dist/auth/auth.service.js';
import { AccessLobbyClient, ProviderRejected, ProviderUnavailable } from '../dist/auth/accesslobby.client.js';
import { readAuthConfig } from '../dist/auth/auth.config.js';
import { hash, pkceChallenge } from '../dist/auth/auth.crypto.js';

test('AccessLobby-only flow: real signed JWT validation and durable PostgreSQL state/session decisions', async t => {
  const keys = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(keys.publicKey), kid: 'fixture-key', alg: 'RS256', use: 'sig' };
  const db = new PGlite();
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => /^\d+.*\.sql$/.test(name)).sort()) {
    await db.exec(await readFile(new URL(file, migrations), 'utf8'));
  }
  const database = {
    query: async (sql: string, params: unknown[] = []) => {
      const result = await db.query(sql, params);
      return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
    },
    transaction: async (fn: (client: any) => Promise<unknown>) => db.transaction(async tx => fn({
      query: async (sql: string, params: unknown[] = []) => {
        const result = await tx.query(sql, params);
        return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
      },
    })),
  };
  let origin = '';
  let issuer = '';
  let mode = 'normal';
  let subject = 'person-a';
  let personId = 'a5b9cc28-1926-4bb8-a437-9dcf83bc54c3';
  let receiptExpiry = Math.floor(Date.now() / 1000) + 300;
  // Runs once while AccessLobby is answering a receipt check.
  let duringCheck: (() => Promise<unknown>) | null = null;
  let organizations: { id: string; name: string; role: string }[] = [];
  // Set: this AccessLobby knows memberships v0.3. Unset: it refuses v0.3, like production today.
  let choice: { state: string; organizations: Record<string, unknown>[]; path?: string } | null = null;
  let contractsAsked: string[] = [];
  let choiceRefusal: { status: number; error: string } | null = null;
  // How AccessLobby refuses the next sign-ins.
  let refusal: { status: number; error: string } | null = null;
  // Seconds since the person last entered their password at AccessLobby (auth_time).
  let passwordAge = 0;
  // Extra ID-token claims for the next code exchange (email change tests).
  let idClaims: Record<string, any> = {};
  const codes = new Map<string, { nonce: string; challenge: string }>();
  const tokens = async (nonce: string, overrides: { id?: Record<string, any>; access?: Record<string, any> } = {}) => {
    const now = Math.floor(Date.now() / 1000);
    const common = { iss: issuer, sub: subject, iat: now, exp: now + 300, sid: 'browser-session-a' };
    const id_token = await new SignJWT({
      ...common, aud: 'matlao-test', nonce, email_verified: true, email: 'same@example.test',
      name: 'Test member', auth_time: now - passwordAge, ...overrides.id,
    }).setProtectedHeader({ alg: 'RS256', kid: jwk.kid }).sign(keys.privateKey);
    const access_token = await new SignJWT({
      ...common, aud: 'accesslobby-api', azp: 'matlao-test', ...overrides.access,
    }).setProtectedHeader({ alg: 'RS256', kid: jwk.kid }).sign(keys.privateKey);
    return { id_token, access_token, token_type: 'Bearer' };
  };
  const server = createServer(async (req, res) => {
    const reply = (status: number, value: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    try {
      const url = new URL(req.url!, origin);
      if (url.pathname === '/realm/.well-known/openid-configuration') {
        reply(200, {
          issuer: mode === 'issuerMismatch' ? origin + '/another-realm' : issuer,
          authorization_endpoint: issuer + '/auth', token_endpoint: issuer + '/token',
          jwks_uri: mode === 'foreignKeys' ? 'https://foreign.invalid/keys' : issuer + '/keys',
          end_session_endpoint: issuer + '/logout', code_challenge_methods_supported: ['S256'],
        });
      } else if (url.pathname === '/realm/keys') reply(200, { keys: [jwk] });
      else if (url.pathname === '/realm/token') {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(Buffer.from(chunk));
        const body = new URLSearchParams(Buffer.concat(chunks).toString());
        const flow = codes.get(body.get('code') ?? '');
        if (!flow || pkceChallenge(body.get('code_verifier') ?? '') !== flow.challenge ||
            body.get('redirect_uri') !== origin + '/api/auth/callback') {
          reply(400, { error: 'invalid_grant' }); return;
        }
        codes.delete(body.get('code')!);
        reply(200, await tokens(flow.nonce, { id: idClaims }));
      } else if (url.pathname === '/identity/v1/me') {
        if (refusal && refusal.error !== 'application_signup_closed') reply(refusal.status, { error: refusal.error, requestId: 'req-42' });
        else reply(200, {
          contract: 'accesslobby.identity.v0.1', person: { id: personId, status: 'active' },
          ...(mode === 'missingReceipt' ? {} : { peerSession: {
            contract: 'accesslobby.peer-session.v0.1', receipt: 'r'.repeat(43), expiresAt: receiptExpiry,
            checkAfterSeconds: 30, offlineGraceSeconds: 90,
          } }),
        });
      } else if (url.pathname === '/identity/v1/application-entry') {
        if (mode === 'denied') reply(403, { error: 'application_entry_denied' });
        else if (refusal) reply(refusal.status, { error: refusal.error, requestId: 'req-42' });
        else reply(200, {
          contract: 'accesslobby.app-entry.v0.1', applicationId: '32b9f9a4-302a-4bae-a823-c5b69db944cf',
          clientId: 'matlao-test', admitted: true,
        });
      } else if (url.pathname === '/identity/v1/peer-sessions/status') {
        const meanwhile = duringCheck; duringCheck = null;
        await meanwhile?.();
        if (mode === 'outage') reply(503, { error: 'unavailable' });
        else reply(200, {
          contract: 'accesslobby.peer-session.v0.1', active: mode !== 'revoked',
          expiresAt: receiptExpiry, checkAfterSeconds: 30,
        });
      } else if (url.pathname === '/identity/v1/my-organizations') {
        const asked = String(req.headers['x-accesslobby-memberships-contract'] ?? 'accesslobby.memberships.v0.1');
        contractsAsked.push(asked);
        if (mode === 'orgOutage') reply(503, { error: 'unavailable' });
        else if (asked === 'accesslobby.memberships.v0.3' && choiceRefusal) reply(choiceRefusal.status, { error: choiceRefusal.error });
        else if (asked === 'accesslobby.memberships.v0.3') {
          if (choice) reply(200, { contract: asked, person: { id: personId }, organizations: choice.organizations,
            choice: { state: choice.state, path: choice.path ?? '/apps/connected/matlao-test/organization' } });
          else reply(400, { error: 'unsupported_memberships_contract' });
        } else reply(200, { contract: 'accesslobby.memberships.v0.1', person: { id: personId }, organizations });
      } else if (url.pathname === '/identity/v1/session/end') reply(200, {
        contract: 'accesslobby.browser-session.v0.1', ended: true,
      });
      else reply(404, { error: 'not_found' });
    } catch { reply(500, { error: 'fixture_error' }); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + (server.address() as { port: number }).port;
  issuer = origin + '/realm';
  const previous = { ...process.env };
  Object.assign(process.env, {
    NODE_ENV: 'test', AUTH_MODE: 'accesslobby', APP_ORIGIN: origin, ACCESSLOBBY_ISSUER: issuer,
    ACCESSLOBBY_API_URL: origin + '/identity', ACCESSLOBBY_CLIENT_ID: 'matlao-test',
    AUTH_ENCRYPTION_KEY: randomBytes(32).toString('base64'), SESSION_LIFETIME_SECONDS: '3600',
    ACCESSLOBBY_SESSION_RENEWAL_ENABLED: 'false',
  });
  delete process.env.ACCESSLOBBY_CLIENT_SECRET;
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await db.close();
    for (const key of Object.keys(process.env)) if (!(key in previous)) delete process.env[key];
    Object.assign(process.env, previous);
  });
  const service = new AuthService(database as any);
  const anonymous = { headers: {}, socket: { remoteAddress: '127.0.0.1' } };
  const begin = async (signup = false, reauth: boolean | 'deletion' = false, adult = true) => {
    const response = await service.start(anonymous, '/feed?view=following', signup, reauth, false, undefined, adult);
    const url = new URL(response.url);
    const code = randomBytes(12).toString('hex');
    codes.set(code, { nonce: url.searchParams.get('nonce')!, challenge: url.searchParams.get('code_challenge')! });
    return {
      url, req: { headers: { cookie: response.setCookie.split(';')[0]! } },
      query: { state: url.searchParams.get('state')!, code, iss: issuer },
    };
  };
  const login = async () => {
    const flow = await begin();
    const complete = await service.callback(flow.req, flow.query);
    const sessionCookie = complete.cookies.find(x => x.startsWith('matlao_session='))!.split(';')[0]!;
    return { req: { headers: { cookie: sessionCookie } }, complete, flow };
  };
  const status = (code: number) => (error: any) => error?.getStatus?.() === code;

  await t.test('anonymous lookup is unauthorized; signup uses the existing issuer registration prompt', async () => {
    await assert.rejects(() => service.me(anonymous), status(401));
    const signup = await begin(true);
    assert.equal(signup.url.searchParams.get('prompt'), 'create');
    assert.equal(signup.url.searchParams.get('code_challenge_method'), 'S256');
  });
  await t.test('denied application and missing mandatory receipt create no Matlao identity or account', async () => {
    for (const rejected of ['denied', 'missingReceipt']) {
      mode = rejected;
      const flow = await begin();
      await assert.rejects(() => service.callback(flow.req, flow.query), status(rejected === 'denied' ? 403 : 503));
      assert.equal((await db.query<{ count: number }>('SELECT count(*)::int AS count FROM identities')).rows[0]!.count, 0);
    }
    mode = 'normal';
  });
  await t.test('signed tokens reject substitution, malformed email_verified, wrong nonce and multiple audiences', async () => {
    const client = new AccessLobbyClient(readAuthConfig());
    const valid = await tokens('nonce');
    assert.equal((await client.validateTokens(valid.id_token, valid.access_token, 'nonce')).subject, 'person-a');
    // AccessLobby is moving the access token's aud from ["accesslobby-api"] to "accesslobby-api": both must pass.
    for (const aud of ['accesslobby-api', ['accesslobby-api'], ['accesslobby-api', 'account']]) {
      const form = await tokens('nonce', { access: { aud } });
      assert.equal((await client.validateTokens(form.id_token, form.access_token, 'nonce')).subject, 'person-a');
    }
    const pending = await tokens('nonce', { id: { email_verified: false } });
    assert.equal((await client.validateTokens(pending.id_token, pending.access_token, 'nonce')).emailVerified, false);
    const alterations = [
      { id: { nonce: 'other' } }, { id: { aud: ['matlao-test', 'other'], azp: 'matlao-test' } },
      { id: { email_verified: 'yes' } }, { access: { sub: 'someone-else' } },
      { access: { sid: 'another-browser' } }, { access: { aud: 'account' } }, { access: { aud: ['account'] } }, { access: { exp: Math.floor(Date.now() / 1000) - 30 } },
    ];
    for (const changes of alterations) {
      const altered = await tokens('nonce', changes);
      await assert.rejects(() => client.validateTokens(altered.id_token, altered.access_token, 'nonce'), ProviderRejected);
    }
    for (const invalidDiscovery of ['issuerMismatch', 'foreignKeys']) {
      mode = invalidDiscovery;
      await assert.rejects(() => new AccessLobbyClient(readAuthConfig()).discovery(), ProviderUnavailable);
    }
    mode = 'normal';
  });
  let first: Awaited<ReturnType<typeof login>>;
  await t.test('flow is browser-bound, single-use, encrypted and creates the durable Free account only after admission', async () => {
    const flow = await begin();
    await assert.rejects(() => service.callback({ headers: {} }, flow.query), status(400));
    const state = (await db.query<{ state_hash: string; verifier_ciphertext: string }>('SELECT * FROM auth_oidc_states WHERE state_hash=$1', [hash(flow.query.state)])).rows[0]!;
    assert.notEqual(state.state_hash, flow.query.state);
    assert.match(state.verifier_ciphertext, /^v1\./);
    const complete = await service.callback(flow.req, flow.query);
    const cookie = complete.cookies.find(x => x.startsWith('matlao_session='))!.split(';')[0]!;
    first = { req: { headers: { cookie } }, complete, flow };
    await assert.rejects(() => service.callback(flow.req, flow.query), status(400));
    assert.equal(complete.location, origin + '/feed?view=following');
    const me = await service.me(first.req);
    assert.equal(new Date(me.expiresAt).getTime(), receiptExpiry * 1000);
    assert.equal(me.account.plan, 'Free');
    assert.equal(me.account.kind, 'personal');
    assert.equal(me.user.displayName, 'Test member');
    const session = (await db.query<any>('SELECT * FROM auth_sessions')).rows[0]!;
    assert.notEqual(session.token_hash, cookie.split('=')[1]);
    assert.match(session.receipt_ciphertext, /^v1\./);
    assert.match(session.access_token_ciphertext, /^v1\./);
    assert.equal(session.refresh_token_ciphertext, null);
    assert.equal(session.absolute_expires_at, null);
    assert.ok(new Date(session.expires_at).getTime() <= receiptExpiry * 1000);
  });
  await t.test('joining and signing in wait 45 minutes, a password check 10 (M-188)', async () => {
    const wait = async (signup: boolean, reauth: boolean) => {
      const started = await service.start(anonymous, '/feed', signup, reauth);
      const state = new URL(started.url).searchParams.get('state')!;
      const row = (await db.query<{ intent: string; seconds: number }>(
        'SELECT intent,round(extract(epoch FROM expires_at-created_at))::int AS seconds FROM auth_oidc_states WHERE state_hash=$1', [hash(state)])).rows[0]!;
      // The cookie and the stored row are one limit.
      assert.equal(Number(/Max-Age=(\d+)/.exec(started.setCookie)![1]), row.seconds);
      return row;
    };
    assert.deepEqual(await wait(true, false), { intent: 'signup', seconds: 2700 });
    assert.deepEqual(await wait(false, false), { intent: 'login', seconds: 2700 });
    assert.deepEqual(await wait(false, true), { intent: 'reauth', seconds: 600 });
    // As if the person came back after so many minutes.
    const after = async (minutes: number, signup: boolean, reauth = false) => {
      const flow = await begin(signup, reauth);
      await db.query("UPDATE auth_oidc_states SET expires_at=expires_at-make_interval(mins => $2) WHERE state_hash=$1", [hash(flow.query.state), minutes]);
      return service.callback(flow.req, flow.query);
    };
    for (const signup of [true, false]) {
      assert.equal((await after(31, signup)).location, origin + '/feed?view=following');
      await assert.rejects(() => after(46, signup), status(400));
    }
    await assert.rejects(() => after(11, false, true), status(400));
    // Every test here comes from one address, which may start 30 sign-ins a minute: give these back.
    await db.query('DELETE FROM auth_login_limits');
  });
  await t.test('mutations enforce both Origin and CSRF and use the database plan', async () => {
    const me = await service.me(first.req);
    await assert.rejects(() => service.assertMutation({ headers: {
      ...first.req.headers, origin: 'https://other.test', 'x-csrf-token': me.csrfToken,
    } }), status(403));
    await assert.rejects(() => service.assertMutation({ headers: {
      ...first.req.headers, origin, 'x-csrf-token': 'forged',
    } }), status(403));
    await db.query('UPDATE accounts SET plan=\'Plus\' WHERE id=$1', [me.account.id]);
    const context = await service.assertMutation({ headers: { ...first.req.headers, origin, 'x-csrf-token': me.csrfToken } });
    assert.equal(context.plan, 'Plus');
    assert.equal(context.accountId, me.account.id);
  });
  await t.test('editorial capability follows the current staff identity grant, not the paid plan', async () => {
    const me = await service.me(first.req);
    assert.equal(me.capabilities.editorialReview, false);
    assert.equal('staffDuties' in me.capabilities, false);
    await db.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'shop')", [me.user.id]);
    const shopStaff = (await service.me(first.req)).capabilities;
    assert.deepEqual([shopStaff.staffDuties, shopStaff.editorialReview, shopStaff.platformSettings], [['shop.orders', 'contact.orders'], false, false]);
    await db.query('DELETE FROM staff_roles WHERE identity_id=$1', [me.user.id]);
    await db.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator')", [me.user.id]);
    assert.equal((await service.me(first.req)).capabilities.editorialReview, true);
    await db.query('DELETE FROM staff_roles WHERE identity_id=$1', [me.user.id]);
    assert.equal((await service.me(first.req)).capabilities.editorialReview, false);
  });
  await t.test('only an account manager switches into a managed account, every change is logged, and losing the role ends access', async () => {
    const me = await service.me(first.req);
    const mutation = { headers: { ...first.req.headers, origin, 'x-csrf-token': me.csrfToken }, method: 'POST', originalUrl: '/api/posts' };
    const managedId = newId();
    await db.query("INSERT INTO accounts(id,kind,display_name,plan,managed) VALUES($1,'personal','Curated test account','Free',true)", [managedId]);
    await assert.rejects(() => service.switchAccount(mutation, { accountId: managedId }), status(403));
    await db.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'account_manager')", [me.user.id]);
    assert.equal((await service.me(first.req)).capabilities.accountManagement, true);
    // M-231: a sample organisation cannot be acted for. It is refused before the session moves, so the person keeps their own.
    const sample = newId();
    await db.query("INSERT INTO accounts(id,kind,display_name,plan,managed) VALUES($1,'organization','Sample studio','Free',true)", [sample]);
    await assert.rejects(() => service.switchAccount(mutation, { accountId: sample }), /still in your own account/);
    assert.equal((await service.me({ headers: { cookie: mutation.headers.cookie } })).account.id, me.account.id);
    assert.deepEqual(await service.switchAccount(mutation, { accountId: managedId }), { accountId: managedId, managed: true });
    const inside = await service.me(first.req);
    assert.equal(inside.account.id, managedId);
    assert.equal(inside.account.managed, true);
    assert.equal(inside.capabilities.enquiries, false);
    const context = await service.assertMutation({ ...mutation, headers: { ...mutation.headers, 'x-csrf-token': inside.csrfToken } });
    assert.equal(context.accountId, managedId);
    assert.equal(context.identityId, me.user.id);
    const logged = await db.query("SELECT action,metadata FROM audit_events WHERE account_id=$1 ORDER BY created_at", [managedId]);
    assert.deepEqual(logged.rows.map((row: any) => row.action), ['managed.switch_in', 'managed.request']);
    assert.equal((logged.rows[1] as any).metadata.path, '/api/posts');
    await db.query("DELETE FROM staff_roles WHERE identity_id=$1 AND role='account_manager'", [me.user.id]);
    await assert.rejects(() => service.me(first.req), status(401));
    await db.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'account_manager')", [me.user.id]);
    assert.deepEqual(await service.switchAccount({ ...mutation, headers: { ...mutation.headers, 'x-csrf-token': inside.csrfToken } }, { accountId: 'own' }), { accountId: me.account.id, managed: false });
    assert.equal((await service.me(first.req)).account.id, me.account.id);
    await db.query("DELETE FROM staff_roles WHERE identity_id=$1", [me.user.id]);
  });
  await t.test('organisations come from AccessLobby, are rechecked live, and their owner states the type (M-027)', async () => {
    const me = await service.me(first.req);
    const mutation = { headers: { ...first.req.headers, origin, 'x-csrf-token': me.csrfToken }, method: 'POST', originalUrl: '/api/auth/organizations/open' };
    const farm = newId(), club = newId();
    organizations = [{ id: farm, name: 'Green Valley Farm', role: 'owner' }, { id: club, name: 'Braiders Guild', role: 'member' }];
    // Off until the operator enables it: nothing is listed and nothing opens.
    assert.deepEqual(await service.organizations(first.req), { enabled: false, choice: null, organizations: [] });
    await assert.rejects(() => service.openOrganization(mutation, { organizationId: farm }), status(403));
    process.env.MATLAO_ORGANIZATIONS = 'true';
    try {
      const listed = await service.organizations(first.req);
      assert.equal(listed.choice, null, 'an AccessLobby without the choice lists every organisation, as before');
      assert.deepEqual(contractsAsked, ['accesslobby.memberships.v0.3', 'accesslobby.memberships.v0.1']);
      assert.deepEqual(listed.organizations.map((item: any) => [item.name, item.role, item.accountId, item.canOpen]), [['Green Valley Farm', 'owner', null, true], ['Braiders Guild', 'member', null, false]]);
      // A member cannot create the Matlao account; an ID AccessLobby does not list is refused.
      await assert.rejects(() => service.openOrganization(mutation, { organizationId: club }), status(403));
      await assert.rejects(() => service.openOrganization(mutation, { organizationId: newId() }), status(403));
      const opened: any = await service.openOrganization(mutation, { organizationId: farm });
      const inside = await service.me(first.req);
      assert.equal(inside.account.id, opened.accountId);
      assert.equal(inside.account.kind, 'organization');
      assert.equal(inside.account.displayName, 'Green Valley Farm');
      assert.equal(inside.capabilities.organizationManagement, true);
      const csrf = { ...mutation, headers: { ...mutation.headers, 'x-csrf-token': inside.csrfToken } };
      await assert.rejects(() => service.setOrganizationType(csrf, { type: 'castle' }), status(400));
      // Only AccessLobby's ten shared kinds (ADR 023); supplier and farm are not kinds.
      await assert.rejects(() => service.setOrganizationType(csrf, { type: 'supplier' }), status(400));
      await assert.rejects(() => service.setOrganizationType(csrf, { type: 'business', businessCategory: 'x' }), status(400));
      await assert.rejects(() => service.setOrganizationType(csrf, { type: null, businessCategory: null }), status(400));
      const described = { type: 'cooperative', label: 'Cooperative', businessCategory: 'Vegetable farming', verification: 'self_described', source: 'self_described_in_matlao' };
      assert.deepEqual(await service.setOrganizationType(csrf, { type: 'cooperative', businessCategory: '  Vegetable   farming ' }), { type: described });
      assert.deepEqual((await service.me(first.req)).account.organizationType, described);
      // A role change in AccessLobby applies at the next live check: an administrator cannot set the type.
      organizations = [{ id: farm, name: 'Green Valley Farm', role: 'administrator' }];
      await assert.rejects(() => service.setOrganizationType(csrf, { type: 'business' }), status(403));
      // A name changed in AccessLobby is copied the next time the organisations are listed.
      organizations = [{ id: farm, name: 'Green Valley Farms Ltd', role: 'administrator' }];
      assert.equal((await service.organizations(first.req)).organizations[0]!.name, 'Green Valley Farms Ltd');
      assert.equal((await service.me(first.req)).account.displayName, 'Green Valley Farms Ltd');
      // A staff rename is kept when AccessLobby's name changes again.
      await db.query("UPDATE accounts SET display_name='Green Valley', display_name_source='staff' WHERE accesslobby_organization_id=$1", [farm]);
      organizations = [{ id: farm, name: 'Green Valley Farm', role: 'administrator' }];
      assert.equal((await service.organizations(first.req)).organizations[0]!.name, 'Green Valley Farm');
      assert.equal((await db.query<{ display_name: string }>('SELECT display_name FROM accounts WHERE accesslobby_organization_id=$1', [farm])).rows[0]!.display_name, 'Green Valley');
      await db.query("UPDATE accounts SET display_name='Green Valley Farm', display_name_source='accesslobby' WHERE accesslobby_organization_id=$1", [farm]);
      // AccessLobby unavailable: writes fail closed.
      mode = 'orgOutage';
      await assert.rejects(() => service.assertMutation(csrf), status(503));
      mode = 'normal';
      // Membership ended: the session returns to the person's own account.
      organizations = [];
      await assert.rejects(() => service.assertMutation(csrf), status(403));
      assert.equal((await service.me(first.req)).account.id, me.account.id);
      const actions = (await db.query<{ action: string }>('SELECT action FROM audit_events WHERE account_id=$1 ORDER BY created_at', [opened.accountId])).rows.map(row => row.action);
      assert.deepEqual(actions, ['organization.account_created', 'organization.switch_in', 'organization.type_set', 'organization.membership_ended']);
    } finally { delete process.env.MATLAO_ORGANIZATIONS; organizations = []; }
  });
  await t.test('the person decides which organisation Matlao sees, and is told the true reason when it changes', async () => {
    process.env.MATLAO_ORGANIZATIONS = 'true';
    process.env.ACCESSLOBBY_ACCOUNT_URL = 'https://lobby.example/identity#account-settings';
    const chooser = new AuthService(database as any);
    const own = await chooser.me(first.req);
    const salon = { id: newId(), name: 'Labone Salon', role: 'owner', organizationStatus: 'active' };
    const post = async () => ({ headers: { ...first.req.headers, origin, 'x-csrf-token': (await chooser.me(first.req)).csrfToken }, method: 'POST' });
    const says = (text: RegExp) => (error: any) => error?.getStatus?.() === 403 && text.test(error.message) && !/no longer a member/.test(error.message);
    try {
      contractsAsked = [];
      choice = { state: 'not_chosen', organizations: [] };
      assert.deepEqual((await chooser.organizations(first.req)).choice, { state: 'not_chosen', url: 'https://lobby.example/apps/connected/matlao-test/organization' });
      const chosen = { state: 'chosen', organizations: [salon] };
      choice = chosen;
      const listed = await chooser.organizations(first.req);
      assert.deepEqual(listed.organizations.map((item: any) => [item.name, item.canOpen, item.suspended]), [['Labone Salon', true, false]]);
      // The last number is the team seat: kept unless the person stopped sharing the organisation.
      for (const [next, message, seats] of [
        [{ state: 'none', organizations: [] }, /chose not to share/, 0],
        [{ state: 'not_chosen', organizations: [] }, /Choose in AccessLobby which/, 1],
        [{ state: 'ended', organizations: [] }, /no longer available/, 0],
        [{ state: 'chosen', organizations: [{ ...salon, id: newId(), name: 'Another' }] }, /different organisation/, 0],
        [{ state: 'chosen', organizations: [{ ...salon, id: newId(), name: 'Another', organizationStatus: 'suspended' }] }, /different organisation/, 0],
        [{ state: 'chosen', organizations: [{ ...salon, organizationStatus: 'suspended' }] }, /suspended/, 1],
      ] as const) {
        choice = chosen;
        await chooser.openOrganization(await post(), { organizationId: salon.id });
        assert.equal((await chooser.me(first.req)).account.kind, 'organization');
        const write = await post();
        choice = next as any;
        await assert.rejects(() => chooser.assertMutation(write), says(message));
        assert.equal((await chooser.me(first.req)).account.id, own.account.id);
        assert.equal((await db.query<{ count: number }>("SELECT count(*)::int AS count FROM account_memberships m JOIN accounts a ON a.id=m.account_id WHERE a.accesslobby_organization_id=$1", [salon.id])).rows[0]!.count, seats, String(message));
      }
      // The last choice is still the suspended organisation: it is listed, but cannot be opened.
      assert.deepEqual((await chooser.organizations(first.req)).organizations.map((item: any) => [item.canOpen, item.suspended]), [[false, true]]);
      await assert.rejects(async () => chooser.openOrganization(await post(), { organizationId: salon.id }), says(/suspended/));
      // Anything outside the contract fails closed.
      for (const broken of [{ state: 'later', organizations: [] }, { state: 'none', organizations: [salon] }, { state: 'none', organizations: [], path: '//evil.example/x' }, { state: 'chosen', organizations: [{ ...salon, organizationStatus: undefined }] }]) {
        choice = broken as any;
        await assert.rejects(() => chooser.organizations(first.req), status(503));
      }
      assert.ok(contractsAsked.every(asked => asked === 'accesslobby.memberships.v0.3'));
      // Only the exact "I do not know v0.3" answer falls back to the list of every organisation.
      choice = null; contractsAsked = [];
      for (const answer of [{ status: 503, error: 'unavailable' }, { status: 400, error: 'something_else' }, { status: 500, error: 'unsupported_memberships_contract' }]) {
        choiceRefusal = answer;
        await assert.rejects(() => chooser.organizations(first.req), status(503));
      }
      assert.deepEqual([...new Set(contractsAsked)], ['accesslobby.memberships.v0.3']);
      choiceRefusal = null; contractsAsked = [];
      assert.equal((await chooser.organizations(first.req)).choice, null);
      await chooser.organizations(first.req);
      assert.deepEqual(contractsAsked, ['accesslobby.memberships.v0.3', 'accesslobby.memberships.v0.1', 'accesslobby.memberships.v0.1']);
      // Ten minutes later v0.3 is asked for again. Only the client's own clock is moved.
      ((chooser as any).provider().client as any).choiceUnsupportedUntil -= 600001;
      choice = { state: 'none', organizations: [] };
      assert.equal((await chooser.organizations(first.req)).choice?.state, 'none');
    } finally { choice = null; choiceRefusal = null; delete process.env.MATLAO_ORGANIZATIONS; delete process.env.ACCESSLOBBY_ACCOUNT_URL; }
  });
  await t.test('a refused sign-in carries the true reason, and an unknown one is never a decision about access', async () => {
    try {
      subject = 'person-refused';
      for (const [code, error, reason] of [[403, 'identity_suspended', 'suspended'], [403, 'application_signup_closed', 'signup_closed'], [401, 'session_ended', 'session_ended'], [401, 'missing_session', 'session_ended'], [403, 'application_unavailable', 'no_access'],
        [401, 'invalid_peer_session', 'no_access'], [403, 'something_new', 'refused'], [401, 'unauthorized', 'refused']] as const) {
        refusal = { status: code, error };
        const flow = await begin();
        await assert.rejects(() => service.callback(flow.req, flow.query), (thrown: any) => thrown.reason === reason && thrown.reference === 'req-42' && thrown.getStatus() === 403, error);
      }
    } finally { refusal = null; subject = 'person-a'; }
  });
  await t.test('a negotiated 90-second grace permits 89.999 seconds but refuses exactly 90 seconds', async () => {
    const originalNow = Date.now;
    const frozenNow = originalNow();
    Date.now = () => frozenNow;
    mode = 'outage';
    try {
      await db.query('UPDATE auth_sessions SET last_verified_at=$1', [new Date(frozenNow - 89999)]);
      assert.equal((await service.me(first.req)).account.kind, 'personal');
      await db.query('UPDATE auth_sessions SET last_verified_at=$1', [new Date(frozenNow - 90000)]);
      await assert.rejects(() => service.me(first.req), status(503));
    } finally {
      Date.now = originalNow;
      mode = 'normal';
    }
  });
  await t.test('provider outage grants only bounded read grace; writes fail and local sign-out still succeeds', async () => {
    const me = await service.me(first.req);
    await db.query('UPDATE auth_sessions SET last_verified_at=now()-interval \'40 seconds\'');
    mode = 'outage';
    assert.equal((await service.me(first.req)).user.id, me.user.id);
    await assert.rejects(() => service.requireFreshAccount(first.req), status(503));
    await assert.rejects(() => service.assertMutation({ headers: {
      ...first.req.headers, origin, 'x-csrf-token': me.csrfToken,
    } }), status(503));
    await db.query('UPDATE auth_sessions SET last_verified_at=now()-interval \'91 seconds\'');
    await assert.rejects(() => service.me(first.req), status(503));
    const ended = await service.logout({ headers: { ...first.req.headers, origin, 'x-csrf-token': me.csrfToken } }, 'this_app');
    assert.equal(ended.result.sharedSignOut, 'not_requested');
    assert.match(ended.setCookie.find(x => x.startsWith('matlao_session='))!, /Max-Age=0/);
    await assert.rejects(() => service.me(first.req), status(401));
    mode = 'normal';
  });
  await t.test('after a sign-out, the next sign-in asks AccessLobby for the password', async () => {
    const signedIn = await login();
    const me = await service.me(signedIn.req);
    const ended = await service.logout({ headers: { ...signedIn.req.headers, origin, 'x-csrf-token': me.csrfToken } }, 'this_app');
    const marker = ended.setCookie.find(x => x.startsWith('matlao_signed_out='))!;
    assert.match(marker, /HttpOnly/);
    assert.match(marker, /Max-Age=2595600/);
    const browser = { headers: { cookie: marker.split(';')[0]! }, socket: { remoteAddress: '127.0.0.1' } };
    const next = new URL((await service.start(browser, '/me/', false)).url);
    assert.equal(next.searchParams.get('prompt'), 'login');
    assert.equal(next.searchParams.get('max_age'), null, 'an ordinary sign-in, not a password check');
    // Create an account still offers registration; a browser that never signed out is unchanged.
    assert.equal(new URL((await service.start(browser, '/', true)).url).searchParams.get('prompt'), 'create');
    assert.equal((await begin()).url.searchParams.get('prompt'), null);
    // Signing in again removes the marker.
    const again = await login();
    assert.ok(again.complete.cookies.some(x => x.startsWith('matlao_signed_out=;') && /Max-Age=0/.test(x)));
  });
  await t.test('same verified email never merges separate AccessLobby identities', async () => {
    subject = 'person-b';
    personId = '5ecac6aa-cb09-4e81-8aac-cfd216d791a4';
    const second = await login();
    const me = await service.me(second.req);
    const count = (await db.query<{ count: number }>('SELECT count(*)::int AS count FROM identities')).rows[0]!.count;
    assert.equal(count, 2);
    assert.equal(me.account.plan, 'Free');
    mode = 'revoked';
    await assert.rejects(() => service.assertMutation({ headers: {
      ...second.req.headers, origin, 'x-csrf-token': me.csrfToken,
    } }), status(401));
    mode = 'normal';
    await assert.rejects(() => service.me(second.req), status(401));
  });
  await t.test('a person suspended in AccessLobby is signed out and hidden until AccessLobby admits them again (M-149)', async () => {
    const before = [subject, personId];
    subject = 'person-suspended'; personId = newId();
    const suspend = { status: 403, error: 'identity_suspended' };
    try {
      let session = await login();
      const account = (await service.me(session.req)).account.id;
      const row = async () => (await db.query<any>('SELECT deactivated_by AS by,accesslobby_suspended_at IS NOT NULL AS held,profile_status AS profile,allow_promotion AS promote FROM accounts WHERE id=$1', [account])).rows[0];
      const open = async () => (await db.query<{ n: number }>('SELECT count(*)::int AS n FROM auth_sessions s JOIN identities i ON i.id=s.identity_id WHERE i.account_id=$1 AND s.revoked_at IS NULL', [account])).rows[0]!.n;
      const shown = { by: null, held: false, profile: 'visible', promote: true };
      const refusedSignIn = async () => { const flow = await begin(); await assert.rejects(() => service.callback(flow.req, flow.query), (thrown: any) => thrown.reason === 'suspended'); };
      const stale = () => db.query("UPDATE auth_sessions SET last_verified_at=now()-interval '40 seconds' WHERE revoked_at IS NULL");

      // Suspension also ends the person's other sign-ins, and is learnt at the next sign-in.
      await login();
      assert.equal(await open(), 2);
      refusal = suspend;
      await refusedSignIn();
      assert.deepEqual([await row(), await open()], [{ by: 'accesslobby', held: true, profile: 'hidden', promote: true }, 0]);
      await refusedSignIn();
      assert.equal((await row()).held, true);
      refusal = null;
      session = await login();
      assert.deepEqual(await row(), shown, 'the next admitted sign-in ends the hold');

      // A session that merely ended hides nothing; one that ended because of a suspension does.
      mode = 'revoked'; await stale();
      await assert.rejects(() => service.me(session.req), status(401));
      assert.deepEqual(await row(), shown);
      mode = 'normal'; session = await login();
      mode = 'revoked'; refusal = suspend; await stale();
      await assert.rejects(() => service.me(session.req), status(401));
      assert.equal((await row()).held, true);

      // So does an organisation answer, which also stops notifications to the person's devices.
      mode = 'normal'; refusal = null; session = await login();
      await db.query("INSERT INTO push_subscriptions(id,account_id,endpoint,p256dh,auth,identity_id) SELECT $2,account_id,'https://push.example/held',$3,$4,id FROM identities WHERE account_id=$1", [account, newId(), 'k'.repeat(87), 'a'.repeat(22)]);
      process.env.MATLAO_ORGANIZATIONS = 'true'; choiceRefusal = suspend;
      ((service as any).provider().client as any).choiceUnsupportedUntil = 0;
      await assert.rejects(() => service.organizations(session.req), (thrown: any) => thrown.reason === 'suspended');
      choiceRefusal = null; delete process.env.MATLAO_ORGANIZATIONS;
      assert.deepEqual([(await row()).held, await open(), (await db.query('SELECT 1 FROM push_subscriptions WHERE account_id=$1', [account])).rows.length], [true, 0, 0]);

      // The owner's own deactivation outlives the hold, and Matlao's does too.
      mode = 'normal'; refusal = null; await login();
      for (const by of ['owner', 'moderation']) {
        await db.query("UPDATE accounts SET deactivated_at=now(),deactivated_by=$2,deactivated_profile_status='visible',profile_status='hidden' WHERE id=$1", [account, by]);
        refusal = suspend; await refusedSignIn();
        assert.deepEqual([(await row()).by, (await row()).held], [by, true]);
        refusal = null; await login();
        assert.deepEqual(await row(), { ...shown, by, profile: 'hidden' });
      }
      await db.query("UPDATE accounts SET deactivated_at=NULL,deactivated_by=NULL,deactivated_profile_status=NULL,profile_status='visible' WHERE id=$1", [account]);

      // An admission AccessLobby gave before the suspension was seen does not lift it.
      refusal = null;
      await db.query("UPDATE accounts SET accesslobby_suspended_at=now()+interval '1 minute',deactivated_at=now(),deactivated_by='accesslobby' WHERE id=$1", [account]);
      await refusedSignIn();
      assert.equal((await row()).held, true);
    } finally { mode = 'normal'; refusal = null; [subject, personId] = before as [string, string]; }
  });
  await t.test('two-step sign-in is suggested only after a sign-in with a password and nothing else', async () => {
    const before = [subject, personId] as const;
    process.env.ACCESSLOBBY_ACCOUNT_URL = 'https://lobby.example/identity';
    try {
      subject = 'person-two-step'; personId = newId();
      for (const [amr, shown] of [[['pwd'], true], [['pwd', 'otp'], false], [['hwk'], false], ['pwd', false], [undefined, false]] as const) {
        idClaims = amr === undefined ? {} : { amr };
        assert.equal((await service.me((await login()).req)).twoStepUrl, shown ? 'https://lobby.example/two-step' : undefined, String(amr));
      }
      delete process.env.ACCESSLOBBY_ACCOUNT_URL;
      idClaims = { amr: ['pwd'] };
      assert.equal((await service.me((await login()).req)).twoStepUrl, undefined, 'no link to offer');
    } finally { idClaims = {}; [subject, personId] = before; delete process.env.ACCESSLOBBY_ACCOUNT_URL; }
  });
  await t.test('M-225: two-step sign-in is set up in the same tab, without touching who is signed in', async () => {
    const before = [subject, personId] as const;
    process.env.ACCESSLOBBY_ACCOUNT_URL = 'https://lobby.example/identity';
    await db.query('DELETE FROM auth_login_limits');
    const set = async (who: string) => (await db.query<{ at: Date | null }>('SELECT two_step_set_at AS at FROM identities WHERE subject=$1', [who])).rows[0]!.at !== null;
    const sessions = async () => (await db.query("SELECT id,active_account_id,revoked_at,provider_auth_time FROM auth_sessions ORDER BY id")).rows;
    // Goes to AccessLobby from a page and comes back with its answer.
    const setUp = async (cookie: string, answer: Record<string, string>, code = true) => {
      const started = await service.startTwoStep({ ...anonymous, headers: { cookie } }, '/account/?tab=plan');
      const url = new URL(started.url);
      assert.equal(url.searchParams.get('kc_action'), 'CONFIGURE_TOTP');
      assert.equal(url.searchParams.get('prompt'), null, 'the same person is not asked to sign in again');
      const query: Record<string, string> = { state: url.searchParams.get('state')!, iss: issuer, ...answer };
      if (code) { query.code = randomBytes(12).toString('hex'); codes.set(query.code, { nonce: url.searchParams.get('nonce')!, challenge: url.searchParams.get('code_challenge')! }); }
      const req = { headers: { cookie: cookie + '; ' + started.setCookie.split(';')[0]! } };
      const kept = await sessions();
      const done = await service.callback(req, query);
      assert.deepEqual(await sessions(), kept, 'no session begins, ends or changes');
      assert.ok(done.cookies.every(x => x.startsWith('matlao_oidc_')), 'the session cookie stays as it is');
      await assert.rejects(() => service.callback(req, query), status(400), 'an answer counts once');
      const back = new URL(done.location);
      assert.equal(back.origin + back.pathname + back.searchParams.get('tab'), origin + '/account/plan');
      return back.searchParams.get('two_step');
    };
    try {
      idClaims = { amr: ['pwd'] }; passwordAge = 600; mode = 'normal';
      subject = 'person-sets-up'; personId = newId();
      const mine = (await login()).req.headers.cookie;
      const me = () => service.me({ headers: { cookie: mine } });
      assert.equal(await setUp(mine, { kc_action_status: 'cancelled' }), 'cancelled');
      assert.equal(await setUp(mine, { kc_action_status: 'error' }), 'unknown');
      assert.equal(await setUp(mine, {}), 'unknown', 'an AccessLobby that does not say how it ended');
      assert.equal(await setUp(mine, { kc_action_status: 'success' }, false), 'unknown', 'a word in the address proves nothing');
      assert.equal(await setUp(mine, { kc_action_status: 'success', code: 'invented' }, false), 'unknown');
      assert.equal(await setUp(mine, { kc_action_status: 'success', iss: 'https://elsewhere.example' }), 'unknown');
      // "Not you?" on AccessLobby's page: another member, and somebody Matlao does not know.
      await login();
      subject = 'person-two-step';
      assert.equal(await setUp(mine, { kc_action_status: 'success' }), 'other');
      subject = 'person-unknown-here';
      assert.equal(await setUp(mine, { kc_action_status: 'success' }), 'other');
      assert.equal(await set('person-sets-up') || await set('person-two-step'), false);
      assert.equal((await db.query("SELECT 1 FROM identities WHERE subject='person-unknown-here'")).rows.length, 0, 'no account is made');
      assert.equal((await me()).twoStepUrl, 'https://lobby.example/two-step', 'the suggestion stays');

      // While acting for an organisation, as staff whose last password is older than a staff sign-in allows.
      subject = 'person-sets-up';
      process.env.MATLAO_ORGANIZATIONS = 'true';
      const organization = newId();
      organizations = [{ id: organization, name: 'Osu Braid Bar', role: 'owner' }];
      const own = await me();
      await service.openOrganization({ headers: { cookie: mine, origin, 'x-csrf-token': own.csrfToken } }, { organizationId: organization });
      assert.equal((await me()).account.kind, 'organization');
      const identity = (await db.query<{ id: string }>("SELECT id FROM identities WHERE subject='person-sets-up'")).rows[0]!.id;
      await db.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator')", [identity]);
      passwordAge = 7200;
      assert.equal(await setUp(mine, { kc_action_status: 'success' }), 'on');
      await db.query('DELETE FROM staff_roles WHERE identity_id=$1', [identity]);
      const after = await me();
      assert.equal(after.account.displayName, 'Osu Braid Bar');
      assert.deepEqual([after.twoStepSet, after.twoStepUrl], [true, undefined], 'the suggestion goes at once');
      assert.equal((await db.query("SELECT 1 FROM audit_events WHERE actor_id=$1 AND action='auth.two_step_set_up'", [identity])).rows.length, 1);

      // A quiet return keeps the old password time; a new password without a code means it was switched off again.
      assert.equal((await service.me((await login()).req)).twoStepSet, true);
      await db.query("UPDATE identities SET two_step_set_at=now()-interval '3 hours' WHERE id=$1", [identity]);
      const later = await service.me((await login()).req);
      assert.deepEqual([later.twoStepSet, later.twoStepUrl], [undefined, 'https://lobby.example/two-step']);
      idClaims = { amr: ['pwd', 'otp'] };
      const withCode = await service.me((await login()).req);
      assert.deepEqual([withCode.twoStepSet, withCode.twoStepUrl], [undefined, undefined]);

      // Without a session it is an ordinary sign-in.
      const guest = new URL((await service.startTwoStep(anonymous, '/account/')).url);
      assert.equal(guest.searchParams.get('kc_action'), null);
    } finally { idClaims = {}; organizations = []; passwordAge = 0; delete process.env.MATLAO_ORGANIZATIONS; delete process.env.ACCESSLOBBY_ACCOUNT_URL; [subject, personId] = before; await db.query('DELETE FROM auth_login_limits'); }
  });
  await t.test('M-045: password checks for sensitive actions and staff work', async () => {
    subject = 'person-c';
    personId = 'c4f0a7e2-35d1-4f39-9d55-2b0f6f3a8c11';
    mode = 'normal';
    const reauth = await begin(false, true);
    assert.equal(reauth.url.searchParams.get('prompt'), 'login');
    assert.equal(reauth.url.searchParams.get('max_age'), '0');
    assert.equal(reauth.url.searchParams.get('prompt') === 'login' && (await begin()).url.searchParams.get('prompt'), null);
    // A password check whose AccessLobby sign-in is old is refused.
    passwordAge = 3600;
    const stale = await begin(false, true);
    await assert.rejects(() => service.callback(stale.req, stale.query), status(400));
    // A member remembered for an hour signs in, but deleting needs a fresh password.
    const member = await login();
    const me = await service.me(member.req);
    const write = { headers: { ...member.req.headers, origin, 'x-csrf-token': me.csrfToken } };
    await service.assertMutation(write);
    await assert.rejects(() => service.assertRecentPassword(write), (error: any) =>
      error?.getStatus?.() === 403 && error.getResponse().error === 'reauth_required');
    passwordAge = 0;
    const checked = await begin(false, true);
    const done = await service.callback(checked.req, checked.query);
    const fresh = { headers: { cookie: done.cookies.find(x => x.startsWith('matlao_session='))!.split(';')[0]! } };
    const freshMe = await service.me(fresh);
    assert.equal((await service.assertRecentPassword({ headers: { ...fresh.headers, origin, 'x-csrf-token': freshMe.csrfToken } })).accountId, me.account.id);
    // A staff identity with an old password entry is sent to a password check, not signed in.
    const identity = (await db.query<{ id: string }>('SELECT id FROM identities WHERE subject=$1', ['person-c'])).rows[0]!.id;
    await db.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'moderator')", [identity]);
    passwordAge = 3601;
    const staffFlow = await begin();
    await assert.rejects(() => service.callback(staffFlow.req, staffFlow.query), (error: any) =>
      error?.constructor?.name === 'PasswordCheckNeeded' && error.returnTo === '/feed?view=following');
    // A staff session ends once its last password entry passes the staff limit.
    await db.query("UPDATE auth_sessions SET provider_auth_time=provider_auth_time-3601 WHERE token_hash=$1",
      [hash(fresh.headers.cookie.split('=')[1]!)]);
    await assert.rejects(() => service.me(fresh), status(401));
    passwordAge = 0;
    const staff = await login();
    const cookie = staff.complete.cookies.find(x => x.startsWith('matlao_session='))!;
    assert.ok(Number(/Max-Age=(\d+)/.exec(cookie)![1]) <= 3600);
    await db.query("DELETE FROM staff_roles WHERE identity_id=$1", [identity]);
  });
  await t.test('M-219: a deletion waits for a check, as often as the person chose, on every device', async () => {
    subject = 'person-deletes'; personId = newId(); mode = 'normal'; passwordAge = 0;
    await db.query('DELETE FROM auth_login_limits');
    const cookieOf = (done: { cookies: string[] }) => done.cookies.find(x => x.startsWith('matlao_session='))!.split(';')[0]!;
    const write = async (cookie: string) => ({ headers: { cookie, origin, 'x-csrf-token': (await service.me({ headers: { cookie } })).csrfToken } });
    // The browser that is signed in makes the check, so its old session cookie goes along.
    const confirm = async (cookie: string, kind: true | 'deletion' = 'deletion') => {
      const flow = await begin(false, kind);
      return cookieOf(await service.callback({ headers: { cookie: flow.req.headers.cookie + '; ' + cookie } }, flow.query));
    };
    const asks = (error: any) => error?.getStatus?.() === 403 && error.getResponse().error === 'deletion_check_required';
    let deleted = 0;
    const remove = async (cookie: string, always = false) => service.withDeletionCheck(await write(cookie), async () => ++deleted, always);
    const set = async (cookie: string, frequency: unknown) => service.setDeletionCheck(await write(cookie), { frequency });
    const age = (hours: number) => db.query('UPDATE identities SET deletion_checked_at=deletion_checked_at-make_interval(hours => $2) WHERE subject=$1', [subject, hours]);

    // Every time: signing in, or a check for something else, is not a check for a deletion.
    let phone = cookieOf((await login()).complete);
    const laptop = cookieOf((await login()).complete);
    assert.deepEqual(await service.deletionCheck({ headers: { cookie: phone } }), { frequency: 'every_time', checkedUntil: null });
    await assert.rejects(remove(phone), asks);
    phone = await confirm(phone, true);
    await assert.rejects(remove(phone), asks);
    phone = await confirm(phone);
    // A password from before the question is an ordinary sign-in, however recent it is.
    passwordAge = 60;
    await assert.rejects(confirm(phone), status(400));
    passwordAge = 0;
    // One check, one deletion, in the browser that made it; also when two are asked at once.
    await assert.rejects(remove(laptop), asks);
    const both = await Promise.allSettled([remove(phone), remove(phone)]);
    assert.deepEqual(both.map(one => one.status).sort(), ['fulfilled', 'rejected']);
    assert.equal(deleted, 1);
    await assert.rejects(remove(phone), asks);
    // A refused deletion deleted nothing, so its check still counts.
    phone = await confirm(phone);
    await assert.rejects(service.withDeletionCheck(await write(phone), async () => { throw new ForbiddenException('In use'); }), /In use/);
    await remove(phone);
    // An unused check runs out.
    phone = await confirm(phone);
    await db.query("UPDATE auth_sessions SET deletion_check_at=deletion_check_at-interval '16 minutes' WHERE deletion_check_at IS NOT NULL");
    await assert.rejects(remove(phone), asks);

    // Asking less often needs its own check, which is then used up.
    for (const frequency of ['day', 'week', 'month', 'never']) await assert.rejects(set(phone, frequency), asks);
    await assert.rejects(set(phone, 'yearly'), status(400));
    for (const [frequency, hours] of [['day', 24], ['week', 168], ['month', 720]] as const) {
      phone = await confirm(phone);
      const now = await set(phone, frequency);
      assert.equal(now.frequency, frequency);
      assert.ok(Math.abs(new Date(now.checkedUntil!).getTime() - Date.now() - hours * 3_600_000) < 60_000);
      await assert.rejects(set(phone, 'never'), asks);
      await remove(phone);
      await remove(phone);
      // The same on the other device, until the time is over.
      await remove(laptop);
      await age(hours - 1);
      await remove(laptop);
      await age(1);
      await assert.rejects(remove(laptop), asks);
      assert.equal((await service.deletionCheck({ headers: { cookie: laptop } })).checkedUntil, null);
      phone = await confirm(phone);
      await remove(laptop);
      // Closing the account asks whatever was chosen. The check just made is used for it.
      await assert.rejects(remove(laptop, true), asks);
      await remove(phone, true);
      await assert.rejects(remove(phone, true), asks);
    }
    phone = await confirm(phone);
    await set(phone, 'never');
    await age(10_000);
    await remove(laptop);
    await assert.rejects(remove(laptop, true), asks);
    // Never still needs the sign-in and this page's own token.
    await assert.rejects(service.withDeletionCheck({ headers: { cookie: laptop, origin } }, async () => ++deleted), status(403));
    // Asking more often needs nothing.
    assert.equal((await set(laptop, 'month')).frequency, 'month');
    await set(laptop, 'every_time');
    await assert.rejects(remove(phone), asks);

    // Ending a sign-in elsewhere may mean a lost device: every deletion asks again.
    phone = await confirm(phone);
    await set(phone, 'never');
    await service.endSignIns(await write(phone), 'others');
    assert.deepEqual(await service.deletionCheck({ headers: { cookie: phone } }), { frequency: 'every_time', checkedUntil: null });

    // A check leaves the person in the account they act for; there a curated account always asks.
    const me = await service.me({ headers: { cookie: phone } });
    const curated = newId();
    await db.query("INSERT INTO accounts(id,kind,display_name,plan,managed) VALUES($1,'personal','Curated','Free',true)", [curated]);
    await db.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'account_manager')", [me.user.id]);
    phone = await confirm(phone);
    await set(phone, 'never');
    await service.switchAccount(await write(phone), { accountId: curated });
    await assert.rejects(remove(phone), asks);
    phone = await confirm(phone);
    assert.equal((await service.me({ headers: { cookie: phone } })).account.id, curated);
    await remove(phone);
    await assert.rejects(remove(phone), asks);
    // M-231: AccessLobby may end the old sign-in while the new password is typed. The check still comes back to the account it was asked in.
    await db.query('UPDATE auth_sessions SET revoked_at=now() WHERE active_account_id=$1', [curated]);
    phone = await confirm(phone);
    assert.equal((await service.me({ headers: { cookie: phone } })).account.id, curated);
    await remove(phone);
    // So does any sign-in an open page waits for, however it was started.
    const forPage = async (cookie: string, reauth: boolean) => {
      const response = await service.start(anonymous, '/auth-complete/?attempt=' + newId(), false, reauth);
      const url = new URL(response.url), code = randomBytes(12).toString('hex');
      codes.set(code, { nonce: url.searchParams.get('nonce')!, challenge: url.searchParams.get('code_challenge')! });
      return cookieOf(await service.callback({ headers: { cookie: response.setCookie.split(';')[0]! + '; ' + cookie } }, { state: url.searchParams.get('state')!, code, iss: issuer }));
    };
    const accountOf = async (cookie: string) => (await service.me({ headers: { cookie } })).account.id;
    phone = await forPage(phone, false);
    assert.equal(await accountOf(phone), curated);
    phone = await forPage(phone, true);
    assert.equal(await accountOf(phone), curated);
    // A sign-in that ended long ago says nothing, and neither does one for an account this person may no longer open.
    await db.query("UPDATE auth_sessions SET revoked_at=now()-interval '2 hours' WHERE active_account_id=$1", [curated]);
    assert.equal(await accountOf(await forPage(phone, false)), me.account.id);
    await db.query('UPDATE auth_sessions SET revoked_at=now() WHERE active_account_id=$1', [curated]);
    await db.query("DELETE FROM staff_roles WHERE identity_id=$1", [me.user.id]);
    assert.equal(await accountOf(await forPage(phone, false)), me.account.id);
    await db.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'account_manager')", [me.user.id]);
    phone = await confirm(phone);
    await service.switchAccount(await write(phone), { accountId: curated });
    // Any other sign-in opens the person's own account, as before.
    assert.equal((await service.me({ headers: { cookie: await confirm(phone, true) } })).account.id, me.account.id);
    await db.query("DELETE FROM staff_roles WHERE identity_id=$1", [me.user.id]);
    const trail = (await db.query<{ metadata: any }>("SELECT metadata FROM audit_events WHERE action='auth.deletion_check_set' AND actor_id=$1 ORDER BY created_at LIMIT 1", [me.user.id])).rows[0]!;
    assert.deepEqual(trail.metadata, { from: 'every_time', to: 'day' });
    await db.query('DELETE FROM auth_login_limits');
  });
  await t.test('M-238: a profile is made only for somebody who said they are 18 or older, and the time is kept', async () => {
    subject = 'person-adult';
    personId = '0c9d8e7f-6a5b-4c3d-8e2f-1a0b9c8d7e6f';
    mode = 'normal';
    const rows = async () => (await db.query<{ age_confirmed_at: string | null }>("SELECT age_confirmed_at FROM identities WHERE subject='person-adult'")).rows;
    for (const signup of [false, true]) {
      const flow = await begin(signup, false, false);
      await assert.rejects(() => service.callback(flow.req, flow.query), (e: any) => e.constructor.name === 'AgeNeeded' && e.returnTo === '/feed?view=following' && e.invite === null);
      assert.deepEqual(await rows(), [], 'nothing was created');
    }
    await login();
    const kept = new Date((await rows())[0]!.age_confirmed_at!).getTime();
    assert.ok(Math.abs(Date.now() - kept) < 60000);
    // A member is never asked, and no later sign-in moves the time. Also not somebody from before the question.
    const again = await begin(false, false, false);
    await service.callback(again.req, again.query);
    assert.equal(new Date((await rows())[0]!.age_confirmed_at!).getTime(), kept);
    await db.query("UPDATE identities SET age_confirmed_at=NULL WHERE subject='person-adult'");
    const older = await begin(false, false, false);
    await service.callback(older.req, older.query);
    await login();
    assert.equal((await rows())[0]!.age_confirmed_at, null, 'a member from before is not marked as asked');
    await db.query('DELETE FROM auth_login_limits');
  });
  await t.test('M-064: after a completed account deletion, the next sign-in starts a fresh Matlao profile', async () => {
    subject = 'person-d';
    personId = 'd2e6b1c4-7a58-4f0e-9c3b-6a1f2e8d4b90';
    mode = 'normal';
    const first = await login();
    const before = (await service.me(first.req)).account.id;
    const identity = (await db.query<{ id: string }>('SELECT id FROM identities WHERE subject=$1', ['person-d'])).rows[0]!.id;
    // A pending or cancelled request keeps the same account, so the person can still cancel.
    await db.query("INSERT INTO account_deletions(id,account_id,requested_by,requested_at,due_at) VALUES(gen_random_uuid(),$1,$2,now(),now()+interval '30 days')", [before, identity]);
    assert.equal((await service.me((await login()).req)).account.id, before);
    await db.query("UPDATE account_deletions SET requested_at=now()-interval '31 days',due_at=now()-interval '1 day',completed_at=now() WHERE account_id=$1", [before]);
    // M-238: a new profile is joining again, so the age question comes again; nothing changes before the answer.
    const unasked = await begin(false, false, false);
    await assert.rejects(() => service.callback(unasked.req, unasked.query), (e: Error) => e.constructor.name === 'AgeNeeded');
    assert.equal((await db.query<{ account_id: string }>('SELECT account_id FROM identities WHERE id=$1', [identity])).rows[0]!.account_id, before);
    await db.query("UPDATE identities SET age_confirmed_at='2026-01-01' WHERE id=$1", [identity]);
    const fresh = await login();
    assert.ok(Date.now() - new Date((await db.query<{ age_confirmed_at: string }>('SELECT age_confirmed_at FROM identities WHERE id=$1', [identity])).rows[0]!.age_confirmed_at).getTime() < 60000, 'the new answer is kept');
    const me = await service.me(fresh.req);
    assert.notEqual(me.account.id, before);
    assert.equal(me.account.plan, 'Free');
    const rows = (await db.query<{ account_id: string }>('SELECT account_id FROM account_memberships WHERE identity_id=$1', [identity])).rows;
    assert.deepEqual(rows.map(r => r.account_id), [me.account.id], 'the deleted account is no longer reachable');
    assert.equal((await db.query<{ account_id: string }>('SELECT account_id FROM identities WHERE id=$1', [identity])).rows[0]!.account_id, me.account.id);
    assert.equal((await db.query('SELECT 1 FROM accounts WHERE id=$1', [before])).rows.length, 1, 'the old row stays for records others rely on');
    assert.equal((await db.query("SELECT 1 FROM audit_events WHERE action='account.fresh_start_after_deletion' AND account_id=$1", [me.account.id])).rows.length, 1);
    // Later sign-ins keep the new profile.
    assert.equal((await service.me((await login()).req)).account.id, me.account.id);
  });
  await t.test('M-066: invite-only sign-up needs an unused code; members are never asked', async () => {
    process.env.MATLAO_SIGNUP_MODE = 'invite';
    process.env.MATLAO_INVITES_PER_MEMBER = '3';
    const gated = new AuthService(database as any);
    assert.equal(gated.signupSettings().inviteOnly, true);
    delete process.env.MATLAO_SIGNUP_MODE;
    delete process.env.MATLAO_INVITES_PER_MEMBER;
    const invites = new InvitesService(database as any);
    const join = async (invite?: string, source?: string, auth = gated, country?: string, adult = true) => {
      const response = await auth.start(anonymous, '/', true, false, false, invite, adult);
      const url = new URL(response.url);
      const code = randomBytes(12).toString('hex');
      codes.set(code, { nonce: url.searchParams.get('nonce')!, challenge: url.searchParams.get('code_challenge')! });
      const cookie = response.setCookie.split(';')[0]! + (source ? '; matlao_src=' + encodeURIComponent(source) : '');
      return auth.callback({ headers: country ? { cookie, 'cf-ipcountry': country } : { cookie } }, { state: url.searchParams.get('state')!, code, iss: issuer });
    };
    // An existing member signs in as before.
    subject = 'person-a';
    personId = 'a5b9cc28-1926-4bb8-a437-9dcf83bc54c3';
    mode = 'normal';
    const member = await join();
    const memberCookie = member.cookies.find(x => x.startsWith('matlao_session='))!.split(';')[0]!;
    const memberCtx = await gated.requireAccount({ headers: { cookie: memberCookie } });
    const mine = await invites.mine(memberCtx.identityId, gated.signupSettings());
    assert.equal(mine.codes.length, 3);
    assert.deepEqual((await invites.mine(memberCtx.identityId, gated.signupSettings())).codes, mine.codes, 'no new codes on a second look');
    // A new person without a code, or with a made-up one, is refused and nothing is created.
    subject = 'person-e';
    personId = 'e7a1c3d5-2b4f-4e6a-8c0d-1f3b5d7e9a20';
    const before = (await db.query<{ count: number }>('SELECT count(*)::int AS count FROM identities')).rows[0]!.count;
    await assert.rejects(join(), (e: Error) => e.constructor.name === 'InviteNeeded');
    await assert.rejects(join('ABCDEFGHJK'), (e: Error) => e.constructor.name === 'InviteNeeded');
    assert.equal((await db.query<{ count: number }>('SELECT count(*)::int AS count FROM identities')).rows[0]!.count, before);
    // With a real code they join, and the code is spent.
    const code = mine.codes[0]!.code;
    // M-238: without the age confirmation nothing is created and the code stays theirs.
    await assert.rejects(join(code, undefined, gated, undefined, false), (e: any) => e.constructor.name === 'AgeNeeded' && e.invite === code && e.returnTo === '/');
    await assert.rejects(join(undefined, undefined, gated, undefined, false), (e: Error) => e.constructor.name === 'InviteNeeded', 'who cannot join yet is not asked their age');
    assert.equal((await db.query<{ count: number }>('SELECT count(*)::int AS count FROM identities')).rows[0]!.count, before);
    assert.equal((await db.query<{ used_at: unknown }>('SELECT used_at FROM invite_codes WHERE code=$1', [code])).rows[0]!.used_at, null);
    const joined = await join(code.toLowerCase().slice(0, 5) + '-' + code.slice(5).toLowerCase(), 'us=whatsapp&uc=pilot&lp=%2Fpost%2F');
    assert.ok(joined.cookies.some(x => x.startsWith('matlao_session=')));
    // M-090: the spent invite is recorded as the new member's source, credited to the inviter, and the source cookie is cleared.
    assert.ok(joined.cookies.some(x => x.startsWith('matlao_src=;') && x.includes('Max-Age=0')));
    const invitedSource = (await db.query<{ via: string; referrer_account_id: string; utm_source: string; utm_campaign: string; landing_path: string }>(
      "SELECT s.via,s.referrer_account_id,s.utm_source,s.utm_campaign,s.landing_path FROM signup_sources s JOIN identities i ON i.account_id=s.account_id WHERE i.subject='person-e'")).rows[0]!;
    assert.deepEqual({ ...invitedSource }, { via: 'invite', referrer_account_id: memberCtx.accountId, utm_source: 'whatsapp', utm_campaign: 'pilot', landing_path: '/post/' });
    assert.equal(member.cookies.some(x => x.startsWith('matlao_src=')), false, 'an existing member signing in leaves the cookie alone');
    assert.equal((await invites.mine(memberCtx.identityId, gated.signupSettings())).codes[0]!.status, 'used');
    // M-090/M-106: a new allowance each month. Last month's unused codes stay valid and count towards it, so they never pile up; its used one drops off the list.
    await db.query("UPDATE invite_codes SET created_at=created_at-interval '40 days' WHERE inviter_identity_id=$1", [memberCtx.identityId]);
    const nextMonth = await invites.mine(memberCtx.identityId, gated.signupSettings());
    assert.equal(nextMonth.codes.filter((c: any) => c.status === 'available').length, 3, 'two left from last month plus one new');
    assert.equal(nextMonth.codes.some((c: any) => c.code === code), false);
    assert.ok(Date.parse(nextMonth.nextInvitesAt!) > Date.now());
    assert.equal((await invites.mine(memberCtx.identityId, gated.signupSettings())).codes.length, 3, 'no more this month');
    subject = 'person-f';
    personId = 'f1b2c3d4-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
    await assert.rejects(join(code), (e: Error) => e.constructor.name === 'InviteNeeded', 'a used code cannot be reused');
    // Open mode lists no codes; the waitlist answers the same way twice.
    assert.deepEqual(await invites.mine(memberCtx.identityId, { inviteOnly: false, invitesPerMember: 3 }), { inviteOnly: false, codes: [], perMonth: 3, period: 'month', nextInvitesAt: null });
    assert.deepEqual(await invites.joinWaitlist({ email: 'new@example.com' }), { listed: true });
    assert.deepEqual(await invites.joinWaitlist({ email: 'NEW@example.com' }), { listed: true });
    assert.equal((await db.query<{ count: number }>('SELECT count(*)::int AS count FROM waitlist_entries')).rows[0]!.count, 1);
    // The same mailbox with a tag is the same person (M-193).
    assert.deepEqual(await invites.joinWaitlist({ email: 'New+again@example.com' }), { listed: true });
    assert.equal((await db.query<{ count: number }>('SELECT count(*)::int AS count FROM waitlist_entries')).rows[0]!.count, 1);
    await assert.rejects(invites.joinWaitlist({ email: 'nope' }), status(400));
    await assert.rejects(invites.waitlist(memberCtx.identityId), status(403));

    // M-090: member links and campaigns, with sign-up open.
    const referrals = new ReferralsService(database as any);
    const key = (await referrals.key(memberCtx.accountId))!;
    assert.match(key, /^[A-HJ-NP-Z2-9]{8}$/);
    assert.equal(await referrals.key(memberCtx.accountId), key, 'the same key every time');
    assert.deepEqual(await referrals.inviter(key.toLowerCase()), { inviterName: (await db.query<{ display_name: string }>('SELECT display_name FROM accounts WHERE id=$1', [memberCtx.accountId])).rows[0]!.display_name });
    assert.deepEqual(await referrals.inviter('ZZZZZZZZ'), { inviterName: null });
    assert.deepEqual(await referrals.inviter(code), { inviterName: null }, 'a spent code names nobody');
    await assert.rejects(referrals.inviter('nope'), status(400));
    const open = new AuthService(database as any);
    subject = 'person-g';
    personId = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
    await join(undefined, 'ref=' + key + '&us=instagram', open);
    subject = 'person-h';
    personId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5e';
    await join(undefined, 'us=Facebook&um=paid&uc=Launch%20Week', open);
    subject = 'person-i';
    personId = '2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6f';
    await join(undefined, 'ref=<script>&us=' + 'x'.repeat(80), open);
    const sources = (await db.query<{ subject: string; via: string; referrer_account_id: string | null; utm_source: string | null; utm_campaign: string | null }>(
      "SELECT i.subject,s.via,s.referrer_account_id,s.utm_source,s.utm_campaign FROM signup_sources s JOIN identities i ON i.account_id=s.account_id WHERE i.subject IN ('person-g','person-h','person-i') ORDER BY i.subject")).rows.map(r => ({ ...r }));
    assert.deepEqual(sources, [
      { subject: 'person-g', via: 'member_link', referrer_account_id: memberCtx.accountId, utm_source: 'instagram', utm_campaign: null },
      { subject: 'person-h', via: 'campaign', referrer_account_id: null, utm_source: 'facebook', utm_campaign: 'launch week' },
      { subject: 'person-i', via: 'direct', referrer_account_id: null, utm_source: null, utm_campaign: null },
    ]);
    assert.equal(await referrals.brought(memberCtx.accountId), 2);
    assert.equal(parseSourceCookie('other=1'), null);
    assert.equal(parseSourceCookie('matlao_src=lp%3D%2F%2Fevil.example'), null, 'only same-site paths are kept');
    // The admin report counts sources and inviters; members cannot read it.
    await assert.rejects(referrals.report(memberCtx.identityId, 30), status(403));
    await db.query("INSERT INTO staff_roles(identity_id,role) VALUES($1,'admin') ON CONFLICT DO NOTHING", [memberCtx.identityId]);
    const report = await referrals.report(memberCtx.identityId, 30);
    assert.deepEqual({ ...report.totals, direct: report.totals.direct >= 1 }, { invite: 1, memberLink: 1, campaign: 1, direct: true }, 'earlier tests also created direct sign-ups');
    const me = report.inviters.find((r: any) => r.accountId === memberCtx.accountId)!;
    assert.deepEqual({ codes: me.codes, codesUsed: me.codesUsed, brought: me.brought, viaLink: me.viaLink }, { codes: 4, codesUsed: 1, brought: 2, viaLink: 1 });
    assert.ok(report.campaigns.some((c: any) => c.source === 'facebook' && c.campaign === 'launch week' && c.joined === 1));
    assert.ok(report.recent.some((r: any) => r.via === 'member_link' && r.source === 'instagram'));

    // M-090 (owner, 13 Dec): an admin page sets invite-only and the monthly allowance, overriding the server defaults.
    assert.deepEqual((await invites.settings(memberCtx.identityId, await open.currentSignupSettings())).fromAdmin, { inviteOnly: false, perMonth: false });
    await assert.rejects(invites.saveSettings(memberCtx, { inviteOnly: 'yes', perMonth: 3 }), status(400));
    await assert.rejects(invites.saveSettings(memberCtx, { inviteOnly: true, perMonth: 51 }), status(400));
    await assert.rejects(invites.saveSettings(memberCtx, { inviteOnly: true, perMonth: 7, period: 'decade' }), status(400));
    assert.deepEqual(await invites.saveSettings(memberCtx, { inviteOnly: true, perMonth: 7 }), { inviteOnly: true, perMonth: 7, period: 'month' });
    const adminSet = await open.currentSignupSettings();
    assert.deepEqual({ inviteOnly: adminSet.inviteOnly, perMonth: adminSet.invitesPerMember }, { inviteOnly: true, perMonth: 7 }, 'the admin setting wins over MATLAO_SIGNUP_MODE=open');
    assert.equal((await invites.mine(memberCtx.identityId, adminSet)).codes.filter((c: any) => c.status === 'available').length, 7, 'topped up to 7 in hand');
    // M-106 (owner, 13 Dec): the allowance can renew each day or week instead.
    await invites.saveSettings(memberCtx, { inviteOnly: true, perMonth: 2, period: 'day' });
    const daily = await open.currentSignupSettings();
    assert.equal(daily.period, 'day');
    const today = await invites.mine(memberCtx.identityId, daily);
    assert.equal(today.period, 'day');
    assert.equal(today.codes.filter((c: any) => c.status === 'available').length, 7, 'codes already held stay valid; none added above the allowance');
    assert.ok(Date.parse(today.nextInvitesAt!) - Date.now() <= 86400000);
    await db.query("UPDATE invite_codes SET used_at=now(), used_by=$1 WHERE inviter_identity_id=$1 AND used_at IS NULL", [memberCtx.identityId]);
    await db.query("UPDATE invite_codes SET created_at=created_at-interval '2 days' WHERE inviter_identity_id=$1", [memberCtx.identityId]);
    assert.equal((await invites.mine(memberCtx.identityId, daily)).codes.filter((c: any) => c.status === 'available').length, 2, 'a new day brings 2 new codes');
    await invites.saveSettings(memberCtx, { inviteOnly: true, perMonth: 2, period: 'year' });
    assert.equal(new Date((await invites.mine(memberCtx.identityId, await open.currentSignupSettings())).nextInvitesAt!).getUTCMonth(), 0, 'a new year starts in January');
    await invites.saveSettings(memberCtx, { inviteOnly: true, perMonth: 2, period: 'week' });
    const weekly = await invites.mine(memberCtx.identityId, await open.currentSignupSettings());
    assert.equal(new Date(weekly.nextInvitesAt!).getUTCDay(), 1, 'weeks start on Monday');
    subject = 'person-j';
    personId = '3a4b5c6d-7e8f-4a9b-8c1d-2e3f4a5b6c70';
    await assert.rejects(join(undefined, undefined, open), (e: Error) => e.constructor.name === 'InviteNeeded', 'invite-only from the admin page applies at sign-up');
    await invites.saveSettings(memberCtx, { inviteOnly: false, perMonth: 3 });
    await join(undefined, undefined, open);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM audit_events WHERE action='admin.invite_settings'")).rows[0]!.n, 5);

    // M-129: a country can have its own sign-up rule; the network country and its currency are stored.
    process.env.AUTH_TRUST_CF_CONNECTING_IP = 'true';
    await db.query("INSERT INTO commercial_settings(key,value) VALUES('countries',$1::jsonb) ON CONFLICT (key) DO UPDATE SET value=excluded.value", [JSON.stringify({
      currencies: ['GHS', 'USD'], defaultCurrency: 'USD', unknownAccess: 'default',
      rules: { GH: { access: 'default', currency: 'GHS' }, RU: { access: 'closed', currency: null }, NG: { access: 'invite', currency: null } },
    })]);
    subject = 'person-k';
    personId = '4b5c6d7e-8f9a-4b1c-9d2e-3f4a5b6c7d81';
    await assert.rejects(join(undefined, undefined, open, 'RU'), (e: Error) => e.constructor.name === 'CountryClosed', 'a closed country takes no new profiles');
    await assert.rejects(join(undefined, undefined, open, 'NG'), (e: Error) => e.constructor.name === 'InviteNeeded', 'an invite-only country needs a code while the rest is open');
    assert.equal((await db.query("SELECT count(*)::int AS n FROM identities WHERE subject='person-k'")).rows[0]!.n, 0, 'nothing was created');
    await join(undefined, undefined, open, 'GB');
    const local = async (who: string) => ({ ...(await db.query<{ country: string | null; country_source: string | null; currency: string | null }>(
      "SELECT a.country,a.country_source,a.currency FROM accounts a JOIN identities i ON i.account_id=a.id WHERE i.subject=$1", [who])).rows[0] });
    assert.deepEqual(await local('person-k'), { country: 'GB', country_source: 'network', currency: null });
    // A member from before countries learns their network country once; their own choice is never replaced.
    subject = 'person-j';
    personId = '3a4b5c6d-7e8f-4a9b-8c1d-2e3f4a5b6c70';
    await join(undefined, undefined, open, 'GH');
    assert.deepEqual(await local('person-j'), { country: 'GH', country_source: 'network', currency: null });
    await db.query("UPDATE accounts SET country='KE', country_source='member' WHERE id=(SELECT account_id FROM identities WHERE subject='person-j')");
    await join(undefined, undefined, open, 'GH');
    assert.deepEqual(await local('person-j'), { country: 'KE', country_source: 'member', currency: null });
    await db.query("DELETE FROM commercial_settings WHERE key='countries'");
    delete process.env.AUTH_TRUST_CF_CONNECTING_IP;

    // M-104 (owner, 13 Dec): waitlist invites go out by email at a random time 2-72 hours after joining.
    const hoursAhead = async (email: string) => (await db.query<{ h: number }>(
      'SELECT extract(epoch FROM invite_due_at-created_at)/3600 AS h FROM waitlist_entries WHERE lower(email)=lower($1)', [email])).rows[0]!.h;
    const earlier = await hoursAhead('new@example.com');
    assert.ok(earlier >= 2 && earlier <= 72, 'joined under the default range');
    await invites.saveSettings(memberCtx, { inviteOnly: false, perMonth: 3, waitlist: { autoInvite: false, minHours: 2, maxHours: 72 } });
    await invites.joinWaitlist({ email: 'later@example.com' });
    assert.equal(await hoursAhead('later@example.com'), null, 'switch off: no time given');
    await assert.rejects(invites.saveSettings(memberCtx, { inviteOnly: false, perMonth: 3, waitlist: { autoInvite: true, minHours: 10, maxHours: 5 } }), status(400));
    await assert.rejects(invites.saveSettings(memberCtx, { inviteOnly: false, perMonth: 3, waitlist: { autoInvite: true, minHours: 1, maxHours: 8761 } }), status(400));
    await assert.rejects(invites.saveSettings(memberCtx, { inviteOnly: false, perMonth: 3, waitlist: { autoInvite: true, minHours: 1, maxHours: 2, maxUnit: 'decade' } }), status(400));
    // Admins can give the range in days, weeks, months or years; it is kept in hours.
    assert.deepEqual((await invites.saveSettings(memberCtx, { inviteOnly: false, perMonth: 3, waitlist: { autoInvite: false, minHours: 48, maxHours: 8760, minUnit: 'day', maxUnit: 'year' } })).waitlist, { autoInvite: false, minHours: 48, maxHours: 8760, minUnit: 'day', maxUnit: 'year' });
    await invites.saveSettings(memberCtx, { inviteOnly: false, perMonth: 3, waitlist: { autoInvite: true, minHours: 3, maxHours: 4 } });
    const later = await hoursAhead('later@example.com');
    assert.ok(later !== null, 'turning the switch on schedules people already waiting');
    const settingsNow = await invites.settings(memberCtx.identityId, await open.currentSignupSettings());
    assert.deepEqual({ waitlist: settingsNow.waitlist, mailReady: settingsNow.mailReady }, { waitlist: { autoInvite: true, minHours: 3, maxHours: 4, minUnit: 'hour', maxUnit: 'hour' }, mailReady: false });
    // Nothing is sent without mail settings, before the time, or with the switch off.
    const outbox: { to: string; subject: string; text: string }[] = [];
    const send = async (m: any) => { outbox.push(m); };
    assert.equal(await sendDueWaitlistInvites(database as any, { send: null, origin: 'https://matlao.test' }), 0);
    assert.equal(await sendDueWaitlistInvites(database as any, { send, origin: 'https://matlao.test' }), 0, 'not due yet');
    const entries = (await invites.waitlist(memberCtx.identityId)).entries;
    const laterEntry = entries.find((e: any) => e.email === 'later@example.com')!;
    assert.ok(laterEntry.dueAt && !laterEntry.sentAt);
    await db.query('UPDATE waitlist_entries SET invite_due_at=now() WHERE id=$1', [laterEntry.id]);
    await db.query("INSERT INTO waitlist_entries(id,email,invite_due_at) VALUES($1,'same@example.test',now())", [newId()]);
    await invites.saveSettings(memberCtx, { inviteOnly: false, perMonth: 3, waitlist: { autoInvite: false, minHours: 3, maxHours: 4 } });
    assert.equal(await sendDueWaitlistInvites(database as any, { send, origin: 'https://matlao.test' }), 0, 'switch off holds due invites');
    await invites.saveSettings(memberCtx, { inviteOnly: false, perMonth: 3, waitlist: { autoInvite: true, minHours: 3, maxHours: 4 } });
    assert.equal(await sendDueWaitlistInvites(database as any, { send, origin: 'https://matlao.test' }), 1);
    assert.equal(outbox.length, 1, 'an existing member on the waitlist gets no email');
    assert.equal(outbox[0]!.to, 'later@example.com');
    const sentCode = (await db.query<{ code: string; inviter_identity_id: string | null }>(
      "SELECT c.code,c.inviter_identity_id FROM waitlist_entries w JOIN invite_codes c ON c.id=w.invite_code_id WHERE w.email='later@example.com'")).rows[0]!;
    assert.equal(sentCode.inviter_identity_id, null);
    assert.ok(outbox[0]!.text.includes('https://matlao.test/join/?code=' + sentCode.code));
    assert.equal(await sendDueWaitlistInvites(database as any, { send, origin: 'https://matlao.test' }), 0, 'sent once only');
    assert.match((await db.query<{ last_error: string }>("SELECT last_error FROM waitlist_entries WHERE email='same@example.test'")).rows[0]!.last_error, /Already a member/);
    invites.origin = 'https://matlao.test';
    invites.mail = send;
    await assert.rejects(invites.sendNow(memberCtx, laterEntry.id), status(400));
    // A failed send keeps the code, records why and tries again later.
    const failing = (await invites.waitlist(memberCtx.identityId)).entries.find((e: any) => e.email === 'new@example.com')!;
    invites.mail = null;
    await assert.rejects(invites.sendNow(memberCtx, failing.id), status(409), 'no mail settings: nothing is promised');
    assert.ok((await hoursAhead('new@example.com')) >= 2, 'and nothing was changed');
    invites.mail = async () => { throw new Error('Mailbox unavailable'); };
    assert.deepEqual(await invites.sendNow(memberCtx, failing.id), { sent: false, issue: 'Mailbox unavailable' });
    const failed = (await db.query<{ last_error: string; send_attempts: number; due: boolean }>(
      "SELECT last_error,send_attempts,invite_due_at>now() AS due FROM waitlist_entries WHERE email='new@example.com'")).rows[0]!;
    assert.deepEqual({ ...failed }, { last_error: 'Mailbox unavailable', send_attempts: 1, due: true });
    // M-212: a try that keeps failing is shown as stopped, and Send now works with the automatic switch off and says so at once.
    await db.query("UPDATE waitlist_entries SET send_attempts=5 WHERE email='new@example.com'");
    const stopped = async () => (await invites.waitlist(memberCtx.identityId)).entries.find((e: any) => e.email === 'new@example.com')!;
    assert.equal((await stopped()).stopped, true);
    await db.query("UPDATE commercial_settings SET value=jsonb_set(value,'{autoInvite}','false') WHERE key='waitlist'");
    invites.mail = send;
    const beforeNow = outbox.length;
    assert.deepEqual(await invites.sendNow(memberCtx, failing.id), { sent: true, issue: null });
    assert.deepEqual([outbox.length - beforeNow, outbox.at(-1)!.to, (await stopped()).stopped], [1, 'new@example.com', false]);
    // The same holds for a retry: the earlier error is cleared while the new try is on its way.
    await db.query("INSERT INTO waitlist_entries(id,email,invite_due_at,send_attempts,last_error) VALUES($1,'retry@example.com',now(),1,'Mailbox unavailable')", [newId()]);
    const retry = (await invites.waitlist(memberCtx.identityId)).entries.find((e: any) => e.email === 'retry@example.com')!;
    let refusedDuring = false;
    await deliverInvite(database as any, retry.id, { origin: 'https://matlao.test', send: async () => { refusedDuring = await invites.sendNow(memberCtx, retry.id).then(() => false, status(409)); } });
    assert.equal(refusedDuring, true);
    // Two senders never both email a person: while one try is on its way, Send now is refused and nothing says "stopped".
    await db.query("INSERT INTO waitlist_entries(id,email,invite_due_at) VALUES($1,'slow@example.com',now())", [newId()]);
    const slow = async () => (await invites.waitlist(memberCtx.identityId)).entries.find((e: any) => e.email === 'slow@example.com')!;
    let release!: () => void;
    let started!: () => void;
    const onItsWay = new Promise<void>((resolve) => { started = resolve; });
    const slowId = (await slow()).id;
    const first = deliverInvite(database as any, slowId, { origin: 'https://matlao.test', send: async (m) => { started(); await new Promise<void>((resolve) => { release = resolve; }); outbox.push(m); } });
    await onItsWay;
    const during = outbox.length;
    await db.query('UPDATE waitlist_entries SET send_attempts=5 WHERE id=$1', [slowId]);
    assert.equal((await slow()).stopped, false, 'the fifth try is still running');
    await assert.rejects(invites.sendNow(memberCtx, slowId), status(409));
    release();
    assert.deepEqual(await first, { sent: true, issue: null });
    assert.deepEqual([outbox.length - during, !!(await slow()).sentAt, (await slow()).issue], [1, true, null]);
    // Somebody who joined with another address, using a code staff gave by hand, gets no email with a dead code.
    await invites.joinWaitlist({ email: 'by-hand@example.com' });
    const byHand = (await invites.waitlist(memberCtx.identityId)).entries.find((e: any) => e.email === 'by-hand@example.com')!;
    const given = await invites.inviteFromWaitlist(memberCtx.identityId, byHand.id);
    await db.query('UPDATE invite_codes SET used_by=$2,used_at=now() WHERE code=$1', [given.code, memberCtx.identityId]);
    assert.deepEqual(await invites.sendNow(memberCtx, byHand.id), { sent: false, issue: 'Their code was already used; no email sent.' });
    assert.equal(outbox.at(-1)!.to, 'slow@example.com', 'nothing was sent after the slow one');
    // The test goes to the admin's own address, is marked, and its code cannot be a real one.
    const tested = await invites.sendTest(memberCtx.identityId);
    assert.deepEqual([tested.sent, outbox.at(-1)!.to, outbox.at(-1)!.subject], [true, tested.to, 'Test: Your Matlao invite is here']);
    assert.match(outbox.at(-1)!.text, /The code below does not work/);
    invites.mail = async () => { throw new Error('Mailbox unavailable'); };
    assert.deepEqual(await invites.sendTest(memberCtx.identityId), { sent: false, to: tested.to, issue: 'Mailbox unavailable' });
    // Staff codes: one person each, nobody's allowance, and the list shows who joined.
    const allowance = (await invites.mine(memberCtx.identityId, gated.signupSettings())).codes.length;
    for (const count of [0, 21, 1.5, '2', undefined]) await assert.rejects(invites.makeStaffCodes(memberCtx, { count }), status(400));
    const staffMade = (await invites.makeStaffCodes(memberCtx, { count: 2 })).codes;
    assert.equal((await invites.mine(memberCtx.identityId, gated.signupSettings())).codes.length, allowance);
    await invites.saveSettings(memberCtx, { inviteOnly: true, perMonth: 3 });
    subject = 'person-invited-by-staff';
    personId = 'c3d4e5f6-7a8b-4c9d-8e0f-2a3b4c5d6e7f';
    await join(staffMade[0]);
    const listed = (await invites.staffCodes(memberCtx)).codes;
    assert.deepEqual(listed.map((c: any) => [c.code, !!c.usedAt, !!c.member, c.posted]), [[staffMade[1], false, false, false], [staffMade[0], true, true, false]]);
    const staffList = await invites.staffCodes(memberCtx);
    // A code sent to a contact is named to the admin who sent it, and to no other account (M-216).
    await saveContact(db as any, memberCtx, { name: 'Sample maker', number: '0240000001', code: staffMade[1] });
    assert.equal((await invites.staffCodes(memberCtx)).codes[0]!.sentTo, 'Sample maker');
    assert.equal((await invites.staffCodes({ ...memberCtx, accountId: newId() })).codes[0]!.sentTo, null);
    assert.equal((await invites.staffCodes({ ...memberCtx, accountId: newId() })).codes[0]!.sent, true, 'another admin sees that it went out');
    assert.deepEqual([staffList.made, staffList.joined, staffList.posted], [2, 1, 0]);
    // A first post is counted, and an account deleted later leaves no name or link.
    const joinedId = listed[1]!.member!.accountId;
    const [collection, look] = [newId(), newId()];
    await db.query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'Braids')", [collection, joinedId]);
    await db.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,title,caption,style_category,status,published_at)
      VALUES($1,$2,$4,'x',$3,(SELECT id FROM places LIMIT 1),'Look','Neat','Braids','published',now())`, [look, joinedId, collection, look]);
    assert.equal((await invites.staffCodes(memberCtx)).posted, 1);
    await db.query("INSERT INTO account_deletions(id,account_id,due_at,completed_at) VALUES($1,$2,now()+interval '1 day',now())", [newId(), joinedId]);
    assert.deepEqual((await invites.staffCodes(memberCtx)).codes.filter((c: any) => c.usedAt).map((c: any) => [c.member, c.deleted]), [[null, true]]);
    await db.query('DELETE FROM account_deletions WHERE account_id=$1', [joinedId]);
    // The routes that change something refuse a request that did not come from the page.
    const guarded = new InvitesController({ sendTest: assert.fail, makeStaffCodes: assert.fail, sendNow: assert.fail } as any, { assertMutation: async () => { throw new ForbiddenException('CSRF'); } } as any, {} as any);
    await assert.rejects(guarded.test({} as any), status(403));
    await assert.rejects(guarded.makeStaffCodes({} as any, { count: 1 }), status(403));
    await assert.rejects(guarded.sendNow({} as any, failing.id), status(403));
    subject = 'person-late';
    personId = 'd4e5f6a7-8b9c-4d0e-9f1a-3b4c5d6e7f80';
    await assert.rejects(join(staffMade[0]), (e: Error) => e.constructor.name === 'InviteNeeded', 'one person each');
    for (let i = 0; i < 4; i++) await invites.makeStaffCodes(memberCtx, { count: 20 });
    await assert.rejects(invites.makeStaffCodes(memberCtx, { count: 20 }), status(409), 'at most 100 wait unused');
    assert.equal(waitlistInviteMail('https://x.test', 'ABCDEFGHJK').html.includes('<script'), false);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM audit_events WHERE action='admin.waitlist_settings'")).rows[0]!.n, 5);
    await db.query("DELETE FROM commercial_settings WHERE key='waitlist'");
    await db.query("DELETE FROM commercial_settings WHERE key='invites'");
    await db.query("DELETE FROM staff_roles WHERE identity_id=$1 AND role='admin'", [memberCtx.identityId]);
    await assert.rejects(invites.settings(memberCtx.identityId, await open.currentSignupSettings()), status(403));
    for (const refused of [() => invites.staffCodes(memberCtx), () => invites.makeStaffCodes(memberCtx, { count: 1 }), () => invites.sendTest(memberCtx.identityId), () => invites.sendNow(memberCtx, failing.id)]) await assert.rejects(refused(), status(403));
  });
  await t.test('session length: members up to 30 days, staff and password checks at most one hour', () => {
    const base = { ...process.env };
    try {
      process.env.SESSION_LIFETIME_SECONDS = String(30 * 86400);
      assert.equal(readAuthConfig().sessionSeconds, 2592000);
      assert.equal(readAuthConfig().staffSessionSeconds, 3600);
      assert.equal(readAuthConfig().reauthSeconds, 900);
      process.env.SESSION_LIFETIME_SECONDS = String(30 * 86400 + 1);
      assert.throws(() => readAuthConfig(), /SESSION_LIFETIME_SECONDS/);
      process.env.SESSION_LIFETIME_SECONDS = '3600';
      // Staging origins (this fixture's 127.0.0.1 included) allow up to 8 hours; matlao.com one hour.
      process.env.STAFF_SESSION_LIFETIME_SECONDS = String(8 * 3600);
      assert.equal(readAuthConfig().staffSessionSeconds, 28800);
      process.env.STAFF_SESSION_LIFETIME_SECONDS = String(8 * 3600 + 1);
      assert.throws(() => readAuthConfig(), /STAFF_SESSION_LIFETIME_SECONDS/);
      const fixtureOrigin = process.env.APP_ORIGIN;
      process.env.APP_ORIGIN = 'https://matlao.com';
      process.env.STAFF_SESSION_LIFETIME_SECONDS = '3601';
      assert.throws(() => readAuthConfig(), /STAFF_SESSION_LIFETIME_SECONDS/);
      process.env.STAFF_SESSION_LIFETIME_SECONDS = '3600';
      assert.equal(readAuthConfig().staffSessionSeconds, 3600);
      process.env.APP_ORIGIN = fixtureOrigin;
      delete process.env.STAFF_SESSION_LIFETIME_SECONDS;
      process.env.REAUTH_MAX_AGE_SECONDS = '30';
      assert.throws(() => readAuthConfig(), /REAUTH_MAX_AGE_SECONDS/);
    } finally {
      for (const key of ['SESSION_LIFETIME_SECONDS', 'STAFF_SESSION_LIFETIME_SECONDS', 'REAUTH_MAX_AGE_SECONDS']) delete process.env[key];
      Object.assign(process.env, base);
    }
  });
  await t.test('an email change waiting for confirmation never locks a member out; names and confirmed emails are re-copied', async () => {
    const savedSubject = subject; const savedPerson = personId;
    try {
      subject = 'person-email-change'; personId = '0d6c3b5e-8c1f-4d7a-9f3e-2b1a4c5d6e7f';
      idClaims = { email: 'old@example.test', name: 'Ama Mensah' };
      await login();
      const stored = async () => (await db.query<{ email: string; display_name: string }>(
        'SELECT email,display_name FROM identities WHERE subject=$1', [subject])).rows[0]!;
      assert.deepEqual(await stored(), { email: 'old@example.test', display_name: 'Ama Mensah' });
      // AccessLobby marks a changed address unverified at once: the member still signs in,
      // the new name is copied, and the confirmed old address stays on file.
      idClaims = { email: 'mistyped@example.test', email_verified: false, name: 'Ama K. Mensah' };
      await login();
      assert.deepEqual(await stored(), { email: 'old@example.test', display_name: 'Ama K. Mensah' });
      const personal = async () => (await db.query<{ display_name: string }>(
        'SELECT a.display_name FROM accounts a JOIN identities i ON i.account_id=a.id WHERE i.subject=$1', [subject])).rows[0]!.display_name;
      assert.equal(await personal(), 'Ama K. Mensah');
      // A name the member set in Matlao is kept; only the AccessLobby copy changes (M-109).
      await db.query("UPDATE accounts SET display_name='Ama the Baker', display_name_source='member' WHERE id=(SELECT account_id FROM identities WHERE subject=$1)", [subject]);
      // Once confirmed, the new address replaces it at the next sign-in.
      idClaims = { email: 'new@example.test', name: 'Ama K. Mensah' };
      await login();
      assert.deepEqual(await stored(), { email: 'new@example.test', display_name: 'Ama K. Mensah' });
      assert.equal(await personal(), 'Ama the Baker');
      // An email address is never shown as somebody's name (AccessLobby's usernames become email addresses).
      const own = async () => (await db.query<{ own: string; shown: string }>(
        'SELECT i.display_name AS own, a.display_name AS shown FROM identities i JOIN accounts a ON a.id=i.account_id WHERE i.subject=$1', [subject])).rows[0]!;
      subject = 'person-without-name'; personId = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
      idClaims = { email: 'nameless@example.test', name: undefined, preferred_username: 'nameless@example.test' };
      await login();
      assert.deepEqual(await own(), { own: 'Matlao member', shown: 'Matlao member' });
      idClaims = { email: 'nameless@example.test', name: 'nameless@example.test', preferred_username: 'kofi_b' };
      await login();
      assert.deepEqual(await own(), { own: 'kofi_b', shown: 'kofi_b' });
      // Not with a control character or a full-width sign in it either; spaces around an "@" are fine.
      for (const [name, shown] of [['kofi\t@example.test', 'kofi_b'], ['kofi\uff20example.test', 'kofi_b'], ['kofi@\ufeffexample.test', 'kofi_b'], ['kofi\u200b@\u200bexample.test', 'kofi_b'], ['k'.repeat(159) + '@example.test', 'kofi_b'], ['\u0007', 'kofi_b'], ['Kofi @ Osu', 'Kofi @ Osu'], ['kofi_b', 'kofi_b']]) {
        idClaims = { email: 'nameless@example.test', name, preferred_username: 'kofi_b' };
        await login();
        assert.deepEqual(await own(), { own: shown, shown });
      }
      // A later sign-in without a name keeps the one they had; an address stored earlier goes.
      idClaims = { email: 'nameless@example.test', name: undefined, preferred_username: 'nameless@example.test' };
      await login();
      assert.deepEqual(await own(), { own: 'kofi_b', shown: 'kofi_b' });
      await db.query("UPDATE accounts SET display_name='nameless@example.test' WHERE id=(SELECT account_id FROM identities WHERE subject=$1)", [subject]);
      await db.query("UPDATE identities SET display_name='nameless@example.test' WHERE subject=$1", [subject]);
      await login();
      assert.deepEqual(await own(), { own: 'Matlao member', shown: 'Matlao member' });
      // The same for an address stored earlier with a full-width sign.
      await db.query("UPDATE identities SET display_name='nameless\uff20example.test' WHERE subject=$1", [subject]);
      await login();
      assert.equal((await own()).own, 'Matlao member');
      // A name the member set stays, whatever the sign-in brings; a confirmed new address is still taken.
      await db.query("UPDATE accounts SET display_name='Kofi the Barber', display_name_source='member' WHERE id=(SELECT account_id FROM identities WHERE subject=$1)", [subject]);
      idClaims = { email: 'moved@example.test', name: undefined, preferred_username: 'moved@example.test' };
      await login();
      assert.deepEqual(await own(), { own: 'Matlao member', shown: 'Kofi the Barber' });
      assert.equal((await stored()).email, 'moved@example.test');
      // A new person still needs a confirmed address before Matlao creates an account.
      subject = 'person-unconfirmed'; personId = '7e1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b';
      idClaims = { email: 'fresh@example.test', email_verified: false };
      const flow = await begin();
      await assert.rejects(() => service.callback(flow.req, flow.query), status(403));
      assert.equal((await db.query('SELECT 1 FROM identities WHERE subject=$1', [subject])).rows.length, 0);
    } finally {
      subject = savedSubject; personId = savedPerson; idClaims = {};
    }
  });
  await t.test('a member sees their sign-ins and can end the ones on other devices (M-146)', async () => {
    const savedSubject = subject; const savedPerson = personId;
    const phone = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
    const signIn = async (agent?: string) => {
      const flow = await begin();
      const done = await service.callback({ headers: { ...flow.req.headers, 'user-agent': agent } }, flow.query);
      return { headers: { cookie: done.cookies.find(x => x.startsWith('matlao_session='))!.split(';')[0]! } };
    };
    const changing = async (req: { headers: { cookie: string } }) => ({ headers: { ...req.headers, origin, 'x-csrf-token': (await service.me(req)).csrfToken } });
    const names = async (req: { headers: { cookie: string } }) => (await service.signIns(req)).items.map(item => [item.device, item.current]);
    try {
      subject = 'person-other'; personId = '5a1c7e90-1b2d-4c3e-8f4a-6b7c8d9e0f1a';
      const stranger = await signIn(phone);
      subject = 'person-devices'; personId = '4b2d8f01-2c3e-4d4f-9a5b-7c8d9e0f1a2b';
      const lost = await signIn(phone);
      const old = await signIn();
      const here = await signIn('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0');
      const items = (await service.signIns(here)).items;
      assert.deepEqual(Object.keys(items[0]!).sort(), ['current', 'device', 'id', 'lastUsedAt', 'signedInAt']);
      assert.deepEqual(items[0]!.device, 'Edge on Windows');
      assert.deepEqual(items.map(item => item.current), [true, false, false]);
      assert.deepEqual(new Set(items.slice(1).map(item => item.device)), new Set(['Chrome on Android', null]));

      const write = await changing(here);
      await assert.rejects(() => service.endSignIns(here, 'others'), status(403));
      await assert.rejects(() => service.endSignIns(write, 'nonsense'), status(400));
      await assert.rejects(() => service.endSignIns(write, items[0]!.id), status(400));
      // Someone else's sign-in is never touched, and the answer does not say that it exists.
      const theirs = (await service.signIns(stranger)).items[0]!.id;
      assert.deepEqual(await service.endSignIns(write, theirs), { ended: 0 });
      await service.me(stranger);

      const lostId = items.find(item => item.device === 'Chrome on Android')!.id;
      assert.deepEqual(await service.endSignIns(write, lostId), { ended: 1 });
      assert.deepEqual(await service.endSignIns(write, lostId), { ended: 0 });
      await assert.rejects(() => service.me(lost), status(401));
      assert.deepEqual(await names(here), [['Edge on Windows', true], [null, false]]);
      // AccessLobby's remembered sign-in (an older password entry) cannot let the ended browser
      // back in, also when its flow had begun before or its old sign-in row is long deleted.
      const back = async (req: { headers: { cookie?: string } }) => {
        const flow = await begin();
        return service.callback({ headers: { cookie: [req.headers.cookie, flow.req.headers.cookie].filter(Boolean).join('; ') } }, flow.query);
      };
      const askedAgain = (error: any) => error?.constructor?.name === 'PasswordCheckNeeded';
      passwordAge = 60;
      await assert.rejects(() => back(lost), askedAgain);
      await db.query('DELETE FROM auth_sessions WHERE token_hash=$1', [hash(lost.headers.cookie.split('=')[1]!)]);
      await assert.rejects(() => back(lost), askedAgain);
      await assert.rejects(() => back({ headers: {} }), askedAgain);
      // A browser that is still signed in comes back as before; so does one with a new password entry.
      const returned = await back(old);
      old.headers.cookie = returned.cookies.find(x => x.startsWith('matlao_session='))!.split(';')[0]!;
      assert.equal((await names(here)).length, 2);
      passwordAge = 0;
      await back({ headers: {} });
      await db.query("DELETE FROM auth_sessions WHERE id=(SELECT id FROM auth_sessions WHERE identity_id=(SELECT id FROM identities WHERE subject='person-devices') ORDER BY created_at DESC LIMIT 1)");

      // A sign-in whose short token ran out but could quietly return is listed and can be ended.
      await db.query("UPDATE auth_sessions SET expires_at=now()-interval '1 minute',absolute_expires_at=now()+interval '1 day' WHERE token_hash=$1", [hash(old.headers.cookie.split('=')[1]!)]);
      assert.equal((await names(here)).length, 2);
      const accountId = (await service.me(here)).account.id;
      const strangerId = (await service.me(stranger)).account.id;
      const push = (id: string, endpoint: string) => db.query("INSERT INTO push_subscriptions(id,account_id,endpoint,p256dh,auth) VALUES(gen_random_uuid(),$1,$2,repeat('a',87),repeat('b',22))", [id, endpoint]);
      await push(accountId, 'https://push.test/here'); await push(accountId, 'https://push.test/lost'); await push(strangerId, 'https://push.test/stranger');
      // Turned on while acting for an organisation: this person's own device goes, a colleague's stays.
      const person = (await service.me(here)).user.id;
      await db.query("INSERT INTO push_subscriptions(id,account_id,identity_id,endpoint,p256dh,auth) SELECT gen_random_uuid(),$1,i.id,'https://push.test/team-'||i.subject,repeat('a',87),repeat('b',22) FROM identities i WHERE i.id=$2 OR i.subject='person-other'", [strangerId, person]);
      assert.deepEqual(await service.endSignIns(write, 'others', { keepEndpoint: 'https://push.test/here' }), { ended: 1 });
      assert.deepEqual(await names(here), [['Edge on Windows', true]]);
      assert.deepEqual((await db.query<{ endpoint: string }>('SELECT endpoint FROM push_subscriptions ORDER BY endpoint')).rows.map(row => row.endpoint), ['https://push.test/here', 'https://push.test/stranger', 'https://push.test/team-person-other']);
      await service.me(stranger);
      assert.deepEqual((await db.query<{ metadata: unknown }>("SELECT metadata FROM audit_events WHERE action='auth.sign_ins_ended' AND actor_id=$1 ORDER BY created_at", [person])).rows.map(row => row.metadata), [{ ended: 1 }, { ended: 1 }]);
    } finally { subject = savedSubject; personId = savedPerson; }
  });
  await t.test('an owner who confirms it is them hands their profile to their organisation; nobody else can (M-241)', async () => {
    const saved = [subject, personId] as const;
    subject = 'hands-over'; personId = newId();
    await db.query('DELETE FROM auth_login_limits');
    const salon = { id: newId(), name: 'Glow Salon' };
    const cookieOf = (done: { cookies: string[] }) => done.cookies.find(x => x.startsWith('matlao_session='))!.split(';')[0]!;
    try {
      let cookie = cookieOf((await login()).complete);
      const read = () => ({ headers: { cookie } });
      const write = async () => ({ headers: { cookie, origin, 'x-csrf-token': (await service.me(read())).csrfToken }, method: 'POST' });
      const confirm = async () => { const flow = await begin(false, 'deletion'); cookie = cookieOf(await service.callback({ headers: { cookie: flow.req.headers.cookie + '; ' + cookie } }, flow.query)); };
      const before = await service.me(read());
      organizations = [{ ...salon, role: 'owner' }];
      await assert.rejects(() => service.previewProfileMove(read(), salon.id), status(403));
      process.env.MATLAO_ORGANIZATIONS = 'true';
      const seen = await service.previewProfileMove(read(), salon.id);
      assert.deepEqual([seen.possible, seen.organization, seen.personal.name], [true, 'Glow Salon', 'Test member']);
      // Signed in is not enough, whatever the person chose for deletions.
      await db.query("UPDATE identities SET deletion_check='never' WHERE id=$1", [before.user.id]);
      await assert.rejects(async () => service.moveProfileToOrganization(await write(), salon.id, {}), (error: any) => error.getResponse().error === 'deletion_check_required');
      await confirm();
      for (const [role, id] of [['administrator', salon.id], ['member', salon.id], ['owner', newId()]] as const) {
        organizations = [{ ...salon, role }];
        await assert.rejects(async () => service.moveProfileToOrganization(await write(), id, {}), status(403));
      }
      organizations = [{ ...salon, role: 'owner' }];
      const old = await write();
      // The same person's phone, where a page of their own profile stays open.
      const phone = cookieOf((await login()).complete);
      const onPhone = { headers: { cookie: phone, origin, 'x-csrf-token': (await service.me({ headers: { cookie: phone } })).csrfToken }, method: 'POST' };
      assert.equal((await service.assertMutation(onPhone)).accountId, before.account.id);
      // The check was given back each time, so one confirmation is enough in the end.
      assert.deepEqual(await service.moveProfileToOrganization(await write(), salon.id, { personalName: 'Ama Mensah' }), { accountId: before.account.id, organizationId: salon.id });
      const acting = await service.me(read());
      assert.deepEqual([acting.account.id, acting.account.kind, acting.account.displayName, (acting.account as any).role], [before.account.id, 'organization', 'Glow Salon', 'owner']);
      // A page that was open from before cannot write for the organisation.
      await assert.rejects(() => service.assertMutation(old), /opened for another account/);
      // Nor does the phone post on the person's new profile what was meant for the salon, until it reloads.
      const phoneNow = await service.me({ headers: { cookie: phone } });
      assert.deepEqual([phoneNow.account.kind, phoneNow.account.displayName], ['personal', 'Ama Mensah']);
      await assert.rejects(() => service.assertMutation(onPhone), /opened for another account/);
      assert.equal((await service.assertMutation({ ...onPhone, headers: { ...onPhone.headers, 'x-csrf-token': phoneNow.csrfToken } })).accountId, phoneNow.account.id);
      await assert.rejects(() => service.previewProfileMove(read(), salon.id), /own account first/);
      await service.switchAccount(await write(), { accountId: 'own' });
      const own = await service.me(read());
      assert.deepEqual([own.account.kind, own.account.displayName, own.account.id === before.account.id], ['personal', 'Ama Mensah', false]);
      // The next sign-in opens the person's new profile and keeps the name they chose.
      cookie = cookieOf((await login()).complete);
      assert.deepEqual((await service.me(read())).account, own.account);
    } finally { delete process.env.MATLAO_ORGANIZATIONS; organizations = []; [subject, personId] = saved; }
  });
  await t.test('an organisation has its plan’s team seats, and an owner frees one (M-146)', async () => {
    const savedSubject = subject, savedPerson = personId;
    const guild = newId();
    const people = { owner: '6a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d', helper: '7b2c3d4e-5f6a-4b7c-8d8e-9f0a1b2c3d4e', third: '8c3d4e5f-6a7b-4c8d-9e9f-0a1b2c3d4e5f' };
    type Who = keyof typeof people;
    // Each person's calls are answered with their own AccessLobby role in the guild.
    const as = (who: Who, role: string) => { subject = 'seat-' + who; personId = people[who]; organizations = [{ id: guild, name: 'Seat Guild', role }]; };
    const join = async (who: Who, role: string) => {
      as(who, role);
      const req = (await login()).req;
      const mine = await service.me(req);
      return { req, home: mine.account.id, id: mine.user.id, write: { headers: { ...req.headers, origin, 'x-csrf-token': mine.csrfToken }, method: 'POST' } };
    };
    const full = (error: any) => error?.getStatus?.() === 403 && /team seats are taken/.test(error.message);
    process.env.MATLAO_ORGANIZATIONS = 'true';
    try {
      const owner = await join('owner', 'administrator'), helper = await join('helper', 'member'), third = await join('third', 'member');
      // A page the person has open now, for whichever account they are acting as.
      const page = async (person: typeof owner) => ({ ...person.write, headers: { ...person.write.headers, 'x-csrf-token': (await service.me(person.req)).csrfToken } });
      const open = async (person: typeof owner) => service.openOrganization(await page(person), { organizationId: guild });
      // An administrator brought it to Matlao and holds Free's only seat.
      as('owner', 'administrator');
      const account = (await open(owner)).accountId;
      await assert.rejects(() => service.organizationSeats(owner.req), status(403));
      as('helper', 'administrator');
      await assert.rejects(() => open(helper), full);
      assert.equal((await service.me(helper.req)).account.id, helper.home);
      // An owner gets in even when it is full.
      as('third', 'owner');
      await open(third);
      as('owner', 'owner');
      await open(owner);
      assert.deepEqual([(await service.organizationSeats(owner.req)).limit, (await service.organizationSeats(owner.req)).used], [1, 2]);
      // Basic has two seats, both used; Plus has a third.
      await db.query("UPDATE accounts SET plan='Basic' WHERE id=$1", [account]);
      as('helper', 'member');
      await assert.rejects(() => open(helper), full);
      await db.query("UPDATE accounts SET plan='Plus' WHERE id=$1", [account]);
      await open(helper);
      // Back on Free, the people already in stay and can come and go.
      await db.query("UPDATE accounts SET plan='Free' WHERE id=$1", [account]);
      // A paid extra seat counts while it runs, and its owner sees it (M-156).
      await db.query("INSERT INTO extra_team_seats(id,account_id,seats,months,seat_minor,total_minor,currency,simulated,starts_at,ends_at) VALUES(gen_random_uuid(),$1,2,1,2000,4000,'GHS',false,now()-interval '1 day',now()+interval '1 hour')", [account]);
      as('owner', 'owner');
      const paid = await service.organizationSeats(owner.req);
      assert.deepEqual([paid.limit, paid.used, paid.extra?.onSale, paid.extra?.lots.map(lot => lot.seats)], [3, 3, false, [2]]);
      await db.query("UPDATE extra_team_seats SET ends_at=now()-interval '1 minute' WHERE account_id=$1", [account]);
      // They ended with two people over the limit: the owner sees at once how long those have.
      const ended = await service.organizationSeats(owner.req);
      assert.deepEqual([ended.limit, ended.used, ended.extra?.lots], [1, 3, []]);
      assert.ok(Date.parse(ended.extra?.graceUntil ?? '') > Date.now() + 2.9 * 86_400_000);
      as('helper', 'member');
      await service.switchAccount(await page(helper), { accountId: 'own' });
      await open(helper);
      await assert.rejects(async () => service.freeOrganizationSeat(await page(helper), owner.id), (error: any) => /Only an owner/.test(error.message));
      await db.query("INSERT INTO push_subscriptions(id,account_id,identity_id,endpoint,p256dh,auth) VALUES(gen_random_uuid(),$1,$2,'https://push.test/seat',repeat('a',87),repeat('b',22))", [account, helper.id]);

      as('owner', 'owner');
      const ownerPage = await page(owner);
      const seats = await service.organizationSeats(owner.req);
      assert.deepEqual([seats.used, seats.people.filter(person => person.you).map(person => person.id), seats.people.at(-1)], [3, [owner.id], { id: helper.id, name: 'Test member', role: 'viewer', you: false }]);
      await assert.rejects(() => service.freeOrganizationSeat(ownerPage, owner.id), status(400));
      await assert.rejects(() => service.freeOrganizationSeat(ownerPage, 'everyone'), status(400));
      // Another owner's seat too: their role here may be out of date, and a real owner gets back in.
      assert.deepEqual(await service.freeOrganizationSeat(ownerPage, third.id), { freed: true });
      as('third', 'owner');
      assert.equal((await service.me(third.req)).account.id, third.home);
      await open(third);
      as('owner', 'owner');
      // Freed: they carry on as themselves, still signed in, with no team notifications. A page
      // they had open for the organisation cannot post under their own name.
      as('helper', 'administrator');
      const teamPage = await page(helper);
      assert.equal((await service.assertMutation(teamPage)).accountId, account);
      const otherPage = (error: any) => error?.getStatus?.() === 403 && /opened for another account/.test(error.message);
      await assert.rejects(() => service.assertMutation(helper.write), otherPage);
      // Also when the account changes while AccessLobby is answering the check on that write.
      duringCheck = () => db.query('UPDATE auth_sessions SET active_account_id=$1 WHERE identity_id=$2', [helper.home, helper.id]);
      await assert.rejects(() => service.assertMutation(teamPage), otherPage);
      await open(helper);
      as('owner', 'owner');
      assert.deepEqual(await service.freeOrganizationSeat(ownerPage, helper.id), { freed: true });
      assert.deepEqual(await service.freeOrganizationSeat(ownerPage, helper.id), { freed: false });
      as('helper', 'administrator');
      // Several requests at once, reads first: nobody is told they are signed out.
      assert.deepEqual((await Promise.all([1, 2, 3].map(() => service.me(helper.req)))).map(me => me.account.id), [helper.home, helper.home, helper.home]);
      for (let attempt = 0; attempt < 2; attempt++) await assert.rejects(() => service.assertMutation(teamPage), otherPage);
      assert.equal((await service.assertMutation(helper.write)).accountId, helper.home);
      await assert.rejects(() => open(helper), full);
      assert.equal((await db.query("SELECT 1 FROM push_subscriptions WHERE endpoint='https://push.test/seat'")).rows.length, 0);
      assert.equal((await db.query("SELECT 1 FROM audit_events WHERE action='organization.seat_freed' AND account_id=$1 AND actor_id=$2", [account, owner.id])).rows.length, 2);
      // Someone else's own account has no seats to manage.
      await assert.rejects(() => service.freeOrganizationSeat(helper.write, owner.id), status(400));
    } finally { delete process.env.MATLAO_ORGANIZATIONS; organizations = []; subject = savedSubject; personId = savedPerson; }
  });
});
