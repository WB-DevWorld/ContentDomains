import assert from 'node:assert/strict';
import test from 'node:test';
import { loginBudgets, CLIENT_LOGIN_LIMIT, GLOBAL_LOGIN_LIMIT, SOCKET_LOGIN_LIMIT } from '../dist/auth/login-budget.js';
import { addressGroup } from '../dist/content/client-address.js';
import { readAuthConfig } from '../dist/auth/auth.config.js';

const proxy = { remoteAddress: '172.18.0.5' };

test('without explicit trust every visitor behind the web container shares the socket budget', () => {
  const first = loginBudgets({ headers: { 'cf-connecting-ip': '203.0.113.7' }, socket: proxy }, false, 1);
  const second = loginBudgets({ headers: { 'cf-connecting-ip': '198.51.100.9' }, socket: proxy }, false, 1);
  assert.equal(first[0].key, second[0].key);
  assert.equal(first[0].limit, SOCKET_LOGIN_LIMIT);
});

test('trusted Cloudflare addresses give each visitor a separate budget, with a shared backstop', () => {
  const first = loginBudgets({ headers: { 'cf-connecting-ip': '203.0.113.7' }, socket: proxy }, true, 1);
  const second = loginBudgets({ headers: { 'cf-connecting-ip': '2001:db8::1' }, socket: proxy }, true, 1);
  assert.notEqual(first[0].key, second[0].key);
  assert.equal(first[0].limit, CLIENT_LOGIN_LIMIT);
  assert.equal(first[1].key, second[1].key);
  assert.equal(first[1].limit, GLOBAL_LOGIN_LIMIT);
  assert.notEqual(loginBudgets({ headers: { 'cf-connecting-ip': '203.0.113.7' }, socket: proxy }, true, 2)[0].key, first[0].key);
});

test('one IPv6 connection is one visitor, and the waitlist counts apart from sign-in', () => {
  assert.equal(addressGroup('2001:DB8:1:2:aaaa::1'), addressGroup('2001:db8:1:2::ffff'));
  assert.notEqual(addressGroup('2001:db8:1:2::1'), addressGroup('2001:db8:1:3::1'));
  assert.equal(addressGroup('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(addressGroup('fe80::1%eth0'), 'fe80:0:0:0::/64');
  assert.equal(addressGroup('::ffff:203.0.113.7'), '203.0.113.7');
  for (const same of ['203.0.113.7', 'unknown', '']) assert.equal(addressGroup(same), same);
  const from = (address: string, purpose?: 'waitlist') => loginBudgets({ headers: { 'cf-connecting-ip': address }, socket: proxy }, true, 1, purpose);
  assert.equal(from('2001:db8:1:2::1')[0].key, from('2001:db8:1:2:3:4:5:6')[0].key);
  assert.notEqual(from('203.0.113.7')[0].key, from('203.0.113.7', 'waitlist')[0].key);
  assert.notEqual(from('203.0.113.7')[1].key, from('203.0.113.7', 'waitlist')[1].key);
});

test('a missing, repeated or malformed address falls back to the socket budget', () => {
  for (const value of [undefined, '', 'not-an-address', '203.0.113.7, 198.51.100.9', ['203.0.113.7']]) {
    const [client] = loginBudgets({ headers: { 'cf-connecting-ip': value as any }, socket: proxy }, true, 1);
    assert.equal(client.key, 'login:172.18.0.5:1');
    assert.equal(client.limit, SOCKET_LOGIN_LIMIT);
  }
});

test('the trust setting accepts only literal true or false and defaults to false', () => {
  const base = {
    AUTH_MODE: 'accesslobby', NODE_ENV: 'test', APP_ORIGIN: 'http://localhost:3000',
    ACCESSLOBBY_ISSUER: 'http://localhost:8080/realms/test', ACCESSLOBBY_API_URL: 'http://localhost:8081',
    ACCESSLOBBY_CLIENT_ID: 'matlao-test', AUTH_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  };
  assert.equal(readAuthConfig(base).trustCloudflareClientIp, false);
  assert.equal(readAuthConfig({ ...base, AUTH_TRUST_CF_CONNECTING_IP: 'true' }).trustCloudflareClientIp, true);
  assert.throws(() => readAuthConfig({ ...base, AUTH_TRUST_CF_CONNECTING_IP: 'yes' }), /AUTH_TRUST_CF_CONNECTING_IP/);
});
