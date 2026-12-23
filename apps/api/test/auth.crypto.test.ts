import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { readAuthConfig } from '../dist/auth/auth.config.js';
import {
  cookie, cookieValue, csrfToken, equalSecret, pkceChallenge, safeReturnTo, seal, unseal,
} from '../dist/auth/auth.crypto.js';

test('authentication config has no implicit owner/password fallback and rejects unsafe production endpoints', () => {
  assert.throws(() => readAuthConfig({ NODE_ENV: 'test', APP_ORIGIN: 'http://localhost:3000' }), /AUTH_MODE/);
  const env = {
    AUTH_MODE: 'accesslobby', NODE_ENV: 'production', APP_ORIGIN: 'https://matlao.test',
    ACCESSLOBBY_ISSUER: 'https://issuer.test/realm', ACCESSLOBBY_API_URL: 'https://identity.test',
    ACCESSLOBBY_CLIENT_ID: 'matlao', AUTH_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  };
  const config = readAuthConfig(env);
  assert.equal(config.callbackUrl, 'https://matlao.test/api/auth/callback');
  assert.equal(config.secureCookies, true);
  assert.equal(config.sessionRenewalEnabled, false);
  assert.equal(readAuthConfig({ ...env, ACCESSLOBBY_SESSION_RENEWAL_ENABLED: 'true' }).sessionRenewalEnabled, true);
  assert.equal(readAuthConfig({ ...env, ACCESSLOBBY_SESSION_RENEWAL_ENABLED: 'false' }).sessionRenewalEnabled, false);
  for (const value of ['TRUE', '1', 'yes', '']) {
    assert.throws(() => readAuthConfig({ ...env, ACCESSLOBBY_SESSION_RENEWAL_ENABLED: value }), /RENEWAL/);
  }
  assert.throws(() => readAuthConfig({ ...env, APP_ORIGIN: 'http://matlao.test' }), /APP_ORIGIN/);
  assert.throws(() => readAuthConfig({ ...env, ACCESSLOBBY_ISSUER: 'https://user:password@issuer.test' }), /ISSUER/);
  assert.throws(() => readAuthConfig({ ...env, SESSION_LIFETIME_SECONDS: '2592001' }), /LIFETIME/);
  assert.throws(() => readAuthConfig({ ...env, AUTH_ENCRYPTION_KEY: 'not-a-key' }), /ENCRYPTION/);
  assert.throws(() => readAuthConfig({ ...env, NODE_ENV: '' }), /NODE_ENV/);
});

test('return navigation stays on this app and refuses encoded and literal redirect tricks', () => {
  for (const input of ['https://evil.test', '/..//evil.test', '/.//evil.test/x', '/%2e//evil.test', '//evil.test', '/\\evil.test', '/%2f%2fevil.test', '/%5cevil.test',
    '/hello\nLocation: evil', '/api/auth/callback?code=x', ['/', '//evil.test']]) assert.equal(safeReturnTo(input), '/');
  assert.equal(safeReturnTo('/posts/hello?from=feed#comments'), '/posts/hello?from=feed#comments');
});

test('encrypted state is purpose bound, tamper evident and cannot be opened with another key', () => {
  const key = randomBytes(32);
  const ciphertext = seal('private-provider-value', key, 'peer-receipt');
  assert.ok(!ciphertext.includes('private-provider-value'));
  assert.equal(unseal(ciphertext, key, 'peer-receipt'), 'private-provider-value');
  assert.throws(() => unseal(ciphertext, key, 'access-token'));
  assert.throws(() => unseal(ciphertext, randomBytes(32), 'peer-receipt'));
  const pieces = ciphertext.split('.');
  const bytes = Buffer.from(pieces[2]!, 'base64url');
  bytes[0] = bytes[0]! ^ 1;
  pieces[2] = bytes.toString('base64url');
  assert.throws(() => unseal(pieces.join('.'), key, 'peer-receipt'));
});

test('session cookie and CSRF boundaries reject duplicate cookies and forged tokens', () => {
  const token = 'x'.repeat(43);
  const header = cookie('__Host-matlao_session', token, true, 3600);
  assert.match(header, /HttpOnly/);
  assert.match(header, /Secure/);
  assert.match(header, /Path=\//);
  assert.ok(!header.includes('Domain='));
  assert.equal(cookieValue(header, '__Host-matlao_session'), token);
  assert.equal(cookieValue('matlao_session=' + token + '; matlao_session=' + token, 'matlao_session'), undefined);
  const key = randomBytes(32);
  assert.ok(equalSecret(csrfToken(token, key), csrfToken(token, key)));
  assert.ok(!equalSecret(csrfToken(token, key), csrfToken('different-token', key)));
  assert.equal(pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
});
