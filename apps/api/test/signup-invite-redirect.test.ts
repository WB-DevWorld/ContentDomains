// M-136: "Create an account" while Matlao is invite-only goes to /join/ first, so nobody creates
// an AccessLobby account only to be told afterwards that they need an invite.
import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthController, joinPage } from '../dist/auth/auth.controller.js';
import { CountryClosed, InviteNeeded } from '../dist/auth/auth.service.js';

function response() {
  const sent: { status?: number; location?: string; headers: Record<string, string> } = { headers: {} };
  const res = {
    setHeader: (name: string, value: string) => { sent.headers[name] = value; },
    redirect: (status: number, location: string) => { sent.status = status; sent.location = location; },
  };
  return { res: res as any, sent };
}

function controller(rule: 'open' | 'invite' | 'closed') {
  const started: unknown[] = [];
  const auth = {
    signupRuleFor: async () => ({ rule, country: null }),
    start: async (...args: unknown[]) => { started.push(args); return { url: 'https://id.example.test/authorize', setCookie: 'flow=1' }; },
  };
  return { ctl: new AuthController(auth as any), started };
}

test('invite-only without a code: straight to /join/, no sign-up flow started', async () => {
  const { ctl, started } = controller('invite');
  const { res, sent } = response();
  await ctl.signup({} as any, '/plans/', undefined, res);
  assert.deepEqual([sent.status, sent.location], [303, '/join/?next=%2Fplans%2F']);
  assert.equal(started.length, 0);
  assert.equal(sent.headers['Cache-Control'], 'no-store');
});

test('a closed country goes to the closed note', async () => {
  const { ctl } = controller('closed');
  const { res, sent } = response();
  await ctl.signup({} as any, '/', '', res);
  assert.equal(sent.location, '/join/?closed=1');
});

test('with an invite code, or when sign-up is open, the sign-up flow starts as before', async () => {
  for (const [rule, invite] of [['invite', 'ABCDEFGHJK'], ['open', undefined]] as const) {
    const { ctl, started } = controller(rule);
    const { res, sent } = response();
    await ctl.signup({} as any, '/', invite, res);
    assert.equal(sent.location, 'https://id.example.test/authorize');
    assert.equal(started.length, 1);
  }
});

test('/join/ remembers where the person was, never itself or another site', async () => {
  assert.equal(joinPage(null, '/'), '/join/');
  assert.equal(joinPage('needed', '/shop/bag/'), '/join/?needed=1&next=%2Fshop%2Fbag%2F');
  assert.equal(joinPage('closed', '/join/?needed=1'), '/join/?closed=1');
  const { ctl } = controller('invite');
  const { res, sent } = response();
  await ctl.signup({} as any, 'https://evil.example/', undefined, res);
  assert.equal(sent.location, '/join/');
});

test('a new person without a usable code comes back to /join/ with the page they wanted', async () => {
  for (const [error, location] of [[new InviteNeeded('/shop/bag/'), '/join/?needed=1&next=%2Fshop%2Fbag%2F'], [new CountryClosed('/plans/'), '/join/?closed=1&next=%2Fplans%2F']] as const) {
    const ctl = new AuthController({ callback: async () => { throw error; } } as any);
    const { res, sent } = response();
    await ctl.callback({} as any, {}, res);
    assert.equal(sent.location, location);
  }
});
