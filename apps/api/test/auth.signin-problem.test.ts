import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { AuthController, signInProblem } from '../dist/auth/auth.controller.js';
import { SignInRefused } from '../dist/auth/auth.service.js';

test('a refused sign-in sends the person to an explained page with only a fixed reason code (M-041)', async () => {
  assert.equal(signInProblem(new ForbiddenException('Account membership is no longer active')), 'refused');
  assert.equal(signInProblem(new SignInRefused('refused', 'suspended')), 'suspended');
  assert.equal(signInProblem(new ServiceUnavailableException('AccessLobby is temporarily unavailable')), 'unavailable');
  assert.equal(signInProblem(new BadRequestException('This sign-in has expired or was already used')), 'expired');
  assert.equal(signInProblem(new Error('database down')), null);

  const headers: Record<string, string> = {};
  let redirected: [number, string] | null = null;
  const res: any = { setHeader: (k: string, v: string) => { headers[k] = v; }, redirect: (status: number, url: string) => { redirected = [status, url]; } };
  const refusing = new AuthController({ callback: async () => { throw new ForbiddenException('AccessLobby did not admit this sign-in'); } } as any);
  await refusing.callback({} as any, {}, res);
  assert.deepEqual(redirected, [303, '/signin-problem/?reason=refused']);
  const suspended = new AuthController({ callback: async () => { throw new SignInRefused('refused', 'suspended', 'req-1'); } } as any);
  await suspended.callback({} as any, {}, res);
  assert.deepEqual(redirected, [303, '/signin-problem/?reason=suspended&ref=req-1']);
  assert.equal(headers['Set-Cookie'], undefined);
  assert.equal(headers['Cache-Control'], 'no-store');

  const broken = new AuthController({ callback: async () => { throw new Error('database down'); } } as any);
  await assert.rejects(broken.callback({} as any, {}, res), /database down/);
});

test('an expired sign-in lands on the home feed as a guest and clears only Matlao leftovers (owner, 13 Dec 2026)', async () => {
  const { AuthService } = await import('../dist/auth/auth.service.js');
  const req: any = { headers: { cookie: 'matlao_oidc_abcDEF0123456789=x; __Host-matlao_session=stale; other=1; matlao_oidc_bad!=y' } };
  const signedOut = { provider: () => ({ config: { secureCookies: true } }), me: async () => { throw new Error('no session'); } };
  const gone = await AuthService.prototype.abandonedSignIn.call(signedOut as any, req);
  assert.equal(gone.location, '/?signin=expired');
  assert.equal(gone.cookies.length, 2);
  assert.match(gone.cookies[0], /^matlao_oidc_abcDEF0123456789=;.*Path=\/api\/auth/);
  assert.match(gone.cookies[0], /Max-Age=0/);
  assert.match(gone.cookies[1], /^__Host-matlao_session=;.*Max-Age=0/);
  assert.ok(!gone.cookies.some((c: string) => c.startsWith('other=')), 'cookies of other sites or apps are left alone');

  // A person who is still signed in (a second tab finished first) keeps their session.
  const signedIn = { provider: () => ({ config: { secureCookies: true } }), me: async () => ({ id: 'x' }) };
  const kept = await AuthService.prototype.abandonedSignIn.call(signedIn as any, req);
  assert.equal(kept.location, '/');
  assert.equal(kept.cookies.length, 1);

  const headers: Record<string, unknown> = {};
  let redirected: [number, string] | null = null;
  const res: any = { setHeader: (k: string, v: unknown) => { headers[k] = v; }, redirect: (status: number, url: string) => { redirected = [status, url]; } };
  const expiring = new AuthController({
    callback: async () => { throw new BadRequestException('This sign-in has expired or was already used'); },
    abandonedSignIn: async () => ({ location: '/?signin=expired', cookies: ['a=; Max-Age=0'] }),
  } as any);
  await expiring.callback(req, {}, res);
  assert.deepEqual(redirected, [303, '/?signin=expired']);
  assert.deepEqual(headers['Set-Cookie'], ['a=; Max-Age=0']);
});
