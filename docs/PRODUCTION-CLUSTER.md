# matlao.com on three servers (M-217)

**State, 28 December 2026: prepared and rehearsed on pretend servers. Nothing is bought, and matlao.com still runs on the shared server** as in the [production runbook](PRODUCTION-RUNBOOK.md). Buying servers and moving matlao.com each need the owner's yes. This page is for the operator. It holds no server address, dashboard link or key, because this repository is public (M-013).

Three equal OVHcloud d2-8 servers (4 virtual CPUs, 8 GB) in Strasbourg, zone SBG5. Each one runs all of Matlao. When one is lost, the other two go on by themselves.

```mermaid
flowchart LR
  V[Visitor] --> C[Cloudflare] --> L[OVHcloud load balancer]
  L --> N1 & N2 & N3
  subgraph N1[node1]
    W1[web, API] --> D1[(main database)]
    K1[worker, active]
  end
  subgraph N2[node2]
    W2[web, API] --> D2[(copy)]
    K2[worker, waiting]
  end
  subgraph N3[node3]
    W3[web, API] --> D3[(copy)]
    K3[worker, waiting]
  end
  W2 --> D1
  W3 --> D1
  D1 --> D2 & D3
  D1 --> S[(Encrypted copies in another region)]
```

## What runs where

| Part | How it works on three servers | File |
| --- | --- | --- |
| Web and API | On all three at once. The load balancer asks each server every few seconds whether it may get visitors | [health.mjs](../ops/cluster/health.mjs), [Caddyfile](../ops/cluster/Caddyfile) |
| Database | PostgreSQL 17 run by Patroni: one main database and two copies. A save counts once a second server has it. Another copy takes over by itself | [start.sh](../ops/cluster/postgres/start.sh) |
| The vote | etcd. Two of the three servers must agree before another database takes over, so there are never two main databases | [compose.cluster.yml](../ops/compose.cluster.yml) |
| The way to the main database | Matlao always connects to `database`, which leads to the right server | [haproxy.cfg](../ops/cluster/haproxy.cfg) |
| Worker | Started on all three, **one works at a time**. Several payment checks were never proved with two workers, so the others wait for its place | [one-at-a-time.mjs](../ops/cluster/one-at-a-time.mjs) |
| Copies | Every database change goes encrypted to storage in another region, for seven days back, to the minute. The [encrypted backup](PRODUCTION-RUNBOOK.md#6-backups-and-restore-drill-15-min--no-owner-yes-needed-matlao-only-timers) stays too, every hour instead of every six and **at another company**, for the day the whole OVHcloud account is lost | [archive.sh](../ops/cluster/postgres/archive.sh) |

Members' files are not on the servers, so they do not move.

## What the rehearsal showed

[rehearse.sh](../ops/cluster/rehearse.sh) runs the real files on three pretend servers on one machine, with made-up data, while a visitor and a saver knock four times a second. The workflow "Three servers" repeats part of it when these files change and once a month. Results of 28 December 2026:

| What happened | Pages | Saves | Confirmed saves lost |
| --- | --- | --- | --- |
| Server with the main database switched off | at most 0.2 s without an answer | 21 to 29 s without a save (here and on GitHub) | none |
| Its network cut, still running | at most 0.2 s | 18 s | none; it stopped its own database |
| A server lost for good and replaced by an empty one | at most 0.2 s | no pause | none |
| Main database handed over on purpose | no pause | 1.5 s | none |
| A release, one server after another | no pause | no pause | none |

Everything deleted by mistake: the minute before was back beside the live database after 6 to 15 seconds, with a tiny database. A real one takes longer. The commands of [the move](#4-move-matlaocom-owner-yes-in-typed-words) (step 3 to 5) were run there too: the counts were the same before and after. On its own, the web door answered 403 to a caller whose address is not Cloudflare's, also with forged headers.

**Not tested:** real servers, OVHcloud's load balancer and private network, real load, `setup-server.sh`, the real release script and the backup timers on this set-up, and the way in from Cloudflare.

## 1. Order (owner yes: costs money)

In OVHcloud, in the project that Matlao uses, all in SBG5 and by the hour:

1. A private network `10.78.0.0/24` with DHCP, and a gateway of size S.
2. A security group: from outside only port 22, and only from the operator's addresses; everything from `10.78.0.0/24`. **This is not optional.** Docker opens ports around the server's own firewall.
3. Three d2-8 with Ubuntu 24.04 named `matlao-prod-1` to `-3`, on the public and the private network, in one **anti-affinity group**, so that they are not on the same machine. The group can be chosen only when a server is made. Paste [setup-server.sh](../ops/cluster/setup-server.sh) as the start script, with `ADMIN_ADDRESSES` filled in.
4. A load balancer of size S on the private network, with a public address. Port 443, TCP, **PROXY protocol v2**, to port 8443 of the three. Health check: HTTP, port 8081, path `/`, every 5 seconds, 200 is well. Let in only [Cloudflare's addresses](https://www.cloudflare.com/ips/).
5. A private bucket in Gravelines (GRA) for the archive, with a key that reaches only that bucket. Rule: remove after 10 days.

Outside OVHcloud, at Backblaze: a private bucket for the hourly backup, with a key of its own. Rule: remove after 35 days. The owner has an empty bucket and its key ready; its name stays out of this repository. Never put it at OVHcloud: then one lost account takes the servers, the archive and the backup together.

Then on each server read `/var/log/matlao-setup.log`. It must end with `set-up finished`.

## 2. Settings (the owner types the keys)

On each server, both files readable only by root:

- `/etc/matlao/deploy-production.conf` as in the [runbook](PRODUCTION-RUNBOOK.md#3-folders-checkout-and-deploy-settings-5-min--no-owner-yes-needed), with `MATLAO_COMPOSE_OVERRIDE=ops/compose.cluster.yml`.
- `/etc/matlao/production.env`: the settings that matlao.com has now, **with the same keys and passwords**, and these changes. The [settings list](reference/SETTINGS.md) says what each one is.
  - Fill the "three servers" part of [.env.example](../.env.example), and `DATABASE_POOL_MAX=15`.
  - In `DATABASE_URL` and `MIGRATION_DATABASE_URL` replace `@postgres:5432/matlao` by `@database:5432/matlao?sslmode=no-verify`. The way there is encrypted. The private network and the passwords, not a certificate, say who is at the other end.
  - Empty `APP_REVISION`, `MATLAO_API_IMAGE` and `MATLAO_WEB_IMAGE`; the first release fills them.
  - All images as `name@sha256:...`. Main publishes the database image as `ghcr.io/wb-devworld/matlao-postgres:<commit>`; after its first publishing the owner makes that package public in GitHub, like the other two, because it holds no secret.
- `/etc/matlao/cluster/tls/origin.pem` and `origin.key`: one Cloudflare Origin certificate for matlao.com and www.matlao.com, the same on all three. Cloudflare must be on "Full (strict)".

Then compare. The three lines must be the same; the command shows no setting:

```bash
ln -s /opt/matlao-prod/src/scripts/cluster.sh /usr/local/sbin/matlao-cluster
matlao-cluster fingerprint
```

## 3. First start, with no visitors

```bash
matlao-cluster up --yes-production                                    # on all three, within a few minutes
matlao-cluster status                                                 # one Leader, two streaming
matlao-cluster release --sha <commit> --first-install --yes-production   # node1, then node2, then node3
matlao-cluster up --yes-production                                    # on all three again: web door and health
matlao-cluster status                                                 # three times ok; archive: one full copy
```

Before any real data, on these real servers: switch the main one off in OVHcloud and on again, go back to a minute, do one release, and send test load. Write the measured times into the table above. Then check from **each** server: sign-in with AccessLobby's staging client, one read of the shop system and of FLAIROC, email, the file storage, and that a call that does not come from Cloudflare is refused.

Backups, on all three:

```bash
for u in matlao-prod-backup matlao-prod-backup-drill matlao-prod-media-copy; do
  install -D -m 644 /opt/matlao-prod/src/ops/systemd/matlao-prod-cluster.conf /etc/systemd/system/$u.service.d/cluster.conf
done
install -D -m 644 /opt/matlao-prod/src/ops/systemd/matlao-prod-cluster-hourly.conf /etc/systemd/system/matlao-prod-backup.timer.d/hourly.conf
systemctl daemon-reload
```

The backup then runs every hour. An alert comes after two and a half hours without one. The server keeps every copy of two days and then four a day; the bucket keeps all of them for 35 days. **Prove it once by hand** soon after the move: bring the newest copy back from the bucket into an empty database beside the live one, and compare the number of rows of every table; only what was saved since the copy may differ.

Then install and start the timers as in the [runbook](PRODUCTION-RUNBOOK.md#6-backups-and-restore-drill-15-min--no-owner-yes-needed-matlao-only-timers), but only after the move. They do their work only where the main database is.

## 4. Move matlao.com (owner yes, in typed words)

About 15 minutes without saving. Before that day: the addresses that the servers call from are given to the CETECH Medusa team privately, and Matlao runs the **same commit** on both sides.

1. On the old server stop the worker, API and web, and stop its backup timers. Write down the time. From here nobody can save.
2. Make a last backup there with `scripts/backup.sh`, check its sum, and copy it to node1.
3. On all three new servers stop `worker`, `api` and `web`. On the server with the main database put the backup in, in place of the empty one:

   ```bash
   db() { docker exec -i matlao-prod-postgres-1 "$@"; }
   db psql -U matlao_admin -d postgres -c 'ALTER DATABASE matlao RENAME TO matlao_empty'
   db psql -U matlao_admin -d postgres -c 'CREATE DATABASE matlao OWNER matlao_admin'
   db psql -U matlao_admin -d postgres -c 'REVOKE ALL ON DATABASE matlao FROM PUBLIC; GRANT CONNECT ON DATABASE matlao TO matlao_migrator,matlao_runtime'
   db pg_restore -U matlao_admin -d matlao --exit-on-error --single-transaction < <the backup>.dump
   ```

   The administrator is the `POSTGRES_USER` of the settings. The backup brings its owners and rights with it.
4. Run the migration job on that server (`matlao-deploy-production --yes-production --compose up --no-deps --force-recreate migrate`), which sets the rights again and must end well. Compare the counts of members, posts, orders and payments with the old server.
5. Start `api` and `web` on all three, then `worker`. `matlao-cluster status` must say ok three times.
6. In Cloudflare point matlao.com and www to the load balancer. Leave every other record alone, `_accesslobby-verify` too.
7. Check signed in and signed out: home, a post, upload, shop, bag, one notice, and that Paystack's and Medusa's messages arrive. The public addresses stay the same, so AccessLobby's return address and Paystack's webhook need no change.
8. Start the backup timers and make one full backup.

**Way back, before anyone has saved on the new servers:** point Cloudflare to the old server and start its containers. **After someone has saved** the old database is behind: repair forward, or make a backup of the new one and put it into the old server the same way. Keep the old server's data for 14 days. Removing it needs the owner's written yes.

## Every release

One server after another, and only while the other two are well. The script checks that, takes the server out of the load balancer, releases, and puts it back:

```bash
matlao-cluster release --sha <commit> --dry-run
matlao-cluster release --sha <commit> --yes-production      # node1; when it says "serves again", node2, then node3
```

During these minutes old and new versions run side by side on one database. So a migration may only add; a release that removes or renames something needs two steps or a short stop. To go back, run `matlao-cluster release --rollback <file> --yes-production` with the file that each server named.

After Docker or system updates restart one server at a time: `matlao-cluster handover --yes-production` if it has the main database, `drain`, update, restart, `undrain`, then `status`.

## When something breaks

| You see | What to do |
| --- | --- |
| One server does not answer | Nothing at once: the other two serve. Restart it in OVHcloud. It catches up by itself. Start no release until `status` is whole |
| Two servers are away | Pages may still open but nothing is saved, on purpose. Bring one back |
| A server is lost for good | [Replace it](#replace-a-server) |
| Something was deleted or changed by mistake | [Go back to a minute](#go-back-to-a-minute) |
| All three are lost | Three new servers, steps 1 to 3, then the newest copy: the archive (`ARCHIVE_CLUSTER=<the old folder's number>` with `archive.sh back latest`) or the [hourly backup](knowledge/INCIDENT_AND_RECOVERY.md#the-worst-day-rebuilding). Not practised in this form |

### Replace a server

Make the new one like the others, with the same name and private address. On a healthy server:

```bash
etcd() { docker exec matlao-prod-etcd-1 etcdctl "$@"; }
etcd member list                                  # find the lost one's number
etcd member remove <number>
etcd member add node3 --peer-urls=http://<its private address>:2380
```

On the new one set `ETCD_STATE=existing`, then `matlao-cluster up --yes-production` and the release that the others run, with `--first-install`. The database copies itself. Empty `ETCD_STATE` when `status` is whole.

### Go back to a minute

On the server with the main database. The minute is made **beside** the live one, so nothing is lost by trying:

```bash
docker exec matlao-prod-postgres-1 bash /opt/matlao/archive.sh back '2027-01-05 21:05 UTC'
```

It makes the database `matlao_at_20270105210500`. Usually copy only the missing rows from it. Putting it in the place of the live one loses everything saved since, and needs the owner's yes: stop `worker`, `api` and `web` on all three, rename both databases, give the logins their way in (the `REVOKE` and `GRANT` line of step 3 in [the move](#4-move-matlaocom-owner-yes-in-typed-words)), run the migration job, then **run the [removals](knowledge/INCIDENT_AND_RECOVERY.md#after-any-restore-what-was-removed-stays-removed) before opening**. Drop the extra database when done.

## Still to do

- The owner's yes to the servers, then everything under "Not tested".
- An alert when `status` is not whole: today only the [outside check](OPERATIONS.md) and the backup alert would tell. The monitoring team was asked.
- Let several workers share the work, once each payment check is proved safe with two.
