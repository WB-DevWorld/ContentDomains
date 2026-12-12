import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { accountSecurityUrl } from '../dist/account-links.js';

test('the sign-in and security link is shown only for a clean https address', () => {
  assert.equal(accountSecurityUrl(undefined), null);
  assert.equal(accountSecurityUrl(''), null);
  assert.equal(accountSecurityUrl('http://accounts.example.test/me'), null);
  assert.equal(accountSecurityUrl('https://user:secret@accounts.example.test/'), null);
  assert.equal(accountSecurityUrl('not a url'), null);
  assert.equal(accountSecurityUrl(' https://accounts.example.test/me '), 'https://accounts.example.test/me');
});
