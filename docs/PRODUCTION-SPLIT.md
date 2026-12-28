# matlao.com on its own servers, the work split (M-217)

**State, 28 December 2026: three servers are running, speed-tested and still without Matlao.** The set-up below was tried with a real Dokploy on three pretend servers. matlao.com still runs on the shared server as in the [production runbook](PRODUCTION-RUNBOOK.md). On 28 December the owner asked for the move in the first free window; it still needs the typed yes to the exact commit. This page is for the operator. It holds no server address, dashboard link or key, because this repository is public (M-013).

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

On the real servers with made-up data that was deleted again:

| Measured | Result |
| --- | --- |
| Database called from the app server, 32 at once | 19,764 reads a second; 2,333 mixed transactions a second |
| One read at a time, with the way between the servers | 0.59 ms |
| Way between servers | Connection opened in 0.9 ms; 487 Mbit/s from app, 250 to 280 from workers |
| Disk of the database server | 16,025 random reads and 1,936 confirmed writes a second |

All that data fitted in memory; a database larger than memory is slower. **Not tried:** Matlao itself on the real servers, real data, visitors' load, sign-in, and the way in from Cloudflare.

## 1. Servers

In OVHcloud, in the project that Matlao uses, all in one zone and by the hour:

1. A private network `10.78.0.0/24` with DHCP. No gateway is needed: each server has a public address.
2. A security group: from outside only port 22 from the operator's addresses and from Dokploy's server, and port 443 from [Cloudflare's addresses](https://www.cloudflare.com/ips/) for the app server; everything from `10.78.0.0/24`. **This is not optional.** Docker opens ports around the server's own firewall, and Dokploy starts its https door on all three servers.
3. The three servers with Ubuntu 24.04 on both networks. Paste [setup-server.sh](../ops/split/setup-server.sh) as the start script. `/var/log/matlao-setup.log` must end with `set-up finished`.

At Backblaze: a private bucket for the hourly backup with a key of its own, rule: remove after 35 days. The owner has it ready; its name stays out of this repository. Never put it at OVHcloud: a lost account would take the servers and the backup together.

## 2. Add them to Dokploy

1. Make a key for Matlao alone in Dokploy. Add its public half to `/root/.ssh/authorized_keys` on the three servers **beside** what is there; never replace or remove a key.
2. Add each server with user `root` and **"Enable Docker Cleanup" off**. It is on by default and also removes volumes that no container uses at that moment: a stopped database would lose its data.
3. Run "Setup Server" for each and read its log to the end. Dokploy shows a green mark even when a step failed.

## 3. Settings (the owner types the keys)

- In the Dokploy project "Matlao", under Environment: the settings that matlao.com has now, **with the same keys and passwords**, once for all three parts. The [settings list](reference/SETTINGS.md) says what each one is. These are different:
  - `DATABASE_IP`: the private address of the database server.
  - `?sslmode=no-verify` behind `/matlao` in `DATABASE_URL` and `MIGRATION_DATABASE_URL`. The way there is encrypted. The private network and the passwords, not a certificate, say who is at the other end.
  - Leave out `API_PROCESSES` and `WORKER_MEDIA_CONCURRENCY`, or the higher numbers for these servers (3 and 2) are not used.
  - The backup's settings `MATLAO_BACKUP_S3_...` and `MATLAO_BACKUP_PASSPHRASE_FILE=/etc/matlao/backup-passphrase`. The owner makes that file on the workers server, readable only by root, and keeps the passphrase elsewhere too: without it no backup can be opened.
- Three services of the kind Compose, one on each server: source Git with this repository and the branch `production`, **Compose path `ops/compose.yml`** (never the split file: Dokploy rewrites the file it is given and breaks it), automatic releases off. In each one's Environment paste its list from [ops/split/settings](../ops/split/settings/). Each server gets only what its part needs. Take the `#` off a line only when the project has a value for it.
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

- Certificates: a Cloudflare Origin certificate for matlao.com and www.matlao.com, on the app server. Cloudflare must be on "Full (strict)".
- Two schedules of the kind "server" on the workers server, for `bash /etc/dokploy/compose/<name of the workers service>/code/ops/split/backup.sh`: "Matlao backup" at `15 * * * *` with `--no-restore-check` behind it, and "Matlao backup with practice restore" at `45 2 * * *` without it.

## 4. Release and going back

1. The owner approves the commit as always ([Delivery](DELIVERY.md)). Put the branch `production` on it.
2. In the project's Environment change `APP_REVISION`, `MATLAO_API_IMAGE` and `MATLAO_WEB_IMAGE` (with `@sha256:`), and note the three old values.
3. Run the schedule "Matlao backup".
4. Deploy app, then workers. The app part checks the settings, looks for the fresh backup, changes the database, starts the new version beside the running one, and only when that is healthy replaces the running one. A step that fails stops the release and leaves the running version alone.
5. **Going back:** the three old values, a backup, deploy app, then workers. Changes to the database stay.

The part "database" is deployed only when its own settings change. That stops matlao.com for some seconds.

**First start:** database, app, workers, in that order; an empty database needs no backup. Before any real data: measure pages and searches under load on these servers and write the numbers here. Check sign-in with AccessLobby's staging client, a read of the shop system and of FLAIROC, email and file storage from the app **and** the workers server, and that a call that does not come from Cloudflare is refused.

## 5. Move matlao.com (owner yes, in typed words)

About 15 minutes without saving. Before that day the owner gives the new outgoing addresses to the CETECH Medusa team privately. The new servers run the commit of the old one or a **later** one, never an earlier: step 5 then brings the database up to it. The old server is not released first and stays as the way back.

1. On the old server stop the worker, API and web, and its backup timers. Write down the time. From here nobody can save.
2. Make a last backup there with `scripts/backup.sh`, check its sum, and copy it to the database server.
3. In Dokploy stop the parts workers and app. On the database server put the backup in, in place of the empty database:

   ```bash
   db() { docker exec -i "$(docker ps -qf label=com.docker.compose.service=postgres)" "$@"; }
   db psql -U matlao_admin -d postgres -c 'ALTER DATABASE matlao RENAME TO matlao_empty'
   db psql -U matlao_admin -d postgres -c 'CREATE DATABASE matlao OWNER matlao_admin'
   db psql -U matlao_admin -d postgres -c 'REVOKE ALL ON DATABASE matlao FROM PUBLIC; GRANT CONNECT ON DATABASE matlao TO matlao_migrator,matlao_runtime'
   db pg_restore -U matlao_admin -d matlao --exit-on-error --single-transaction < <the backup>.dump
   db psql -U matlao_admin -d matlao -c 'ANALYZE'
   ```

   The administrator is the `POSTGRES_USER` of the settings. The backup brings its owners and rights with it.
4. Run the schedule "Matlao backup". Compare the counts of members, posts, orders and payments with the old server.
5. Deploy app, which sets the rights again, then workers.
6. In Cloudflare point matlao.com and www to the app server. Leave every other record alone, `_accesslobby-verify` too.
7. Check signed in and signed out: home, a post, upload, shop, bag, one notice, and that Paystack's and Medusa's messages arrive. The public addresses stay the same, so AccessLobby's return address and Paystack's webhook need no change.
8. Make sure that the next hourly backup arrives in the bucket.

**Way back, before anyone has saved on the new servers:** point Cloudflare to the old server and start its containers. **After someone has saved** the old database is behind: repair forward, or put a backup of the new one into the old server the same way. Keep the old server's data for 14 days. Removing it needs the owner's written yes.

## When something breaks

While the API starts again in a release, some requests fail for a few seconds.

| You see | What to do |
| --- | --- |
| A server does not answer | Restart it in OVHcloud. Its containers start by themselves and the others find it again |
| The workers server is away | Pages go on. Uploads and notices wait. **No backup is made**: the alert comes after two and a half hours |
| Dokploy or its server is away | matlao.com goes on. **No backup is made** and no release is possible: the alert comes after two and a half hours |
| A release is refused | Read the end of its log in Dokploy. The version before is still running |
| The database server is lost | A new server with the same private address and the set-up of step 1, then the newest [hourly backup](knowledge/INCIDENT_AND_RECOVERY.md#the-worst-day-rebuilding). **Everything saved since that backup is gone, up to an hour, confirmed orders and payments too.** The owner accepted this on 28 December. Afterwards compare paid orders with Paystack and Medusa, and run the [removals](knowledge/INCIDENT_AND_RECOVERY.md#after-any-restore-what-was-removed-stays-removed) before opening |
| The app or workers server is lost | A new one with the same private address, steps 2 and 3, then a release. The settings are in Dokploy, so its own backup matters; on the workers server are also the passphrase and two days of hourly backups |
| Pages are slow and the app server's processors are full | A bigger app server, or web and API on two servers. The database and worker need no change |

## Still to do

- The owner's yes to the exact commit, and everything under "Not tried".
- A schedule for the second copy of members' files ([media-copy.sh](../scripts/media-copy.sh)): the present server makes it, these do not yet.
- The restore of a real hourly backup from the bucket, once by hand soon after the move.
- Alerts for a server that is down, through the owner's monitoring (TD-80).
