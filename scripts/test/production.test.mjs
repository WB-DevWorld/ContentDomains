// Production install tooling (M-121): check-env --production rules, the refusal paths of
// deploy-production.sh, backup and swap scripts, and the rendered production compose file.
// Run: node --test scripts/test/   (no server, network or secrets; Docker only for the
// compose test, which is skipped when docker compose is unavailable).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, existsSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const key32 = Buffer.alloc(32, 7).toString('base64');
const key32b = Buffer.alloc(32, 9).toString('base64');
const pw = (c) => c.repeat(40);
const digest = (c) => '@sha256:' + c.repeat(64);

function validEnv() {
  return {
    NODE_ENV: 'production',
    APP_ORIGIN: 'https://matlao.com',
    APP_REVISION: 'a'.repeat(40),
    DATABASE_URL: `postgresql://matlao_runtime:${pw('r')}@postgres:5432/matlao`,
    MIGRATION_DATABASE_URL: `postgresql://matlao_migrator:${pw('m')}@postgres:5432/matlao`,
    POSTGRES_PASSWORD: pw('p'), MATLAO_MIGRATOR_PASSWORD: pw('m'), MATLAO_RUNTIME_PASSWORD: pw('r'),
    AUTH_MODE: 'accesslobby',
    ACCESSLOBBY_ISSUER: 'https://id.example.test', ACCESSLOBBY_API_URL: 'https://id.example.test',
    ACCESSLOBBY_CLIENT_ID: 'matlao', ACCESSLOBBY_CLIENT_SECRET: 'client-secret-value',
    AUTH_ENCRYPTION_KEY: key32, MATLAO_SETTINGS_ENCRYPTION_KEY: key32b,
    PROMOTION_TOKEN_SECRET: pw('t'),
    B2_ENDPOINT: 'https://s3.example.test', B2_REGION: 'r1', B2_BUCKET: 'matlao-production-media',
    B2_ACCESS_KEY_ID: 'media-key', B2_SECRET_ACCESS_KEY: 'media-secret',
    MATLAO_API_IMAGE: 'ghcr.io/wb-devworld/matlao-api' + digest('1'),
    MATLAO_WEB_IMAGE: 'ghcr.io/wb-devworld/matlao-web' + digest('2'),
    POSTGRES_IMAGE: 'postgres:17-bookworm' + digest('3'),
    MATLAO_SMTP_URL: 'smtps://user:pass@smtp.example.test:465', MATLAO_MAIL_FROM: 'Matlao <hello@matlao.com>',
    MATLAO_BACKUP_S3_ENDPOINT: 'https://backup.example.test', MATLAO_BACKUP_S3_BUCKET: 'matlao-production-db-backups',
    MATLAO_BACKUP_S3_ACCESS_KEY_ID: 'backup-key', MATLAO_BACKUP_S3_SECRET_ACCESS_KEY: 'backup-secret',
    MATLAO_BACKUP_PASSPHRASE_FILE: '/etc/matlao/backup-passphrase',
    MATLAO_SIGNUP_MODE: 'invite',
  };
}

function checkEnv(env, ...args) {
  const r = spawnSync(process.execPath, [join(root, 'scripts/check-env.mjs'), '--production', ...args], {
    env: { PATH: process.env.PATH, ...env }, encoding: 'utf8',
  });
  return { code: r.status, out: r.stdout + r.stderr };
}

test('a complete production environment passes', () => {
  const r = checkEnv(validEnv());
  assert.equal(r.code, 0, r.out);
});

test('work split over servers: the encrypted way to the database is accepted, and the https door must be pinned (M-217)', () => {
  const env = { ...validEnv(), CADDY_IMAGE: 'caddy:2-alpine' + digest('4') };
  for (const k of ['DATABASE_URL', 'MIGRATION_DATABASE_URL']) env[k] += '?sslmode=no-verify';
  assert.equal(checkEnv(env).code, 0, checkEnv(env).out);
  env.CADDY_IMAGE = 'caddy:2-alpine';
  const refused = checkEnv(env);
  assert.equal(refused.code, 1);
  assert.match(refused.out, /CADDY_IMAGE/);
});

test('production refusals name the variable and never print its value', () => {
  const cases = [
    [{ MATLAO_MEDIA_COPY_S3_BUCKET: 'matlao-production-copy' }, /Set all of MATLAO_MEDIA_COPY_S3_ENDPOINT/],
    [{ MATLAO_MEDIA_COPY_S3_ENDPOINT: 'https://copy.example.test', MATLAO_MEDIA_COPY_S3_BUCKET: 'matlao-production-media', MATLAO_MEDIA_COPY_S3_ACCESS_KEY_ID: 'copy-key', MATLAO_MEDIA_COPY_S3_SECRET_ACCESS_KEY: 'copy-secret' }, /MATLAO_MEDIA_COPY_S3_BUCKET must be separate/],
    [{ MATLAO_BILLING_MODE: 'simulate' }, /simulate is refused/],
    [{ MATLAO_BILLING_MODE: 'live', MATLAO_BILLING_PROVIDER: 'paystack', PAYSTACK_SECRET_KEY: 'sk_test_abc123' }, /test keys are refused/],
    [{ MATLAO_BILLING_MODE: 'live', MATLAO_BILLING_PROVIDER: 'paystack', PAYSTACK_SECRET_KEY: 'sk_live_abc', PAYSTACK_PUBLIC_KEY: 'pk_test_abc' }, /test keys are refused/],
    [{ MATLAO_BILLING_PROVIDER: 'medusa' }, /MATLAO_PLANS_MEDUSA_URL is missing/],
    [{ MATLAO_BILLING_PROVIDER: 'medusa', MATLAO_PLANS_MEDUSA_URL: 'https://medusastaging.example.test', MATLAO_PLANS_SECRET: 's'.repeat(40) }, /MATLAO_PLANS_MEDUSA_URL points at staging/],
    [{ MATLAO_BILLING_PROVIDER: 'medusa', MATLAO_PLANS_MEDUSA_URL: 'https://medusa.example.test', MATLAO_PLANS_SECRET: 'too-short-secret' }, /MATLAO_PLANS_SECRET must be at least 32/],
    [{ MATLAO_PURCHASING_URL: 'https://erp.example.test', MATLAO_PURCHASING_LOGIN: 'no-colon-here' }, /MATLAO_PURCHASING_LOGIN must be the key and the secret/],
    [{ APP_ORIGIN: 'https://staging.matlao.com' }, /APP_ORIGIN must be https:\/\/matlao.com/],
    [{ ACCESSLOBBY_ISSUER: 'https://staging-id.example.test' }, /ACCESSLOBBY_ISSUER points at staging/],
    [{ WOOCOMMERCE_URL: 'https://staging-headless.matlao.com' }, /WOOCOMMERCE_URL points at staging/],
    [{ MATLAO_SIGNUP_MODE: 'open' }, /MATLAO_SIGNUP_MODE must be invite/],
    [{ MATLAO_BACKUP_S3_BUCKET: 'matlao-production-media' }, /separate from the media buckets/],
    [{ MATLAO_BACKUP_S3_ACCESS_KEY_ID: 'media-key' }, /key of its own/],
    [{ MATLAO_API_IMAGE: 'ghcr.io/wb-devworld/matlao-api:latest' }, /MATLAO_API_IMAGE must be pinned/],
    [{ POSTGRES_IMAGE: 'postgres:17-bookworm' }, /POSTGRES_IMAGE must be pinned/],
    [{ MATLAO_SETTINGS_ENCRYPTION_KEY: key32 }, /must be different keys/],
    [{ MATLAO_SMTP_URL: '' }, /MATLAO_SMTP_URL is missing/],
    [{ MATLAO_BACKUP_PASSPHRASE_FILE: '' }, /MATLAO_BACKUP_PASSPHRASE_FILE is missing/],
    [{ STAFF_SESSION_LIFETIME_SECONDS: '28800' }, /at most 3600/],
    [{ R2_BUCKET: 'matlao-public' }, /Set all of R2_ENDPOINT/],
  ];
  for (const [change, expected] of cases) {
    const env = { ...validEnv(), ...change };
    const r = checkEnv(env);
    assert.equal(r.code, 1, `expected a refusal for ${JSON.stringify(Object.keys(change))}`);
    assert.match(r.out, expected);
    for (const v of Object.values(change)) if (v && v.length > 12 && !/matlao\.com|example\.test/.test(v)) assert.ok(!r.out.includes(v), 'a value was printed');
  }
});

test('paystack live with live keys passes; open sign-up needs the explicit flag', () => {
  assert.equal(checkEnv({ ...validEnv(), MATLAO_BILLING_MODE: 'live', MATLAO_BILLING_PROVIDER: 'paystack', PAYSTACK_SECRET_KEY: 'sk_live_abc', PAYSTACK_PUBLIC_KEY: 'pk_live_abc' }).code, 0);
  // M-150: plan payments through Medusa need no Paystack key here.
  assert.equal(checkEnv({ ...validEnv(), MATLAO_BILLING_MODE: 'live', MATLAO_BILLING_PROVIDER: 'medusa', MATLAO_PLANS_MEDUSA_URL: 'https://medusa.example.test', MATLAO_PLANS_SECRET: 's'.repeat(40) }).code, 0);
  assert.equal(checkEnv({ ...validEnv(), MATLAO_SIGNUP_MODE: 'open' }, '--allow-open-signup').code, 0);
});

test('--expect-origin allows a rehearsal origin', () => {
  assert.equal(checkEnv({ ...validEnv(), APP_ORIGIN: 'https://rehearsal.example.test' }, '--expect-origin', 'https://rehearsal.example.test').code, 0);
});

// ---- deploy-production.sh refusal paths: none of them may reach git or docker ----
function deployFixture(conf = {}, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-prod-'));
  const bin = join(dir, 'bin'); mkdirSync(bin);
  const marker = join(dir, 'touched');
  for (const tool of ['docker', 'git', 'curl']) {
    writeFileSync(join(bin, tool), `#!/bin/sh\necho "$0 $*" >> ${marker}\nexit 99\n`); chmodSync(join(bin, tool), 0o755);
  }
  const envFile = join(dir, 'production.env');
  const envData = { APP_ORIGIN: 'https://matlao.com', MATLAO_BILLING_MODE: '', APP_REVISION: '', ...env };
  writeFileSync(envFile, Object.entries(envData).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  const confFile = join(dir, 'deploy-production.conf');
  const confData = {
    MATLAO_ENVIRONMENT: 'production', MATLAO_ENV_FILE: envFile, MATLAO_SRC: join(dir, 'src'),
    MATLAO_BUILD_ROOT: join(dir, 'build'), MATLAO_BACKUP_DIR: join(dir, 'backups'), MATLAO_STATE_DIR: join(dir, 'state'), ...conf,
  };
  writeFileSync(confFile, Object.entries(confData).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  return { dir, bin, marker, confFile };
}
function deploy(fx, ...args) {
  const r = spawnSync('bash', [join(root, 'scripts/deploy-production.sh'), ...args], {
    env: { PATH: `${fx.bin}:${process.env.PATH}`, MATLAO_DEPLOY_CONF: fx.confFile }, encoding: 'utf8',
  });
  return { code: r.status, out: r.stdout + r.stderr, touched: existsSync(fx.marker) };
}
const SHA = 'b'.repeat(40);

test('deploy-production.sh refuses before touching git or docker', () => {
  const cases = [
    [deployFixture(), ['--sha', SHA, '--first-install'], /need --yes-production/],
    [deployFixture(), ['--sha', 'abc', '--yes-production'], /full 40-character/],
    [deployFixture({ MATLAO_ENVIRONMENT: 'staging' }), ['--sha', SHA, '--yes-production'], /only deploys production/],
    [deployFixture({ MATLAO_COMPOSE_PROJECT: 'matlao' }), ['--sha', SHA, '--yes-production'], /must be matlao-prod/],
    [deployFixture({}, { MATLAO_BILLING_MODE: 'simulate' }), ['--sha', SHA, '--dry-run', '--first-install'], /simulate is staging only/],
    [deployFixture({}, { APP_ORIGIN: 'https://staging.matlao.com' }), ['--sha', SHA, '--dry-run', '--first-install'], /APP_ORIGIN must be https:\/\/matlao.com/],
    [deployFixture({}, { APP_ORIGIN: 'https://rehearsal.example.test' }), ['--sha', SHA, '--yes-production', '--expect-origin', 'https://rehearsal.example.test'], /rehearsal only/],
    [deployFixture(), ['--sha', SHA, '--yes-production'], /use --first-install/],
    [deployFixture({}, { APP_REVISION: 'c'.repeat(40) }), ['--sha', SHA, '--yes-production', '--first-install'], /already records release/],
    [deployFixture(), ['--sha', SHA, '--dry-run', '--yes-production', '--first-install'], /not both/],
    [deployFixture({}, { APP_REVISION: 'c'.repeat(40) }), ['--compose', 'down'], /changes production/],
    [deployFixture({}, { APP_REVISION: 'c'.repeat(40) }), ['--compose', 'config'], /prints secrets/],
    [deployFixture(), ['--rollback', '/nonexistent'], /add --yes-production/],
    [deployFixture(), ['--bogus'], /unknown option/],
  ];
  for (const [fx, args, expected] of cases) {
    const r = deploy(fx, ...args);
    assert.equal(r.code, 2, `${args.join(' ')}: ${r.out}`);
    assert.match(r.out, expected, args.join(' '));
    assert.equal(r.touched, false, `${args.join(' ')} reached git or docker`);
  }
});

test('backup-nightly.sh refuses a production backup that stays on the host', () => {
  const fx = deployFixture();
  mkdirSync(join(fx.dir, 'state'));
  const r = spawnSync('bash', [join(root, 'scripts/backup-nightly.sh'), '--no-restore-check'], {
    env: { PATH: `${fx.bin}:${process.env.PATH}`, MATLAO_DEPLOY_CONF: fx.confFile }, encoding: 'utf8',
  });
  assert.equal(r.status, 2, r.stdout + r.stderr);
  assert.match(r.stdout + r.stderr, /must go off the host/);
  assert.equal(existsSync(fx.marker), false);
});

test('add-swap.sh validates its arguments', () => {
  for (const args of [['--size', '4'], ['--size', '0G'], ['--swappiness', '200'], ['--file', 'swapfile']]) {
    const r = spawnSync('bash', [join(root, 'scripts/add-swap.sh'), ...args], { encoding: 'utf8' });
    assert.equal(r.status, 2, args.join(' '));
  }
});

const composeAvailable = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8' }).status === 0;
test('production compose: isolated project, no host ports, limits, proxy only on web', { skip: !composeAvailable && 'docker compose is not available' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-compose-'));
  const env = { ...validEnv(), MATLAO_PROXY_NETWORK: 'proxy-under-test' };
  writeFileSync(join(dir, 'env'), Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  const r = spawnSync('docker', ['compose', '-p', 'matlao-prod', '--env-file', join(dir, 'env'), '-f', join(root, 'ops/compose.yml'), '-f', join(root, 'ops/compose.production.yml'), 'config', '--format', 'json'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const c = JSON.parse(r.stdout);
  assert.equal(c.name, 'matlao-prod');
  const limits = { postgres: 1073741824, api: 805306368, worker: 1610612736, web: 536870912 };
  for (const [name, s] of Object.entries(c.services)) {
    assert.ok(!s.ports || s.ports.length === 0, `${name} publishes a host port`);
    const nets = Object.keys(s.networks || {});
    if (name === 'web') assert.deepEqual(nets.sort(), ['dokploy-network', 'internal']);
    else assert.deepEqual(nets, ['internal'], `${name} must stay on the project network`);
    assert.ok(s.deploy?.resources?.limits?.memory, `${name} has no memory limit`);
    if (limits[name]) assert.equal(Number(s.deploy.resources.limits.memory), limits[name], name);
    // M-165: after Docker alone crashes, "unless-stopped" leaves containers down until a person starts them.
    assert.equal(s.restart, name === 'migrate' ? 'no' : 'always', name);
    if (['postgres', 'api', 'web'].includes(name)) assert.ok(s.healthcheck, `${name} has no healthcheck`);
    assert.ok(!s.env_file, `${name} must not receive the whole env file`);
  }
  assert.equal(c.networks['dokploy-network'].name, 'proxy-under-test');
  assert.equal(c.networks['dokploy-network'].external, true);
  assert.equal(c.volumes.postgres_data.name, 'matlao-prod-postgres-data');
  const labels = c.services.web.labels;
  assert.equal(labels['traefik.enable'], 'false', 'routing must be off until the cutover step');
  assert.equal(labels['traefik.docker.network'], 'proxy-under-test');
  assert.match(labels['traefik.http.routers.matlao-prod-web.rule'], /Host\(`matlao\.com`\) \|\| Host\(`www\.matlao\.com`\)/);
  assert.equal(c.services.api.environment.MATLAO_SIGNUP_MODE, 'invite');
  for (const s of ['api', 'worker']) assert.ok(!('POSTGRES_PASSWORD' in c.services[s].environment), `${s} must not get the admin password`);
});

test('split compose: the database opens only on the private address, https is the only public port (M-217)', { skip: !composeAvailable && 'docker compose is not available' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-split-'));
  const env = { ...validEnv(), DATABASE_IP: '192.0.2.12', CADDY_IMAGE: 'caddy:2-alpine' + digest('4') };
  writeFileSync(join(dir, 'env'), Object.entries(env).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  const r = spawnSync('docker', ['compose', '-p', 'matlao-prod', '--env-file', join(dir, 'env'), '-f', join(root, 'ops/compose.yml'), '-f', join(root, 'ops/compose.split.yml'), 'config', '--format', 'json'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const c = JSON.parse(r.stdout);
  for (const [name, s] of Object.entries(c.services)) {
    const ports = (s.ports ?? []).map((p) => `${p.host_ip ?? ''}:${p.published}`);
    assert.deepEqual(ports, { postgres: ['192.0.2.12:5432'], caddy: [':443'] }[name] ?? [], name);
    assert.ok(s.deploy?.resources?.limits?.memory, `${name} has no memory limit`);
    // The other parts are on other machines: waiting for them here would start them here.
    assert.ok(!s.depends_on || Object.keys(s.depends_on).length === 0, `${name} waits for a part on another server`);
    assert.equal(s.restart, name === 'migrate' ? 'no' : 'always', name);
  }
  for (const name of ['migrate', 'api', 'worker']) assert.match(JSON.stringify(c.services[name].extra_hosts), /postgres[=:]192\.0\.2\.12/, name);
  assert.match(c.services.postgres.command.join(' '), /ssl=on/);
  assert.equal(c.services.api.environment.MATLAO_SIGNUP_MODE, 'invite');
});

// A pretend docker and ssh that write down which server each command went to.
function release({ breaks = '' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-release-'));
  const git = (cwd, ...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...a], { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  for (const d of ['bin', 'src/ops', 'src/scripts', 'build', 'backups', 'state']) mkdirSync(join(dir, d), { recursive: true });
  const src = join(dir, 'src');
  for (const f of ['ops/compose.yml', 'ops/compose.split.yml', 'ops/init-database.sh', 'scripts/signal.sh']) writeFileSync(join(src, f), '');
  git(src, 'init', '-q', '-b', 'main'); git(src, 'add', '-A'); git(src, 'commit', '-qm', 'a');
  const sha = git(src, 'rev-parse', 'HEAD');
  git(src, 'remote', 'add', 'origin', src);
  const script = (name, body) => { writeFileSync(join(dir, 'bin', name), '#!/usr/bin/env bash\n' + body); chmodSync(join(dir, 'bin', name), 0o755); };
  script('curl', `echo '{"workflow_runs":[{"path":".github/workflows/verify.yml","status":"completed","conclusion":"success"}]}'`);
  script('ssh', `echo "ssh $1 files" >> ${dir}/log; cat >/dev/null`);
  script('docker', `case "$*" in *' up '*|*' stop '*) echo "\${DOCKER_HOST:-here} \${*: -1}" >> ${dir}/log;; esac
case "$*" in ${breaks ? `*' up '*' ${breaks}') exit 1;;` : ''} *RepoDigests*) echo image@sha256:x;; *--services*) echo caddy;; *ExitCode*) echo 0;; *Health*) echo healthy;; *' ps '*) echo container;; *fetch*) echo '"${sha}"';; esac`);
  writeFileSync(join(dir, 'env'), 'APP_ORIGIN=https://matlao.com\n');
  writeFileSync(join(dir, 'conf'), `MATLAO_ENVIRONMENT=production\nMATLAO_ENV_FILE=${dir}/env\nMATLAO_SRC=${src}\nMATLAO_BUILD_ROOT=${dir}/build\nMATLAO_BACKUP_DIR=${dir}/backups\nMATLAO_STATE_DIR=${dir}/state\nMATLAO_COMPOSE_OVERRIDE=ops/compose.split.yml\nMATLAO_APP_DOCKER=ssh://app\nMATLAO_DATABASE_DOCKER=ssh://database\n`);
  const r = spawnSync('bash', [join(root, 'scripts/deploy-production.sh'), '--sha', sha, '--first-install', '--yes-production'], { env: { PATH: `${dir}/bin:${process.env.PATH}`, HOME: dir, MATLAO_DEPLOY_CONF: join(dir, 'conf') }, encoding: 'utf8' });
  return { code: r.status, out: r.stdout + r.stderr, log: readFileSync(join(dir, 'log'), 'utf8').trim().split('\n') };
}

test('a release starts each part on its own server, after the settings files are there (M-217)', () => {
  const r = release();
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(r.log, ['ssh ssh://app files', 'ssh ssh://database files', 'ssh://database postgres', 'ssh://app migrate', 'ssh://app api', 'ssh://app web', 'ssh://app caddy', 'here worker']);
});

test('a release that cannot open the https door stops before the worker and says so (M-217)', () => {
  const r = release({ breaks: 'caddy' });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /Release failed: https door start/);
  assert.deepEqual(r.log.slice(-3), ['ssh://app caddy', 'here worker', 'ssh://app web'], 'stopped again on the right servers');
});

test('picking the newest backup works with any number of backups (staging stopped releasing, 23 December)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-dumps-'));
  for (let i = 0; i < 1500; i += 1) writeFileSync(join(dir, `matlao-a-long-enough-backup-name-${i}.dump`), '');
  for (const name of ['deploy-staging.sh', 'deploy-production.sh', 'backup-nightly.sh']) {
    const line = readFileSync(join(root, 'scripts', name), 'utf8').split('\n').map((l) => l.trim()).find((l) => l.startsWith('dump="$(ls -1t'));
    assert.ok(line, name);
    // systemd services ignore SIGPIPE, so an early-closing reader makes ls itself fail.
    const run = spawnSync('bash', ['-c', `set -euo pipefail; trap '' PIPE; ${line}; test -f "$dump"`], { env: { ...process.env, MATLAO_BACKUP_DIR: dir }, encoding: 'utf8' });
    assert.equal(run.status, 0, `${name}: ${run.stderr}`);
  }
});
