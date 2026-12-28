# matlao.com on its own servers, the work split (M-217)

**State, 28 December 2026: three servers are running and still empty.** The set-up below was tried on three pretend servers. matlao.com still runs on the shared server as in the [production runbook](PRODUCTION-RUNBOOK.md). Moving it needs the owner's typed yes. This page is for the operator. It holds no server address, dashboard link or key, because this repository is public (M-013).

The owner chose speed over spare copies: each part has a server's processors and memory to itself. There is no second copy of the database, no takeover and no load balancer. When a server stops, matlao.com stops until it is back.

```mermaid
flowchart LR
  V[Visitor] --> C[Cloudflare] -->|https| A
  subgraph A["app (d2-8)"]
    H[https door] --> W[web] --> P[API, 3 processes]
  end
  subgraph D["database (d2-8)"]
    DB[(PostgreSQL)]
  end
  subgraph K["workers (d2-4)"]
    J[pictures, video, sound, AI] ~~~ B[releases, hourly backup]
  end
  P -->|encrypted, private network| DB
  J -->|encrypted, private network| DB
  B --> S[(Backup at another company)]
```

| Server | Size | Runs | Why there |
| --- | --- | --- | --- |
| app | d2-8: 4 processors, 8 GB | https door, web, API | Pages and API talk to each other for every page, so they stay together. Nothing heavy runs beside them |
| database | d2-8 | PostgreSQL 17 alone | Memory is what makes it fast: 2 GB of its own and about 6 GB counted as cache |
| workers | d2-4: 2 processors, 4 GB | The worker; the operator's place for releases and backups | A long video never slows a page. A backup and its practice restore don't either |

Members' files are at Backblaze and Cloudflare, not on the servers. The files behind this page: [compose.split.yml](../ops/compose.split.yml), [Caddyfile](../ops/split/Caddyfile), [setup-server.sh](../ops/split/setup-server.sh), [deploy-production.sh](../scripts/deploy-production.sh).

## What was tried

On three pretend servers on one machine, with the real files and an empty database, on 28 December 2026:

| Tried | Result |
| --- | --- |
| First install, started from the workers server | 24 seconds; each part on its own server; every connection to the database encrypted |
| A later release, with a recovery point and its practice restore first | Works |
| Going back to the release before | Works |
| A release whose https door cannot start | Refused, and the release before is running again, its door too. The first version left the door closed; repaired |
| Backup of the database from the workers server, restored for practice | Works |

**Not tried:** the real servers beyond their first set-up, a real SSH connection between them, real data, load, sign-in, and the way in from Cloudflare.

## 1. Servers

In OVHcloud, in the project that Matlao uses, all in one zone and by the hour:

1. A private network `10.78.0.0/24` with DHCP. No gateway is needed: each server has a public address.
2. A security group: from outside only port 22 from the operator's addresses, and port 443 from [Cloudflare's addresses](https://www.cloudflare.com/ips/) for the app server; everything from `10.78.0.0/24`. **This is not optional.** Docker opens ports around the server's own firewall.
3. The three servers with Ubuntu 24.04 on both networks. Paste [setup-server.sh](../ops/split/setup-server.sh) as the start script, with `ADMIN_ADDRESSES` filled in. `/var/log/matlao-setup.log` must end with `set-up finished`.

At Backblaze: a private bucket for the hourly backup with a key of its own, rule: remove after 35 days. The owner has it ready; its name stays out of this repository. Never put it at OVHcloud: a lost account would take the servers and the backup together.

## 2. Let the workers server reach the other two

As root on the workers server. The private key never leaves it:

```bash
ssh-keygen -t ed25519 -N '' -f /root/.ssh/matlao-release
cat >> /etc/hosts <<< $'<private address of app> matlao-app\n<private address of database> matlao-database'
printf 'Host matlao-app matlao-database\n  User root\n  IdentityFile ~/.ssh/matlao-release\n  ControlMaster auto\n  ControlPath ~/.ssh/%%r@%%h\n  ControlPersist 10m\n' >> /root/.ssh/config
```

Add `/root/.ssh/matlao-release.pub` to `/root/.ssh/authorized_keys` on the other two **beside** what is there; never replace or remove a key. Connect once to each by hand and compare its fingerprint with the one in the OVHcloud console. `ControlMaster` keeps one connection open, because a release sends dozens of short commands.

## 3. Settings (the owner types the keys)

On the workers server only, readable only by root:

- `/etc/matlao/deploy-production.conf` as in the [runbook](PRODUCTION-RUNBOOK.md#3-folders-checkout-and-deploy-settings-5-min--no-owner-yes-needed), with:

  ```bash
  MATLAO_COMPOSE_OVERRIDE=ops/compose.split.yml
  MATLAO_APP_DOCKER=ssh://matlao-app
  MATLAO_DATABASE_DOCKER=ssh://matlao-database
  MATLAO_BACKUP_EXPECT_MINUTES=150
  MATLAO_BACKUP_HOURLY_DAYS=2
  ```

- `/etc/matlao/production.env`: the settings that matlao.com has now, **with the same keys and passwords**, and these changes. The [settings list](reference/SETTINGS.md) says what each one is.
  - `DATABASE_IP`, `CADDY_IMAGE` (as `name@sha256:...`) and, if wanted, the other settings under "split over servers" in [.env.example](../.env.example).
  - `?sslmode=no-verify` behind `/matlao` in `DATABASE_URL` and `MIGRATION_DATABASE_URL`. The way there is encrypted. The private network and the passwords, not a certificate, say who is at the other end.
  - Remove `API_PROCESSES` and `WORKER_MEDIA_CONCURRENCY` if they are there, or the higher numbers for these servers (3 and 2) are not used.
  - Empty `APP_REVISION`, `MATLAO_API_IMAGE` and `MATLAO_WEB_IMAGE`; the first release fills them.

On the app server: `/etc/matlao/tls/origin.pem` and `origin.key`, a Cloudflare Origin certificate for matlao.com and www.matlao.com. Cloudflare must be on "Full (strict)".

## 4. First start, with no visitors

```bash
matlao-deploy-production --sha <commit> --first-install --dry-run
matlao-deploy-production --sha <commit> --first-install --yes-production
```

The release copies its settings files to the other servers and starts each part where it belongs. To look at a part or stop it, end the command with its name; the name chooses the server: `matlao-deploy-production --compose ps api`.

Before any real data: measure pages and searches under load on these servers and write the numbers here. Check sign-in with AccessLobby's staging client, a read of the shop system and of FLAIROC, email and file storage from the app **and** the workers server, and that a call that does not come from Cloudflare is refused.

## 5. Move matlao.com (owner yes, in typed words)

About 15 minutes without saving. Before that day the owner gives the new outgoing addresses to the CETECH Medusa team privately. Both sides run the **same commit**.

1. On the old server stop the worker, API and web, and its backup timers. Write down the time. From here nobody can save.
2. Make a last backup there with `scripts/backup.sh`, check its sum, and copy it to the workers server.
3. On the workers server stop `worker`, `api` and `web`, one command each. Put the backup in, in place of the empty database:

   ```bash
   db() { DOCKER_HOST=ssh://matlao-database docker exec -i matlao-prod-postgres-1 "$@"; }
   db psql -U matlao_admin -d postgres -c 'ALTER DATABASE matlao RENAME TO matlao_empty'
   db psql -U matlao_admin -d postgres -c 'CREATE DATABASE matlao OWNER matlao_admin'
   db psql -U matlao_admin -d postgres -c 'REVOKE ALL ON DATABASE matlao FROM PUBLIC; GRANT CONNECT ON DATABASE matlao TO matlao_migrator,matlao_runtime'
   db pg_restore -U matlao_admin -d matlao --exit-on-error --single-transaction < <the backup>.dump
   db psql -U matlao_admin -d matlao -c 'ANALYZE'
   ```

   The administrator is the `POSTGRES_USER` of the settings. The backup brings its owners and rights with it.
4. Run the migration job (`matlao-deploy-production --yes-production --compose up --no-deps --force-recreate migrate`), which sets the rights again and must end well. Compare the counts of members, posts, orders and payments with the old server.
5. Start `api`, `web`, then `worker`.
6. In Cloudflare point matlao.com and www to the app server. Leave every other record alone, `_accesslobby-verify` too.
7. Check signed in and signed out: home, a post, upload, shop, bag, one notice, and that Paystack's and Medusa's messages arrive. The public addresses stay the same, so AccessLobby's return address and Paystack's webhook need no change.
8. On the workers server install the timers as in the [runbook](PRODUCTION-RUNBOOK.md#6-backups-and-restore-drill-15-min--no-owner-yes-needed-matlao-only-timers), make the backup hourly and make one at once:

   ```bash
   install -D -m 644 /opt/matlao-prod/src/ops/systemd/matlao-prod-split-hourly.conf /etc/systemd/system/matlao-prod-backup.timer.d/hourly.conf
   systemctl daemon-reload && systemctl restart matlao-prod-backup.timer && systemctl start matlao-prod-backup
   ```

**Way back, before anyone has saved on the new servers:** point Cloudflare to the old server and start its containers. **After someone has saved** the old database is behind: repair forward, or put a backup of the new one into the old server the same way. Keep the old server's data for 14 days. Removing it needs the owner's written yes.

## When something breaks

A release pauses saving for a few seconds while the API starts again.

| You see | What to do |
| --- | --- |
| A server does not answer | Restart it in OVHcloud. Its containers start by themselves and the others find it again |
| The workers server is away | Pages go on. Uploads and notices wait. **No backup is made**: the alert comes after two and a half hours |
| The database server is lost | A new server with the same private address and the set-up of step 1, then the newest [hourly backup](knowledge/INCIDENT_AND_RECOVERY.md#the-worst-day-rebuilding). **Everything saved since that backup is gone, up to an hour, confirmed orders and payments too.** The owner accepted this on 28 December. Afterwards compare paid orders with Paystack and Medusa, and run the [removals](knowledge/INCIDENT_AND_RECOVERY.md#after-any-restore-what-was-removed-stays-removed) before opening |
| The app or workers server is lost | A new one with the same private address, then a release. Nothing is kept only there but the settings and two days of backups on the workers server, so the owner keeps the settings file elsewhere too |
| Pages are slow and the app server's processors are full | A bigger app server, or web and API on two servers. The database and worker need no change |

## Still to do

- The owner's yes to the move, and everything under "Not tried".
- The restore of a real hourly backup from the bucket, once by hand soon after the move.
- Alerts for a server that is down, through the owner's monitoring (TD-80).
