// Storage lifecycle, stage 1 (M-160), against a real Docker: a running app, its data and a build
// in progress stay exactly as they were while the report runs again and again.
// Needs Docker and the node:24-bookworm-slim image, so it runs only when asked:
//   MATLAO_TEST_DOCKER=1 node --test scripts/test/storage-docker.test.mjs
// It creates and removes only things whose names start with matlao-storage-test-.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const base = 'node:24-bookworm-slim';
const tag = `matlao-storage-test-${process.pid}`;
const docker = (...args) => {
  const r = spawnSync('docker', args, { encoding: 'utf8' });
  assert.equal(r.status, 0, `docker ${args.join(' ')}: ${r.stderr}`); return r.stdout.trim();
};
const wait = (p) => new Promise((done) => p.on('close', done));

test('a real app, its data, the caches and a running build are unaffected', { skip: process.env.MATLAO_TEST_DOCKER !== '1', timeout: 180000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-storage-docker-'));
  const at = (...p) => join(dir, ...p);
  for (const d of ['build', 'backups', 'state', 'etc', 'ctx']) mkdirSync(at(d));
  const rev = (n) => String(n).repeat(40), images = [], repo = `${tag}.example`;
  const app = "const fs=require('fs');let n=0;setInterval(()=>fs.writeFileSync('/data/n',String(++n)),50);require('http').createServer((q,s)=>s.end('ok')).listen(8080)";
  try {
    for (const n of [1, 2, 3, 4, 5]) for (const part of ['api', 'web']) {
      writeFileSync(at('ctx/Dockerfile'), `FROM ${base}\nRUN echo ${tag}${n}${part} > /release\nCMD ["node","-e",${JSON.stringify(app)}]\n`);
      images.push(`${repo}/matlao-${part}:${rev(n)}`);
      docker('build', '-q', '-t', images.at(-1), at('ctx'));
    }
    docker('volume', 'create', `${tag}-data`);
    docker('run', '-d', '--name', `${tag}-app`, '-v', `${tag}-data:/data`, `${repo}/matlao-api:${rev(5)}`);
    docker('create', '--name', `${tag}-stopped`, `${repo}/matlao-web:${rev(1)}`);
    writeFileSync(at('etc/app.env'), `APP_REVISION=${rev(5)}\nMATLAO_API_IMAGE=${repo}/matlao-api:${rev(5)}\nMATLAO_WEB_IMAGE=${repo}/matlao-web:${rev(5)}\n`);
    writeFileSync(at('state/deploy.lock'), '');
    writeFileSync(at('etc/app.env.pre'), `APP_REVISION=${rev(4)}\nMATLAO_API_IMAGE=${repo}/matlao-api:${rev(4)}\nMATLAO_WEB_IMAGE=${repo}/matlao-web:${rev(4)}\n`);
    writeFileSync(at('state/rollback-pre-5.txt'), `previous_revision=${rev(4)}\nprevious_env=${at('etc/app.env.pre')}\nrecovery_point=\n`);
    writeFileSync(at('policy.json'), readFileSync(join(root, 'ops/storage/policy.json'), 'utf8').replaceAll(/"minAgeHours": \d+/g, '"minAgeHours": 0'));
    writeFileSync(at('etc/deploy.conf'), `MATLAO_ENVIRONMENT=staging\nMATLAO_ENV_FILE=${at('etc/app.env')}\nMATLAO_BUILD_ROOT=${at('build')}\nMATLAO_BACKUP_DIR=${at('backups')}\nMATLAO_STATE_DIR=${at('state')}\nMATLAO_IMAGE_REPO=${repo}\n`);
    writeFileSync(at('ctx/Dockerfile'), 'FROM scratch\nLABEL a=b\n'); docker('build', '-q', '-t', `${tag}-undated`, at('ctx'));
    const facts = () => ({
      app: docker('inspect', '--format', '{{.Id}} {{.State.StartedAt}} {{.State.Status}} {{.RestartCount}}', `${tag}-app`, `${tag}-stopped`),
      images: docker('image', 'ls', '-aq', '--no-trunc').split('\n').sort().join(), volumes: docker('volume', 'ls', '-q').split('\n').sort().join(),
      networks: docker('network', 'ls', '-q').split('\n').sort().join(),
    });
    for (let n = 0; n < 50 && spawnSync('docker', ['exec', `${tag}-app`, 'test', '-s', '/data/n']).status; n++) await new Promise((r) => setTimeout(r, 100));
    const counter = () => Number(docker('exec', `${tag}-app`, 'cat', '/data/n'));
    const report = (command = 'report') => spawnSync('python3', [join(root, 'ops/storage/matlao-storage.py'), command, '--conf', at('etc/deploy.conf'), '--policy', at('policy.json')], { encoding: 'utf8' });
    const before = facts(), first = counter(), t0 = Date.now();
    let r = report(); const seconds = (Date.now() - t0) / 1000;
    assert.equal(r.status, 0, r.stderr); assert.deepEqual(facts(), before);
    const plan = JSON.parse(readFileSync(at('state/storage/plan.json'), 'utf8'));
    const chosen = plan.items.filter((i) => i.decision === 'candidate').map((i) => i.name);
    assert.deepEqual(chosen.sort(), [`${repo}/matlao-api:${rev(1)}`, `${repo}/matlao-api:${rev(2)}`, `${repo}/matlao-web:${rev(2)}`]);
    assert.ok(plan.items.filter((i) => i.kind === 'volume').every((i) => i.decision === 'keep'));

    // A build that takes a few seconds, with the report running five times meanwhile.
    writeFileSync(at('ctx/Dockerfile'), `FROM ${base}\nRUN node -e "setTimeout(()=>{},6000)" && echo ${tag} > /built\n`);
    const build = spawn('docker', ['build', '-q', '-t', `${tag}-build`, at('ctx')]); const finished = wait(build);
    for (let n = 0; n < 5; n++) { r = report(); assert.equal(r.status, 0, r.stderr); }
    assert.equal(build.exitCode, null, 'the build should still be running'); assert.equal(await finished, 0);
    // The build cache is still warm: the same build does not repeat the slow step.
    const t1 = Date.now(); docker('build', '-q', '-t', `${tag}-build`, at('ctx')); assert.ok(Date.now() - t1 < 5000);

    // Something starts using a candidate after the plan was made.
    docker('create', '--name', `${tag}-late`, `${repo}/matlao-web:${rev(2)}`);
    r = report('verify'); assert.match(r.stdout, new RegExp(`matlao-web:${rev(2)}: skip: a stopped container uses it`));
    const app2 = docker('inspect', '--format', '{{.Id}} {{.State.StartedAt}} {{.State.Status}} {{.RestartCount}}', `${tag}-app`, `${tag}-stopped`);
    assert.equal(app2, before.app); assert.ok(counter() > first, 'the app kept writing its data');
    process.stdout.write(`# one report took ${seconds.toFixed(2)} s\n`);
  } finally {
    for (const name of ['app', 'stopped', 'late']) spawnSync('docker', ['rm', '-f', `${tag}-${name}`]);
    spawnSync('docker', ['volume', 'rm', `${tag}-data`]);
    spawnSync('docker', ['image', 'rm', '-f', ...images, `${tag}-build`, `${tag}-undated`]);
  }
});
