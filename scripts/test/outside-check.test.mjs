// The check from outside (M-172): what counts as a fault, and when it speaks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SITES, faultsOf, look, plan } from '../outside-check.mjs';

const site = SITES.find((s) => s.name === 'staging');
const sha = 'a'.repeat(40);
const web = (answers) => async (url) => {
  const [status, body] = answers[new URL(url).pathname] ?? [200, null];
  if (!status) throw new TypeError('no answer');
  return new Response(JSON.stringify(body), { status });
};
const well = { '/': [200, null], '/api/health/ready': [200, { status: 'ready', revision: sha }], '/api/health/watch': [200, { status: 'ok', unheard: false }] };

test('a site that is well gives no fault, also before its release knows the watch', async () => {
  assert.deepEqual(await faultsOf(site, web(well), { sha, at: new Date().toISOString() }), []);
  assert.deepEqual(await faultsOf(site, web({ ...well, '/api/health/watch': [404, null] }), null), []);
  assert.deepEqual(await faultsOf(site, web({ ...well, '/api/health/watch': [200, { status: 'attention', unheard: false }] }), null), [], 'a fault that people were told is not told twice');
});

test('down, not ready, no longer watching, unheard and a stuck release are faults', async () => {
  const one = async (change, newest = null) => { const faults = await faultsOf(site, web({ ...well, ...change }), newest); assert.equal(faults.length, 1, faults.join()); return faults[0]; };
  assert.match(await one({ '/': [0] }), /home page did not answer/);
  assert.match(await one({ '/api/health/ready': [503, { status: 'not_ready' }] }), /not ready \(it answered 503\)/);
  assert.match(await one({ '/api/health/watch': [200, { status: 'not_watching', unheard: false }] }), /watch has stopped/);
  assert.match(await one({ '/api/health/watch': [200, { status: 'attention', unheard: true }] }), /reached nobody/);
  assert.match(await one({ '/api/health/watch': [502, null] }), /cannot be read/);
  const newer = 'b'.repeat(40), ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
  assert.match(await one({}, { sha: newer, at: ago(70) }), /runs aaaaaaa, but bbbbbbb/);
  assert.deepEqual(await faultsOf(site, web(well), { sha: newer, at: ago(30) }), [], 'staging still has time');
});

test('a fault counts only when a second look finds it too', async () => {
  let site = web({ ...well, '/': [502, null] });
  assert.deepEqual(await look((url) => site(url), null, async () => { site = web(well); }), []);
  assert.equal((await look(web({ ...well, '/': [502, null] }), null, async () => undefined)).length, SITES.length);
});

test('one issue: opened once, quiet while nothing changes, closed when all is well', () => {
  const opened = plan(null, ['x is down.']);
  assert.equal(opened.do, 'open');
  assert.deepEqual(plan({ body: opened.body }, ['x is down.']), { do: 'nothing' });
  assert.equal(plan({ body: opened.body }, ['y is down.']).do, 'update');
  assert.equal(plan({ body: opened.body }, []).do, 'close');
  assert.deepEqual(plan(null, []), { do: 'nothing' });
});
