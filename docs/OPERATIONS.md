# Operations and release runbook

This runbook began on 9 December as configuration work for the approved hosts.
Staging and production have since been installed; [releases](knowledge/RELEASES.md) and the
[production runbook](PRODUCTION-RUNBOOK.md) say what runs now. The owner reports that Cursor has SSH access;
use the corrected administrator accounts and per-host keys in [WINDOWS-SSH.md](WINDOWS-SSH.md).
The current [staging setup record](STAGING-SETUP-RECORD-2026-12-09.md) takes
precedence over the initial routing recipe below. Never run
destructive reset, volume removal, a blanket Docker prune, or a database restore
over the application database as part of a routine deployment.

## Environment isolation

Create separate Dokploy Compose applications on the staging and production
servers. Use separate database volumes, passwords, encryption keys, AccessLobby
clients and B2 buckets/application keys. Shop staging is
staging-headless.matlao.com; it must never point to the production shop database.

ops/compose.yml publishes no host ports. Route the web service at container port
3000 using Dokploy's domain configuration and HTTPS certificate management.
Attach it to the existing dokploy-network. Only the web service is on that
routing network; API and PostgreSQL stay on their project network.

The Next.js image builds its same-origin /api rewrite to http://matlao-api:3001.
Changing INTERNAL_API_ORIGIN after that image is built does not change a
build-time rewrite; rebuild if service naming changes. The API service retains
the Compose name api but advertises the distinct matlao-api alias only on its
private project network. The web service must resolve that alias there; it must
not resolve a generic api service on the shared dokploy-network.

For the reported first staging deployment, preserve the old image and
compose.routing.yml together as the rollback configuration. Read that override
before retiring it: preserve any required router labels, access controls and
other unrelated settings in the normal deployment definition. Replace only its
fixed-IP/extra_hosts workaround after the new web image and network alias are
verified. A container restart is not sufficient evidence: recreate the API and
verify the same web container still reaches Matlao at the new address. See
[staging continuation](STAGING-NEXT-STEPS.md).

Check the existing host's routing network, resources and applications with
scripts/host-preflight.sh. Do not replace the shared reverse proxy or reuse
another app's database/volume.

## Secrets and release values

Map .env.example into the protected deployment environment, not Git.
Set MATLAO_ENV_FILE to that absolute protected path. From the repository root,
use docker compose --env-file "$MATLAO_ENV_FILE" -f ops/compose.yml for deployment
commands. For example, the staging operator may use /etc/matlao/staging.env;
that path is an example, not a secret file already created by this work.
Run scripts/check-env.mjs with --publishing before opening uploads. The checker
validates shape only; live provider calls must still pass.

Required for login:
NODE_ENV=production, APP_ORIGIN, DATABASE_URL, AUTH_MODE=accesslobby,
ACCESSLOBBY_ISSUER, ACCESSLOBBY_API_URL, ACCESSLOBBY_CLIENT_ID,
AUTH_ENCRYPTION_KEY and the registered client secret when applicable.
Optional: ACCESSLOBBY_ACCOUNT_URL, the https address of AccessLobby's member account
page. Account › Settings links to it for name, email and password; unset hides the link.
AI keys in admin settings (M-046): set MATLAO_SETTINGS_ENCRYPTION_KEY (32 random bytes,
base64, e.g. `openssl rand -base64 32`) once in the environment file shared by the API and
worker, then recreate both. Admins then save OpenAI and Anthropic keys and the automatic
articles switch in Admin > Keys; a value saved there wins over OPENAI_API_KEY,
ANTHROPIC_API_KEY and MATLAO_AUTO_ARTICLES, which stay as the fallback. Losing or changing
that key makes saved keys unreadable (the page says so); admins then save them again.
Migration 0030 adds platform_secrets.

Session length (M-045): SESSION_LIFETIME_SECONDS (default 3600, at most 2592000 = 30
days) is the members' limit and needs renewal on plus an AccessLobby idle and maximum
session at least as long; raise it only after AccessLobby confirms that. Staff powers end
STAFF_SESSION_LIFETIME_SECONDS (default 3600, maximum 3600; up to 28800 on a staging origin
only, M-097) after the last password entry.
Payout details and admin plan changes need a password entry within
REAUTH_MAX_AGE_SECONDS (default 900). A check made for a deletion can be used within the same time; how often
members are asked is their own choice (M-219, migration 0167). Migration 0029 adds the password-check sign-in.

ACCESSLOBBY_SESSION_RENEWAL_ENABLED defaults false. Work-preserving sign-in and
upload recovery work independently. Enabling online renewal requires the existing
client's live rotation/replay qualification; see SESSION-UPLOAD-RECOVERY.md. Keep
that flag false during the initial recovery cutover. Apply additive migrations
before the matching API, and deploy its worker too so accepted object VersionId
pins are honored. Do not replace only the web image for this repair.

Generate AUTH_ENCRYPTION_KEY from 32 cryptographically random bytes and store it
directly in the secret manager. Do not rotate it without a session invalidation/
key-rotation plan.

Database administration, migrations and application requests use separate
credentials. The API and worker receive only the restricted runtime connection;
they must not receive POSTGRES_PASSWORD or MIGRATION_DATABASE_URL. The migration
job receives the migration connection. Runtime access to staff_roles and
schema_migrations is read-only. The initial staff-grant CLI uses the protected
MIGRATION_DATABASE_URL and must be run by an authorized server operator.

The bootstrap administrator is matlao_admin by default. On a new empty volume,
ops/init-database.sh creates distinct matlao_migrator and matlao_runtime logins.
Use three different generated passwords of at least 32 characters; the URL
passwords must match MATLAO_MIGRATOR_PASSWORD and MATLAO_RUNTIME_PASSWORD after
percent decoding. The migration job applies schema changes and runtime grants.
API/worker startup checks the actual runtime role and protected table privileges.
An existing volume without the role-isolation marker stops for operator review;
never delete its data or manufacture the marker to bypass this check.

Required for media:
B2_ENDPOINT, B2_REGION, B2_BUCKET, B2_ACCESS_KEY_ID, B2_SECRET_ACCESS_KEY.

Set MATLAO_API_IMAGE and MATLAO_WEB_IMAGE to tested image@sha256 references,
not latest. Set APP_REVISION to the source SHA. Pin POSTGRES_IMAGE to a tested
PostgreSQL 17 digest before production. Record all three image identities.

Plan allowances live in Admin > Plans (M-052): storage, active products and
services, services attached to others' posts, organisation team seats, biography
length and the monthly numbers of articles, narration minutes and videos are enforced from there. MEDIA_STORAGE_QUOTA_BYTES, when set, is a
server-wide storage ceiling below any plan (compose keeps 1 GiB by default; raise
or clear it when larger plans should get their full storage). The old
MATLAO_ATTACHMENT_LIMIT_* variables are no longer read. Extra seats can be
bought from an organisation's wallet once the owner puts them on sale (M-156, off by default). Months are UTC calendar months.

## Backblaze provisioning

Create independent **private** B2 buckets for staging and production. Use
separate restricted application keys; the B2 master key is not supported by the
S3-compatible API. Match region and the exact S3 endpoint returned by Backblaze.
The S3 access key ID is the B2 application key ID; the secret is the application
key. Read the running key's actual capabilities and bucket/prefix restrictions
with [v4 b2_authorize_account](https://www.backblaze.com/apidocs/b2-authorize-account)
using its protected environment. Record only allowed restrictions/capabilities,
expiry and endpoint; never print credentials, the full response or its token.
The console's Read and Write label is not a complete permission readback.

The API uses PutObject, HeadObject, CopyObject, GetObject and DeleteObject; the
worker uses GetObject, PutObject and DeleteObject. Neither path lists buckets. The
worker also keeps small files under removals/ (M-166); no lifecycle rule may delete them.
These object paths need readFiles/writeFiles; permanent version deletion also
needs deleteFiles. They do not need bucket-administration capabilities.
Test those actual operations before adding permissions: listAllBucketNames is
needed when a restricted key uses S3 List Buckets, and some tools request it
during setup; it is not an automatic requirement for these direct object paths.
See [Backblaze's access-control mapping](https://www.backblaze.com/docs/cloud-storage-map-iam-policies-and-s3-acls-to-backblaze-b2-access-controls).

Use a separate operator credential for bucket CORS and lifecycle administration.
Bucket-only scope does not prove that a key lacks bucket-administration
capabilities: Backblaze's [current application-key guide](https://www.backblaze.com/docs/cloud-storage-application-keys)
and older S3 capability guidance differ on writeBuckets. Inspect actual granted
capabilities; if unnecessary administration is present, verify a narrower
replacement before retiring the old key. Do not change bucket settings merely
to test whether the runtime key can do so.

The bucket must stay private because B2 does not provide independent per-object
public/private ACLs. Matlao issues short-lived signed URLs after checking actual
public use, ownership or a narrowly scoped audited staff review grant.

Configure bucket CORS for the exact environment's app origin, browser PUT and
GET/HEAD, the Content-Type request header and any headers actually present in the
SDK's generated signed request. Expose ETag if needed for diagnostics. Do not
solve a failed upload by making the bucket public or adding wildcard credentials.
Validate the browser's preflight and the actual PUT from the staged domain.

Uploads that were started and never finished can be [listed](STORAGE.md#lists-of-what-could-go) without changing anything (M-242).
Read that page before setting the rule below: a file in `incoming/` arrived completely, and its owner can still resume it.

An incoming/ prefix lifecycle may expire abandoned temporary uploads after the
reservation window plus a generous buffer (for example one day). Do not apply
that rule to originals/ or rendered/. Read back the effective rule; the code's
cleanup comment does not establish that it exists. Current DeleteObject calls
omit VersionId, which [inserts a delete marker](https://www.backblaze.com/apidocs/s3-delete-object)
rather than removing retained bytes. Decide hidden-version retention and backup
policy explicitly. For disposable acceptance objects, record keys and returned
version IDs and clean up only those exact test versions with an appropriate
credential. A successful delete or subsequent 404 does not prove reclamation.
Object versions and generated renditions incur provider storage even when the
user quota charges a single original. A deleted file stops counting at once
(M-186), so what the provider holds and bills can be more than the sum of the
members' meters until hidden versions are cleared. If the API stops between
recording a deletion and clearing the store, those files are neither cleared nor queued.

Completed uploads are copied to server-only original keys, decoded in a worker,
and served through safe renditions. The browser cannot overwrite the original
through its old upload URL. Failed/expired rows conservatively retain their
quota until the member deletes them or an operator verifies the associated objects are removed; there is
no invented automatic garbage collector or arbitrary data deletion.

Qualification must include: real image/audio/video upload, expired URL, foreign
account completion, wrong byte length, invalid media, interrupted upload, restart,
private recording access, public-use access and CORS. Simulated S3 tests do not
substitute for these checks.

### Caps and the photo copy

Backblaze **Caps & Alerts** stop every download once a daily cap is reached, and then no
photo shows anywhere (staging, 16 December 2026: "download bandwidth or transaction (Class B)
cap exceeded"). Caps reset at midnight GMT. Keep the download and Class B caps above a day's
normal use and turn on the alert e-mails.

To keep Backblaze traffic low, the API keeps a copy of each photo and clip still it serves in
`MATLAO_MEDIA_CACHE_DIR` (compose default `/tmp/matlao-media-cache`, capped by
`MATLAO_MEDIA_CACHE_MB`, default 1024) and fetches a file from Backblaze only the first time.
Access is still checked on every request. Set `MATLAO_MEDIA_CACHE_DIR=` (empty) to go back to
a signed redirect for every view. Clips and voice notes always use the redirect. A deploy
recreates the container, which empties the folder.

The same folder holds small copies of the shops' product photos (M-229). The API makes them with ffmpeg,
one at a time, when somebody first asks for one, and again each week. While that fails, takes
longer than 2.5 seconds, or `MATLAO_SHOP_PICTURES=off` is set, members get the shop's own photo. A site
that does not answer is left alone for ten minutes.

### Public media on Cloudflare R2 (M-118)

Public photos, clip stills, clips and voice notes can be served from a Cloudflare R2 bucket at a
fixed media host, cached for a year by browsers and Cloudflare, instead of an API request per
view. Rendered files have unique names, so a copy never goes stale. Off until all five R2
settings are set; with them empty the B2 signed links and the disk copy above work as before.

1. **Bucket.** In Cloudflare R2, create a bucket (for example `matlao-media`; a separate one for
   staging). Leave public access through `r2.dev` off.
2. **Custom domain.** In the bucket's settings, connect the custom domain `media.<domain>`
   (staging: `media-staging.<domain>` or similar) in the zone that serves Matlao.
3. **Cache rule.** In the zone, Caching › Cache Rules: for hostname equals the media host,
   *Eligible for cache*, Edge TTL 1 year (or "use cache-control header", which is
   `public, max-age=31536000, immutable`), Browser TTL respect origin. Turn on Tiered Cache
   (Caching › Tiered Cache, Smart Tiered Caching).
4. **Keys.** R2 › Manage API tokens: an *Object Read & Write* token limited to this bucket gives
   `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`; the S3 endpoint is
   `https://<account id>.r2.cloudflarestorage.com` (`R2_ENDPOINT`). A separate API token with
   *Zone › Cache Purge* on the zone gives `CLOUDFLARE_API_TOKEN`; the zone's ID is
   `CLOUDFLARE_ZONE_ID`. Without these two, removed files are still deleted from R2 but their
   cached copies expire on their own; the worker logs `media_edge_purge_skipped`.
   matlao.com's release check refuses R2 without them.
5. **Settings.** In the protected env file set `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`,
   `R2_SECRET_ACCESS_KEY`, `MATLAO_MEDIA_PUBLIC_BASE_URL=https://media.<domain>`,
   `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID` (never in this repository), and recreate the API
   and worker. Optional `MATLAO_MEDIA_BACKFILL_BATCH` (default 200) sets how many existing files
   the backfill queues at a time.
6. **Check.** The worker records `platform_settings` `media_edge` `{enabled:true}` and backfills
   (`media_edge_backfill` shows its cursor and `done`). `media_placements` lists copies. A public
   post's feed answer then carries `https://media.<domain>/rendered/...` addresses; make it
   private and within seconds the address returns 404 and the feed is back on `/api/media/`.

The web CSP already allows `https://*.matlao.com` for images and media; a media host on another
domain needs `MATLAO_MEDIA_PUBLIC_BASE_URL` at web build time. To turn the feature off, empty the
settings and recreate the API and worker; copies stay in the bucket until it is emptied.

## Deploy

1. Select a verified source revision and both matching image digests.
2. Back up the existing database; ensure an off-host copy and recent restore
   result exist. On an empty first deployment, record that there is no user data.
3. Supply protected environment settings and map the web domain.
4. Pull the selected images. Compose's migrate service applies ordered,
   checksummed SQL migrations before API/worker startup.
5. Start the stack. Check API readiness, worker outcomes and the deployed
   APP_REVISION. Run node scripts/smoke.mjs https://staging.matlao.com.
6. Perform the real login, library, publishing and two-user checks from the
   handoff. Then promote the same application digests to production with its
   distinct environment.
7. Record evidence and observe errors before inviting more users.

The HTTP smoke check verifies listener/database/anonymous boundaries only.
It does not prove AccessLobby registration, storage, CORS, email or content
correctness.

## Automatic staging deployment and nightly backup (M-038)

Staging deploys itself. Every five minutes `matlao-staging-deploy.timer` runs the
installed copy of [deploy-staging.sh](../scripts/deploy-staging.sh). It:

1. reads `origin/main` from the public repository and stops if staging already runs it;
2. stops unless GitHub reports `verify`, `containers (api)` and `containers (web)` green
   for that exact commit;
3. takes a backup, checks its SHA-256 and restores it into a throwaway container;
4. builds both images from the exact commit into the local registry, or with
   `MATLAO_IMAGE_SOURCE=github` downloads the ones GitHub built for it ([off until the owner says yes](STORAGE.md#lists-of-what-could-go), M-242);
5. records a rollback file, switches the image digests and `APP_REVISION`, lets the
   migrate service run, and waits for API and web health;
6. confirms both health endpoints report the new revision, otherwise restores the
   previous environment file and images.

It needs no credentials in GitHub and refuses any environment except staging.
Host settings are in `/etc/matlao/deploy.conf` (paths only, no secrets). The log is
`/var/log/matlao-staging-deploy.log`; the last outcome is in
`/opt/matlao/staging/last-deploy-status.txt`. Run it by hand with
`matlao-deploy-staging --dry-run` or `--sha <commit>`. A failed migration is not undone
by the rollback; use the recorded recovery point only after a person has reviewed it.

A commit whose release failed is listed in `failed-revisions` in the state folder and the
timer does not try it again; one that keeps stopping before the switch (backup, restore
check or build) is given up after three attempts (`deploy-attempts`). A commit with no CI
checks at all shows `ci=none` in the status file and waits for the next merge. A `Verify and package` run started by hand does not count (M-172): only what the merge itself started does. To re-run it, open the merge's own run on GitHub and choose Re-run. After a
successful release the script keeps the three newest build folders and Matlao image tags
(`MATLAO_KEEP_RELEASES`, at least 2, always including the running and previous release).
Blobs in the local registry are not garbage-collected; watch free disk space, and see
[Storage on the servers](STORAGE.md) before removing anything there or running Docker commands by hand (M-160).
A release does not start with less than `MATLAO_MIN_FREE_MB` (4,000) free; the status file
then says "waiting for disk space", and the timer tries again by itself once there is room.

`matlao-backup.timer` runs [backup-nightly.sh](../scripts/backup-nightly.sh) at 02:30 UTC:
dump, checksum, restore check and, once `MATLAO_BACKUP_COPY_CMD` is set, an off-host copy.
Nothing is deleted until `MATLAO_BACKUP_KEEP_DAYS` (at least 7) is set (M-039). Until an
off-host copy exists, backups live only on the staging host. Leave it unset on staging until
rule 4 in [Storage on the servers](STORAGE.md) is met: it deletes by age alone, and would also remove the
backup that belongs to a kept release.

Install or update, as root on the staging host, from the reviewed checkout:

```bash
install -m 0750 scripts/deploy-staging.sh /usr/local/sbin/matlao-deploy-staging
install -m 0750 scripts/backup-nightly.sh /usr/local/sbin/matlao-backup-nightly
install -m 0644 ops/systemd/matlao-backup.* ops/systemd/matlao-staging-deploy.* /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now matlao-staging-deploy.timer matlao-backup.timer
```

The two scripts were installed again on staging on 26 December 2026 at 13:48 UTC, from `eada998`. A
release is now judged only by the workflow runs that its own merge started. Production
got both on 27 December 2026 at 20:30 UTC, from `d4d79da`.

A container that Docker restarts after a crash needs `restart: always`. A new value in a compose
file reaches only containers that are created again; `docker update --restart always <name>` sets
it at once, without a restart. The staging registry and tunnel are not in `ops/compose.yml`, so
**set it again whenever one of them is recreated** (set on 26 December 2026).

Production is never deployed by these units. Since 29 December 2026 it runs on three servers
of its own, released through Dokploy after the owner's approval and backed up every hour:
[own servers](PRODUCTION-SPLIT.md) (M-217). Before that, and for a single server, it received the same image digests
through a manual, approved release: [scripts/deploy-production.sh](../scripts/deploy-production.sh)
with `ops/compose.production.yml`, encrypted off-host backups every 6 hours with a nightly
restore drill (`ops/systemd/matlao-prod-backup*`), and the ordered steps in the
[production runbook](PRODUCTION-RUNBOOK.md) (M-121).

## Initial staff role

The owner must first sign in with the intended, verified AccessLobby identity.
Identify that exact local identity UUID from the authenticated session and
confirm it belongs to the intended person. An operator with protected database
access can use scripts/grant-review-role.mjs; it creates an audit record. The role is
`admin`, `moderator`, `account_manager` (switching into curated accounts, M-022), or one
of the narrower roles `finance`, `campaigns` and `shop` (M-146; what each may do is in
`apps/api/src/auth/staff-duties.ts`). One person can hold several.

```bash
node --env-file=/protected/path/.env scripts/grant-review-role.mjs IDENTITY_UUID admin "Owner approved initial Matlao review access"
```

In a one-off container the script must be mounted at `/app/scripts/`, on the project's internal
network, and be readable by the container's `node` user; otherwise it stops before writing
anything (seen on staging, 30 December 2026).

There is no public grant endpoint, email-name shortcut, paid-plan admin privilege
or browser-local role switch. Reload the session to display the actual staff
capability. Keep this grant independent from personal/organization plan benefits.

## Backup and restore

scripts/backup.sh creates a custom-format PostgreSQL dump and SHA256 checksum.
Use encrypted storage and a separate restricted backup destination off the app
host. Retain several recovery points. Database backups alone do not back up
media objects; protect B2 object availability/version history and record the
database-to-object relationship.

Copy a backup back from its off-host destination and run scripts/restore-check.sh.
It restores into a disposable, network-isolated PostgreSQL container and removes
that container on exit. It never restores over the application database.
Record elapsed time, migration identity, row counts and an authorized sample
read. Protect restored sessions/private records as carefully as production.

A restored database is older than what members and staff removed since. Before it serves
anyone, run node dist/removals.js, which removes the same things again
([after any restore](knowledge/INCIDENT_AND_RECOVERY.md#after-any-restore-what-was-removed-stays-removed), M-166).

A reasonable launch operating target is daily off-host DB backups with a
measured restore time; it is not an evidence-backed recovery guarantee until
the drill succeeds. Add more frequent point-in-time recovery when the traffic
and accepted recovery objective require it.

## Rollback and pause

Keep the previous accepted application digests. Prefer additive database changes
that work with old and new app versions. If a release fails, stop new feature
activation and restore the previous compatible web/API images. Do not
automatically reverse a migration or restore a backup over newer user writes.

Before any incompatible schema change, document a forward fix and a recovery
decision. A backup is a last-resort recovery path with an explicit data-loss
boundary, not the default rollback mechanism.

If development pauses, retain the running accepted images, protected environment,
schema history, backup schedule, staff access, moderation/report queue, support
contact, secret-rotation ownership and a documented way to export user data.
Members can download their data, and delete a personal account, themselves in Settings
(M-063). Deletion takes 30 days. An organisation's owners hide or close its page there too (M-244). The worker
erases the text of deleted things every hour (M-177); how long the sign-in name and email stay is
set in Admin › Limits, under Deleted accounts, and nothing brings erased text back.

Somebody who is not a member can ask Matlao to remove a name and number that a member saved to
invite them (M-216, privacy notice section 13). No staff page shows contacts. After checking that
the number is theirs, an operator removes it from every account's contacts, with the number as
digits and its country code:

```sql
DELETE FROM account_contacts WHERE whatsapp_number = '<digits>';
```

Answer the person without saying who had saved it. A backup put back later can bring it back, so
keep the request until older backups are gone and run it again after a restore.

## Watch

Monitor API error rates, database connections/disk, container restarts, worker
queue age, failed/blocked jobs, pending uploads, source-review age, unread reports
and notification failures. Never log tokens, cookies, private recordings or
private context. Keep job IDs and safe diagnostic categories for support.

High-priority failures are unauthorized access, login/admission failures,
unbounded jobs/storage, missing user data and a public/private mismatch.
Money services stay disabled until their payment and refund state machines,
idempotent callbacks and reconciliation have their own evidence.

## Logs, request ids and alerts

Every API response carries an `X-Request-Id` header (M-067). The API keeps an incoming
`X-Request-Id` only when it is 8–64 letters, digits or hyphens; otherwise it makes a new
one. A 5xx answer also returns it as `reference`, and the app shows "Reference: <id>"
under the error, so a member can quote it to support.

Log lines are one JSON object each, on the containers' stderr:

- API `request_failed` (level `error`): one per 5xx, with `requestId`, `method`, `route`
  (the route pattern, such as `/api/posts/:id`, or the path without its query string),
  `status`, `error` (the error's name), `message` (shortened, emails and tokens removed)
  and `revision` (`APP_REVISION`).
- API `slow_request` (level `warn`): one per request slower than 5 seconds, with the same
  route fields, `status` and `durationMs`.
- Worker `job_failed` (will retry), `job_blocked` (waiting for settings) and
  `job_failed_permanently`, with `jobId`, `kind`, `attempts`, `category` and a short
  error (level `warn` when a member's own file was refused, else `error`);
  `worker_crashed` (level `fatal`) when the loop itself stops. The worker's
  existing heartbeat for Admin settings is unchanged.

Bodies, cookies, headers, query strings, emails and tokens are never logged. To find a
member's reference:

```sh
docker compose -p matlao logs --since 24h api | grep '<reference>'
docker compose -p matlao logs --since 24h api | grep '"event":"request_failed"'
docker compose -p matlao logs --since 24h worker | grep '"event":"job_failed_permanently"'
```

The worker's lines carry the same `revision`: Compose passes `APP_REVISION` to both.

**Alerts (M-172).** Since M-172 Matlao watches itself. Every minute the API and the worker each
write that they run, and whichever comes first looks for faults:

| Fault | When it is told |
| --- | --- |
| The API or the worker has stopped | No word for 3 minutes. Either one tells about the other |
| The worker's regular round has stopped | No full round for 20 minutes |
| A release failed, was put back, or waits for disk space | At once |
| A backup failed or did not run | At once; or nothing for 26 hours on staging, 2 and a half hours in production |
| The second copy of members' files failed or did not run | At once; or nothing for 26 hours |
| Background work waits | A job has been ready for 20 minutes |
| A regular payment check, or the hourly erasing of deleted text, fails | From the second time in a row |
| A payment needs a person, or a shop order or Promote campaign waits for a refund | When one appears, and again when there are more |
| A booking refund failed, has waited an hour for the payment provider, or was accepted there 14 days ago and is still not paid out | The same |
| The other site (matlao.com or staging) does not answer, is not ready, has stopped watching itself, or has a fault that reached nobody | At the fourth look in a row, so after three to four minutes. A release takes less |
| An address or phone did not take the last message | Through the ones that work |

Each fault is told once, again when it grows and once a day while it lasts, and once when it is
over. Who is told is set in **Admin › Alerts**: up to five email addresses and a phone topic of
the free app ntfy. "Send a test" there goes the whole way a real fault goes. A topic works like
a password. **While nobody is named** and the server has no webhook, the admins (at most five) are told at their
own email address if this server can send email, so a fault is not lost before someone fills in the form. The page says so. Alerts never hold names, amounts or references. The page also shows what each part
last said. The code is `apps/api/src/alerts/`; the tables are `ops_signals` and `ops_faults`.

The release, backup and file copy scripts report through [scripts/signal.sh](../scripts/signal.sh),
which writes one row in the database. Those scripts are installed on the server by hand, so
install them again when they change (the commands are in the sections on
[staging](#automatic-staging-deployment-and-nightly-backup-m-038) and in the
[production runbook](PRODUCTION-RUNBOOK.md)). The versions of M-172 are on staging since 26 December
and on matlao.com since 27 December 2026.

`MATLAO_ALERT_WEBHOOK_URL` in the protected environment file is one more channel: an https
incoming-webhook address (Slack, Mattermost, Discord, or an `ntfy` host). It gets the same
alerts. All channels also get, as before, at most one alert every 10 minutes for each kind of
5xx answer and permanently failed job, and one when the worker's loop crashes; by email and
phone at most 20 of these an hour. A member's file that Matlao refuses (without sound, damaged, too
long or too large, a voice note that is too short, or an upload that was never finished) tells nobody by itself and is not sent to error
tracking; three or more within an hour send one alert, at most once an hour, because then good files
may be refused too. Each refusal stays in the worker's log
with `category` `file_refused`. Delivery never holds a request and gives up after a few
seconds. An address that is not https is ignored (`alert_webhook_ignored`). Keep it out of the
repository and chat.

**The two sites look at each other.** Matlao cannot tell anyone when its own server is down, so
staging reads the public `/api/health/ready` and `/api/health/watch` of matlao.com every minute, and
matlao.com reads staging's (`apps/api/src/alerts/neighbour.ts`). They are on different servers, and
the one that still runs tells its own people. The addresses are fixed in the code: any other
`APP_ORIGIN` looks at nobody. An answer of 403 or 429 is told as "something in front of it refuses
this look", because the site may be up. Not covered: both servers down at once, or a fault at
Cloudflare that stops both; the check below is for that.

**The check from outside.**
`.github/workflows/outside-check.yml` runs [scripts/outside-check.mjs](../scripts/outside-check.mjs)
and is planned every 30 minutes. It reads the home page, `/api/health/ready` and `/api/health/watch` of
matlao.com and staging, and compares staging with the newest green commit of `main`. A fault it
sees twice opens one issue, "Matlao needs attention: outside check", assigned to the owner, which
GitHub mails; the issue closes by itself. With the repository secret `ALERT_PHONE_TOPIC` (an ntfy
topic) it also rings the phone. **GitHub often starts scheduled runs late or not at all**: in the
first 56 hours on `main` it ran 10 times instead of about 110 (counted on 28 December 2026). Do not
count on it alone to hear about a dead server. GitHub also stops them after 60 days without activity in the repository. A shorter
schedule would not help, because GitHub does not keep to this one. The owner's existing monitoring
could be a third pair of eyes; that is optional now and needs the owner's yes.

`/api/health/watch` answers `ok`, `attention` or `not_watching`, and `unheard: true` when a fault
has reached nobody for five minutes. `not_watching` also means that the rounds start but break. It says nothing about what is wrong.

Measured on 25 December 2026 with the real containers: a worker that was stopped was noticed after
171 seconds. The message leaves in the same round.

## Signed-in check of staging (M-197)

`.github/workflows/staging-journeys.yml` signs two test members in on staging.matlao.com through the
real AccessLobby, opens their pages and signs them out. It runs each day at about 06:40 UTC and by
hand (best after a release). It buys, publishes and sends nothing. A failure opens one issue,
"Staging journeys failed", and stops no release. **It is off until the four steps below are done.**

1. In the repository's settings, make the environment `staging-journeys` and let only the branch
   `main` use it. Do this first: GitHub makes a missing environment by itself, without protection.
2. Make two ordinary accounts on AccessLobby's staging ([issue 377](https://github.com/WB-DevWorld/AccessLobby/issues/377)):
   confirmed address, no two-step sign-in, no role, a different long password each, used nowhere else.
3. Save them in that environment as the secrets `STAGING_BUYER_EMAIL`, `STAGING_BUYER_PASSWORD`,
   `STAGING_SELLER_EMAIL` and `STAGING_SELLER_PASSWORD`. Never put them in a chat, an issue or a file.
   Sign each one in once on staging, with an invite code if staging asks for one.
4. Add the repository variable `STAGING_JOURNEYS` with the value `on`, and start the workflow by hand.

To stop it, change the variable. If a password may have leaked, change it in AccessLobby and here.

## Metrics, error tracking and site analytics (M-125)

All three are off until their setting is in the protected environment file; nothing in
the repository holds their secrets.

**Prometheus metrics.** Set `MATLAO_METRICS_TOKEN` (24+ random characters) and recreate
the API. `GET /api/metrics` then answers in the Prometheus text format to
`Authorization: Bearer <token>` only (401 otherwise; 404 while unset). It gives
`matlao_http_requests_total` and `matlao_http_request_duration_seconds` by method, route
pattern and status class, memory, event-loop delay (p99), uptime, `matlao_build_info`
(revision), `matlao_jobs` by status, `matlao_jobs_oldest_ready_seconds` and
`matlao_database_up`. Route labels are patterns, never paths with ids; at most 400
series per process (`matlao_metrics_series_dropped_total` counts the rest). With
`API_PROCESSES` above 1 a scrape reaches one process (label `pid`).

Matlao uses the owner's existing monitoring stack (the owner's monitoring-stack repository,
Grafana on a separate monitoring server; addresses are in the private operations record). Its Prometheus agent on each
app server reads `/api/metrics` through a small relay that joins only that environment's
private network, and pushes the data to the monitoring server; nothing is published on the
app server. Production is on servers of its own since 29 December 2026 (M-217) and needs an agent there;
staging is on its own server and needs an agent there too. Adding Matlao to that
repository (relays, scrape file, targets, alert rules, a probe of
`https://matlao.com/api/health/ready`, a dashboard) follows its README, "Adding another
app", and waits for the owner's go-ahead. The token in Matlao's env file and the agent's
`MATLAO_<ENV>_METRICS_TOKEN` must be the same value.

**Error tracking (GlitchTip).** Matlao reports to the shared GlitchTip on the monitoring
server (address in the private operations record, Monitoring-Stack profile `errors`), not to a copy
of its own. In GlitchTip create the projects `matlao-staging` and `matlao-production`;
put each project's DSN (`https://<key>@<errors-host>/<project>`) in that
environment's Matlao env file as `MATLAO_ERROR_DSN`, and recreate the API and worker. The API then reports
every 5xx, and the worker every permanently failed job (not a refused file) and a crash, with the error type,
a scrubbed message, the stack, route pattern, method, status, request id and revision.
At most one report a minute per error and place; a failed delivery logs
`error_report_failed`. An unusable DSN is ignored and the API logs `error_dsn_ignored`. The app also posts uncaught browser errors to `POST /api/client-errors` (at most 5 a page load, each message once, none from extensions or other sites' scripts); the API passes them on as `source: web` with the page path pattern (ids replaced), at most 30 a minute from everyone, and answers 204 whether GlitchTip is set up or not.

**Site analytics (shared Umami, M-164).** Matlao counts page views in the one Umami that
serves all of the owner's sites, at `https://visits.cetechbpa.com` (Monitoring-Stack, its
`visits` part). Matlao runs no Umami of its own and has no Umami settings file. Its two
websites already exist there; their ids are not secret:

| Environment | `UMAMI_WEBSITE_ID` in that server's Matlao env file |
|---|---|
| staging | `34a59d24-e1f9-4036-9557-3d8539690faa` |
| production | `d7d17294-2875-4dec-a6a0-66923d1848d5` |

Setting the id and recreating web turns counting on; unset means an empty loader and no
counting. No website id may be set on any server before the tracker route fix (M-164
addendum: `/stats/script.js` served by Matlao's own `stats-script` route, which forwards no
visitor headers) is merged and released to that server, and before the privacy wording is in force. Do not set it before the privacy notice names the counting (section 3) and the
owner has said when counting starts. Pages load `/stats-loader/`, which first defines a
filter and then adds Umami's tracker from `/stats/script.js`, which the `stats-script` route
fetches from `UMAMI_INTERNAL_ORIGIN` (by default the shared address, set in `ops/Dockerfile.web`)
with no visitor headers and keeps for an hour (requests share one fetch; after a failure the next
try waits a minute, and the empty fallback is sent with `no-store` so browsers do not keep it). A plain rewrite would pass the visitor's sign-in
cookie to the shared Umami.
Page views post to `/stats/api/send`. The `stats-send` route passes on only page views for
this server's own website id, runs the same filter again (a visitor can skip the browser one),
removes anything the visitor claims about their address or device, and sets the visitor's
address itself: in the page view's `ip` field, which Umami reads before any header, and in
`X-Visitor-Ip`, which the shared Umami is reported to read first (Monitoring-Stack PR 4; not
checked from this repository). If the shared Umami takes the country from Cloudflare's headers
instead, every visit would show the server's country: the two-network check below catches it.
That address is `CF-Connecting-IP` when `AUTH_TRUST_CF_CONNECTING_IP=true` (only behind
Cloudflare, as for the API), otherwise the last `X-Forwarded-For` hop, which the server's own
proxy adds. So the security policy is unchanged, no cookie is set, search strings and
#hashes are left out and Do Not Track is respected. The filter drops every page that can
hold an order, a person or a private link (account, settings, orders, payment, wallet,
bookings, staff pages, share links and others, listed in `site-stats.ts`) and any path with
an id or code in it, never sends the page title (it can hold a member's name), replaces a maker's name with a pattern, and keeps only the site of a
referrer. Umami keeps no cookie, gives a visitor a number that changes every day, and keeps
data 25 months.

To check on staging: open a public page from two different networks (for example Wi-Fi and
mobile data), and one `/profile/` page, then in the shared Umami the staging website shows two visitors
with the right country, no page title or member name anywhere, and `docker ps` on the staging server shows no Umami container.

Earlier servers may still run the `matlao-analytics` Compose project from before M-164
(`docker compose -p matlao-analytics ls`); stop and remove it only with the owner's yes,
because its database holds any visits counted there.

### Who sees the Shop (M-218)

Admin › Shop › Availability switches the whole Shop off, or hides it by country. It works at once and needs no release; menus on open pages follow with their next answer from the API. It changes no product, order or setting of the shop.

It needs to know the visitor's country. Matlao reads Cloudflare's `CF-IPCountry`, only with `AUTH_TRUST_CF_CONNECTING_IP=true` on the API and with "IP Geolocation" on in Cloudflare. Without either, everybody counts as "Country not known", so only the master switch and that one switch do something. **To check:** the page says "You are seen in" followed by your country. If it says your country can't be told, fix that before relying on a country switch.

A request that reaches the server past Cloudflare could name any country; that is why Cloudflare must be the only way in.

### Where plans, promotions and ads are sold (M-235)

Admin › Countries › What is sold where has three switches for each country. They work at once, need no release and are apart from the Shop's. Until somebody saves, only Ghana sells.

Both the country a person connects from and the one on their account must be on. An account country that sign-in only guessed gives way to where the person is now; one the member or staff chose doesn't, and the page then says to change it in Account. The first needs Cloudflare's country, as for the Shop above. Without it only the account's own country counts, which members can change themselves. **To check before opening a second country:** the page says "You are seen in" followed by your country.

Turning a switch off stops new payments only. What was paid, and a payment page that is already open, go on.

Sources:
[Docker network aliases](https://docs.docker.com/reference/compose-file/services/#aliases),
[Dokploy Compose](https://docs.dokploy.com/docs/core/docker-compose),
[Backblaze S3 API](https://www.backblaze.com/docs/cloud-storage-s3-compatible-api),
[Backblaze application keys](https://www.backblaze.com/docs/cloud-storage-s3-compatible-app-keys),
[GitHub deployment environments](https://docs.github.com/en/actions/concepts/workflows-and-actions/deployment-environments).

