// A stand-in for AccessLobby, used only by the journey tests. It speaks the same sign-in
// protocol as the real one (discovery, Code + PKCE, signed tokens, receipts), so Matlao runs
// its real sign-in code and has no test entrance of its own. It listens on this machine only.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const { exportJWK, generateKeyPair, SignJWT } = await import(createRequire(new URL('../../../apps/api/package.json', import.meta.url)).resolve('jose'));
const LIFETIME = 3000;

/** The same person always gets the same ID, so signing in twice opens the same account. */
function personId(name) {
  const h = createHash('sha256').update(name).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const escape = value => value.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

export async function startAccessLobby({ port, clientId, callback }) {
  const base = `http://127.0.0.1:${port}`;
  const issuer = base + '/realm';
  const keys = await generateKeyPair('RS256');
  const jwk = { ...await exportJWK(keys.publicKey), kid: 'journeys', alg: 'RS256', use: 'sig' };
  const codes = new Map();
  const receipts = new Map();
  const names = new Map();
  const sign = claims => new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: jwk.kid }).sign(keys.privateKey);
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, base);
    const reply = (status, value) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(value)); };
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const form = new URLSearchParams(Buffer.concat(chunks).toString());
    // The caller's tokens were signed here a moment ago; reading the subject is enough for a stand-in.
    const bearer = () => JSON.parse(Buffer.from(String(request.headers.authorization).split('.')[1], 'base64url').toString());
    try {
      switch (url.pathname) {
        case '/realm/.well-known/openid-configuration':
          return reply(200, { issuer, authorization_endpoint: issuer + '/auth', token_endpoint: issuer + '/token', jwks_uri: issuer + '/keys', end_session_endpoint: issuer + '/logout', code_challenge_methods_supported: ['S256'] });
        case '/realm/keys': return reply(200, { keys: [jwk] });
        case '/realm/auth': {
          // Every sign-in asks who it is; nothing is remembered between tests.
          const q = url.searchParams;
          if (q.get('client_id') !== clientId || q.get('redirect_uri') !== callback) return reply(400, { error: 'invalid_client' });
          if (q.get('prompt') === 'none') { response.writeHead(303, { location: `${callback}?error=login_required&state=${q.get('state')}` }); return response.end(); }
          // Two-step sign-in is set up on a page of its own, which can be left without doing it, or by somebody else.
          const setUp = q.get('kc_action') === 'CONFIGURE_TOTP';
          const hidden = ['state', 'nonce', 'code_challenge', 'kc_action'].map(name => `<input type="hidden" name="${name}" value="${escape(q.get(name) ?? '')}">`).join('');
          response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
          return response.end(`<!doctype html><html lang="en"><title>Stand-in sign-in</title><form method="post" action="/realm/continue">${hidden}<label>Who is signing in? <input name="person" required autofocus></label>${setUp ? '<button name="status" value="success">Turn on two-step sign-in</button><button name="status" value="cancelled">Cancel</button>' : '<button>Continue</button>'}</form></html>`);
        }
        case '/realm/continue': {
          const code = randomBytes(24).toString('base64url');
          codes.set(code, { person: form.get('person'), nonce: form.get('nonce'), challenge: form.get('code_challenge') });
          response.writeHead(303, { location: `${callback}?code=${code}&state=${form.get('state')}${form.get('kc_action') ? '&kc_action=CONFIGURE_TOTP&kc_action_status=' + form.get('status') : ''}` });
          return response.end();
        }
        case '/realm/token': {
          const flow = codes.get(form.get('code'));
          codes.delete(form.get('code'));
          if (flow) names.set(personId(flow.person), flow.person);
          if (!flow || createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url') !== flow.challenge) return reply(400, { error: 'invalid_grant' });
          const now = Math.floor(Date.now() / 1000);
          const common = { iss: issuer, sub: personId(flow.person), iat: now, exp: now + LIFETIME, sid: randomUUID() };
          return reply(200, {
            token_type: 'Bearer', expires_in: LIFETIME,
            id_token: await sign({ ...common, aud: clientId, nonce: flow.nonce, name: flow.person, email: common.sub + '@example.test', email_verified: true, auth_time: now, amr: ['pwd'] }),
            access_token: await sign({ ...common, aud: 'accesslobby-api', azp: clientId }),
          });
        }
        case '/identity/v1/me': {
          const token = bearer();
          const receipt = randomBytes(32).toString('base64url');
          receipts.set(receipt, token.exp);
          return reply(200, { contract: 'accesslobby.identity.v0.1', person: { id: token.sub, status: 'active' }, peerSession: { contract: 'accesslobby.peer-session.v0.1', receipt, expiresAt: token.exp, checkAfterSeconds: 30, offlineGraceSeconds: 90 } });
        }
        case '/identity/v1/application-entry':
          return reply(200, { contract: 'accesslobby.app-entry.v0.1', applicationId: personId(clientId), clientId, admitted: true });
        case '/identity/v1/peer-sessions/status': {
          const expiresAt = receipts.get(String(request.headers.authorization).replace('PeerSession ', ''));
          return expiresAt ? reply(200, { contract: 'accesslobby.peer-session.v0.1', active: true, expiresAt, checkAfterSeconds: 30 }) : reply(401, { error: 'invalid_peer_session' });
        }
        case '/identity/v1/my-organizations': {
          // "Esi of Glow Salon" owns Glow Salon and shares it with Matlao; anybody else has chosen nothing (M-241).
          const id = bearer().sub;
          const name = names.get(id)?.split(' of ')[1];
          return reply(200, { contract: 'accesslobby.memberships.v0.3', person: { id }, choice: { state: name ? 'chosen' : 'not_chosen', path: '/apps/connected/matlao-journeys/organization' },
            organizations: name ? [{ id: personId('organisation ' + name), name, role: 'owner', organizationStatus: 'active' }] : [] });
        }
        case '/identity/v1/session/end':
          return reply(200, { contract: 'accesslobby.browser-session.v0.1', ended: true });
        default: return reply(404, { error: 'not_found' });
      }
    } catch { return reply(500, { error: 'stand_in_error' }); }
  });
  await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
  return { issuer, apiUrl: base + '/identity', close: () => server.close() };
}
