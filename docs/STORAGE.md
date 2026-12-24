# Storage lifecycle

How Matlao decides what to keep and what may go on its servers (M-160). The goal is a lasting
way to manage storage, not a one-time cleanup. Server figures stay out of this public
repository; the owner has them in the private project documents.

## Where this stands

**Stage 1: discovery and a dry-run report. No program here can delete anything.** It is built and
tested, and is installed on no server yet.

| Stage | What it adds | Before it may start |
| --- | --- | --- |
| 1. Report | Lists what uses the disk, who owns it, why it stays, and what could go | Review of this change |
| 2. Less waste at the source | Smaller releases, log limits, copies of staging's backups off the server | Two weeks of reports; build times measured before |
| 3. Staging cleanup | Removes old Matlao versions from the staging registry, inside the release lock | The eight points below shown again for the program that deletes; it holds the release lock and does not trust an image's date alone; the owner's yes |
| 4. Production | A list a person approves each time | 30 days on staging without a wrong deletion; the owner's yes |

## The report

[matlao-storage.py](../ops/storage/matlao-storage.py) needs only Python 3 and Docker.

```bash
matlao-storage.py report    # writes report.txt, plan.json, history.jsonl and last-status.txt
matlao-storage.py verify    # checks the saved plan against the server as it is now
```

The files go to `$MATLAO_STATE_DIR/storage`, readable by root only. `plan.json` and `report.txt` are
replaced on every run, and `history.jsonl` gains one line, so the report does not become a storage
problem itself. Limits are in [policy.json](../ops/storage/policy.json).

### What always stays

- Any image or volume that a container uses, running or stopped, and any release folder it uses, whole or in part. A
  monitor that can see the whole disk (`/`) does not count as using every folder.
- The running release, the earlier releases recorded as its way back (2 on staging, 4 on production), and any
  release newer than the running one. A failed release leaves a record too; it takes no place here.
- The newest releases up to the running one (3 on staging, 5 on production), and anything younger than the minimum age.
- A registry version whose image a container uses. If one version in the registry cannot be read, every version of
  that image stays and the report warns.
- A commit listed in `$MATLAO_STATE_DIR/storage-pins.txt`, one full commit on each line.
- Every volume, settings copy and build cache.
- Every database backup, until a copy off the server is proven for it. A backup that did not finish is listed for a
  person, and never counts as the newest good one.
- Everything that belongs to another team, or that the program does not recognise.

It makes no plan at all when it cannot read the running release, the way back, the containers, the release lock or
the pins. A server with no earlier release recorded therefore gets no plan yet. An image without a date stays, and does not stop the report. While a release or backup runs the timed
report waits up to ten minutes (`--wait 600`), then leaves it to the next run. A report started by hand does not wait.

### The owner's eight safety points

Each is shown by tests in [storage.test.mjs](../scripts/test/storage.test.mjs), which run with every
pull request. [storage-docker.test.mjs](../scripts/test/storage-docker.test.mjs) repeats 1 to 4 and
part of 7 against a real Docker, with an app writing data and a build in progress. It is run by hand.

| Point | How stage 1 keeps it |
| --- | --- |
| 1. Running apps are not affected | Six read-only Docker commands are allowed, and no others |
| 2. App data is protected | Volumes and backups are never candidates |
| 3. Builds and releases are protected | It stops while a release runs and keeps every version a release needs |
| 4. Shared caches are kept | The build cache is measured only |
| 5. People's own data cannot be deleted | It knows no database or media bucket, and follows no links |
| 6. Ownership and permissions | Only images with Matlao's names alone count as Matlao's; secrets are never read into a report |
| 7. No unsafe races | A plan lasts 24 hours and is checked again, item by item, by identity and not by name |
| 8. Monitored, audited, interruptible | A status file, a linked history that shows changes, and whole files after a stop |

**The limit of this evidence:** it covers a program that only reads. The program of stage 3 will
delete, so it must pass the same eight points, with real deletions on a test machine, before it is used.

## Install

After the owner's yes for that server, as root, from the reviewed checkout. First check that `MATLAO_REGISTRY` is a
loopback address, because the service may reach nothing else. The measuring of Docker's totals happens inside Docker, so
the service's own limits do not slow it; watch the load during the first run. Staging:

```bash
install -d -m 0755 /usr/local/lib/matlao-storage
install -d -m 0700 /opt/matlao/staging/storage
install -m 0755 ops/storage/matlao-storage.py /usr/local/lib/matlao-storage/
install -m 0644 ops/storage/policy.json /usr/local/lib/matlao-storage/
install -m 0644 ops/systemd/matlao-storage-report.* /etc/systemd/system/
systemctl daemon-reload
systemctl start matlao-storage-report.service && cat /opt/matlao/staging/storage/report.txt
systemctl enable --now matlao-storage-report.timer
```

Production uses `ops/systemd/matlao-prod-storage-report.*` and `/opt/matlao-prod/state/storage`.
To stop it, run `systemctl disable --now` with the timer's name. Nothing else depends on it.

## Other cleaners on the servers

Check these before adding one, because two cleaners do not know about each other:

- **Dokploy's Docker cleanup** (its own setting, for the whole server) removes stopped containers, every
  image without a container and all build cache. It does not respect Matlao's release lock.
- **The staging release script** keeps the newest build folders and local images. It never removes versions from
  the staging registry.
- **The nightly backup** deletes old local backups only when `MATLAO_BACKUP_KEEP_DAYS` is set.

So a way back must not depend on a local image. Production can fetch its images from GitHub's registry and
staging from its own registry, and any registry cleanup must keep the versions a way back names.
