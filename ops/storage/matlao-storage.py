#!/usr/bin/env python3
"""Matlao storage report: read-only discovery and a dry-run plan. Stage 1.

    matlao-storage report [--conf FILE] [--policy FILE] [--print-json]
    matlao-storage verify [--conf FILE] [--policy FILE] [PLAN]

`report` lists what uses the disk, says who owns it and why it is kept, and writes what a
later stage could remove. `verify` checks a saved plan against the server as it is now.

This program cannot delete anything. It runs only the Docker commands in READ_ONLY_DOCKER,
sends only GET requests to Matlao's own registry, and writes only inside
$MATLAO_STATE_DIR/storage. Anything it does not recognise is protected.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import re
import signal
import stat
import subprocess
import sys
import tempfile
import urllib.request

UTC = dt.timezone.utc
SHA = re.compile(r'^[0-9a-f]{40}$')
SRC = re.compile(r'^src-([0-9a-f]{7})$')
DUMP = re.compile(r'^matlao-(\d{8}T\d{6}Z)\.dump$')
IMAGE = re.compile(r'(?:^|/)matlao-(api|web)(?=[:@]|$)')
# Only these values are ever taken from an environment file. The rest are secrets.
ENV_KEYS = ('APP_REVISION', 'MATLAO_API_IMAGE', 'MATLAO_WEB_IMAGE', 'POSTGRES_IMAGE')
CONF_KEYS = ('MATLAO_ENVIRONMENT', 'MATLAO_ENV_FILE', 'MATLAO_BUILD_ROOT', 'MATLAO_BACKUP_DIR',
             'MATLAO_STATE_DIR', 'MATLAO_REGISTRY', 'MATLAO_IMAGE_REPO', 'MATLAO_COMPOSE_PROJECT')
READ_ONLY_DOCKER = {('image', 'ls'), ('image', 'inspect'), ('container', 'ls'),
                    ('container', 'inspect'), ('volume', 'ls'), ('system', 'df')}
# Named fields only: a plain `inspect` would also read every app's environment.
CONTAINER_FIELDS = ('{"id":{{json .Id}},"image":{{json .Image}},"ref":{{json .Config.Image}},'
                    '"state":{{json .State.Status}},"mounts":{{json .Mounts}},"log":{{json .HostConfig.LogConfig}},'
                    '"project":{{json (index .Config.Labels "com.docker.compose.project")}}}')
IMAGE_FIELDS = ('{"id":{{json .Id}},"tags":{{json .RepoTags}},"digests":{{json .RepoDigests}},'
                '"created":{{json .Created}},"size":{{json .Size}}}')


class Refused(Exception):
    """Something needed to decide safely is missing, so no plan is made."""


def now():
    return dt.datetime.now(UTC)


def iso(value):
    return value.astimezone(UTC).strftime('%Y-%m-%dT%H:%M:%SZ')


def when(text):
    # Docker writes up to nine decimals and drops trailing zeros, so dates never sort as text.
    match = re.match(r'^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d+))?(Z|[+-]\d\d:\d\d)$', text or '')
    if not match:
        raise Refused(f'unreadable date {text!r}')
    return dt.datetime.fromisoformat(match[1] + '.' + (match[2] or '')[:6].ljust(6, '0') + match[3].replace('Z', '+00:00'))


def docker(*args):
    if tuple(args[:2]) not in READ_ONLY_DOCKER:
        raise Refused(f'docker {" ".join(args[:2])} is not on the read-only list')
    try:
        done = subprocess.run(['docker', *args], capture_output=True, text=True, timeout=120, stdin=subprocess.DEVNULL)
    except (OSError, subprocess.TimeoutExpired) as error:
        raise Refused(f'docker {args[0]} {args[1]} did not answer ({type(error).__name__})') from None
    if done.returncode:
        raise Refused(f'docker {args[0]} {args[1]} failed with exit {done.returncode}')
    return [line for line in done.stdout.splitlines() if line.strip()]


def values(path, keys):
    """KEY=value lines, only for the keys asked for. The file is never run as a script."""
    found = {}
    try:
        with open(path, encoding='utf-8') as handle:
            for line in handle:
                key, sep, value = line.strip().partition('=')
                if sep and key in keys:
                    value = value.strip()
                    if len(value) > 1 and value[0] == value[-1] and value[0] in '"\'':
                        value = value[1:-1]
                    found[key] = value
    except OSError as error:
        raise Refused(f'cannot read {path} ({type(error).__name__})') from None
    return found


def held(path):
    """Is this lock file locked by anyone? Read from /proc/locks, so a release never sees us."""
    try:
        info = os.stat(path)
    except FileNotFoundError:
        return False
    with open('/proc/locks', encoding='ascii') as handle:
        for line in handle:
            parts = line.split()
            if '->' in parts:
                continue
            if len(parts) > 5 and parts[5].rsplit(':', 1)[-1] == str(info.st_ino):
                return True
    return False


def folder_size(path):
    """Bytes on disk under path: links are not followed and other filesystems not entered."""
    total, seen = 0, set()
    root = os.lstat(path)
    stack = [path]
    while stack:
        with os.scandir(stack.pop()) as entries:
            for entry in entries:
                info = entry.stat(follow_symlinks=False)
                if info.st_dev != root.st_dev:
                    continue
                if stat.S_ISDIR(info.st_mode):
                    stack.append(entry.path)
                elif (info.st_ino, info.st_dev) not in seen:
                    seen.add((info.st_ino, info.st_dev))
                    total += info.st_blocks * 512
    return total


class Server:
    """One reading of the server."""

    def __init__(self, conf_path, policy_path):
        conf = values(conf_path, CONF_KEYS)
        self.environment = conf.get('MATLAO_ENVIRONMENT', '')
        with open(policy_path, 'rb') as handle:
            raw = handle.read()
        self.policy_hash = hashlib.sha256(raw).hexdigest()
        self.policy = json.loads(raw)
        if self.environment not in self.policy['environments']:
            raise Refused('MATLAO_ENVIRONMENT must be staging or production')
        self.rules = self.policy['environments'][self.environment]
        if self.rules['keepReleases'] < 2:
            raise Refused('keepReleases must be at least 2: the running release and the one before it')
        for key in ('MATLAO_ENV_FILE', 'MATLAO_BUILD_ROOT', 'MATLAO_BACKUP_DIR', 'MATLAO_STATE_DIR'):
            if not conf.get(key, '').startswith('/'):
                raise Refused(f'{key} must be a full path')
        self.env_file = conf['MATLAO_ENV_FILE']
        self.build_root = conf['MATLAO_BUILD_ROOT'].rstrip('/')
        self.backup_dir = conf['MATLAO_BACKUP_DIR'].rstrip('/')
        self.state_dir = conf['MATLAO_STATE_DIR'].rstrip('/')
        self.registry = conf.get('MATLAO_REGISTRY', '') if self.environment == 'staging' else ''
        repo = self.registry or conf.get('MATLAO_IMAGE_REPO') or 'ghcr.io/wb-devworld'
        self.repositories = {f'{repo}/matlao-api', f'{repo}/matlao-web'}
        self.project = 'matlao-prod' if self.environment == 'production' else 'matlao'
        self.out_dir = os.path.join(self.state_dir, 'storage')

    def busy(self):
        return [name for name in ('deploy.lock', 'backup.lock') if held(os.path.join(self.state_dir, name))]

    # ---- what must stay -------------------------------------------------------------
    def references(self):
        """Every revision and image that the running release, its way back or a pin needs."""
        env = values(self.env_file, ENV_KEYS)
        if not SHA.match(env.get('APP_REVISION', '')):
            raise Refused('the running revision is not recorded')
        revisions = {env['APP_REVISION']: 'running release'}
        images = {env[key]: 'running release' for key in ENV_KEYS[1:] if env.get(key)}
        recovery = {}
        records = []
        for entry in os.scandir(self.state_dir):
            if re.match(r'^rollback-pre-.*\.txt$', entry.name) and entry.is_file(follow_symlinks=False):
                records.append((entry.stat(follow_symlinks=False).st_mtime, entry.path))
        for _, path in sorted(records, reverse=True)[:self.rules['keepReleases'] - 1]:
            record = values(path, ('previous_revision', 'previous_env', 'recovery_point'))
            if record.get('recovery_point', '').startswith('/'):
                recovery[record['recovery_point']] = 'recovery point of a kept release'
            if record.get('previous_env'):
                # The way back is this file: if it cannot be read, nothing may be judged unused.
                old = values(record['previous_env'], ENV_KEYS)
                for key in ENV_KEYS[1:]:
                    if old.get(key):
                        images.setdefault(old[key], 'way back')
                if SHA.match(old.get('APP_REVISION', '')):
                    revisions.setdefault(old['APP_REVISION'], 'way back')
        pins = os.path.join(self.state_dir, 'storage-pins.txt')
        if os.path.exists(pins):
            with open(pins, encoding='utf-8') as handle:
                for line in handle:
                    pin = line.split('#')[0].strip()
                    if SHA.match(pin):
                        revisions.setdefault(pin, 'pinned by a person')
                    elif pin:
                        raise Refused('storage-pins.txt has a line that is not a full commit')
        return env['APP_REVISION'], revisions, images, recovery

    def read(self):
        self.running, self.revisions, self.pinned_images, self.recovery = self.references()
        ids = docker('container', 'ls', '-aq', '--no-trunc')
        self.containers = [json.loads(line) for line in docker('container', 'inspect', '--format', CONTAINER_FIELDS, *ids)] if ids else []
        ids = sorted(set(docker('image', 'ls', '-aq', '--no-trunc')))
        self.images = [json.loads(line) for line in docker('image', 'inspect', '--format', IMAGE_FIELDS, *ids)] if ids else []
        self.volumes = [json.loads(line)['Name'] for line in docker('volume', 'ls', '--format', '{{json .}}')]
        self.docker_totals = [json.loads(line) for line in docker('system', 'df', '--format', '{{json .}}')]
        disk = os.statvfs(self.build_root)
        self.disk = {'totalBytes': disk.f_blocks * disk.f_frsize, 'freeBytes': disk.f_bavail * disk.f_frsize,
                     'usedPercent': round(100 * (disk.f_blocks - disk.f_bfree) / max(1, disk.f_blocks - disk.f_bfree + disk.f_bavail), 1),
                     'inodesUsedPercent': round(100 * (disk.f_files - disk.f_ffree) / disk.f_files, 1) if disk.f_files else None}
        return self

    # ---- judging ---------------------------------------------------------------------
    def items(self):
        found = self.image_items() + self.folder_items() + self.dump_items() + self.volume_items() + self.env_items()
        if self.registry:
            found += self.registry_items()
        return found

    def item(self, kind, ident, name, owner, group, size, created, decision, reason):
        return {'kind': kind, 'id': ident, 'name': name, 'owner': owner, 'class': group, 'bytes': size,
                'created': created, 'decision': decision, 'reason': reason}

    def old_enough(self, created):
        return now() - created >= dt.timedelta(hours=self.rules['minAgeHours'])

    def release_rule(self, revisions, created, rank):
        """Why a stored release stays, or None when nothing needs it."""
        for revision in revisions:
            if revision in self.revisions:
                return self.revisions[revision]
        if self.running_created and created > self.running_created:
            return 'newer than the running release'
        if rank < self.rules['keepReleases']:
            return 'one of the newest releases'
        if not self.old_enough(created):
            return 'too recent'
        return None

    def image_items(self):
        used = {}
        for box in self.containers:
            used.setdefault(box['image'], 'a container uses it' if box['state'] == 'running' else 'a stopped container uses it')
        ours, rows = {}, []
        for image in self.images:
            names = (image['tags'] or []) + (image['digests'] or [])
            repos = {re.sub(r'(@sha256:[0-9a-f]+|:[^:/]+)$', '', name) for name in names}
            image['names'], image['mine'] = names, bool(repos) and repos <= self.repositories
            if image['mine']:
                part = IMAGE.search(names[0])[1]
                ours.setdefault(part, []).append(image)
        running = [when(i['created']) for i in self.images if set(i['names']) & {r for r, why in self.pinned_images.items() if why == 'running release' and IMAGE.search(r)}]
        self.running_created = max(running, default=None)
        rank = {}
        for images in ours.values():
            # How many are strictly newer. Images with the same date share a place, so a tie keeps both.
            for image in images:
                rank[image['id']] = sum(when(other['created']) > when(image['created']) for other in images)
        for image in self.images:
            names, created = image['names'], when(image['created'])
            name = sorted(names)[0] if names else '(no name)'
            row = lambda owner, group, decision, reason: rows.append(self.item(
                'image', image['id'], name, owner, group, image['size'], iso(created), decision, reason))
            if image['id'] in used:
                row('matlao' if image['mine'] else 'other', 'active', 'keep', used[image['id']])
            elif not image['mine']:
                row('other' if names else 'unknown', 'unknown', 'keep', 'not Matlao\'s: its own team decides')
            else:
                pinned = next((self.pinned_images[n] for n in names if n in self.pinned_images), None)
                tags = [t.rsplit(':', 1)[1] for t in (image['tags'] or [])]
                reason = pinned or self.release_rule(tags, created, rank[image['id']])
                if not reason and (not tags or not all(SHA.match(t) for t in tags)):
                    reason = 'not named by a commit'
                if not reason and not self.running_created:
                    reason = 'the running image was not found'
                row('matlao', 'historical', 'keep' if reason else 'candidate', reason or 'an old release that nothing needs')
        return rows

    def folder_items(self):
        mounts = [m.get('Source', '') for box in self.containers for m in (box['mounts'] or [])]
        folders = []
        for entry in os.scandir(self.build_root):
            match = SRC.match(entry.name)
            if entry.is_symlink() or not match or not entry.is_dir(follow_symlinks=False):
                continue
            folders.append((entry.stat(follow_symlinks=False).st_mtime, match[1], entry.path))
        short = {revision[:7]: why for revision, why in self.revisions.items()}
        rows = []
        for rank, (mtime, revision, path) in enumerate(sorted(folders, reverse=True)):
            created = dt.datetime.fromtimestamp(mtime, UTC)
            info = os.lstat(path)
            reason = None
            if any(m == path or m.startswith(path + '/') for m in mounts):
                reason = 'a container uses a file in it'
            elif revision in short:
                reason = short[revision]
            elif rank < self.rules['keepReleases']:
                reason = 'one of the newest releases'
            elif not self.old_enough(created):
                reason = 'too recent'
            elif os.path.ismount(path) or not os.path.isfile(os.path.join(path, '.git')):
                reason = 'not a plain release checkout'
            rows.append(self.item('build-folder', f'{info.st_dev}:{info.st_ino}', path, 'matlao', 'historical',
                                  folder_size(path), iso(created), 'keep' if reason else 'candidate',
                                  reason or 'an old release that nothing needs'))
        return rows

    def dump_items(self):
        dumps = []
        for entry in os.scandir(self.backup_dir):
            match = DUMP.match(entry.name)
            if match and entry.is_file(follow_symlinks=False):
                taken = dt.datetime.strptime(match[1], '%Y%m%dT%H%M%SZ').replace(tzinfo=UTC)
                dumps.append((taken, entry.path, entry.stat(follow_symlinks=False)))
        dumps.sort(key=lambda row: row[0], reverse=True)
        keep, days, weeks = {}, set(), set()
        for place, (taken, path, _) in enumerate(dumps):
            day, week = taken.date(), taken.isocalendar()[:2]
            if place == 0:
                keep[path] = 'the newest dump'
            elif path in self.recovery:
                keep[path] = self.recovery[path]
            if day not in days and len(days) < self.rules['dumpsDaily']:
                keep.setdefault(path, 'daily copy')
            if week not in weeks and len(weeks) < self.rules['dumpsWeekly']:
                keep.setdefault(path, 'weekly copy')
            days.add(day)
            weeks.add(week)
        return [self.item('dump', f'{info.st_dev}:{info.st_ino}', path, 'matlao', 'recovery-point', info.st_blocks * 512, iso(taken),
                          'keep' if path in keep else 'blocked',
                          keep.get(path) or 'past its retention, but no copy off the server is proven')
                for taken, path, info in dumps]

    def volume_items(self):
        used = {m.get('Name') for box in self.containers for m in (box['mounts'] or []) if m.get('Type') == 'volume'}
        return [self.item('volume', name, name, 'matlao' if name.startswith(self.project + '_') or name.startswith(self.project + '-') else 'other',
                          'persistent', None, None, 'keep', 'in use' if name in used else 'data: never removed by a rule')
                for name in self.volumes]

    def env_items(self):
        folder, base = os.path.split(self.env_file)
        rows = []
        for entry in os.scandir(folder):
            if entry.name.startswith(base + '.') and entry.is_file(follow_symlinks=False):
                info = entry.stat(follow_symlinks=False)
                rows.append(self.item('settings-copy', f'{info.st_dev}:{info.st_ino}', entry.path, 'matlao', 'persistent', info.st_blocks * 512,
                                      iso(dt.datetime.fromtimestamp(info.st_mtime, UTC)), 'keep', 'holds secrets: a person decides'))
        return rows

    def registry_items(self):
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        accept = 'application/vnd.oci.image.index.v1+json, application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.docker.distribution.manifest.v2+json'

        def get(path, kind='application/json'):
            request = urllib.request.Request(f'http://{self.registry}/v2/{path}', headers={'Accept': kind}, method='GET')
            try:
                with opener.open(request, timeout=20) as answer:
                    body = answer.read(4_000_000)
                    return json.loads(body), 'sha256:' + hashlib.sha256(body).hexdigest()
            except (OSError, ValueError) as error:
                raise Refused(f'the registry did not answer ({type(error).__name__})') from None

        def blobs(repo, manifest):
            total = {}
            for child in manifest.get('manifests', []):
                body, _ = get(f'{repo}/manifests/{child["digest"]}', accept)
                total[child['digest']] = child.get('size', 0)
                total.update(blobs(repo, body))
            for part in [manifest.get('config')] + manifest.get('layers', []):
                if part:
                    total[part['digest']] = part.get('size', 0)
            return total

        created = {t.rsplit(':', 1)[1]: when(i['created']) for i in self.images for t in (i['tags'] or []) if t.rsplit(':', 1)[0] in self.repositories}
        rows, needed, sizes = [], set(), []
        for repo in ('matlao-api', 'matlao-web'):
            tags = get(f'{repo}/tags/list')[0].get('tags') or []
            entries = []
            for tag in tags:
                manifest, digest = get(f'{repo}/manifests/{tag}', accept)
                parts = blobs(repo, manifest)
                stamp = created.get(tag)
                config = manifest.get('config')
                if not stamp and config:
                    stamp = when(get(f'{repo}/blobs/{config["digest"]}')[0].get('created'))
                entries.append((stamp, tag, digest, parts))
            dates = [e[0] for e in entries if e[0]]
            rank = {e[1]: sum(date > e[0] for date in dates) for e in entries if e[0]}
            # A digest can carry several names, and removing one removes them all.
            by_digest = {}
            for stamp, tag, digest, parts in entries:
                name = f'{self.registry}/{repo}@{digest}'
                reason = self.pinned_images.get(name)
                if not reason and not stamp:
                    reason = 'its age is not known'
                if not reason and not SHA.match(tag):
                    reason = 'not named by a commit'
                if not reason and not self.running_created:
                    reason = 'the running image was not found'
                reason = reason or self.release_rule([tag], stamp, rank[tag])
                if reason:
                    by_digest[digest] = reason
            for stamp, tag, digest, parts in entries:
                reason = by_digest.get(digest)
                row = self.item('registry-version', digest, f'{repo}:{tag}', 'matlao', 'historical', 0, iso(stamp) if stamp else None,
                                'keep' if reason else 'candidate', reason or 'an old release that nothing needs')
                rows.append(row)
                if reason:
                    needed.update(parts)
                else:
                    sizes.append((row, parts))
        counted = set()
        for row, parts in sizes:  # only bytes that no kept version shares, each counted once
            row['bytes'] = sum(size for digest, size in parts.items() if digest not in needed and digest not in counted)
            counted.update(parts)
        return rows


def digest_of(body):
    return hashlib.sha256(json.dumps(body, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def machine():
    try:
        with open('/etc/machine-id', 'rb') as handle:
            return hashlib.sha256(b'matlao-storage' + handle.read().strip()).hexdigest()[:16]
    except OSError:
        return 'unknown'


def limits(server, items):
    """Reasons this plan is too large to be believed."""
    problems = []
    for kind in sorted({i['kind'] for i in items if i['decision'] == 'candidate'}):
        mine = [i for i in items if i['kind'] == kind and i['owner'] == 'matlao']
        chosen = [i for i in mine if i['decision'] == 'candidate']
        if len(chosen) > server.policy['maxCandidateShare'] * len(mine):
            problems.append(f'{len(chosen)} of {len(mine)} {kind} items')
    return problems


def make_plan(server):
    busy = server.busy()
    if busy:
        return None, busy
    server.read()
    items = server.items()
    # A release or backup that began while we were reading makes this picture out of date.
    if server.busy() or values(server.env_file, ENV_KEYS).get('APP_REVISION') != server.running:
        return None, server.busy() or ['the release changed']
    too_much = limits(server, items)
    if too_much:
        for item in items:
            if item['decision'] == 'candidate':
                item.update(decision='blocked', reason='the plan is larger than allowed; a person must look')
    made = now()
    body = {'schema': 1, 'mode': 'dry-run', 'environment': server.environment, 'machine': machine(), 'policy': server.policy_hash,
            'running': server.running, 'created': iso(made), 'expires': iso(made + dt.timedelta(hours=server.policy['planLifetimeHours'])),
            'disk': server.disk, 'docker': server.docker_totals, 'tooLarge': too_much,
            'containersWithoutLogLimit': sum(1 for c in server.containers if (c['log'] or {}).get('Type') == 'json-file' and not ((c['log'] or {}).get('Config') or {}).get('max-size')),
            'containers': len(server.containers), 'items': items}
    body['fingerprint'] = digest_of(body)
    return body, []


def verify_plan(server, plan):
    """What would happen to each candidate if someone acted on this plan now."""
    claimed = plan.get('fingerprint')
    if claimed != digest_of({k: v for k, v in plan.items() if k != 'fingerprint'}):
        raise Refused('the plan was changed after it was made')
    if plan.get('schema') != 1 or plan['environment'] != server.environment or plan['machine'] != machine():
        raise Refused('the plan belongs to another server')
    if when(plan['expires']) <= now():
        raise Refused('the plan has expired')
    if plan['policy'] != server.policy_hash:
        raise Refused('the policy changed after the plan was made')
    fresh, busy = make_plan(server)
    if busy:
        raise Refused('a release or backup is running')
    current = {(i['kind'], i['name']): i for i in fresh['items']}
    results = []
    for item in plan['items']:
        if item['decision'] != 'candidate':
            continue
        seen = current.get((item['kind'], item['name']))
        if not seen:
            answer = 'skip: it is already gone'
        elif seen['id'] != item['id'] or seen['created'] != item['created']:
            answer = 'skip: another item now has this name'
        elif seen['decision'] != 'candidate':
            answer = 'skip: ' + seen['reason']
        else:
            answer = 'still unused'
        results.append((item, answer))
    return results


def write_file(folder, name, text):
    """Replace a file in one step, so an interruption leaves the old one whole."""
    handle, path = tempfile.mkstemp(prefix='.' + name + '.', dir=folder)
    try:
        with os.fdopen(handle, 'w', encoding='utf-8') as out:
            out.write(text)
            out.flush()
            os.fsync(out.fileno())
        os.replace(path, os.path.join(folder, name))
    except BaseException:
        os.unlink(path)
        raise


def history(server):
    path = os.path.join(server.out_dir, 'history.jsonl')
    rows = []
    if os.path.exists(path):
        with open(path, encoding='utf-8') as handle:
            for line in handle:
                try:
                    rows.append(json.loads(line))
                except ValueError:
                    rows.append({'broken': True})
    return path, rows


def chain_ok(rows):
    previous = ''
    for row in rows:
        if row.get('previous') != previous or row.get('hash') != digest_of({k: v for k, v in row.items() if k != 'hash'}):
            return False
        previous = row['hash']
    return True


def totals(items):
    table = {}
    for item in items:
        key = (item['kind'], item['owner'], item['decision'])
        count, size = table.get(key, (0, 0))
        table[key] = (count + 1, size + (item['bytes'] or 0))
    return table


def gb(size):
    return f'{size / 1e9:.2f} GB'


def forecast(rows, disk):
    rows = [r for r in rows if 'freeBytes' in r]
    if len(rows) < 2:
        return 'Growth: not known yet; it needs at least two days of reports.'
    first, last = rows[-31:][0], rows[-1]
    days = (when(last['time']) - when(first['time'])).total_seconds() / 86400
    if days < 2:
        return 'Growth: not known yet; it needs at least two days of reports.'
    daily = (first['freeBytes'] - last['freeBytes']) / days
    if daily <= 0:
        return f'Growth: none over {days:.0f} days.'
    return f'Growth: {gb(daily)} a day over {days:.0f} days; full in about {disk["freeBytes"] / daily:.0f} days.'


def report_text(plan, rows, rules):
    disk = plan['disk']
    level = 'HIGH' if disk['usedPercent'] >= rules['diskHighPercent'] else 'WARNING' if disk['usedPercent'] >= rules['diskWarnPercent'] else 'ok'
    lines = [f'Matlao storage report, {plan["environment"]}, {plan["created"]}. DRY RUN: nothing was removed.', '',
             f'Disk: {disk["usedPercent"]}% used, {gb(disk["freeBytes"])} free ({level}).', forecast(rows, disk),
             f'Containers without a log limit: {plan["containersWithoutLogLimit"]} of {plan["containers"]}.', '',
             'Item              Owner    Decision    Count      Size']
    for (kind, owner, decision), (count, size) in sorted(totals(plan['items']).items()):
        lines.append(f'{kind:<17} {owner:<8} {decision:<10} {count:>6} {"not measured" if kind == "volume" else gb(size):>13}')
    chosen = [i for i in plan['items'] if i['decision'] == 'candidate']
    lines += ['', f'Could be removed after approval: {len(chosen)} items. Image sizes include layers shared with kept images, so less space may come back.']
    lines += [f'  {i["kind"]} {i["name"]} ({gb(i["bytes"] or 0)}): {i["reason"]}' for i in chosen]
    if plan['tooLarge']:
        lines += ['', 'STOPPED: the plan is larger than allowed: ' + '; '.join(plan['tooLarge']) + '.']
    return '\n'.join(lines) + '\n'


def prepare_out(server):
    os.makedirs(server.out_dir, mode=0o700, exist_ok=True)
    if os.path.islink(server.out_dir):
        raise Refused('the report folder must not be a link')


def run_report(server, print_json):
    prepare_out(server)
    plan, busy = make_plan(server)
    if busy:
        write_file(server.out_dir, 'last-status.txt', f'waited {iso(now())}: {", ".join(busy)}\n')
        print('A release or backup is running. No report was made; the next run tries again.')
        return 0
    path, rows = history(server)
    intact = chain_ok(rows)
    row = {'time': plan['created'], 'environment': plan['environment'], 'running': plan['running'], 'plan': plan['fingerprint'],
           'freeBytes': plan['disk']['freeBytes'], 'usedPercent': plan['disk']['usedPercent'],
           'totals': {'/'.join(key): list(value) for key, value in sorted(totals(plan['items']).items())},
           'removed': 0, 'previous': rows[-1].get('hash', '') if rows else ''}
    row['hash'] = digest_of(row)
    write_file(server.out_dir, 'plan.json', json.dumps(plan, indent=1) + '\n')
    text = report_text(plan, rows + [row], server.rules)
    if not intact:
        text += '\nWARNING: the history file was changed or damaged. Keep it and look at it.\n'
    write_file(server.out_dir, 'report.txt', text)
    with open(path, 'a', encoding='utf-8') as handle:
        handle.write(json.dumps(row, sort_keys=True) + '\n')
        handle.flush()
        os.fsync(handle.fileno())
    os.chmod(path, 0o600)
    write_file(server.out_dir, 'last-status.txt', f'ok {plan["created"]} plan={plan["fingerprint"]} removed=0\n')
    print(json.dumps(plan) if print_json else text, end='')
    return 0 if intact else 1


def run_verify(server, path):
    path = path or os.path.join(server.out_dir, 'plan.json')
    try:
        with open(path, encoding='utf-8') as handle:
            plan = json.load(handle)
    except (OSError, ValueError):
        raise Refused(f'cannot read the plan {path}') from None
    results = verify_plan(server, plan)
    print('CHECK ONLY: nothing was removed.')
    for item, answer in results:
        print(f'{item["kind"]} {item["name"]}: {answer}')
    print(f'{sum(1 for _, a in results if a == "still unused")} of {len(results)} candidates are still unused.')
    return 0


def main():
    here = os.path.dirname(os.path.realpath(__file__))
    parser = argparse.ArgumentParser(description='Matlao storage report (read-only)')
    parser.add_argument('command', choices=('report', 'verify'))
    parser.add_argument('plan', nargs='?')
    parser.add_argument('--conf', default=os.environ.get('MATLAO_DEPLOY_CONF', '/etc/matlao/deploy.conf'))
    parser.add_argument('--policy', default=os.path.join(here, 'policy.json'))
    parser.add_argument('--print-json', action='store_true')
    args = parser.parse_args()
    os.umask(0o077)

    def stop(number, _frame):
        raise SystemExit(128 + number)
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    server = None
    try:
        server = Server(args.conf, args.policy)
        return run_report(server, args.print_json) if args.command == 'report' else run_verify(server, args.plan)
    except (Refused, OSError, KeyError, ValueError) as error:
        message = str(error) if isinstance(error, Refused) else f'{type(error).__name__} while reading the server'
        print(f'REFUSED: {message}. Nothing was removed and no plan was made.', file=sys.stderr)
        if server and args.command == 'report' and os.path.isdir(server.out_dir):
            write_file(server.out_dir, 'last-status.txt', f'failed {iso(now())}: {message}\n')
        return 2


if __name__ == '__main__':
    sys.exit(main())
