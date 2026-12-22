import assert from 'node:assert/strict';
import test from 'node:test';
import nodemailer from 'nodemailer';
import { mailerReady, smtpSender, withTimeouts } from '../dist/mailer.js';

const message = { to: 'member@example.test', subject: 'Your Matlao invite', text: 'Hello', html: '<p>Hello</p>' };

test('Forward Email HTTPS API: used when its token is set, Basic auth with the token as user (M-120 addendum)', async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = async (url: string, init: RequestInit) => { calls.push({ url, init }); return { ok: true, status: 200, text: async () => '{}' }; };
  const env = { FORWARDEMAIL_API_TOKEN: 'fixture-token', MATLAO_SMTP_URL: 'smtps://a%40b.test:p@smtp.example.test:465', MATLAO_MAIL_FROM: 'Matlao <hello@matlao.com>' };
  assert.equal(mailerReady(env), true);
  await smtpSender(env, fetcher)!(message);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.forwardemail.net/v1/emails');
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Basic ' + Buffer.from('fixture-token:').toString('base64'));
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), { from: 'Matlao <hello@matlao.com>', ...message });
});

test('Forward Email HTTPS API: a refusal throws with the status only', async () => {
  const fetcher = async () => ({ ok: false, status: 401, text: async () => 'secret detail' });
  const send = smtpSender({ FORWARDEMAIL_API_TOKEN: 'fixture-token', MATLAO_MAIL_FROM: 'Matlao <hello@matlao.com>' }, fetcher)!;
  await assert.rejects(send(message), (error: Error) => /status 401/.test(error.message) && !/secret|fixture-token/.test(error.message));
});

test('mail stays off without a sender address or any transport', () => {
  assert.equal(mailerReady({ FORWARDEMAIL_API_TOKEN: 'fixture-token' }), false);
  assert.equal(smtpSender({ FORWARDEMAIL_API_TOKEN: 'fixture-token' }), null);
  assert.equal(mailerReady({ MATLAO_MAIL_FROM: 'Matlao <hello@matlao.com>' }), false);
  assert.equal(smtpSender({ MATLAO_MAIL_FROM: 'Matlao <hello@matlao.com>' }), null);
  assert.equal(mailerReady({ MATLAO_SMTP_URL: 'smtps://a%40b.test:p@smtp.example.test:465', MATLAO_MAIL_FROM: 'Matlao <hello@matlao.com>' }), true);
});

test('SMTP connections give up instead of hanging, and the sign-in in the address is unchanged', () => {
  const options = (address: string) => (nodemailer.createTransport(withTimeouts(address)) as any).options;
  const plain = options('smtps://hello%40matlao.com:p%3Aa%2Fs%2Bs@smtp.example.test:465');
  assert.deepEqual([plain.host, plain.port, plain.secure, plain.auth.user, plain.auth.pass], ['smtp.example.test', 465, true, 'hello@matlao.com', 'p:a/s+s']);
  assert.deepEqual([plain.connectionTimeout, plain.greetingTimeout, plain.socketTimeout], [20000, 20000, 30000]);
  assert.equal(options('smtp://smtp.example.test:587?socketTimeout=5000').socketTimeout, 5000);
});
