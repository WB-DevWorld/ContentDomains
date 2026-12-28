// A migration gives way to members instead of making them queue behind it (TD-15).
import test from 'node:test';
import assert from 'node:assert/strict';
import { whenFree } from '../dist/migrate-locks.js';

const busy = Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' });
const noPause = async () => {};

test('a migration whose table is in use is tried again until it is free', async () => {
  let tries = 0;
  await whenFree('0001', async () => { if (++tries < 3) throw busy; }, noPause);
  assert.equal(tries, 3);
});

test('it gives up in the end, and any other fault stops it at once', async () => {
  let tries = 0;
  await assert.rejects(whenFree('0001', async () => { tries++; throw busy; }, noPause), /lock timeout/);
  assert.equal(tries, 12);
  tries = 0;
  await assert.rejects(whenFree('0001', async () => { tries++; throw new Error('syntax'); }, noPause), /syntax/);
  assert.equal(tries, 1);
});
