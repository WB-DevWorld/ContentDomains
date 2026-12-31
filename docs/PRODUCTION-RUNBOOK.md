# Production install runbook (matlao.com, M-121)

Launch target: **Saturday 19 December 2026, evening**, invite-only pilot in the three pilot
areas. Production is the isolated Compose project `matlao-prod` on the existing shared
production server (Dokploy + Traefik v3, about 45 other live containers, 4 CPU, 15 GB RAM,
no swap before step 2). Neighbouring apps are never changed (M-121).

This repository is public. **Never write the server's address, SSH key names, dashboard
links, keys or secrets into this file, a commit, a pull request or a chat log** (M-013).
Refer to "the production server".

**State, 27 December 2026.** Production was installed on 18 December 2026 and released again on 19, 24
and 27 December ([releases](knowledge/RELEASES.md)). Steps 1 to 9 are kept for a rebuild. For normal use
go to [later releases](#later-releases). See also [what is untested](#what-is-untested). **Since 29 December
2026 matlao.com runs on [servers of its own](PRODUCTION-SPLIT.md) (M-217); releases, backups and repairs are described
there.** This page is for the old shared server, whose database and way back are kept until 12 January 2027, and for
building a single server again.

**Owner yes.** Steps marked **OWNER YES** change something users or other apps can see,
or spend money. The operator stops, describes the step in one sentence and waits for the
owner to type `yes` in the project thread before running it. Unmarked steps are read-only
or only affect Matlao's own, not-yet-public project.

## Tools

| Tool | What it does |
| --- | --- |
| [ops/compose.production.yml](../ops/compose.production.yml) | Override used with `ops/compose.yml`: project `matlao-prod`, no host ports, only web on the proxy network, memory/CPU caps (postgres 1 GB, api 768 MB, worker 1.5 GB, web 512 MB), log rotation, volume `matlao-prod-postgres-data`, Traefik labels for matlao.com and www (off until step 9). |
| [scripts/deploy-production.sh](../scripts/deploy-production.sh) | Manual release: needs `--sha`, `--yes-production` (or `--dry-run`); CI must be green and the commit on main; pulls CI's published images and pins their digests; runs `check-env --production`; backup + restore check; migrations; api, web, worker; revision check; prints the rollback command. `--compose ...` wraps Compose for this project only. |
| [scripts/check-env.mjs](../scripts/check-env.mjs) `--production` | Required and forbidden settings for production. Prints names only. |
| [scripts/backup-nightly.sh](../scripts/backup-nightly.sh) + `ops/systemd/matlao-prod-backup*.{service,timer}` | Dump every 6 hours, gpg-encrypted, copied to the off-host backup bucket; at 02:30 UTC the same plus a restore drill of the copy read back from the bucket. |
| [scripts/restore-check.sh](../scripts/restore-check.sh) | Restores a dump (or its `.gpg` copy) into a disposable, network-less, memory-capped database and ends with `RESTORE DRILL PASS` or `RESTORE DRILL FAIL`. |
| [scripts/add-swap.sh](../scripts/add-swap.sh) | Idempotent 4 GB swap file, `vm.swappiness=10`, no reboot. |
| [scripts/smoke.mjs](../scripts/smoke.mjs) | Health, revision and anonymous-session checks. |

## Before Saturday (prerequisites, not on the server)

| # | Prerequisite | Who | Done when |
| --- | --- | --- | --- |
| P1 | AccessLobby production is live (M-039) and has a Matlao production client whose redirect is `https://matlao.com/...` | Owner / AccessLobby | Issuer, API URL, client id and secret are in the owner's password manager |
| P2 | Production B2 media bucket and key (private, separate from staging) | Owner | Bucket name and key stored |
| P3 | Off-host backup bucket and key, **separate** from staging and from the media buckets, with a lifecycle rule (for example 30 days) | Owner | Bucket name, endpoint and key stored |
| P4 | Forward Email alias for matlao.com (M-120) | Owner | SMTP URL stored |
| P5 | The release commit is merged to main and CI's `verify`, `containers` and `publish` jobs are green | Agent | Check-runs page is green |
| P6 | Paystack: leave `MATLAO_BILLING_MODE` empty for the first install. Live keys only after the staging test-mode steps pass (M-119) | Owner | Decision noted in the thread |
| P7 | Optional now, needed for R2 media (M-118): production R2 bucket, token and public media host, and `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ZONE_ID` to clear removed photos from the cache (a release stops without them) | Owner | Values stored, or left empty (media then served from B2 + disk copy) |

## Saturday, in order

Times are guides. Each step lists its rollback. Run everything as root on the production
server from `/opt/matlao-prod/src` (a clone of this public repository) unless stated.

### 1. Preflight, read-only (about 15 min) — no owner yes needed

```bash
bash scripts/host-preflight.sh            # disk, memory, Docker, routing network, listeners
docker network ls --format '{{.Name}}' | grep -x dokploy-network   # the proxy network's name
docker ps --format '{{.Names}}' | grep -c .                        # count of running containers
free -g; swapon --show; df -h /
# Resolver and entrypoint names other apps' routers already use (label values only, no secrets):
docker ps -q | xargs docker inspect --format '{{range $k,$v := .Config.Labels}}{{$k}}={{$v}}{{"\n"}}{{end}}' \
  | grep -E '\.(certresolver|entrypoints)=' | sed 's/^.*\.\(certresolver\|entrypoints\)=/\1=/' | sort | uniq -c
```

Write down (in the private operator notes, not in Git): the proxy network name, the
certificate resolver name Traefik uses for the other apps, the entrypoint name for HTTPS
(usually `websecure`), free memory and disk. **Stop if** free disk is under 25 GB or
`MemAvailable` is under 3 GB. Also confirm no container is already named `matlao-prod-*`.

Rollback: nothing changed.

### 2. Swap (2 min) — **OWNER YES** (changes the shared host)

```bash
bash scripts/add-swap.sh --dry-run        # shows what it would do
bash scripts/add-swap.sh                  # 4 GB /swapfile, swappiness 10, kept in /etc/fstab
```

Safe to rerun. Rollback: `swapoff /swapfile`, remove its line from `/etc/fstab` (a dated
backup of fstab is kept), `rm /swapfile /etc/sysctl.d/90-matlao-swap.conf`.

### 3. Folders, checkout and deploy settings (5 min) — no owner yes needed

```bash
install -d -m 0700 /etc/matlao /opt/matlao-prod /opt/matlao-prod/build /opt/matlao-prod/backups /opt/matlao-prod/state
git clone https://github.com/WB-DevWorld/ContentDomains.git /opt/matlao-prod/src
cat > /etc/matlao/deploy-production.conf <<'EOF'
MATLAO_ENVIRONMENT=production
MATLAO_ENV_FILE=/etc/matlao/production.env
MATLAO_SRC=/opt/matlao-prod/src
MATLAO_BUILD_ROOT=/opt/matlao-prod/build
MATLAO_BACKUP_DIR=/opt/matlao-prod/backups
MATLAO_STATE_DIR=/opt/matlao-prod/state
MATLAO_IMAGE_REPO=ghcr.io/wb-devworld
MATLAO_COMPOSE_PROJECT=matlao-prod
MATLAO_COMPOSE_OVERRIDE=ops/compose.production.yml
MATLAO_BACKUP_OFFSITE=s3
MATLAO_BACKUP_KEEP_DAYS=7
EOF
chmod 600 /etc/matlao/deploy-production.conf
install -m 0750 scripts/deploy-production.sh /usr/local/sbin/matlao-deploy-production
install -m 0750 scripts/backup-nightly.sh /usr/local/sbin/matlao-backup-nightly
```

If the GHCR packages are private, `docker login ghcr.io` with a read-only package token
(stored in the owner's password manager, never in this repository).

Rollback: `rm -rf /opt/matlao-prod /etc/matlao/deploy-production.conf /usr/local/sbin/matlao-*-production`.
Do not remove `/usr/local/sbin/matlao-backup-nightly` if a staging copy shares the host (it does not today).

### 4. Environment file with generated secrets (15 min) — no owner yes needed

The generated values are written straight into the root-only file and never printed.
Paste the provider values (P1–P4, P7) with an editor, not on the command line.

```bash
umask 077
gen() { openssl rand -hex 32; }                       # 64 hex characters, no URL escaping needed
admin_pw="$(gen)"; migrator_pw="$(gen)"; runtime_pw="$(gen)"
openssl rand -base64 48 | tr -d '\n' > /etc/matlao/backup-passphrase; chmod 400 /etc/matlao/backup-passphrase
cat > /etc/matlao/production.env <<EOF
NODE_ENV=production
APP_ORIGIN=https://matlao.com
APP_REVISION=
MATLAO_API_IMAGE=
MATLAO_WEB_IMAGE=
POSTGRES_IMAGE=REPLACE_ME_postgres:17-bookworm@sha256:...
POSTGRES_USER=matlao_admin
POSTGRES_DB=matlao
POSTGRES_PASSWORD=$admin_pw
MATLAO_MIGRATOR_PASSWORD=$migrator_pw
MATLAO_RUNTIME_PASSWORD=$runtime_pw
DATABASE_URL=postgresql://matlao_runtime:$runtime_pw@postgres:5432/matlao
MIGRATION_DATABASE_URL=postgresql://matlao_migrator:$migrator_pw@postgres:5432/matlao
AUTH_MODE=accesslobby
ACCESSLOBBY_ISSUER=REPLACE_ME
ACCESSLOBBY_API_URL=REPLACE_ME
ACCESSLOBBY_CLIENT_ID=REPLACE_ME
ACCESSLOBBY_CLIENT_SECRET=REPLACE_ME
ACCESSLOBBY_SESSION_RENEWAL_ENABLED=false
AUTH_ENCRYPTION_KEY=$(openssl rand -base64 32)
MATLAO_SETTINGS_ENCRYPTION_KEY=$(openssl rand -base64 32)
PROMOTION_TOKEN_SECRET=$(gen)
MATLAO_SIGNUP_MODE=invite
MATLAO_INVITES_PER_MEMBER=3
SESSION_LIFETIME_SECONDS=3600
STAFF_SESSION_LIFETIME_SECONDS=3600
AUTH_TRUST_CF_CONNECTING_IP=false
B2_ENDPOINT=REPLACE_ME
B2_REGION=REPLACE_ME
B2_BUCKET=REPLACE_ME
B2_ACCESS_KEY_ID=REPLACE_ME
B2_SECRET_ACCESS_KEY=REPLACE_ME
MATLAO_SMTP_URL=REPLACE_ME
# or, while the host blocks mail ports: FORWARDEMAIL_API_TOKEN=REPLACE_ME (then MATLAO_SMTP_URL may be empty)
MATLAO_MAIL_FROM=Matlao <hello@matlao.com>
MATLAO_BILLING_MODE=
MATLAO_BILLING_PROVIDER=
MATLAO_BACKUP_S3_ENDPOINT=REPLACE_ME
MATLAO_BACKUP_S3_REGION=
MATLAO_BACKUP_S3_BUCKET=REPLACE_ME
MATLAO_BACKUP_S3_PREFIX=matlao-production
MATLAO_BACKUP_S3_ACCESS_KEY_ID=REPLACE_ME
MATLAO_BACKUP_S3_SECRET_ACCESS_KEY=REPLACE_ME
MATLAO_BACKUP_PASSPHRASE_FILE=/etc/matlao/backup-passphrase
MATLAO_PROXY_NETWORK=dokploy-network
MATLAO_CERT_RESOLVER=REPLACE_ME
MATLAO_TRAEFIK_ENTRYPOINT=websecure
MATLAO_TRAEFIK_ENABLE=false
EOF
unset admin_pw migrator_pw runtime_pw
chmod 600 /etc/matlao/production.env
```

Then fill every `REPLACE_ME` with an editor. `POSTGRES_IMAGE`: pull `postgres:17-bookworm`
once and use the digest it reports (`docker inspect --format '{{index .RepoDigests 0}}' postgres:17-bookworm`).
Add the optional settings from [.env.example](../.env.example) that the pilot needs
(alerts webhook, AI keys, R2). **Copy the backup passphrase into the owner's password
manager now**: without it no backup can be restored.

Check (names only, never values; the images and revision are filled by step 5, so those
three lines are expected here):

```bash
node --env-file=/etc/matlao/production.env scripts/check-env.mjs --production   # if node is installed
```

Rollback: delete the two files. Nothing else exists yet.

### 5. Install with no traffic (15 min) — **OWNER YES** (first containers on the shared server)

```bash
SHA=<40-character commit from P5>
matlao-deploy-production --sha "$SHA" --first-install --dry-run       # all checks, no change
matlao-deploy-production --sha "$SHA" --first-install --yes-production
matlao-deploy-production --compose ps
docker stats --no-stream $(docker ps -q --filter label=com.docker.compose.project=matlao-prod)
```

The dry run refuses if CI is not green, the commit is not on main, the images cannot be
pulled, `APP_ORIGIN` is not `https://matlao.com`, billing is `simulate`, or
`check-env --production` finds any problem. Traefik labels are present but disabled, and no
port is published, so nothing is reachable from outside.

Rollback: `matlao-deploy-production --yes-production --compose stop api worker web`. The
database (still empty of users) stays for inspection; to discard the attempt completely,
`--compose down` (keeps the volume) and, only with the owner's yes, `docker volume rm matlao-prod-postgres-data`.

Containers use `restart: always` (M-165). One that you only stopped starts again when Docker
or the server restarts. To keep it away, remove it (it asks first):
`matlao-deploy-production --yes-production --compose rm -s api worker web`. A release does not
make the database container anew, so that one gets the setting by `docker update --restart always`.
After going back to a release from before M-165, do the same for the API, worker and web.

### 6. Backups and restore drill (15 min) — no owner yes needed (Matlao-only timers)

```bash
install -m 0644 ops/systemd/matlao-prod-backup.service ops/systemd/matlao-prod-backup.timer \
  ops/systemd/matlao-prod-backup-drill.service ops/systemd/matlao-prod-backup-drill.timer /etc/systemd/system/
systemctl daemon-reload
systemctl start matlao-prod-backup-drill.service        # first full run now: dump, encrypt, upload, read back, restore
tail -n 30 /var/log/matlao-prod-backup.log               # must end with "RESTORE DRILL PASS ..." and "Backup ... verified"
cat /opt/matlao-prod/state/last-backup-status.txt
systemctl enable --now matlao-prod-backup.timer matlao-prod-backup-drill.timer
systemctl list-timers 'matlao-prod-*'
```

**Gate:** no real member data before a `RESTORE DRILL PASS` line from the copy read back
from the bucket (M-121). Record the elapsed seconds in the tracker.

Rollback: `systemctl disable --now matlao-prod-backup.timer matlao-prod-backup-drill.timer`.

**The second copy of members' files (M-172)** ([what it does](STORAGE.md#the-second-copy-of-members-files)) — **OWNER YES**

The owner makes one private bucket at another provider than the original (chosen on 25 December
2026: Cloudflare R2), with a key that can read and write objects in that bucket only, and keeps the
five values in their password manager: address, region (`auto` at R2), bucket name, key id and secret
key. At R2 the first 10 GB are free and more costs $0.0185 per GB a month (read on 25 December 2026).
Then, as root on the server, from the folder of the running release (`src-<first 7 of the commit>`):

```bash
bash scripts/media-copy-setup.sh
```

It asks for the five values without showing the secret, so they never pass through a chat. It writes
the settings, makes the first copy, installs the nightly job and ends with `SECOND COPY ON`. If the
key or the first copy fails, it puts the settings file back. It restarts nothing, and no release can start until it is done. By hand, once
`MATLAO_MEDIA_COPY_S3_*` are set, the same steps are:

```bash
install -m 0750 scripts/media-copy.sh /usr/local/sbin/matlao-media-copy
install -m 0644 ops/systemd/matlao-prod-media-copy.service ops/systemd/matlao-prod-media-copy.timer /etc/systemd/system/
systemctl daemon-reload
MATLAO_DEPLOY_CONF=/etc/matlao/deploy-production.conf matlao-media-copy --check   # counts only
systemctl start matlao-prod-media-copy.service      # the first copy; its log must end with "File copy verified."
systemctl enable --now matlao-prod-media-copy.timer
```

### 7. Smoke on the internal address (5 min) — no owner yes needed

```bash
matlao-deploy-production --yes-production --compose exec -T web \
  node --input-type=module - http://localhost:3000 --expect-revision "$SHA" < scripts/smoke.mjs
```

Expected: `/`, `/api/health/live` and `/api/health/ready` return 200 with the release SHA,
and anonymous `/api/auth/me` returns 401. Rollback: as step 5.

### 8. First staff role (5 min) — **OWNER YES** (the owner signs in once routing is on; prepare now)

The grant needs the owner's AccessLobby identity, which exists only after their first
sign-in on matlao.com (after step 9). Prepare the command from
[OPERATIONS.md](OPERATIONS.md#initial-staff-role) and run it inside the api image with
the migration URL only.

### 9. Traefik and DNS cutover (15 min) — **OWNER YES**

1. Set `MATLAO_TRAEFIK_ENABLE=true` (and confirm `MATLAO_CERT_RESOLVER`, `MATLAO_PROXY_NETWORK`)
   in `/etc/matlao/production.env`, then recreate only web:
   ```bash
   matlao-deploy-production --yes-production --compose up -d --no-deps web
   ```
2. Point DNS for `matlao.com` and `www.matlao.com` at the production server (the owner's DNS
   account). If Cloudflare proxies the records, set SSL mode to Full (strict); set
   `AUTH_TRUST_CF_CONNECTING_IP=true` only if every request arrives through Cloudflare. It also switches on the limits per connection
   for the waitlist, paid clicks and guest views of Promote (M-193).
3. Wait for the certificate, then from any machine:
   ```bash
   node scripts/smoke.mjs https://matlao.com --expect-revision "$SHA"
   curl -sI https://www.matlao.com/explore | grep -i '^location: https://matlao.com/explore'
   ```
4. Check that the other apps on the server still answer (the operator's own list).

Rollback: set `MATLAO_TRAEFIK_ENABLE=false` and recreate web (same command), and/or put the
DNS records back. No other app's routing is touched.

### 10. Invite-only on, owner's first sign-in (15 min) — **OWNER YES**

1. Confirm sign-up is invite-only: `MATLAO_SIGNUP_MODE=invite` (compose default in
   production) — visiting sign-up without a code must ask for one.
2. The owner signs in at https://matlao.com, then the operator grants the first staff role
   (step 8).
3. In Admin, set the three pilot areas (Madina–Adenta–Haatso–Legon, Spintex–Tema, East
   Legon–Labone–Cantonments) and send the first invites (Admin › Invites; mail needs P4).
4. One real end-to-end check with two accounts: sign in, upload, publish, a second account
   sees it, privacy holds.

Rollback: switch `MATLAO_TRAEFIK_ENABLE=false` (site offline) while keeping data; do not
delete accounts.

### 11. First hours (until Sunday morning) — no owner yes needed

Every 30 minutes for the first 3 hours, then at bedtime and morning:

```bash
matlao-deploy-production --compose ps                      # all healthy, no restarts climbing
docker stats --no-stream $(docker ps -q --filter label=com.docker.compose.project=matlao-prod)
free -m; swapon --show                                     # swap use should stay small
matlao-deploy-production --compose logs --since 30m api worker | grep -ciE 'error|fatal'
cat /opt/matlao-prod/state/last-backup-status.txt          # a 6-hourly backup each 6 h
```

Also watch Admin › Alerts (M-172), Admin › Health, the worker queue and the moderation
queue. Signs to act on: a container restarting, memory near its cap, swap above 1 GB,
other apps slowing, a failed backup.

### Paystack live (later, separately) — **OWNER YES**

> M-150 (23 December): plans are paid through Medusa instead, and production holds no Paystack key of its own. Follow [BILLING-MEDUSA.md](BILLING-MEDUSA.md); the rest of this section applies only if the owner goes back to direct Paystack.

After the test-mode steps in [BILLING-PAYSTACK.md](BILLING-PAYSTACK.md) pass on staging, the
owner sets `MATLAO_BILLING_PROVIDER=paystack`, `MATLAO_BILLING_MODE=live` and `sk_live_` /
`pk_live_` keys, the operator reruns `check-env --production` (it refuses test keys in live
mode) and recreates api and worker with `--compose up -d --no-deps api worker`.

## Later releases

**Not for matlao.com as it is today:** it is released as [its own servers](PRODUCTION-SPLIT.md#4-release-and-going-back) say. On the old
server these commands would start a second Matlao with the same keys. They are for a single server that is built again.

```bash
matlao-deploy-production --sha <new sha> --dry-run
matlao-deploy-production --sha <new sha> --yes-production       # OWNER YES
```

It backs up and restore-checks first, keeps the previous environment file, and prints the
rollback command, for example:

```bash
matlao-deploy-production --rollback /opt/matlao-prod/state/rollback-pre-<short>-<time>.txt --yes-production
```

Rollback restores the previous images; it never reverses a migration or restores a backup
over newer writes ([OPERATIONS.md](OPERATIONS.md#rollback-and-pause)). If a backup is ever put back,
follow [after any restore](knowledge/INCIDENT_AND_RECOVERY.md#after-any-restore-what-was-removed-stays-removed) before opening the site.

## What is untested

- Following this whole page on a new, empty server. The first install was done once, on the
  present one. [Recovery](knowledge/INCIDENT_AND_RECOVERY.md#the-worst-day-rebuilding) was practised
  with made-up data (M-172), which does not cover getting a server, DNS or sign-in.
- Restoring a production backup into production itself. The nightly drill restores the newest
  copy into a throwaway database and was recorded as passing on 19 December.
- The production dry run does not run the waiting migrations. They run for the first time in the
  release, after a backup. A rehearsal on 23 December ran them on a database made at production's version.
- Bringing members' files back from the second store at their real size.
