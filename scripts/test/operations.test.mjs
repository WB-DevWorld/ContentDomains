// Server jobs of M-172: the second copy of members' files, what a job reports, and what the
// recovery script refuses. No server, network or secrets: rclone and docker are small stand-ins
// here. recovery-rehearsal.sh runs the real thing (workflow "Recovery rehearsal").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { connect } from 'node:net';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, chmodSync, readdirSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const program = (path, text) => { writeFileSync(path, text); chmodSync(path, 0o755); return path; };

/** Two folders stand for the two buckets; the stand-in does what rclone does with them. */
function bench(env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-ops-'));
  for (const name of ['from/media', 'to/copy', 'state', 'bin']) mkdirSync(join(dir, name), { recursive: true });
  const rclone = program(join(dir, 'bin/rclone'), `#!/usr/bin/env bash
set -euo pipefail
at() { printf '%s/%s' '${dir}' "\${1/://}"; }
verb="$1"; shift
paths=(); backup=""; dirs=0
while [ $# -gt 0 ]; do case "$1" in --backup-dir) backup="$(at "$2")"; shift;; --dirs-only) dirs=1;; --transfers|--checkers|--retries) shift;; -*) ;; *) paths+=("$(at "$1")");; esac; shift; done
echo "$verb" >> '${dir}/calls'
case "$verb" in
  lsf) [ -d "\${paths[0]}" ] || { echo 'ERROR: directory not found' >&2; exit 3; }
    cd "\${paths[0]}"; if [ "$dirs" = 1 ]; then find . -mindepth 1 -maxdepth 1 -type d -printf '%f/\\n'; else find . -type f -printf '%P\\n'; fi;;
  sync) mkdir -p "\${paths[1]}"; cd "\${paths[1]}"
    find . -type f -printf '%P\\n' | while read -r f; do cmp -s "$f" "\${paths[0]}/$f" || { mkdir -p "$backup/$(dirname "$f")"; mv "$f" "$backup/$f"; }; done
    cp -R "\${paths[0]}/." .;;
  copy) cp -R "\${paths[0]}/." "\${paths[1]}";;
  purge) rm -r "\${paths[0]}";;
  check) cd "\${paths[0]}"; find . -type f | while read -r f; do cmp -s "$f" "\${paths[1]}/$f" || exit 1; done;;
esac
`);
  const settings = {
    B2_ENDPOINT: 'https://a.example.test', B2_REGION: 'r', B2_BUCKET: 'media', B2_ACCESS_KEY_ID: 'one', B2_SECRET_ACCESS_KEY: 'x',
    MATLAO_MEDIA_COPY_S3_ENDPOINT: 'https://b.example.test', MATLAO_MEDIA_COPY_S3_BUCKET: 'copy',
    MATLAO_MEDIA_COPY_S3_ACCESS_KEY_ID: 'two', MATLAO_MEDIA_COPY_S3_SECRET_ACCESS_KEY: 'y', ...env };
  writeFileSync(join(dir, 'env'), Object.entries(settings).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');
  writeFileSync(join(dir, 'conf'), `MATLAO_ENV_FILE=${dir}/env\nMATLAO_STATE_DIR=${dir}/state\n`);
  const run = (...args) => {
    const r = spawnSync('bash', [join(root, 'scripts/media-copy.sh'), ...args], { encoding: 'utf8',
      env: { PATH: process.env.PATH, MATLAO_DEPLOY_CONF: join(dir, 'conf'), MATLAO_RCLONE: rclone } });
    return { code: r.status, out: r.stdout + r.stderr };
  };
  return { dir, run, file: (name, text = name) => writeFileSync(join(dir, 'from/media', name), text), copy: (path) => join(dir, 'to/copy', path) };
}
const day = (ago) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);

test('files are copied, and a deleted file waits before it is gone for good', () => {
  const b = bench();
  b.file('a.jpg'); b.file('b c.jpg');
  assert.match(b.run('--check').out, /BEHIND originals=2 missing=2/);
  assert.equal(existsSync(b.copy('current')), false, '--check changes nothing');
  let r = b.run();
  assert.equal(r.code, 0, r.out);
  assert.equal(readFileSync(b.copy('current/b c.jpg'), 'utf8'), 'b c.jpg');
  rmSync(join(b.dir, 'from/media/a.jpg'));
  for (const ago of [5, 31]) { mkdirSync(b.copy('removed/' + day(ago)), { recursive: true }); writeFileSync(b.copy(`removed/${day(ago)}/old.jpg`), 'old'); }
  r = b.run();
  assert.equal(r.code, 0, r.out);
  assert.equal(existsSync(b.copy('current/a.jpg')), false);
  assert.deepEqual(readdirSync(b.copy('removed')).sort(), [day(5), day(0)].sort(), 'only the folder older than 30 days is gone');
  assert.equal(existsSync(b.copy(`removed/${day(0)}/a.jpg`)), true);
});

test('an empty original or many missing files stop the run before anything changes', () => {
  const b = bench();
  for (let i = 0; i < 120; i++) b.file(`f${i}.jpg`);
  assert.equal(b.run().code, 0);
  for (let i = 0; i < 20; i++) rmSync(join(b.dir, 'from/media', `f${i}.jpg`));
  let r = b.run();
  assert.equal(r.code, 1);
  assert.match(r.out, /20 files are missing/);
  assert.equal(existsSync(b.copy('current/f0.jpg')), true);
  for (let i = 20; i < 120; i++) rmSync(join(b.dir, 'from/media', `f${i}.jpg`));
  r = b.run();
  assert.equal(r.code, 1);
  assert.match(r.out, /looks empty/);
  assert.equal(readdirSync(b.copy('current')).length, 120);
});

test('the copy needs a bucket and a key of its own, and never the public bucket', () => {
  for (const [env, words] of [
    [{ MATLAO_MEDIA_COPY_S3_BUCKET: 'media' }, /another bucket/],
    [{ MATLAO_MEDIA_COPY_S3_ACCESS_KEY_ID: 'one' }, /key of its own/],
    [{ R2_BUCKET: 'copy' }, /public media bucket/],
    [{ MATLAO_MEDIA_COPY_S3_SECRET_ACCESS_KEY: '' }, /MATLAO_MEDIA_COPY_S3_SECRET_ACCESS_KEY is not set/]]) {
    const b = bench(env); b.file('a.jpg');
    const r = b.run();
    assert.equal(r.code, 1);
    assert.match(r.out, words);
    assert.equal(existsSync(join(b.dir, 'calls')), false, 'no bucket was opened');
  }
});

test('a report never breaks the job it belongs to, and never passes odd characters on', () => {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-signal-'));
  program(join(dir, 'docker'), `#!/usr/bin/env bash
if [ "$1" = ps ]; then echo abc123; exit 0; fi
printf '%s\\n' "$@" > '${dir}/args'; cat > '${dir}/sql'; exit \${FAKE_EXIT:-0}
`);
  const signal = (args, env = {}) => spawnSync('bash', [join(root, 'scripts/signal.sh'), ...args], { encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, ...env } });
  assert.equal(signal(['backup', 'failed', "exit 1; 'x' $(id) `y`\nhttps://u:p@host/", '480']).status, 0);
  const args = readFileSync(join(dir, 'args'), 'utf8');
  assert.match(args, /name=backup/);
  assert.match(args, /expect=480/);
  assert.doesNotMatch(args.match(/^detail=.*$/m)[0], /['"$`/@]/);
  assert.match(readFileSync(join(dir, 'sql'), 'utf8'), /INSERT INTO public\.ops_signals/);
  assert.equal(signal(['backup', 'ok'], { FAKE_EXIT: '1' }).status, 0, 'a database that refuses');
  assert.equal(signal(['Bad Name', 'ok']).status, 0, 'a wrong name');
});

test('recovery refuses a server that already has data, before it opens the backup', () => {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-recover-'));
  program(join(dir, 'docker'), `#!/usr/bin/env bash
echo "$*" >> '${dir}/calls'
case "$1 $2" in "ps -aq") echo "\${FAKE_CONTAINER:-}";; "volume inspect") exit \${FAKE_VOLUME:-1};; "network inspect") exit 0;; *) exit 9;; esac
`);
  writeFileSync(join(dir, 'env'), 'APP_REVISION=x\n'); writeFileSync(join(dir, 'b.dump'), 'data');
  const recover = (env, ...args) => { const r = spawnSync('bash', [join(root, 'scripts/recover.sh'), '--env-file', join(dir, 'env'), '--project', 'matlao-prod', '--override', 'ops/compose.production.yml', ...args, join(dir, 'b.dump')],
    { encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, ...env } }); return { code: r.status, out: r.stdout + r.stderr }; };
  let r = recover({ FAKE_CONTAINER: 'abc' });
  assert.equal(r.code, 1); assert.match(r.out, /already has containers/);
  r = recover({ FAKE_VOLUME: '0' });
  assert.equal(r.code, 1); assert.match(r.out, /matlao-prod-postgres-data already exists/);
  writeFileSync(join(dir, 'b.dump.sha256'), '0'.repeat(64) + '  b.dump\n');
  r = recover({});
  assert.equal(r.code, 1); assert.match(r.out, /does not match its checksum/);
  assert.doesNotMatch(readFileSync(join(dir, 'calls'), 'utf8'), /^compose /m, 'nothing was started');
});

/** media-copy-setup.sh on a bench: the answers go in as typed; systemctl is a stand-in. */
function setup(b, answers) {
  for (const name of ['sbin', 'units']) mkdirSync(join(b.dir, name), { recursive: true });
  program(join(b.dir, 'bin/systemctl'), `#!/usr/bin/env bash\necho "$*" >> '${b.dir}/systemctl'\n`);
  const r = spawnSync('bash', [join(root, 'scripts/media-copy-setup.sh')], { encoding: 'utf8', input: answers.join('\n') + '\n',
    env: { PATH: `${b.dir}/bin:${process.env.PATH}`, MATLAO_DEPLOY_CONF: join(b.dir, 'conf'), MATLAO_RCLONE: join(b.dir, 'bin/rclone'), MATLAO_SETUP_TEST: '1',
      MATLAO_SETUP_SBIN: join(b.dir, 'sbin'), MATLAO_SETUP_UNITS: join(b.dir, 'units') } });
  return { code: r.status, out: r.stdout + r.stderr };
}
const empty = { MATLAO_MEDIA_COPY_S3_ENDPOINT: '', MATLAO_MEDIA_COPY_S3_BUCKET: '', MATLAO_MEDIA_COPY_S3_ACCESS_KEY_ID: '', MATLAO_MEDIA_COPY_S3_SECRET_ACCESS_KEY: '' };
const answers = ['https://b.example.test', '', 'copy', 'two', 'top-secret'];

test('one command switches the second copy on, and shows no secret', () => {
  const b = bench(empty); b.file('a.jpg');
  const r = setup(b, answers);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /SECOND COPY ON for production/);
  assert.doesNotMatch(r.out, /top-secret/);
  assert.equal(existsSync(b.copy('current/a.jpg')), true);
  const settings = readFileSync(join(b.dir, 'env'), 'utf8');
  assert.match(settings, /^B2_BUCKET=media$/m, 'the other settings stay');
  assert.equal(settings.match(/^MATLAO_MEDIA_COPY_S3_/gm).length, 5);
  assert.match(settings, /^MATLAO_MEDIA_COPY_S3_REGION=auto$/m);
  assert.match(readFileSync(join(b.dir, 'systemctl'), 'utf8'), /enable --now matlao-prod-media-copy\.timer/);
  assert.deepEqual(readdirSync(join(b.dir, 'units')).sort(), ['matlao-prod-media-copy.service', 'matlao-prod-media-copy.timer']);
  assert.deepEqual(readdirSync(b.dir).filter((name) => name.startsWith('env')), ['env'], 'no copy of the settings stays behind');
  assert.match(setup(b, answers).out, /already set\. Nothing was changed/);
});

test('a wrong answer or a first copy that fails leaves the settings as they were', () => {
  for (const [change, words, files] of [
    [{ 0: 'http://b.example.test' }, /must begin with https/, true], [{ 2: 'media' }, /already used for something else/, true],
    [{ 3: 'one' }, /key is already used/, true], [{ 4: '' }, /empty or has a character/, true], [{ 4: 'a b' }, /does not belong/, true],
    [{}, /The second copy is NOT on/, false]]) {
    const b = bench(empty); if (files) b.file('a.jpg'); else rmSync(join(b.dir, 'from/media'), { recursive: true });
    const before = readFileSync(join(b.dir, 'env'), 'utf8');
    const r = setup(b, Object.assign([...answers], change));
    assert.notEqual(r.code, 0, r.out);
    assert.match(r.out, words);
    assert.equal(readFileSync(join(b.dir, 'env'), 'utf8'), before);
    assert.equal(existsSync(join(b.dir, 'systemctl')), false);
    assert.deepEqual(readdirSync(b.dir).filter((name) => name.startsWith('env')), ['env']);
  }
});

test('the second copy is not switched on while a release runs', () => {
  const b = bench(empty); b.file('a.jpg');
  const before = readFileSync(join(b.dir, 'env'), 'utf8');
  const lock = spawnSync('bash', ['-c', `exec 9>'${b.dir}/state/deploy.lock'; flock -n 9; printf '%s\\n' ${answers.map((a) => `'${a}'`).join(' ')} | bash '${join(root, 'scripts/media-copy-setup.sh')}' 9>&-`],
    { encoding: 'utf8', env: { PATH: process.env.PATH, MATLAO_DEPLOY_CONF: join(b.dir, 'conf'), MATLAO_SETUP_TEST: '1' } });
  assert.notEqual(lock.status, 0);
  assert.match(lock.stderr, /A release is running\. Nothing was changed/);
  assert.equal(readFileSync(join(b.dir, 'env'), 'utf8'), before);
});

test('the backup never puts its keys on a command line', () => {
  const script = readFileSync(join(root, 'scripts/backup-nightly.sh'), 'utf8');
  assert.doesNotMatch(script, /-e [A-Z_]*(KEY|SECRET)/);
  assert.match(script, /--env-file "\$store_env"/);
});

test('the backup downloads its upload tool again when a download fails, and gives up in words', () => {
  const script = readFileSync(join(root, 'scripts/backup-nightly.sh'), 'utf8');
  const part = script.slice(script.indexOf('  rclone_image='), script.indexOf('  rclone() {'));
  const run = (failures) => {
    const dir = mkdtempSync(join(tmpdir(), 'matlao-pull-'));
    program(join(dir, 'docker'), `#!/usr/bin/env bash\n[ "$1" = image ] && exit 1\necho x >> '${dir}/pulls'; [ "$(wc -l < '${dir}/pulls')" -gt ${failures} ]\n`);
    program(join(dir, 'sleep'), '#!/usr/bin/env bash\nexit 0\n');
    const r = spawnSync('bash', ['-c', `set -euo pipefail\nlog() { echo "$1"; }\n${part}\necho goes on`], { encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}` } });
    return [r.status, r.stdout.trim(), readFileSync(join(dir, 'pulls'), 'utf8').trim().split('\n').length];
  };
  assert.deepEqual(run(0), [0, 'goes on', 1]);
  assert.deepEqual(run(3), [0, 'goes on', 4]);
  assert.deepEqual(run(9), [1, 'The upload tool could not be downloaded in four tries.', 4]);
});

test('the recovery practice refuses a server that is in use, before it asks for any key', () => {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-practice-'));
  program(join(dir, 'docker'), `#!/usr/bin/env bash\n[ "$1 $2" = "ps -aq" ] && echo abc; exit 0\n`);
  const r = spawnSync('bash', [join(root, 'scripts/recovery-practice.sh')], { encoding: 'utf8', input: '', env: { PATH: `${dir}:${process.env.PATH}` } });
  program(join(dir, 'docker'), '#!/usr/bin/env bash\nexit 1\n');
  const silent = spawnSync('bash', [join(root, 'scripts/recovery-practice.sh')], { encoding: 'utf8', input: '', env: { PATH: `${dir}:${process.env.PATH}` } });
  assert.match(silent.stderr, /Docker is here but does not answer/);
  assert.match(silent.stdout, /REFUSED.*Do NOT delete this server/);
  assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /already has containers or data/);
  assert.doesNotMatch(r.stdout + r.stderr, /password manager/);
  assert.match(r.stdout, /REFUSED.*Nothing was changed\. Do NOT delete this server/);
  assert.doesNotMatch(r.stdout, /You can run it once more|Delete this server now/);
});

test('a failed restore names the table, never the row', () => {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-restore-'));
  // What PostgreSQL says when it refuses a row, with an invented person.
  writeFileSync(join(dir, 'said'), `pg_restore: error: COPY failed for table "accounts": ERROR:  invalid input syntax for type uuid: "Ama Invented"
CONTEXT:  COPY accounts, line 3, column id: "Ama Invented"
DETAIL:  Key (bio)=(ama.invented@example.test
pg_restore: error: could not ama invented lives at osu
pg_restore: error: COPY failed for table "ama_invented"
CONTEXT:  COPY ama_invented, line 244123456) already exists.
`);
  program(join(dir, 'docker'), `#!/usr/bin/env bash
echo "$*" >> '${dir}/calls'
case "$*" in
  *pg_restore*) cat > /dev/null; cat '${dir}/said' >&2; exit 1;;
  "ps -aq"*) ;; "volume inspect"*) exit 1;; *"psql -h 127.0.0.1"*) echo 2;; *) echo abc;;
esac
`);
  writeFileSync(join(dir, 'env'), 'APP_REVISION=x\n'); writeFileSync(join(dir, 'b.dump'), 'data');
  // A copy, because recover.sh changes the rights of a file in its release folder.
  for (const folder of ['scripts', 'ops']) cpSync(join(root, folder), join(dir, 'release', folder), { recursive: true });
  const run = (script, ...args) => { const r = spawnSync('bash', [join(dir, 'release/scripts', script), ...args, join(dir, 'b.dump')],
    { encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}` } }); return { code: r.status, out: r.stdout + r.stderr }; };
  for (const [r, end] of [[run('restore-check.sh'), /RESTORE DRILL FAIL .* pg_restore failed/],
    [run('recover.sh', '--env-file', join(dir, 'env'), '--project', 'matlao'), /RECOVERY STOPPED while restoring the data/]]) {
    assert.equal(r.code, 1, r.out); assert.match(r.out, end);
    assert.match(r.out, /table "accounts"/);
    assert.doesNotMatch(r.out, /invented|osu|244123456/i, 'no person in the output, also when a value imitates a message');
  }
  writeFileSync(join(dir, 'said'), 'pg_restore: error: something about Ama Invented\npg_restore: error: COPY failed for table "ama_invented"\n');
  assert.match(run('restore-check.sh').out, /kept back here/);
  assert.doesNotMatch(run('restore-check.sh').out, /invented/i);
  for (const call of readFileSync(join(dir, 'calls'), 'utf8').split('\n').filter((line) => line.includes('pg_restore')))
    assert.match(call, /PGOPTIONS=-c log_min_messages=fatal/, 'nor in the database\'s own log');
});

test('the web server keeps idle connections longer than the proxy in front (M-199)', () => {
  const file = readFileSync(join(root, 'ops/Dockerfile.web'), 'utf8');
  const runtime = file.slice(file.indexOf(' AS runtime'));
  const kept = Number(/^ENV KEEP_ALIVE_TIMEOUT=(\d+)$/m.exec(runtime)?.[1]);
  assert.ok(kept > 90_000, 'Traefik keeps them for 90 seconds');
  assert.match(runtime, /COPY [^\n]*ops\/web-connections\.mjs/);
  assert.match(runtime, /"--import","\.\/ops\/web-connections\.mjs","apps\/web\/server\.js"/);
});

test('a stop waits for the answer that is under way, not for its connection (M-199)', async () => {
  // A server that stops the way Next.js does: close, let requests finish, then end.
  const program = `
    const http = require('node:http');
    const server = http.createServer((q, r) => { process.stdout.write('asked '); setTimeout(() => r.end('done'), 700); });
    server.keepAliveTimeout = 95000;
    process.on('SIGTERM', () => server.close(() => process.exit(0)));
    server.listen(0, '127.0.0.1', () => process.stdout.write('port ' + server.address().port + ' '));`;
  const child = spawn(process.execPath, ['--import', pathToFileURL(join(root, 'ops/web-connections.mjs')).href, '-e', program]);
  const ended = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
  let out = ''; let answer = '';
  const until = async (ready) => { while (!ready()) await new Promise((r) => setTimeout(r, 20)); };
  child.stdout.on('data', (d) => { out += d; });
  const guard = setTimeout(() => child.kill('SIGKILL'), 10_000);
  try {
    await until(() => /port \d+ /.test(out) || child.exitCode !== null);
    const socket = connect(Number(/port (\d+)/.exec(out)[1]), '127.0.0.1');
    socket.on('data', (d) => { answer += d; }); socket.on('error', () => {});
    socket.write('GET / HTTP/1.1\r\nHost: x\r\n\r\n');
    await until(() => out.includes('asked') || child.exitCode !== null);
    child.kill('SIGTERM');
    assert.equal(await ended, 0, 'it ended by itself, long before the 95 seconds');
    assert.match(answer, /done/);
  } finally { clearTimeout(guard); child.kill('SIGKILL'); }
});

test('a page that is under way can still ask its own server after the stop signal (M-229)', async () => {
  const program = `
    const http = require('node:http');
    const server = http.createServer((q, r) => {
      if (q.url === '/inner') return r.end('inner');
      process.stdout.write('asked ');
      setTimeout(() => http.get({ host: '127.0.0.1', port: globalThis.matlaoInnerPort, path: '/inner', agent: false }, (a) => a.on('data', (d) => r.end('made of ' + d))).on('error', (e) => r.end(e.code)), 400);
    });
    process.on('SIGTERM', () => server.close(() => process.exit(0)));
    server.listen(0, '127.0.0.1', () => process.stdout.write('port ' + server.address().port + ' '));`;
  const child = spawn(process.execPath, ['--import', pathToFileURL(join(root, 'ops/web-connections.mjs')).href, '-e', program]);
  const ended = new Promise((resolve) => child.on('exit', (code) => resolve(code)));
  let out = ''; let answer = '';
  const until = async (ready) => { while (!ready()) await new Promise((r) => setTimeout(r, 20)); };
  child.stdout.on('data', (d) => { out += d; });
  const guard = setTimeout(() => child.kill('SIGKILL'), 10_000);
  try {
    await until(() => /port \d+ /.test(out) || child.exitCode !== null);
    const socket = connect(Number(/port (\d+)/.exec(out)[1]), '127.0.0.1');
    socket.on('data', (d) => { answer += d; }); socket.on('error', () => {});
    socket.write('GET / HTTP/1.1\r\nHost: x\r\n\r\n');
    await until(() => out.includes('asked') || child.exitCode !== null);
    child.kill('SIGTERM');
    assert.equal(await ended, 0, 'the inner door does not keep the program running');
    assert.match(answer, /made of inner/);
  } finally { clearTimeout(guard); child.kill('SIGKILL'); }
});
