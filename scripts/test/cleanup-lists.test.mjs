// The clean-ups of M-242 that only list, and staging's images from GitHub. `docker` is a small stand-in
// here, and every call to it is written down: a list may never call anything that changes a server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const api = 'ghcr.io/wb-devworld/matlao-api', web = 'ghcr.io/wb-devworld/matlao-web';
const id = (n) => `sha256:${String(n).repeat(64)}`;
const digest = (n) => `sha256:${String(n).repeat(63)}d`;

/** images: {n, repo?, day, also?}; containers: {n, runs, by?}. `by` is how it was started. */
function server({ images = [], containers = [], part = 'app' }) {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-images-'));
  mkdirSync(join(dir, 'ops/split'), { recursive: true }); mkdirSync(join(dir, 'bin'));
  copyFileSync(join(root, 'ops/split/old-images.sh'), join(dir, 'ops/split/old-images.sh'));
  if (part) writeFileSync(join(dir, 'ops/.env'), `COMPOSE_PROFILES=${part}\n`);
  writeFileSync(join(dir, 'images'), images.flatMap((i) => [`${id(i.n)} ${i.repo ?? api} ${digest(i.n)}`, ...(i.also ? [`${id(i.n)} ${i.also} <none>`] : [])]).join('\n') + '\n');
  writeFileSync(join(dir, 'uses'), containers.map((c) => `${c.runs} ${c.by ? 'sha256:another-name-for-it' : id(c.n)} ${c.by ?? 'x'}`).join('\n') + (containers.length ? '\n' : ''));
  for (const i of images) writeFileSync(join(dir, `about-${id(i.n)}`), `2027-01-${String(i.day ?? i.n).padStart(2, '0')}T10:00:00.5Z 400000000\n`);
  writeFileSync(join(dir, 'bin/docker'), `#!/usr/bin/env bash
echo "$*" >> '${dir}/calls'
case "$1 $2" in
  'ps -aq') sed 's/.*/c/' '${dir}/uses';;
  'inspect --format') cat '${dir}/uses';;
  'image ls') cat '${dir}/images';;
  'image inspect') cat '${dir}/about-'"$5";;
  *) exit 9;;
esac
`);
  chmodSync(join(dir, 'bin/docker'), 0o755);
  const r = spawnSync('bash', [join(dir, 'ops/split/old-images.sh')], { env: { PATH: `${dir}/bin:${process.env.PATH}` }, encoding: 'utf8' });
  const calls = existsSync(join(dir, 'calls')) ? readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n') : [];
  for (const call of calls) assert.match(call, /^(ps -aq|inspect --format|image ls|image inspect) ?/, 'only reading');
  return { code: r.status, out: r.stdout, err: r.stderr, calls, listed: [...r.stdout.matchAll(/^ {2}built .*(sha256:\S+)$/gm)].map((m) => Number(m[1][7])) };
}
const six = [1, 2, 3, 4, 5, 6].map((n) => ({ n }));

test('only versions older than the running one and the two before it are listed', () => {
  const r = server({ images: six, containers: [{ n: 5, runs: true }] });
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.listed, [2, 1]);
  assert.match(r.out, /only. nothing was removed/);
});
test('after going back, the count starts at the version that runs, not at the newest', () => {
  assert.deepEqual(server({ images: six, containers: [{ n: 4, runs: true }] }).listed, [1]);
});
test('a version in use stays, also by a stopped container or under its published name', () => {
  assert.deepEqual(server({ images: six, containers: [{ n: 5, runs: true }, { n: 1, runs: false }] }).listed, [2]);
  assert.deepEqual(server({ images: six, containers: [{ n: 5, runs: true, by: `${api}@${digest(5)}` }, { n: 2, runs: false, by: `${api}@${digest(2)}` }] }).listed, [1]);
});
test('in the middle of a release the older running version counts', () => {
  assert.deepEqual(server({ images: six, containers: [{ n: 6, runs: true }, { n: 4, runs: true }] }).listed, [1]);
});
test('when nothing runs, nothing is listed', () => {
  const r = server({ images: six, containers: [{ n: 5, runs: false }] });
  assert.deepEqual(r.listed, []);
  assert.match(r.out, /none runs/);
  assert.deepEqual(server({ images: six }).listed, []);
});
test('images of others, and images with a second name, are never listed', () => {
  const r = server({ images: [{ n: 1, repo: 'postgres' }, { n: 2, also: 'other/thing' }, { n: 3 }, { n: 4 }, { n: 5 }, { n: 6 }, { n: 7, repo: web, day: 1 }], containers: [{ n: 6, runs: true }] });
  assert.deepEqual(r.listed, [3]);
});
test('the same build published twice counts as one of the two kept', () => {
  const images = [{ n: 1, day: 1 }, { n: 2, day: 2 }, { n: 3, day: 3 }, { n: 4, day: 3 }, { n: 5, day: 5 }];
  assert.deepEqual(server({ images, containers: [{ n: 5, runs: true }] }).listed, [1]);
});
test('it refuses every other server, before it asks Docker anything', () => {
  for (const part of ['database', '', null]) {
    const r = server({ images: six, containers: [{ n: 5, runs: true }], part });
    assert.equal(r.code, 2); assert.equal(r.out, ''); assert.deepEqual(r.calls, []);
  }
});

/** The function of the release script alone, with a stand-in for docker. */
function download({ indexing = 'false', missing = '', refs = 'right' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-pull-'));
  writeFileSync(join(dir, 'docker'), `#!/usr/bin/env bash
echo "$*" >> '${dir}/calls'
last="\${!#}"
case "$1 $2" in
  'pull -q') [ -z '${missing}' ] || [[ "$last" != *'${missing}'* ]];;
  'image inspect') case "$4" in *Env*) printf 'PATH=/bin\\n${indexing === null ? '' : `MATLAO_INDEXING_ENABLED=${indexing}\\n`}';;
    *) [ '${refs}' = none ] || printf 'localhost:1/x@${digest(1)}\\n%s@${digest(7)}\\n' "\${last%:*}";; esac;;
  'manifest inspect') [ -z '${missing}' ] || [[ "$last" != *'${missing}'* ]];;
  *) exit 9;;
esac
`);
  chmodSync(join(dir, 'docker'), 0o755);
  const run = (call) => spawnSync('bash', ['-c', `set -euo pipefail; log() { echo "$*"; }; api_ref=""; web_ref=""
source <(sed -n '/^github_images=/,/^git -C/p' scripts/deploy-staging.sh | sed '$d'); ${call}`], { cwd: root, env: { PATH: `${dir}:${process.env.PATH}` }, encoding: 'utf8' });
  return { run, calls: () => readFileSync(join(dir, 'calls'), 'utf8') };
}
const sha = 'a'.repeat(40);

test('staging takes the images of the exact commit by their fixed identity', () => {
  // A digest here must be 64 hexadecimal characters, as GitHub's are.
  const d = download(), r = d.run(`from_github ${sha}; echo "$api_ref $web_ref"`);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), `${api}@${digest(7)} ${web}@${digest(7)}`);
  assert.match(d.calls(), new RegExp(`pull -q ${api}:${sha}`));
});
test('an image open to search engines, a missing one or one without identity is refused', () => {
  for (const wrong of [{ indexing: 'true' }, { indexing: null }, { missing: 'matlao-api' }, { missing: 'matlao-web' }, { refs: 'none' }]) {
    const r = download(wrong).run(`if from_github ${sha}; then echo taken; else echo refused; fi`);
    assert.match(r.stdout, /refused\s*$/, JSON.stringify(wrong));
  }
});
test('the dry run asks GitHub and downloads nothing', () => {
  const d = download({ missing: 'matlao-api' }), r = d.run(`say_image_source ${sha}`);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /would be built here\. MATLAO_IMAGE_SOURCE=github/);
  assert.match(r.stdout, /GitHub has matlao-web/); assert.match(r.stdout, /no answer with matlao-api/);
  assert.doesNotMatch(d.calls(), /pull/);
});
test('building on the server stays the rule until the setting says otherwise', () => {
  const script = readFileSync(join(root, 'scripts/deploy-staging.sh'), 'utf8');
  assert.match(script, /if \[ "\$\{MATLAO_IMAGE_SOURCE:-build\}" = github \] && from_github "\$sha"; then/);
  // Said before the script stops because nothing is new.
  assert.ok(script.indexOf('|| say_image_source') > 0 && script.indexOf('|| say_image_source') < script.indexOf('Already running'));
  assert.match(script, /\[ "\$dry_run" = 1 \] && \{ log "Dry run: stopping before any change\."; exit 0; \}/);
});
