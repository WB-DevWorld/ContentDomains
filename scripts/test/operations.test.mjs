// Server jobs of M-172: the second copy of members' files, what a job reports, and what the
// recovery script refuses. No server, network or secrets: rclone and docker are small stand-ins
// here. recovery-rehearsal.sh runs the real thing (workflow "Recovery rehearsal").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, chmodSync, readdirSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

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
