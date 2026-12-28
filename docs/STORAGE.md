# Storage on the servers

What Matlao keeps, what may go, and what nobody runs on a shared server (M-160). On 24 December 2026
the nine teams that share the staging server agreed on one plan.
[The full agreement](https://github.com/WB-DevWorld/AccessLobby/issues/367#issuecomment-8046621645)
counts where it differs from this page. Server figures and addresses stay out of this public repository.

**Agreed does not mean done.** Every change on a shared server still needs the owner's yes.

## The rules

1. **Matlao adds no cleaner and no report of its own.** One exception was there before the agreement: after a
   successful release, the release script removes Matlao's own older build folders and local image tags, and always
   keeps the running and the previous release. The teams use one shared report, from
   WB-DevWorld/Tool-Tracker#81, which cannot remove anything. After seven complete daily reports they decide
   whether any cleaner is needed.
2. **Unknown means protected.** "Unused", "no name" and "old" do not show that nobody needs something.
3. **No volume is removed** without the owner's written yes that names it, the word of the team that owns it, and
   an entry in the removal log: project, who, time, exact command, each volume with its size and copy, the yes, the
   result. All but the result is written before the command runs. One exception: a volume that a test
   made itself in the same run. Images and build cache removed by hand are logged too. The teams' shared log does not
   exist yet; until it does, Matlao's entries go in the owner's private records.
4. **A backup job deletes old copies only after a new one has succeeded.** It keeps the newest copy of each of the
   last 7 days that have one, and the backup made just before each release that is kept as a way back. Until one copy
   is off the server and one has been restored as a test, nobody shortens how long backups stay. The restore test is
   repeated every month.
5. **A way back is a pair:** the old image, and a backup made just before the update. A stopped container or an image
   that exists only on the server is not one, because the nightly job (below) removes both.
6. **Below 10 GB free on the main disk, as `df -h` shows it, a build that can wait does wait.** Above it, one build
   at a time, announced first on [the shared issue](https://github.com/WB-DevWorld/AccessLobby/issues/367).
   A merge to `main` starts a release on staging, so it needs a turn too. The release script does not enforce this: it
   stops only below `MATLAO_MIN_FREE_MB` (4,000 unless set). Read `df -h` and take a turn before you merge or turn on auto-merge.

## Commands nobody runs on a shared server

- `docker buildx history`, in any form. On 24 December at 20:01 UTC `docker buildx history ls` crashed Docker 28.5.0
  on staging and stopped the apps of every team.
- `docker volume prune` and `docker system prune --volumes`.
- `docker compose down` with `-v` or `--volumes`, without the yes in rule 3.
- The buttons in Dokploy that clean Docker, unless the owner's written yes names what goes.

Docker's `live-restore` setting stays off: with Swarm on, Docker 28.5.0 refuses to start.

Safe to read: `docker ps`, `inspect`, `image ls`, `volume ls`, `network ls`, `service ls`, `info`, `version`, and `df`.
`docker system df` is heavy, so at most twice a day.

## After Docker has crashed

Containers with `unless-stopped` stay down after such a crash. Bring back Matlao's own containers only:

1. Read which ones ran before the crash. The finished `migrate` container stays stopped.
2. Get the owner's yes, unless the teams' shared restart helper is installed and has already started them.
3. Run `docker start` on the existing containers: database first, until it is healthy, then the image registry, API,
   worker, web and tunnel. No new deployment, no rebuild and no clean-up.
4. Check the site, the API and the database's row counts against the last backup.

**The nightly job must not run while an app is down.** Dokploy's own clean-up runs each night. It removes stopped
containers, images without a container, unused networks and build cache, but not volumes.

## The second disk on staging

It holds backups and exports only, one folder for each team. No databases.

- Before every write, check that the marker file `.new-disk` is in the folder. The server also starts without the
  disk, and the files would then fill the main disk.
- Copy, compare checksums, and only then remove the original.
- A copy there does not count as "off the server".

Matlao's older staging backups moved there on 24 December. The release script still writes new ones to the main disk,
and nothing moves them by itself. A rollback note of an older release may name the old folder.

## What Matlao still has to do

| Step | By | Done when |
| --- | --- | --- |
| A size limit on every container's log | 5 January 2027 | No Matlao container is without one |
| Version 3 of the shared test list | 5 January 2027 | It includes the crash and the list of safe commands |
| Packages in an image layer of their own | 9 January 2027 | A small change adds about 6 MB instead of about 192 MB (measured on a test machine) |
| Staging downloads images built in GitHub | 9 January 2027 | Nothing of Matlao is built on the server, and each healthy release has a mark the report can read |
| Staging backups copied off the server | 9 January 2027 | One copy is restored as a test |
| Going back one release on staging | 9 January 2027 | Shown to work, or reported as failed |

On 5 January the teams go through the results, and decide on moving Docker's images and on updating Docker.

## The report Matlao built and withdrew

Matlao wrote a read-only report on 24 December and tested it, but never installed it. Six teams had done the same that
day, so it was withdrawn. The program (`ops/storage/`) and its 29 tests (`scripts/test/`) stay readable at commit
[`5996724`](https://github.com/WB-DevWorld/ContentDomains/tree/5996724d499fef61073328bb92e2a605370df2ed).
Its lessons went into the shared list of 35 tests:

- After two failed releases, a count of "the newest three" removes the real way back. Count back from the running
  release, and leave failed ones out.
- A release waiting to go live has no container, so "unused" is not "unneeded".
- A list made earlier must be checked again by identity just before anything is removed.

## The second copy of members' files

Members' original photos, videos and recordings live in one private bucket. [scripts/media-copy.sh](../scripts/media-copy.sh)
(M-172) keeps the same files in a second one every night at 03:30 UTC. **It is not switched on yet**: the owner chooses the store.

- The copy has a bucket and a key of its own. RECOMMENDED: another provider than the original, so that one closed account cannot take both.
- `current/` is the same as the original. A file that was deleted or replaced waits in `removed/<day>/` for 30 days and is then gone for good. So a mistake can be undone for a month, and what a member deleted does not stay longer than the [privacy notice](legal/matlao/privacy-notice.md) allows for backups.
- It stops without changing anything when the original looks empty, or when more than 500 files, or a tenth of them, are missing at once. After looking, raise `MATLAO_MEDIA_COPY_MAX_REMOVED` in the server's `deploy.conf` for one run.
- It checks every file's size at the end and reports to [Admin › Alerts](OPERATIONS.md#logs-request-ids-and-alerts).
- To start it: `bash scripts/media-copy-setup.sh` asks for the bucket and its key and does the rest ([what to bring, and the steps by hand](PRODUCTION-RUNBOOK.md#6-backups-and-restore-drill-15-min--no-owner-yes-needed-matlao-only-timers)). On staging add the word `staging`; the units there are `matlao-media-copy.*`.
