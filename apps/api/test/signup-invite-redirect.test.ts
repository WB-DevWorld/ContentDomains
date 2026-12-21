// M-136: "Create an account" while Matlao is invite-only goes to /join/ first, so nobody creates
// an AccessLobby account only to be told afterwards that they need an invite.
import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { AuthController } from '../dist/auth/auth.controller.js';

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
  assert.deepEqual([sent.status, sent.location], [303, '/join/']);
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
