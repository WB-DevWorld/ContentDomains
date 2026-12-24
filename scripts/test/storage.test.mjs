// Storage lifecycle, stage 1 (M-160): the owner's eight safety points, shown on a made-up
// server before any program may remove anything. Docker is a stand-in that records every call.
// scripts/test/storage-docker.test.mjs repeats the first points against a real Docker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, renameSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const tool = join(root, 'ops/storage/matlao-storage.py');
const DAY = 86400e3;
const rev = (n) => String(n).padStart(7, '0') + 'a'.repeat(33);
const sha = (text) => createHash('sha256').update(text).digest('hex');
const id = (text) => 'sha256:' + sha(text);
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const SECRET = 'do-not-print-this-secret-value';

const fakeDocker = `#!/usr/bin/env python3
import json, os, sys, time
here = os.path.dirname(os.path.abspath(__file__))
state = json.load(open(os.path.join(here, 'state.json')))
args = sys.argv[1:]
open(os.path.join(here, 'calls.txt'), 'a').write(' '.join(args[:2]) + '\\n')
if state.get('hang'): time.sleep(60)
if state.get('fail') == ' '.join(args[:2]): sys.exit(1)
kind = args[0]
if args[:2] == ['container', 'ls']: print('\\n'.join(c['id'] for c in state['containers']))
elif args[:2] == ['image', 'ls']: print('\\n'.join(i['id'] for i in state['images']))
elif args[1] == 'inspect':
    rows = {r['id']: r for r in state[kind + 's']}
    for one in args[4:]: print(json.dumps(rows[one]))
elif args[:2] == ['volume', 'ls']: print('\\n'.join(json.dumps({'Name': v}) for v in state['volumes']))
elif args[:2] == ['system', 'df']: print(json.dumps({'Type': 'Build Cache', 'Size': '3GB'}))
else: sys.exit(97)
`;

const image = (repo, n, days) => ({ id: id(`${repo}${n}`), tags: [`${repo}:${rev(n)}`], digests: [`${repo}@${id(`digest ${repo}${n}`)}`], created: ago(days), size: 500e6 });
const box = (name, img, more = {}) => ({ id: id(name), image: img.id, ref: img.digests[0], state: 'running', mounts: [], log: { Type: 'json-file', Config: {} }, project: 'other', ...more });

/** Releases 1 (oldest) to 8 (newest). 7 runs, 6 is the way back, 8 waits to be released. */
function server({ environment = 'staging', registry } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'matlao-storage-'));
  const at = (...p) => join(dir, ...p);
  for (const d of ['bin', 'build', 'backups', 'state', 'etc', 'outside']) mkdirSync(at(d));
  const repo = registry ?? 'ghcr.io/wb-devworld';
  const days = (n) => 40 - n * 4;
  const images = [];
  for (let n = 1; n <= 8; n++) for (const part of ['api', 'web']) images.push(image(`${repo}/matlao-${part}`, n, days(n)));
  const mine = (part, n) => images.find((i) => i.tags[0] === `${repo}/matlao-${part}:${rev(n)}`);
  const other = image('registry.example/accesslobby-web', 1, 300);
  const nameless = { id: id('nameless'), tags: [], digests: [], created: ago(300), size: 1e9 };
  images.push(other, nameless);
  const env = (n) => `DATABASE_URL=postgresql://u:${SECRET}@db/x\nAPP_REVISION=${rev(n)}\nMATLAO_API_IMAGE=${mine('api', n).digests[0]}\nMATLAO_WEB_IMAGE=${mine('web', n).digests[0]}\nPAYSTACK_SECRET_KEY=${SECRET}\n`;
  writeFileSync(at('etc/app.env'), env(7));
  writeFileSync(at('etc/app.env.pre-7'), env(6));
  writeFileSync(at('state/rollback-pre-0000007-x.txt'), `previous_revision=${rev(6)}\nprevious_env=${at('etc/app.env.pre-7')}\nrecovery_point=${at('backups/matlao-20260101T000000Z.dump')}\n`);
  for (let n = 1; n <= 8; n++) {
    const d = at('build', `src-${rev(n).slice(0, 7)}`);
    mkdirSync(join(d, 'ops'), { recursive: true });
    writeFileSync(join(d, '.git'), 'gitdir: x\n');
    writeFileSync(join(d, 'ops/init-database.sh'), 'x'.repeat(5000));
    utimesSync(d, new Date(ago(days(n))), new Date(ago(days(n))));
  }
  writeFileSync(at('backups/matlao-20260101T000000Z.dump'), 'recovery');
  for (let n = 0; n < 60; n++) {
    const stamp = new Date(Date.now() - n * DAY / 2).toISOString().replace(/[-:]|\.\d+/g, '');
    writeFileSync(at('backups', `matlao-${stamp}.dump`), 'dump');
  }
  const state = {
    images, volumes: ['matlao_postgres_data', 'shop_uploads', 'left_behind'],
    containers: [
      box('api', mine('api', 7)), box('web', mine('web', 7)),
      box('stopped', mine('api', 2), { state: 'exited' }),
      box('postgres', other, { mounts: [{ Type: 'volume', Name: 'matlao_postgres_data', Source: '/v' }, { Type: 'bind', Source: at('build/src-0000001/ops/init-database.sh') }] }),
    ],
  };
  const fx = { dir, at, repo, mine, state, other, nameless, conf: at('etc/deploy.conf'), out: at('state/storage') };
  writeFileSync(at('bin/docker'), fakeDocker); chmodSync(at('bin/docker'), 0o755);
  fx.save = () => writeFileSync(at('bin/state.json'), JSON.stringify(state));
  writeFileSync(fx.conf, [`MATLAO_ENVIRONMENT=${environment}`, `MATLAO_ENV_FILE=${at('etc/app.env')}`, `MATLAO_BUILD_ROOT=${at('build')}`,
    `MATLAO_BACKUP_DIR=${at('backups')}`, `MATLAO_STATE_DIR=${at('state')}`, ...(registry ? [`MATLAO_REGISTRY=${registry}`] : [])].join('\n') + '\n');
  fx.save();
  fx.env = { PATH: `${at('bin')}:${process.env.PATH}` };
  return fx;
}
function run(fx, command = 'report', ...args) {
  const r = spawnSync('python3', [tool, command, '--conf', fx.conf, ...args], { env: fx.env, encoding: 'utf8', timeout: 60000 });
  return { code: r.status, out: r.stdout + r.stderr };
}
function runAsync(fx, command = 'report') {
  return new Promise((done) => {
    const p = spawn('python3', [tool, command, '--conf', fx.conf], { env: fx.env });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('close', (code) => done({ code, out }));
  });
}
const plan = (fx) => JSON.parse(readFileSync(join(fx.out, 'plan.json'), 'utf8'));
const find = (p, kind, name) => p.items.find((i) => i.kind === kind && i.name.endsWith(name));
const chosen = (p, kind) => p.items.filter((i) => i.decision === 'candidate' && i.kind === kind);
/** Everything under dir except the report's own folder and the stand-in's call list. */
function picture(dir) {
  const rows = [];
  (function walk(path) {
    for (const name of readdirSync(path).sort()) {
      const p = join(path, name), s = lstatSync(p);
      if (p.endsWith('/state/storage') || p.endsWith('/calls.txt')) continue;
      const body = s.isSymbolicLink() ? readlinkSync(p) : s.isFile() ? sha(readFileSync(p)) : '';
      rows.push([p, s.mode, s.isDirectory() ? 0 : s.mtimeMs, body].join('|'));
      if (s.isDirectory()) walk(p);
    }
  })(dir);
  return rows.join('\n');
}
function holdLock(path) {
  const p = spawn('python3', ['-c', `import fcntl,sys\nf=open(sys.argv[1],'w')\nfcntl.flock(f,fcntl.LOCK_EX)\nprint('held',flush=True)\nsys.stdin.read()`, path]);
  return new Promise((done) => p.stdout.once('data', () => done(() => new Promise((end) => { p.on('close', end); p.stdin.end(); }))));
}

test('the expected old releases are found, so the safety tests below are not empty', () => {
  const fx = server();
  const r = run(fx); assert.equal(r.code, 0, r.out);
  const p = plan(fx);
  assert.deepEqual(chosen(p, 'image').map((i) => i.name).sort(), [1, 2, 3, 4, 5].flatMap((n) => ['api', 'web'].map((c) => `${fx.repo}/matlao-${c}:${rev(n)}`)).filter((n) => n !== `${fx.repo}/matlao-api:${rev(2)}`).sort());
  assert.deepEqual(chosen(p, 'build-folder').map((i) => i.name.slice(-7)).sort(), ['0000002', '0000003', '0000004', '0000005']);
  assert.match(r.out, /DRY RUN: nothing was removed/);
});

test('1. running applications are not touched: only read-only Docker commands, and nothing on disk changes', () => {
  const fx = server(); const before = picture(fx.dir);
  assert.equal(run(fx).code, 0); assert.equal(run(fx, 'verify').code, 0);
  assert.equal(picture(fx.dir), before);
  const calls = new Set(readFileSync(fx.at('bin/calls.txt'), 'utf8').trim().split('\n'));
  assert.deepEqual([...calls].sort(), ['container inspect', 'container ls', 'image inspect', 'image ls', 'system df', 'volume ls']);
  const p = plan(fx);
  for (const c of fx.state.containers) assert.equal(p.items.find((i) => i.id === c.image).decision, 'keep');
});

test('1. the program has no way to remove, stop or change anything', () => {
  const source = readFileSync(tool, 'utf8');
  for (const word of ['rmtree', 'os.remove', 'os.rmdir', '.unlink(missing', 'prune', "'rm'", 'shell=True', 'os.system', "method='DELETE'", "'stop'", "'kill'"]) assert.ok(!source.includes(word), word);
  // The one unlink is its own unfinished temporary file.
  assert.equal(source.match(/os\.unlink/g).length, 1);
  const r = spawnSync('python3', ['-c', `import importlib.util,sys\ns=importlib.util.spec_from_file_location('t',sys.argv[1])\nm=importlib.util.module_from_spec(s)\ns.loader.exec_module(m)\nfor a in (['image','rm','x'],['system','prune'],['volume','rm','x'],['container','stop','x'],['builder','prune']):\n  try: m.docker(*a)\n  except m.Refused: continue\n  sys.exit('allowed: '+' '.join(a))`, tool], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
  assert.equal(r.status, 0, r.stderr);
});

test('2. active data is protected: volumes, dumps, settings and the folder the database uses', () => {
  const fx = server(); run(fx); const p = plan(fx);
  const volumes = p.items.filter((i) => i.kind === 'volume');
  assert.equal(volumes.length, 3);
  assert.ok(volumes.every((i) => i.decision === 'keep'), 'a volume without a container is still data');
  assert.equal(find(p, 'build-folder', 'src-0000001').reason, 'a container uses a file in it');
  assert.equal(chosen(p, 'dump').length, 0, 'no dump may go while no copy off the server is proven');
  assert.ok(p.items.some((i) => i.kind === 'dump' && i.decision === 'blocked'));
  assert.equal(find(p, 'dump', 'matlao-20260101T000000Z.dump').decision, 'keep');
  assert.equal(find(p, 'settings-copy', 'app.env.pre-7').decision, 'keep');
});

test('3. active builds and releases are protected: running, way back, waiting, recent and pinned', () => {
  const fx = server(); writeFileSync(fx.at('state/storage-pins.txt'), `${rev(3)} # shown to a customer\n`);
  run(fx); const p = plan(fx);
  const why = (n) => find(p, 'image', `matlao-web:${rev(n)}`).reason;
  assert.equal(why(7), 'a container uses it');
  assert.equal(why(6), 'way back');
  assert.equal(why(8), 'newer than the running release');
  assert.equal(why(3), 'pinned by a person');
  assert.equal(find(p, 'image', `matlao-api:${rev(2)}`).reason, 'a stopped container uses it');
  // A build from an hour ago is safe even when three newer ones exist.
  const fresh = server(); for (const i of fresh.state.images) if (i.tags[0]?.includes('matlao-')) i.created = new Date(Date.now() - 3600e3 + Number(i.tags[0].slice(-40, -33)) * 1000).toISOString();
  fresh.save(); run(fresh); assert.equal(chosen(plan(fresh), 'image').length, 0);
});

test('3. the newest release is found even when Docker drops zeros from a date', () => {
  const fx = server(); const day = ago(30).slice(0, 19);
  for (let n = 1; n <= 6; n++) for (const part of ['api', 'web']) fx.mine(part, n).created = `${day}.${['', '1', '12', '123', '1234', '12345', '123456'][n]}Z`;
  fx.save(); run(fx);
  assert.equal(find(plan(fx), 'image', `matlao-web:${rev(6)}`).decision, 'keep');
  const kept = server(); writeFileSync(kept.at('etc/app.env.pre-7'), readFileSync(kept.at('etc/app.env'))); // no way back: rank alone decides
  for (let n = 1; n <= 6; n++) for (const part of ['api', 'web']) kept.mine(part, n).created = `${day}.${['', '1', '12', '123', '1234', '12345', '123456'][n]}Z`;
  kept.save(); run(kept);
  assert.equal(find(plan(kept), 'image', `matlao-web:${rev(6)}`).reason, 'one of the newest releases');
  assert.equal(find(plan(kept), 'image', `matlao-web:${rev(1)}`).decision, 'candidate');
});

test('3. images with the same date share a place, so none of them is called old', () => {
  const fx = server(); const same = ago(30);
  for (let n = 1; n <= 8; n++) for (const part of ['api', 'web']) fx.mine(part, n).created = same;
  fx.save(); run(fx); assert.equal(chosen(plan(fx), 'image').length, 0);
});

test('3. a release or backup in progress stops the report before it reads anything', async () => {
  for (const lock of ['deploy.lock', 'backup.lock']) {
    const fx = server(); const release = await holdLock(fx.at('state', lock));
    const r = run(fx); await release();
    assert.equal(r.code, 0); assert.match(r.out, /A release or backup is running/);
    assert.ok(!existsSync(join(fx.out, 'plan.json'))); assert.ok(!existsSync(fx.at('bin/calls.txt')));
    assert.match(readFileSync(join(fx.out, 'last-status.txt'), 'utf8'), /^waited/);
  }
});

test('3. the report never holds the release lock itself', () => {
  assert.ok(!/flock|lockf|fcntl/.test(readFileSync(tool, 'utf8')));
});

test('4. shared caches are preserved: the build cache is measured and never a candidate', () => {
  const fx = server(); run(fx); const p = plan(fx);
  assert.deepEqual([...new Set(p.items.map((i) => i.kind))].sort(), ['build-folder', 'dump', 'image', 'settings-copy', 'volume']);
  assert.equal(p.docker[0].Type, 'Build Cache');
});

test('5. people\'s own data cannot be reached: links and unknown files are left out', () => {
  const fx = server();
  writeFileSync(fx.at('outside/member-photo.jpg'), 'a member photo');
  symlinkSync(fx.at('outside'), fx.at('build/src-9999999'));
  symlinkSync(fx.at('outside/member-photo.jpg'), fx.at('backups/matlao-20250101T000000Z.dump'));
  mkdirSync(fx.at('build/uploads')); writeFileSync(fx.at('build/uploads/photo.jpg'), 'x');
  symlinkSync(fx.at('outside'), fx.at('build/src-0000002/linked'));
  const before = picture(fx.dir); run(fx); const p = plan(fx);
  assert.ok(!p.items.some((i) => /outside|9999999|uploads$|20250101/.test(i.name) && i.kind !== 'volume'));
  assert.equal(picture(fx.dir), before);
  // The program knows no database and no media bucket.
  assert.ok(!/DATABASE_URL|B2_|R2_|psql/.test(readFileSync(tool, 'utf8')));
});

test('6. ownership is respected: other teams\' and unknown images are never candidates', () => {
  const fx = server();
  // The same image under our name and another team's name belongs to both.
  fx.mine('web', 4).tags.push('registry.example/other-team:' + rev(4));
  // A name that only looks like ours.
  fx.state.images.push(image('registry.example/matlao-api', 1, 300));
  fx.save(); run(fx); const p = plan(fx);
  assert.equal(p.items.find((i) => i.id === fx.mine('web', 4).id).decision, 'keep');
  assert.equal(find(p, 'image', `registry.example/matlao-api:${rev(1)}`).decision, 'keep');
  assert.equal(p.items.find((i) => i.id === fx.nameless.id).owner, 'unknown');
  assert.ok(p.items.filter((i) => i.owner !== 'matlao').every((i) => i.decision === 'keep'));
});

test('6. secrets are never printed or stored, and the report is private', () => {
  const fx = server(); const r = run(fx, 'report', '--print-json');
  const stored = readdirSync(fx.out).map((n) => readFileSync(join(fx.out, n), 'utf8')).join('');
  assert.ok(!(r.out + stored).includes(SECRET));
  assert.equal(lstatSync(fx.out).mode & 0o077, 0);
  for (const n of readdirSync(fx.out)) assert.equal(lstatSync(join(fx.out, n)).mode & 0o077, 0, n);
});

test('6. what cannot be read is not guessed: every missing fact refuses the whole plan', () => {
  const broken = [
    [(fx) => writeFileSync(fx.at('etc/app.env'), 'APP_REVISION=\n'), /running revision is not recorded/],
    [(fx) => renameSync(fx.at('etc/app.env.pre-7'), fx.at('etc/gone')), /cannot read .*app\.env\.pre-7/],
    [(fx) => { fx.state.fail = 'container ls'; fx.save(); }, /docker container ls failed/],
    [(fx) => writeFileSync(fx.at('state/storage-pins.txt'), 'abc\n'), /not a full commit/],
    [(fx) => writeFileSync(fx.conf, 'MATLAO_ENVIRONMENT=test\n'), /must be staging or production/],
  ];
  for (const [change, expected] of broken) {
    const fx = server(); change(fx); const r = run(fx);
    assert.equal(r.code, 2, r.out); assert.match(r.out, expected); assert.ok(!existsSync(join(fx.out, 'plan.json')));
  }
  // The running image is missing from Docker's list: its age is unknown, so nothing is old.
  const fx = server(); fx.state.images = fx.state.images.filter((i) => ![fx.mine('api', 7).id, fx.mine('web', 7).id].includes(i.id));
  fx.save(); run(fx); assert.equal(chosen(plan(fx), 'image').length, 0);
});

test('7. races: an item that came into use, came back under the same name or is gone is skipped', () => {
  const fx = server(); run(fx);
  const name = (n) => `matlao-web:${rev(n)}`;
  fx.state.containers.push(box('late', fx.mine('web', 1)));                       // started after the plan
  fx.mine('web', 3).id = id('rebuilt');                                          // rebuilt under the same name
  fx.state.images = fx.state.images.filter((i) => i !== fx.mine('web', 4));       // already gone
  fx.save();
  writeFileSync(fx.at('state/storage-pins.txt'), rev(5) + '\n');                  // pinned after the plan
  const r = run(fx, 'verify'); assert.equal(r.code, 0, r.out);
  assert.match(r.out, new RegExp(name(1) + ': skip: a container uses it'));
  assert.match(r.out, new RegExp(name(3) + ': skip: another item now has this name'));
  assert.match(r.out, new RegExp(name(4) + ': skip: it is already gone'));
  assert.match(r.out, new RegExp(name(5) + ': skip: pinned by a person'));
  assert.match(r.out, new RegExp(name(2) + ': still unused'));
});

test('7. races: a plan is refused during a release, after 24 hours, when edited, or on another server', async () => {
  const fx = server(); run(fx); const file = join(fx.out, 'plan.json'); const good = plan(fx);
  const release = await holdLock(fx.at('state/deploy.lock'));
  const during = run(fx, 'verify'); await release();
  assert.equal(during.code, 2); assert.match(during.out, /release or backup is running/);
  const seal = (p) => { const { fingerprint, ...body } = p; return { ...body, fingerprint: spawnSync('python3', ['-c', `import json,sys,hashlib;print(hashlib.sha256(json.dumps(json.load(sys.stdin),sort_keys=True,separators=(',',':')).encode()).hexdigest(),end='')`], { input: JSON.stringify(body), encoding: 'utf8' }).stdout }; };
  const cases = [
    [{ ...good, items: good.items.map((i) => (i.kind === 'volume' ? { ...i, decision: 'candidate' } : i)) }, /changed after it was made/],
    [seal({ ...good, expires: '2026-01-01T00:00:00Z' }), /has expired/],
    [seal({ ...good, machine: 'another' }), /belongs to another server/],
    [seal({ ...good, environment: 'production' }), /belongs to another server/],
    [seal({ ...good, policy: 'x' }), /policy changed/],
  ];
  for (const [bad, expected] of cases) {
    writeFileSync(file, JSON.stringify(bad)); const r = run(fx, 'verify');
    assert.equal(r.code, 2, r.out); assert.match(r.out, expected);
  }
  // Even a correctly sealed plan that names a volume gets nowhere.
  writeFileSync(file, JSON.stringify(seal({ ...good, items: good.items.map((i) => (i.kind === 'volume' ? { ...i, decision: 'candidate' } : i)) })));
  assert.match(run(fx, 'verify').out, /volume left_behind: skip: data: never removed by a rule/);
});

test('7. races: two reports at once both finish and leave whole files', async () => {
  const fx = server(); const all = await Promise.all([1, 2, 3, 4].map(() => runAsync(fx)));
  assert.ok(all.every((r) => r.code === 0 || r.code === 1), JSON.stringify(all));
  assert.equal(plan(fx).schema, 1);
  for (const line of readFileSync(join(fx.out, 'history.jsonl'), 'utf8').trim().split('\n')) JSON.parse(line);
  assert.ok(!readdirSync(fx.out).some((n) => n.startsWith('.')));
});

test('8. a plan that is far too large is stopped for a person', () => {
  const fx = server();
  for (let n = 0; n < 200; n++) {
    const d = fx.at('build', `src-${String(1000000 + n)}`); mkdirSync(d); writeFileSync(join(d, '.git'), 'x');
    utimesSync(d, new Date(ago(90)), new Date(ago(90)));
  }
  const r = run(fx); assert.match(r.out, /STOPPED: the plan is larger than allowed/);
  assert.ok(plan(fx).items.every((i) => i.decision !== 'candidate'));
});

test('8. every run is recorded, and a changed record is noticed', () => {
  const fx = server(); run(fx); run(fx);
  const file = join(fx.out, 'history.jsonl');
  const rows = readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(rows.length, 2); assert.equal(rows[1].previous, rows[0].hash); assert.ok(rows.every((r) => r.removed === 0));
  assert.match(readFileSync(join(fx.out, 'last-status.txt'), 'utf8'), /^ok /);
  writeFileSync(file, readFileSync(file, 'utf8').replace('"usedPercent"', '"usedPercentage"'));
  const r = run(fx); assert.equal(r.code, 1); assert.match(r.out, /history file was changed or damaged/);
});

test('8. it can be stopped at any moment: the last good report stays whole', async () => {
  const fx = server(); run(fx); const before = readFileSync(join(fx.out, 'plan.json'), 'utf8');
  fx.state.hang = true; fx.save();
  const p = spawn('python3', [tool, 'report', '--conf', fx.conf], { env: fx.env });
  await new Promise((r) => setTimeout(r, 700)); p.kill('SIGTERM');
  assert.equal(await new Promise((r) => p.on('close', r)), 143);
  assert.equal(readFileSync(join(fx.out, 'plan.json'), 'utf8'), before);
  assert.ok(!readdirSync(fx.out).some((n) => n.startsWith('.')));
  fx.state.hang = false; fx.save(); assert.equal(run(fx).code, 0);
});

test('the registry is only read, and shared layers are not counted as space to gain', async () => {
  const seen = []; let fx;
  const layer = (name, size) => ({ digest: id(name), size });
  const store = new Map();
  const http = createServer((req, res) => {
    seen.push(req.method);
    const [, repo, kind, ref] = req.url.match(/^\/v2\/([^/]+)\/(tags|manifests|blobs)\/(.+)$/);
    const body = kind === 'tags' ? JSON.stringify({ tags: [1, 2, 3, 4, 5, 6, 7, 8].map(rev) }) : store.get(`${repo}/${ref}`);
    res.end(body);
  });
  await new Promise((r) => http.listen(0, '127.0.0.1', r));
  const host = `127.0.0.1:${http.address().port}`;
  fx = server({ registry: host });
  for (const part of ['api', 'web']) for (let n = 1; n <= 8; n++) {
    const body = JSON.stringify({ config: layer(`config ${part}${n}`, 10), layers: [layer('shared base', 1000), layer(`own ${part}${n}`, 100)] });
    store.set(`matlao-${part}/${rev(n)}`, body);
    const old = fx.mine(part, n).digests[0], digest = `${host}/matlao-${part}@sha256:${sha(body)}`;
    fx.mine(part, n).digests = [digest];
    for (const f of ['etc/app.env', 'etc/app.env.pre-7']) writeFileSync(fx.at(f), readFileSync(fx.at(f), 'utf8').replace(old, digest));
  }
  fx.save();
  const r = await runAsync(fx); http.close();
  assert.equal(r.code, 0, r.out);
  assert.ok(seen.length > 0 && seen.every((m) => m === 'GET'));
  const p = plan(fx), old = chosen(p, 'registry-version');
  assert.equal(old.length, 10); assert.ok(old.every((i) => i.bytes === 110));
  for (const n of [6, 7, 8]) assert.equal(find(p, 'registry-version', `matlao-api:${rev(n)}`).decision, 'keep');
});

test('production keeps more, and images waiting for the next release', () => {
  const fx = server({ environment: 'production' }); run(fx); const p = plan(fx);
  assert.deepEqual(chosen(p, 'image').map((i) => i.name.slice(-40, -33)).sort(), ['0000001', '0000001', '0000002', '0000003', '0000003']);
});
