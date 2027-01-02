import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { accessLobbyPage, accountSecurityUrl, AccountLinksController } from '../dist/account-links.js';

test('the sign-in and security link is shown only for a clean https address', () => {
  assert.equal(accountSecurityUrl(undefined), null);
  assert.equal(accountSecurityUrl(''), null);
  assert.equal(accountSecurityUrl('http://accounts.example.test/me'), null);
  assert.equal(accountSecurityUrl('https://user:secret@accounts.example.test/'), null);
  assert.equal(accountSecurityUrl('not a url'), null);
  assert.equal(accountSecurityUrl(' https://accounts.example.test/me '), 'https://accounts.example.test/me');
});

// M-241: the page where an organisation is made stands beside the other AccessLobby pages, and none is offered without the setting.
test('the links lead to AccessLobby’s own pages, or nowhere', () => {
  assert.equal(accessLobbyPage('/contexts', 'https://lobby.example/identity#account-settings'), 'https://lobby.example/contexts');
  const before = process.env.ACCESSLOBBY_ACCOUNT_URL;
  try {
    process.env.ACCESSLOBBY_ACCOUNT_URL = 'https://lobby.example/identity';
    assert.equal(new AccountLinksController().links().organizationsUrl, 'https://lobby.example/contexts');
    delete process.env.ACCESSLOBBY_ACCOUNT_URL;
    assert.equal(new AccountLinksController().links().organizationsUrl, null);
  } finally { if (before === undefined) delete process.env.ACCESSLOBBY_ACCOUNT_URL; else process.env.ACCESSLOBBY_ACCOUNT_URL = before; }
});
