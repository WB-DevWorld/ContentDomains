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

test('work split over servers: the encrypted way to the database and one server\'s settings are accepted (M-217)', () => {
  const env = validEnv();
  for (const k of ['DATABASE_URL', 'MIGRATION_DATABASE_URL']) env[k] += '?sslmode=no-verify';
  assert.equal(checkEnv(env).code, 0, checkEnv(env).out);
  // The app server never gets the database's own passwords or the key of the backups.
  for (const k of Object.keys(env)) if (/^(POSTGRES_PASSWORD|MATLAO_MIGRATOR_PASSWORD|MATLAO_RUNTIME_PASSWORD|MATLAO_BACKUP_)/.test(k)) delete env[k];
  assert.equal(checkEnv(env).code, 1, 'without --part everything is asked for');
  assert.equal(checkEnv(env, '--part=app').code, 0, checkEnv(env, '--part=app').out);
  const refused = checkEnv({ ...env, APP_ORIGIN: 'https://staging.matlao.com', DATABASE_URL: env.DATABASE_URL.replace('matlao_runtime', 'matlao_admin') }, '--part=app');
  assert.equal(refused.code, 1);
  assert.match(refused.out, /APP_ORIGIN/);
  assert.match(refused.out, /DATABASE_URL/);
  assert.match(checkEnv({ ...env, DATABASE_URL: env.DATABASE_URL.split('?')[0] }, '--part=app').out, /DATABASE_URL needs \?sslmode=no-verify/);
  assert.equal(checkEnv(env, '--part=other').code, 2);
});

test('production refusals name the variable and never print its value', () => {
  const cases = [
    [{ MATLAO_MEDIA_COPY_S3_BUCKET: 'matlao-production-copy' }, /Set all of MATLAO_MEDIA_COPY_S3_ENDPOINT/],
    [{ MATLAO_MEDIA_COPY_S3_ENDPOINT: 'https://copy.example.test', MATLAO_MEDIA_COPY_S3_BUCKET: 'matlao-production-media', MATLAO_MEDIA_COPY_S3_ACCESS_KEY_ID: 'copy-key', MATLAO_MEDIA_COPY_S3_SECRET_ACCESS_KEY: 'copy-secret' }, /MATLAO_MEDIA_COPY_S3_BUCKET must be separate/],
    [{ R2_ENDPOINT: 'https://r2.example.test', R2_BUCKET: 'public', R2_ACCESS_KEY_ID: 'a', R2_SECRET_ACCESS_KEY: 'b', MATLAO_MEDIA_PUBLIC_BASE_URL: 'https://media.example.test' }, /CLOUDFLARE_API_TOKEN is missing/],
    [{ MATLAO_BILLING_MODE: 'simulate' }, /simulate is refused/],
    [{ MATLAO_BILLING_MODE: 'live', MATLAO_BILLING_PROVIDER: 'paystack', PAYSTACK_SECRET_KEY: 'sk_test_abc123' }, /test keys are refused/],
    [{ MATLAO_BILLING_MODE: 'live', MATLAO_BILLING_PROVIDER: 'paystack', PAYSTACK_SECRET_KEY: 'sk_live_abc', PAYSTACK_PUBLIC_KEY: 'pk_test_abc' }, /test keys are refused/],
    [{ MATLAO_BILLING_PROVIDER: 'medusa' }, /MATLAO_PLANS_MEDUSA_URL is missing/],
    [{ MATLAO_BILLING_PROVIDER: 'medusa', MATLAO_PLANS_MEDUSA_URL: 'https://medusastaging.example.test', MATLAO_PLANS_SECRET: 's'.repeat(40) }, /MATLAO_PLANS_MEDUSA_URL points at staging/],
    [{ MATLAO_BILLING_PROVIDER: 'medusa', MATLAO_PLANS_MEDUSA_URL: 'https://medusa.example.test', MATLAO_PLANS_SECRET: 'too-short-secret' }, /MATLAO_PLANS_SECRET must be at least 32/],
    [{ MATLAO_WALLET_TOPUPS: 'test' }, /MATLAO_WALLET_TOPUPS must be empty or live/],
    [{ MATLAO_WALLET_TOPUPS: 'live' }, /MATLAO_WALLET_TOPUPS=live needs MATLAO_BILLING_MODE=live/],
    [{ MATLAO_WALLET_TOPUPS: 'live', MATLAO_BILLING_MODE: 'live' }, /MATLAO_PLANS_SECRET is missing/],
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

// The parts as Dokploy starts them: base.env first, then only what is typed for that part (M-217).
const splitParts = ['database', 'app', 'workers'];
const partSettings = (part) => readFileSync(join(root, `ops/split/settings/${part}.env`), 'utf8');
const listed = (text) => [...text.matchAll(/^#?([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]);
function splitCompose(part, release = false) {
  const values = { ...validEnv(), DATABASE_IP: '192.0.2.12', MATLAO_TRAEFIK_ENABLE: 'true', AUTH_TRUST_CF_CONNECTING_IP: 'true' };
  const names = listed(partSettings(part));
  const file = join(mkdtempSync(join(tmpdir(), 'matlao-split-')), 'env');
  writeFileSync(file, `COMPOSE_PROFILES=${part}${release ? ',release' : ''}\n` + names.filter((n) => values[n]).map((n) => `${n}=${values[n]}`).join('\n') + '\n');
  const r = spawnSync('docker', ['compose', '--env-file', 'ops/split/base.env', '--env-file', file, 'config', '--format', 'json'], { cwd: root, env: { PATH: process.env.PATH, HOME: process.env.HOME }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

test('split compose: each server starts only its part, and only the database opens a port, on the private address (M-217)', { skip: !composeAvailable && 'docker compose is not available' }, () => {
  const expected = { database: ['postgres'], app: ['api', 'web'], workers: ['worker'] };
  for (const part of splitParts) {
    const c = splitCompose(part);
    if (part === 'workers') assert.equal(c.services.worker.scale, 1);
    assert.deepEqual(Object.keys(c.services).sort(), expected[part], part);
    for (const [name, s] of Object.entries(c.services)) {
      const ports = (s.ports ?? []).map((p) => `${p.host_ip ?? ''}:${p.published}`);
      assert.deepEqual(ports, name === 'postgres' ? ['192.0.2.12:5432'] : [], name);
      assert.ok(s.deploy?.resources?.limits?.memory, `${name} has no memory limit`);
      assert.equal(s.restart, 'always', name);
      // Waiting for a part of another server would start it here.
      assert.ok(Object.keys(s.depends_on ?? {}).every((n) => expected[part].includes(n)), `${name} waits for a part on another server`);
      // The dummy of base.env must never reach a program: the part's list lacks that setting then.
      assert.ok(!JSON.stringify(s).includes('not-on-this-server'), `${name} lacks a setting in ops/split/settings/${part}.env`);
      if (name === 'api' || name === 'worker') assert.match(JSON.stringify(s.extra_hosts), /postgres[=:]192\.0\.2\.12/, name);
    }
    if (part === 'database') {
      assert.match(c.services.postgres.command.join(' '), /ssl=on/);
      assert.match(c.services.postgres.command.join(' '), /hba_file=/);
      // Without this the container loops after a restart: Ubuntu protects files of others in /tmp.
      assert.match(c.services.postgres.command.join(' '), /rm -f \/tmp\/server\.key \/tmp\/server\.crt[^]*openssl req/);
    }
  }
});

test('split compose: visitors come in only through Cloudflare, and nobody reaches a version on trial (M-217)', { skip: !composeAvailable && 'docker compose is not available' }, () => {
  const c = splitCompose('app', true);
  assert.equal(c.services.api.environment.MATLAO_SIGNUP_MODE, 'invite');
  const { labels } = c.services.web;
  assert.equal(labels['traefik.enable'], 'true');
  assert.match(labels['traefik.http.routers.matlao-prod-web.middlewares'], /^matlao-prod-cloudflare,/);
  const nets = labels['traefik.http.middlewares.matlao-prod-cloudflare.ipallowlist.sourcerange'].split(',');
  assert.ok(nets.length > 15 && nets.every((n) => /^[0-9a-f.:]+\/\d+$/.test(n)), nets.join());
  assert.equal(labels['traefik.http.middlewares.matlao-prod-www.redirectregex.replacement'].replace('$$', '$'), 'https://matlao.com/${1}');
  for (const name of ['check', 'recovery-point', 'migrate', 'try-api', 'try-web']) {
    const s = c.services[name];
    assert.equal(s.restart, 'no', name);
    assert.ok(!s.ports?.length, name);
    assert.ok(!Object.keys(s.networks ?? {}).includes('dokploy-network'), `${name} is on the network of the https door`);
    assert.ok(Object.keys(s.labels ?? {}).every((l) => !l.startsWith('traefik.')), name);
    assert.ok(!JSON.stringify(s).includes('not-on-this-server'), name);
  }
  // A version on trial may not answer under the running one's name.
  for (const name of ['try-api', 'try-web']) assert.deepEqual(c.services[name].networks.internal.aliases, [name]);
});

test('split settings: every line fetches its own name, and no setting of a part is forgotten (M-217)', () => {
  for (const part of splitParts) {
    const lines = partSettings(part).split('\n').filter((l) => /^#?[A-Z][A-Z0-9_]*=/.test(l));
    assert.equal(lines.shift(), `COMPOSE_PROFILES=${part}`);
    // Two workers with the same keys would do everything twice, so this part starts without one.
    if (part === 'workers') assert.equal(lines.shift(), 'MATLAO_WORKERS=0');
    for (const l of lines) { const name = l.replace(/^#/, '').split('=')[0]; assert.equal(l.replace(/^#/, ''), `${name}=\${{project.${name}}}`); }
  }
  // Every ${NAME} of a service is in the list of the server that runs it.
  const service = (file, name) => {
    const at = readFileSync(join(root, 'ops', file), 'utf8').split('\n');
    const from = at.findIndex((l) => l === `  ${name}:`);
    if (from < 0) return '';
    const length = at.slice(from + 1).findIndex((l) => /^( {2})?[a-zA-Z]/.test(l));
    return at.slice(from, length < 0 ? undefined : from + 1 + length).filter((l) => !/^\s*#/.test(l)).join('\n');
  };
  for (const [part, names] of Object.entries({ database: ['postgres'], app: ['check', 'recovery-point', 'migrate', 'api', 'web'], workers: ['worker'] })) {
    const have = new Set(listed(partSettings(part)));
    for (const name of names) for (const file of ['compose.yml', 'compose.split.yml']) {
      const used = [...service(file, name).matchAll(/(?<!\$)\$\{([A-Z][A-Z0-9_]*)/g)].map((m) => m[1]).filter((n) => n !== 'NODE_ENV');
      assert.deepEqual(used.filter((n) => !have.has(n)), [], `${file} ${name}: missing in ops/split/settings/${part}.env`);
    }
  }
});

// A pretend psql: the first question is whether the database is empty, the second when the last good backup was.
function recoveryPoint(empty, last) {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-point-'));
  writeFileSync(join(dir, 'psql'), `#!/bin/sh\necho "$* | $PGUSER $PGPASSWORD $PGHOST $PGPORT $PGDATABASE" >> ${dir}/calls\nif grep -q to_regclass; then echo ${empty}; else echo "${last}"; fi\n`); chmodSync(join(dir, 'psql'), 0o755);
  const r = spawnSync('bash', [join(root, 'ops/split/recovery-point.sh')], { env: { PATH: `${dir}:${process.env.PATH}`, DATABASE_URL: 'postgresql://u:se%40cr%2Fet@postgres/matlao?sslmode=no-verify', MAX_AGE: '15' }, encoding: 'utf8' });
  for (const call of readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n')) {
    const [line, names] = call.split(' | ');
    assert.ok(!/se.*cr|postgresql:/.test(line), 'the password is on the command line');
    assert.equal(names, 'u se@cr/et postgres 5432 matlao');
  }
  return { code: r.status, out: r.stdout + r.stderr };
}
test('a release on split servers stops without a fresh backup; an empty database needs none (M-217)', () => {
  assert.equal(recoveryPoint('t', '').code, 0);
  assert.equal(recoveryPoint('f', 'fresh').code, 0);
  const old = recoveryPoint('f', '2026-12-28 18:27');
  assert.equal(old.code, 1);
  assert.match(old.out, /REFUSED: .*2026-12-28 18:27.*Matlao backup/);
  assert.match(recoveryPoint('f', '').out, /from never/);
});

test('a database on another server is backed up encrypted, without its password on a command line (M-217)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-remote-'));
  // A pretend docker that then runs the program inside, which says what it was given.
  writeFileSync(join(dir, 'docker'), `#!/bin/sh\necho "$@" >> ${dir}/log\n[ "$1" = run ] || exit 0\nwhile [ "$1" != --entrypoint ]; do shift; done\nprogram="$2"; shift 3\nexec "$program" "$@"\n`);
  for (const program of ['pg_dump', 'psql']) writeFileSync(join(dir, program), `#!/bin/sh\necho "${program} $* | $PGUSER $PGPASSWORD $PGHOST $PGPORT $PGDATABASE" >> ${dir}/inside\necho dump\n`);
  for (const f of ['docker', 'pg_dump', 'psql']) chmodSync(join(dir, f), 0o755);
  writeFileSync(join(dir, 'env'), '');
  const env = { PATH: `${dir}:${process.env.PATH}`, MATLAO_ENV_FILE: join(dir, 'env'), MATLAO_REMOTE_IP: '192.0.2.12', MATLAO_REMOTE_IMAGE: 'postgres:17', URL: `postgresql://matlao_migrator:${pw('m')}@postgres:5432/matlao?sslmode=no-verify` };
  const r = spawnSync('bash', ['-ec', `. ops/split/database-address.sh; database_address "$URL"; bash scripts/backup.sh ${dir}; bash scripts/signal.sh backup ok '' 150`], { cwd: root, env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stderr.includes('was not recorded'), r.stderr);
  const lines = (name) => readFileSync(join(dir, name), 'utf8').trim().split('\n');
  const runs = lines('log').filter((l) => l.startsWith('run '));
  assert.equal(runs.length, 2, runs.join('\n'));
  for (const l of runs) {
    assert.match(l, /--add-host postgres:192\.0\.2\.12/);
    assert.match(l, /-e PGSSLMODE=require/);
    assert.ok(!l.includes(pw('m')), l);
  }
  const inside = lines('inside').map((l) => l.split(' | '));
  assert.equal(inside.length, 2);
  for (const [line, names] of inside) {
    assert.ok(!line.includes(pw('m')), line);
    assert.equal(names, `matlao_migrator ${pw('m')} postgres 5432 matlao`);
  }
  assert.match(inside[0][0], /^pg_dump -Fc$/);
  assert.match(inside[1][0], /^psql .*name=backup/);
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
