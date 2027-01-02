# matlao.com on its own servers, the work split (M-217)

**State, 29 December 2026: live.** matlao.com runs on these three servers since 18:56 UTC on 29 December, on commit `753f9af`, moved on the owner's typed approval of that commit. The old shared server of the [production runbook](PRODUCTION-RUNBOOK.md) keeps its database and a saved way back until 12 January 2027 and serves nobody. This page is for the operator. It holds no server address, dashboard link or key, because this repository is public (M-013).

The owner chose speed over spare copies: each part has a server's processors and memory to itself. There is no second copy of the database, no takeover and no load balancer. When a server stops, matlao.com stops until it is back. The owner also chose the production Dokploy to manage these servers, like the other projects; the release script of the [runbook](PRODUCTION-RUNBOOK.md) is not used here.

```mermaid
flowchart LR
  V[Visitor] --> C[Cloudflare] -->|https| A
  O[Dokploy, on a server of its own] -.->|releases, backup schedule| A & D & K
  subgraph A["app (d2-8)"]
    H[Traefik, https door] --> W[web] --> P[API, 3 processes]
  end
  subgraph D["database (d2-8)"]
    DB[(PostgreSQL)]
  end
  subgraph K["workers (d2-4)"]
    J[pictures, video, sound, AI] ~~~ B[hourly backup]
  end
  P -->|encrypted, private network| DB
  J -->|encrypted, private network| DB
  B --> S[(Backup at another company)]
```

| Server | Size | Runs | Why there |
| --- | --- | --- | --- |
| app | d2-8: 4 processors, 8 GB | https door, web, API | Pages and API talk to each other for every page, so they stay together. Nothing heavy runs beside them |
| database | d2-8 | PostgreSQL 17 alone | Memory is what makes it fast: 2 GB of its own and about 6 GB counted as cache |
| workers | d2-4: 2 processors, 4 GB | The worker and the hourly backup | A long video never slows a page. A backup and its practice restore don't either |

Members' files are at Backblaze and Cloudflare, not on the servers. The files behind this page: [compose.split.yml](../ops/compose.split.yml), the folder [ops/split](../ops/split/) with the settings lists, the backup and the set-up of a server.

## What was tried

With Dokploy 0.31.13 on three pretend servers on one machine, the real files and an almost empty database, on 28 December 2026:

| Tried | Result |
| --- | --- |
| First install of the three parts | 17, 29 and 14 seconds; each part on its own server |
| A release whose new version cannot start | Refused; the running version went on |
| A release with a backup older than 15 minutes, or with a wrong setting | Refused before anything changed; the message says what to do |
| A later release, and going back to the one before | 11 seconds each. **While the API starts again, some requests fail for a few seconds** (22 of 220 in half a minute) |
| Backup by schedule, with and without a practice restore | Works, and Matlao's alerts hear of it |
| https door | Cloudflare's stand-in gets in, any other address gets 403; www goes to the bare domain |
| Stop and Start in Dokploy | Only that part stops and starts |

Tried again on 28 December after a review, with a real PostgreSQL 17: a connection without encryption is refused; backup, alert and the check for a fresh backup work, and the password is not in the list of running programs; the workers part starts with no worker; the database comes back after a restart and after a crash, with the protection for files in `/tmp` that Ubuntu 24.04 has (`fs.protected_regular=2`; without the repair it did not).

On the real servers with made-up data that was deleted again:

| Measured | Result |
| --- | --- |
| Database called from the app server, 32 at once | 19,764 reads a second; 2,333 mixed transactions a second |
| One read at a time, with the way between the servers | 0.59 ms |
| Way between servers | Connection opened in 0.9 ms; 487 Mbit/s from app, 250 to 280 from workers |
| Disk of the database server | 16,025 random reads and 1,936 confirmed writes a second |

All that data fitted in memory; a database larger than memory is slower.

Matlao itself on the real servers, 29 December 2026:

| Tried | Result |
| --- | --- |
| First start: database, app, workers | 30 seconds, 1 minute 27 seconds, 34 seconds |
| Restart of the database server | Healthy after 29 seconds; the API found it again by itself |
| Load on an empty database, not signed in | No error in about 35,800 requests |
| The move | Saving was off from 18:53 to 18:56 UTC. All 129 tables equal to the last backup; database changes 113 to 122; the app started in 29 seconds on real data |
| After it | Sign-in by the owner; one worker, heard after a minute; a photo uploaded and processed, its draft saved and not public; the shop system answers both servers |
| Way in | https only from Cloudflare: around it there is no answer from outside and 403 on the private network. Two visitors count as two in the sign-in limits |
| Backup | The first by schedule ran at 19:15 in 8 seconds, still in the default folder; the first by schedule in `daily` at 20:15, also 8 seconds. One with a practice restore from the bucket took 16 seconds |

**Not tried:** a published post, a notice to a member, a real payment message, many real visitors, and the way back.

## 1. Servers

In OVHcloud, in the project that Matlao uses, all in one zone and by the hour:

1. A private network `10.78.0.0/24` with DHCP. No gateway is needed: each server has a public address.
2. A security group: from outside only port 22 from the operator's addresses and from Dokploy's server, and port 443 from [Cloudflare's addresses](https://www.cloudflare.com/ips/) for the app server; everything from `10.78.0.0/24`. **This is not optional.** Docker opens ports around the server's own firewall, and Dokploy starts its https door on all three servers.
3. The three servers with Ubuntu 24.04 on both networks. Paste [setup-server.sh](../ops/split/setup-server.sh) as the start script. `/var/log/matlao-setup.log` must end with `set-up finished`.

At Backblaze: a private bucket for the hourly backup with a key of its own. Its removal rule covers **only the folder `daily/`**: hidden after 35 days, deleted 7 days later. So `MATLAO_BACKUP_S3_PREFIX` must be `daily`; in any other folder backups stay for ever. The owner has it ready; its name stays out of this repository. Never put it at OVHcloud: a lost account would take the servers and the backup together.

## 2. Add them to Dokploy

1. Make a key for Matlao alone in Dokploy. Add its public half to `/root/.ssh/authorized_keys` on the three servers **beside** what is there; never replace or remove a key.
2. Add each server with user `root` and **"Enable Docker Cleanup" off**. It is on by default and also removes volumes that no container uses at that moment: a stopped database would lose its data.
3. Run "Setup Server" for each and read its log to the end. Dokploy shows a green mark even when a step failed.

## 3. Settings (the owner types the keys)

- In the Dokploy project "Matlao", under Environment: the settings that matlao.com has now, **with the same keys and passwords**, once for all three parts. The [settings list](reference/SETTINGS.md) says what each one is. These are different:
  - `DATABASE_IP`: the private address of the database server.
  - `?sslmode=no-verify` behind `/matlao` in `DATABASE_URL` and `MIGRATION_DATABASE_URL`. The database refuses a connection without encryption, and the settings check asks for this text. The private network and the passwords, not a certificate, say who is at the other end.
  - Put a value that holds a space, a double quote or a `#` between single quotes. Dokploy cuts a value at `#` otherwise, for example in `ACCESSLOBBY_ACCOUNT_URL`.
  - Leave out `API_PROCESSES` and `WORKER_MEDIA_CONCURRENCY`, or the higher numbers for these servers (3 and 2) are not used.
  - The backup's settings `MATLAO_BACKUP_S3_...` and `MATLAO_BACKUP_PASSPHRASE_FILE=/etc/matlao/backup-passphrase`. The owner makes that file on the workers server, readable only by root, and keeps the passphrase elsewhere too: without it no backup can be opened.
- Three services of the kind Compose, one on each server: source Git with this repository and the branch `production`, **Compose path `ops/compose.yml`** (never the split file: Dokploy rewrites the file it is given and breaks it), automatic releases off. In each one's Environment paste its list from [ops/split/settings](../ops/split/settings/). Each server gets only what its part needs. Take the `#` off a line only when the project has a value for it. **`MATLAO_WORKERS` stays 0 on the workers server until the move**, see section 4.
- The command of each service, under Advanced. `docker` is put in front by Dokploy:

  ```text
  database and workers:
  compose --env-file ops/split/base.env --env-file ops/.env up -d --wait

  app, in one line:
  compose --env-file ops/split/base.env --env-file ops/.env run --rm check
  && docker compose --env-file ops/split/base.env --env-file ops/.env run --rm recovery-point
  && docker compose --env-file ops/split/base.env --env-file ops/.env run --rm migrate
  && docker compose --env-file ops/split/base.env --env-file ops/.env up -d --wait try-api try-web
  && docker compose --env-file ops/split/base.env --env-file ops/.env rm -sf try-api try-web
  && docker compose --env-file ops/split/base.env --env-file ops/.env up -d --wait
  ```

- In the list of the workers part, `MATLAO_BACKUP_S3_PREFIX=daily` instead of the line with the `#`.
- Certificates: a Cloudflare Origin certificate for matlao.com and www.matlao.com, on the app server. Cloudflare must be on "Full (strict)".
- **Port 80 stays closed, so Cloudflare must send http visitors on:** one redirect rule there, for matlao.com and www only (`not ssl and http.host in {"matlao.com" "www.matlao.com"}`, to the same address with https, 301). Without it an old http link waits 20 seconds and ends in error 522, as on 29 December for a few minutes.
- Two schedules of the kind "server" on the workers server, for `bash /etc/dokploy/compose/<name of the workers service>/code/ops/split/backup.sh`: "Matlao backup" at `15 * * * *` with `--no-restore-check` behind it, and "Matlao backup with practice restore" at `45 2 * * *` without it.

## 4. Release and going back

1. The owner approves the commit as always ([Delivery](DELIVERY.md)). Put the branch `production` on it.
2. In the project's Environment change `APP_REVISION`, `MATLAO_API_IMAGE` and `MATLAO_WEB_IMAGE` (with `@sha256:`), and note the three old values.
3. Run the schedule "Matlao backup".
4. Deploy app, then workers. The app part checks the settings, looks for the fresh backup, changes the database, starts the new version beside the running one, and only when that is healthy replaces the running one. A step that fails stops the release and leaves the running version alone.
5. **Going back:** the three old values, a backup, deploy app, then workers. Changes to the database stay.

**Old versions stay on the servers.** [A list](STORAGE.md#lists-of-what-could-go) shows which could go; it removes nothing (M-242).

The part "database" is deployed only when its own settings change. That stops matlao.com for some seconds.

**First start, while the old matlao.com still runs.** The real settings and keys are typed before it, because the settings check refuses staging's. Three rules keep the two sites apart:

- **Only one worker.** Both would have the same keys and could send or charge twice. With `MATLAO_WORKERS=0` the workers part is ready and can make backups, but runs no worker. It becomes 1 in the move, never more.
- **Make and remove nothing** on the new servers: no account, post, upload, order or removal. Both sites write to the same file storage, and the list of removals there is guarded only inside one database.
- `MATLAO_TRAEFIK_ENABLE=true` is safe: visitors go where Cloudflare sends them, and that is the old server.

Deploy database, app, workers, in that order; an empty database needs no backup. Then check, by reading only:

1. The app's own answers and pages, asked for on the app server itself. A call from outside that is not Cloudflare's gets 403.
2. Sign-in as far as it goes: `/api/auth/login` must send to AccessLobby with matlao.com's return address, and AccessLobby's address must answer from the app server. **A whole sign-in can only be tried in the move**, because AccessLobby sends people back to matlao.com, which is still the old server.
3. A read of the shop system, and that the file storage and the mail service answer from the app **and** the workers server.
4. Pages and searches under load. Write the numbers here.
5. A rehearsal with a recent backup of matlao.com, with its time. First remove the app's containers on the app server; one that is only stopped would start on real data after a restart of the server:

   ```bash
   for s in api web; do docker rm -f $(docker ps -aq --filter label=com.docker.compose.service=$s); done
   ```

   Then step 3 of the move below, and only the change of the database, by hand in the app part's folder on the app server:

   ```bash
   cd /etc/dokploy/compose/<name of the app service>/code
   docker compose --env-file ops/split/base.env --env-file ops/.env run --rm migrate
   ```

   Count and compare. **Start no app and no worker on this copy**, and leave the schedules off: the app would send alerts to the real people named in it. Afterwards, on the database server, with `db` from step 3 below:

   ```bash
   db psql -U matlao_admin -d postgres -c 'ALTER DATABASE matlao RENAME TO matlao_copy' \
     && db psql -U matlao_admin -d postgres -c 'ALTER DATABASE matlao_empty RENAME TO matlao' \
     && db psql -U matlao_admin -d postgres -c 'DROP DATABASE matlao_copy' \
     && rm -f <the backup>.dump*
   ```

   The copy is deleted only once the empty database is back in its place. When the second line fails, there is no `matlao_empty`: delete nothing, rename `matlao_copy` back to `matlao` and find out why. The copied file holds real data, so it goes too. Then run the schedule "Matlao backup" and deploy app again. **A second attempt at the move needs the same commands first**, or the rename in step 3 fails. **Never run them once people use the new servers.**

## 5. Move matlao.com (owner yes, in typed words)

About 15 minutes without saving. Before that day the owner gives the new outgoing addresses to the CETECH Medusa team privately. The new servers run the commit of the old one or a **later** one, never an earlier: step 5 then brings the database up to it. The old server is not released first and stays as the way back.

1. On the old server stop the worker, API and web, and its backup timers. Its containers start again by themselves, also after a restart of the server, so that is switched off first. The database goes on for step 2. Write down the time. From here nobody can save.

   ```bash
   old() { for s in api web worker; do docker ps -aq --filter label=com.docker.compose.project=matlao-prod --filter label=com.docker.compose.service=$s; done; }
   systemctl disable --now matlao-prod-backup.timer matlao-prod-backup-drill.timer
   docker update --restart=no $(old) && docker stop $(old)
   docker ps --filter label=com.docker.compose.project=matlao-prod --format '{{.Names}}'   # only the database may be left
   ```
2. Make a last backup there with `scripts/backup.sh`, check its sum, and copy it to the database server.
3. In Dokploy stop the part app; no worker runs yet. On the database server put the backup in, in place of the empty database:

   ```bash
   db() { docker exec -i "$(docker ps -qf label=com.docker.compose.service=postgres)" "$@"; }
   db psql -U matlao_admin -d postgres -c 'ALTER DATABASE matlao RENAME TO matlao_empty'
   db psql -U matlao_admin -d postgres -c 'CREATE DATABASE matlao OWNER matlao_admin'
   db psql -U matlao_admin -d postgres -c 'REVOKE ALL ON DATABASE matlao FROM PUBLIC; GRANT CONNECT ON DATABASE matlao TO matlao_migrator,matlao_runtime'
   # The same restore as scripts/recover.sh, whose own filter decides what may be shown.
   source <(sed -n '/^restore_words() {/,/^}/p' /etc/dokploy/compose/<name of the database service>/code/scripts/recover.sh)
   docker exec -i -e PGOPTIONS='-c log_min_messages=fatal' "$(docker ps -qf label=com.docker.compose.service=postgres)" \
     pg_restore -U matlao_admin -d matlao --exit-on-error --single-transaction < <the backup>.dump 2>&1 >/dev/null \
     | restore_words; echo "restore ended with ${PIPESTATUS[0]}"
   db psql -U matlao_admin -d matlao -c 'ANALYZE'
   ```

   Go on only after `restore ended with 0`; with any other number nothing of the backup was kept. The administrator is the `POSTGRES_USER` of the settings. The backup brings its owners and rights with it.
4. Run the schedule "Matlao backup". Compare the counts of members, posts, orders and payments with the old server.
5. Deploy app, which sets the rights again and brings the database up to date. An alert that the worker has not been heard is expected from here until step 8.
6. In Cloudflare point matlao.com and www to the app server. Leave every other record alone, `_accesslobby-verify` too.
7. Check what needs no worker, and save nothing yet: sign in, for the first time on these servers; signed in and signed out home, explore, a profile, shop and bag. The public addresses stay the same, so AccessLobby's return address and Paystack's webhook need no change. **When something is wrong, this is the last moment for the simple way back.**
8. Check once more that no worker runs on the old server. Set `MATLAO_WORKERS=1` on the workers part and deploy it: it starts at once with reminders, notices and payment checks. Switch both backup schedules on.
9. Check what needs the worker: a post, an upload, one notice, and that Paystack's and Medusa's messages arrive.
10. Make sure that the next hourly backup arrives in the bucket. Then delete the empty database, so that nothing can put it in place of the real one: `db psql -U matlao_admin -d postgres -c 'DROP DATABASE matlao_empty'`.

**Way back, as long as nobody has saved, no payment message has arrived and the new worker has not run:** to see it, stop the part app first, then compare the counts of step 4 and those of comments, follows and messages, and look for new payment messages at Paystack and Medusa. Equal counts are not proof: a changed text does not change a count. When in doubt, treat it as saved.

1. In Dokploy switch both backup schedules off, set `MATLAO_WORKERS=0` and deploy workers, which removes a worker, and stop the part app. A container that is only stopped starts again with its server, so remove the app's on the app server. The next deploy makes them again:

   ```bash
   for s in api web; do docker rm -f $(docker ps -aq --filter label=com.docker.compose.service=$s); done
   ```

   Check on both servers that nothing of Matlao runs, so that there are never two workers.
2. On the old server: `docker update --restart=always $(old) && docker start $(old)` with `old` from step 1, and `systemctl enable --now` for the two timers. When a nightly clean-up there has removed the stopped containers, make them again from the same version and settings, which are still there:

   ```bash
   matlao-deploy-production --yes-production --compose up -d --no-deps api worker web
   ```
3. Point Cloudflare to the old server.

**After that** the old database is behind: repair forward, or put a backup of the new one into the old server the same way. Keep the old server's data for 14 days. Removing it needs the owner's written yes.

## When something breaks

While the API starts again in a release, some requests fail for a few seconds.

| You see | What to do |
| --- | --- |
| A server does not answer | Restart it in OVHcloud. Its containers start by themselves and the others find it again |
| The workers server is away | Pages go on. Uploads and notices wait. **No backup is made**: the alert comes after two and a half hours |
| Dokploy or its server is away | matlao.com goes on. **No backup is made** and no release is possible: the alert comes after two and a half hours |
| A release is refused | Read the end of its log in Dokploy. The version before is still running |
| The database server is lost | Follow [rebuilding the split servers](knowledge/INCIDENT_AND_RECOVERY.md#rebuilding-matlaocom-on-its-split-servers) with the newest hourly backup. **Everything saved since that backup is gone, up to an hour, confirmed orders and payments too.** The owner accepted this on 28 December. |
| The app or workers server is lost | The database is good, so **put no backup in**. Follow the short list for that server in [rebuilding the split servers](knowledge/INCIDENT_AND_RECOVERY.md#rebuilding-matlaocom-on-its-split-servers). The settings are in Dokploy, so its own backup matters; on the workers server are also the passphrase and up to 14 days of backups |
| Pages are slow and the app server's processors are full | A bigger app server, or web and API on two servers. The database and worker need no change |

## Still to do

- Everything under "Not tried".
- The old server: its database, its way back and the proxy file that lets only Cloudflare in stay until 12 January 2027. Removing them needs the owner's written yes that names them.
- A schedule for the second copy of members' files ([media-copy.sh](../scripts/media-copy.sh)): it was never switched on, here or on the old server (TD-70).
- Alerts for a server that is down, through the owner's monitoring (TD-80).
