import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';
import { AuthController, signInProblem } from '../dist/auth/auth.controller.js';

test('a refused sign-in sends the person to an explained page with only a fixed reason code (M-041)', async () => {
  assert.equal(signInProblem(new ForbiddenException('AccessLobby did not admit this sign-in')), 'not_admitted');
  assert.equal(signInProblem(new ServiceUnavailableException('AccessLobby is temporarily unavailable')), 'unavailable');
  assert.equal(signInProblem(new BadRequestException('This sign-in has expired or was already used')), 'expired');
  assert.equal(signInProblem(new Error('database down')), null);

  const headers: Record<string, string> = {};
  let redirected: [number, string] | null = null;
  const res: any = { setHeader: (k: string, v: string) => { headers[k] = v; }, redirect: (status: number, url: string) => { redirected = [status, url]; } };
  const refusing = new AuthController({ callback: async () => { throw new ForbiddenException('AccessLobby did not admit this sign-in'); } } as any);
  await refusing.callback({} as any, {}, res);
  assert.deepEqual(redirected, [303, '/signin-problem/?reason=not_admitted']);
  assert.equal(headers['Set-Cookie'], undefined);
  assert.equal(headers['Cache-Control'], 'no-store');

  const broken = new AuthController({ callback: async () => { throw new Error('database down'); } } as any);
  await assert.rejects(broken.callback({} as any, {}, res), /database down/);
});
