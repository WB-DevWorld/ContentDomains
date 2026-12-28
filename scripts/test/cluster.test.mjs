// matlao.com on three servers (M-217): the health answer, one worker at a time, the refusals of
// cluster.sh and the rendered compose files. The behaviour of three real copies is practised by
// ops/cluster/rehearse.sh. Run: node --test scripts/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verdict, DATABASE_GRACE } from '../../ops/cluster/health.mjs';
import { turn, LOCK } from '../../ops/cluster/one-at-a-time.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const well = { drain: false, web: true, api: true, ready: true, notReadyFor: 0, otherReady: false };

test('a server leaves the load balancer when it is drained or does not answer', () => {
  assert.equal(verdict(well)[0], 200);
  for (const change of [{ drain: true }, { web: false }, { api: false }]) assert.equal(verdict({ ...well, ...change })[0], 503);
});

test('without a database a server stays in, unless only this one has lost it for a minute', () => {
  const out = { ...well, ready: false };
  assert.equal(verdict({ ...out, notReadyFor: 20_000, otherReady: true })[0], 200, 'a takeover');
  assert.equal(verdict({ ...out, notReadyFor: DATABASE_GRACE * 5, otherReady: false })[0], 200, 'nobody has it: everybody stays in');
  assert.equal(verdict({ ...out, notReadyFor: DATABASE_GRACE, otherReady: true })[0], 503);
});

function pretend({ free = true } = {}) {
  const client = Object.assign(new EventEmitter(), {
    free, asked: [],
    async query(sql, values) { client.asked.push(values?.[0]); if (client.broken) throw new Error('gone'); return { rows: [{ mine: client.free }] }; },
    async end() { client.ended = true; },
  });
  const child = Object.assign(new EventEmitter(), { killed: [], kill(signal) { child.killed.push(signal); setImmediate(() => child.emit('exit', null, signal)); } });
  return { client, child };
}

test('the worker waits while another one works, and starts when the lock is free', async () => {
  const { client, child } = pretend({ free: false });
  let started = 0;
  setTimeout(() => { assert.equal(started, 0); client.free = true; }, 30);
  const result = await turn({ connect: async () => client, every: 5, stopping: () => false, start: () => { started++; setTimeout(() => child.emit('exit', 0, null), 10); return child; } });
  assert.deepEqual(result, { code: 0, signal: null, lost: false });
  assert.equal(started, 1); assert.equal(client.asked[0], LOCK); assert.equal(client.ended, true);
});

test('the worker is stopped when its place in the database is lost, and when the server stops', async () => {
  for (const how of ['ended', 'broken', 'stopping']) {
    const { client, child } = pretend();
    let stop = false;
    setTimeout(() => { if (how === 'ended') client.emit('end'); else if (how === 'broken') client.broken = true; else stop = true; }, 15);
    const result = await turn({ connect: async () => client, every: 5, stopping: () => stop, start: () => child });
    assert.deepEqual(child.killed, ['SIGTERM'], how);
    assert.equal(result.lost, how !== 'stopping');
  }
});

function server(settings = {}, override = 'ops/compose.cluster.yml') {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-cluster-'));
  const env = { NODE_NAME: 'node1', NODE_IP: '192.0.2.11', NODE1_IP: '192.0.2.11', NODE2_IP: '192.0.2.12', NODE3_IP: '192.0.2.13', PRIVATE_NET: '192.0.2.0/24',
    CLUSTER_PASSWORD: 'c'.repeat(64), POSTGRES_PASSWORD: 'p'.repeat(40), MATLAO_MIGRATOR_PASSWORD: 'm'.repeat(40), MATLAO_RUNTIME_PASSWORD: 'r'.repeat(40),
    DATABASE_URL: 'postgresql://matlao_runtime:r@database/matlao', MIGRATION_DATABASE_URL: 'postgresql://matlao_migrator:m@database/matlao', APP_ORIGIN: 'https://matlao.com',
    MATLAO_API_IMAGE: 'api', MATLAO_WEB_IMAGE: 'web', MATLAO_CLUSTER_POSTGRES_IMAGE: 'pg', ETCD_IMAGE: 'etcd', HAPROXY_IMAGE: 'haproxy', CADDY_IMAGE: 'caddy', DATABASE_POOL_MAX: '15', ...settings };
  writeFileSync(join(dir, 'env'), Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  writeFileSync(join(dir, 'conf'), `MATLAO_ENV_FILE=${dir}/env\nMATLAO_SRC=${root}\nMATLAO_BUILD_ROOT=${dir}\nMATLAO_COMPOSE_OVERRIDE=${override}\n`);
  return { dir, run: (...args) => { const r = spawnSync('bash', [join(root, 'scripts/cluster.sh'), ...args], { env: { PATH: process.env.PATH, HOME: dir, MATLAO_DEPLOY_CONF: join(dir, 'conf') }, encoding: 'utf8' }); return { code: r.status, out: r.stdout + r.stderr }; } };
}

test('cluster.sh changes nothing without --yes-production, and refuses the one-server settings', () => {
  for (const command of ['up', 'drain', 'undrain', 'handover']) { const r = server().run(command); assert.equal(r.code, 2); assert.match(r.out, /REFUSED: .*--yes-production/); }
  assert.match(server({}, 'ops/compose.production.yml').run('status').out, /MATLAO_COMPOSE_OVERRIDE must be/);
  assert.match(server({ NODE_NAME: 'server' }).run('status').out, /NODE_NAME and NODE_IP/);
});

test('the fingerprint is the same on every server, differs with a setting, and shows none', () => {
  const one = server().run('fingerprint').out, two = server({ NODE_NAME: 'node2', NODE_IP: '192.0.2.12' }).run('fingerprint').out, other = server({ CLUSTER_PASSWORD: 'd'.repeat(64) }).run('fingerprint').out;
  assert.match(one, /^[0-9a-f]{16}\n$/); assert.equal(one, two); assert.notEqual(one, other);
});

const compose = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8' }).status === 0;
test('compose: ports only on the private address, limits fit in 8 GB, the pool size arrives', { skip: !compose && 'docker compose is not available' }, () => {
  const { dir } = server();
  const r = spawnSync('docker', ['compose', '-p', 'matlao-prod', '--env-file', join(dir, 'env'), '-f', join(root, 'ops/compose.yml'), '-f', join(root, 'ops/compose.cluster.yml'), 'config', '--format', 'json'],
    { env: { PATH: process.env.PATH, HOME: dir }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const { services, volumes } = JSON.parse(r.stdout);
  let memory = 0;
  for (const [name, service] of Object.entries(services)) {
    for (const port of service.ports ?? []) assert.equal(port.host_ip, '192.0.2.11', name);
    const limit = Number(service.deploy?.resources?.limits?.memory); assert.ok(limit > 0, `${name} has no memory limit`);
    if (name !== 'migrate') { memory += limit; assert.equal(service.restart, 'always', name); }
    assert.deepEqual(Object.keys(service.networks), ['internal'], name);
  }
  assert.ok(memory <= 6.5 * 1024 ** 3, `limits add up to ${memory / 1024 ** 3} GB`);
  for (const name of ['api', 'worker']) assert.equal(services[name].environment.DATABASE_POOL_MAX, '15');
  // Not a password that PostgreSQL alone needs.
  for (const name of ['api', 'worker', 'web', 'caddy', 'health', 'database']) assert.equal(services[name].environment.CLUSTER_PASSWORD, undefined, name);
  assert.equal(volumes.postgres_data.name, 'matlao-cluster-postgres-data');
});
