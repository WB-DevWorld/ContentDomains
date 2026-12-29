#!/usr/bin/env bash
# Matlao database backup (M-038; production M-121): dump, verify the checksum, prove it
# restores in a throwaway container, and copy it off the host.
#
# Usage: backup-nightly.sh [--no-restore-check]
#   --no-restore-check  skip the restore drill (production's 6-hourly run; the nightly run
#                       does the drill on the copy it reads back from the bucket).
#
# Settings come from $MATLAO_DEPLOY_CONF (default /etc/matlao/deploy.conf, staging; the
# production units set /etc/matlao/deploy-production.conf). Optional settings there:
#   MATLAO_COMPOSE_PROJECT   Compose project (production: matlao-prod)
#   MATLAO_COMPOSE_OVERRIDE  extra compose file inside the release folder
#                            (production: ops/compose.production.yml)
#   MATLAO_BACKUP_COPY_CMD   command run with the dump path as its argument to copy
#                            it (and its .sha256) off the host, e.g. an rclone wrapper.
#   MATLAO_BACKUP_KEEP_DAYS  delete local dumps older than this many days (at least 7). Unset keeps
#                            everything: nothing is deleted until the owner sets it.
#   MATLAO_DATABASE_REMOTE=1 the database runs on another server (M-217): it is read over the network with
#                            MIGRATION_DATABASE_URL and DATABASE_IP of the environment file.
#   MATLAO_BACKUP_HOURLY_DAYS keep every local dump for this many days, then the first of each six
#                            hours. For hourly backups (M-217), so that they don't fill the disk.
#   MATLAO_BACKUP_EXPECT_MINUTES  raise the alert after this many minutes without a good backup.
#   MATLAO_BACKUP_OFFSITE=s3 encrypt with gpg and upload to the S3-compatible bucket named
#                            in the environment file (MATLAO_BACKUP_S3_*), then read it back
#                            and run the restore drill on the downloaded copy. Required on
#                            production (MATLAO_ENVIRONMENT=production).
set -euo pipefail
umask 077
conf="${MATLAO_DEPLOY_CONF:-/etc/matlao/deploy.conf}"
restore_check=1
while [ $# -gt 0 ]; do case "$1" in --no-restore-check) restore_check=0;; *) echo "Unknown option $1" >&2; exit 2;; esac; shift; done
set -a
# shellcheck disable=SC1090
. "$conf"
set +a
: "${MATLAO_ENV_FILE:?}" "${MATLAO_BUILD_ROOT:?}" "${MATLAO_BACKUP_DIR:?}" "${MATLAO_STATE_DIR:?}"
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
# One value from the protected environment file, without sourcing the whole file.
envval() { sed -n "s/^$1=//p" "$MATLAO_ENV_FILE" | tail -1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"; }
status() { printf '%s\n' "$*" > "$MATLAO_STATE_DIR/last-backup-status.txt"; }

exec 8>"$MATLAO_STATE_DIR/backup.lock"
flock -w 600 8 || { log "Another backup is still running."; exit 1; }
# M-172: people hear about a backup that failed, or that has not run for too long: 8 hours in
# production (every 6), 26 hours on staging (every night).
expect=1560; [ "${MATLAO_ENVIRONMENT:-}" != production ] || expect=480
[[ ! "${MATLAO_BACKUP_EXPECT_MINUTES:-}" =~ ^[1-9][0-9]{1,4}$ ]] || expect="$MATLAO_BACKUP_EXPECT_MINUTES"
if [ "${MATLAO_DATABASE_REMOTE:-}" = 1 ]; then
  # scripts/backup.sh and scripts/signal.sh use these two and the PG names; they insist on encryption.
  export MATLAO_REMOTE_IP MATLAO_REMOTE_IMAGE
  MATLAO_REMOTE_IP="$(envval DATABASE_IP)"; MATLAO_REMOTE_IMAGE="$(envval POSTGRES_IMAGE)"
  remote_revision="$(envval APP_REVISION)"
  # shellcheck source=ops/split/database-address.sh
  . "$MATLAO_BUILD_ROOT/src-${remote_revision:0:7}/ops/split/database-address.sh"
  database_address "$(envval MIGRATION_DATABASE_URL)" && [ -n "$MATLAO_REMOTE_IP" ] && [ -n "$MATLAO_REMOTE_IMAGE" ] ||
    { log "MIGRATION_DATABASE_URL, DATABASE_IP and POSTGRES_IMAGE are needed for a database on another server."; exit 2; }
fi
tell() {
  local script="${src:-/nonexistent}/scripts/signal.sh"
  [ ! -f "$script" ] || MATLAO_COMPOSE_PROJECT="${MATLAO_COMPOSE_PROJECT:-matlao}" bash "$script" "$@" </dev/null || true
}
store_env=""
on_exit() { local rc=$?; [ -z "$store_env" ] || rm -f -- "$store_env"; [ "$rc" = 0 ] || { tell backup failed "exit $rc, see the backup log" "$expect"; status "backup FAILED exit=$rc $(date -u +%FT%TZ)" || true; }; }
trap on_exit EXIT

if [ "${MATLAO_ENVIRONMENT:-}" = production ] && [ "${MATLAO_BACKUP_OFFSITE:-}" != s3 ]; then
  log "Production backups must go off the host: set MATLAO_BACKUP_OFFSITE=s3 in $conf."; exit 2
fi
current="$(envval APP_REVISION)"
src="$MATLAO_BUILD_ROOT/src-${current:0:7}"
compose_files="$src/ops/compose.yml"
[ -z "${MATLAO_COMPOSE_OVERRIDE:-}" ] || compose_files="$compose_files:$src/$MATLAO_COMPOSE_OVERRIDE"
( cd "$src" && MATLAO_COMPOSE_FILE="$compose_files" bash scripts/backup.sh "$MATLAO_BACKUP_DIR" ) </dev/null
dump="$(ls -1t "$MATLAO_BACKUP_DIR"/matlao-*.dump | sed -n 1p)"
( cd "$MATLAO_BACKUP_DIR" && sha256sum -c "$(basename "$dump").sha256" ) </dev/null
pg_image="$(envval POSTGRES_IMAGE)"
if [ "${MATLAO_BACKUP_OFFSITE:-}" != s3 ] && [ "$restore_check" = 1 ]; then
  POSTGRES_IMAGE="$pg_image" bash "$src/scripts/restore-check.sh" "$dump" </dev/null
fi

if [ "${MATLAO_BACKUP_OFFSITE:-}" = s3 ]; then
  passphrase="$(envval MATLAO_BACKUP_PASSPHRASE_FILE)"
  [ -n "$passphrase" ] && [ -r "$passphrase" ] || { log "MATLAO_BACKUP_PASSPHRASE_FILE is not readable."; exit 1; }
  enc="$dump.gpg"
  gpg --batch --quiet --yes --pinentry-mode loopback --passphrase-file "$passphrase" \
    --symmetric --cipher-algo AES256 --output "$enc" "$dump"
  ( cd "$MATLAO_BACKUP_DIR" && sha256sum "$(basename "$enc")" > "$(basename "$enc").sha256" )
  # rclone in a throwaway container; the credentials go in through a file only root can read,
  # never on a command line, where every process on the server could see them. The bucket must be separate from staging's and from the media buckets
  # (check-env.mjs --production checks the names).
  store_env="$(mktemp)"
  printf 'RCLONE_CONFIG_OFFSITE_%s\n' TYPE=s3 "PROVIDER=${MATLAO_BACKUP_S3_PROVIDER:-Other}" \
    "ENDPOINT=$(envval MATLAO_BACKUP_S3_ENDPOINT)" "REGION=$(envval MATLAO_BACKUP_S3_REGION)" \
    "ACCESS_KEY_ID=$(envval MATLAO_BACKUP_S3_ACCESS_KEY_ID)" "SECRET_ACCESS_KEY=$(envval MATLAO_BACKUP_S3_SECRET_ACCESS_KEY)" \
    NO_CHECK_BUCKET=true > "$store_env"
  # The server's nightly clean-up may have removed the image, so it is often downloaded here. One failed
  # download must not cost the night's copy.
  rclone_image="${MATLAO_RCLONE_IMAGE:-rclone/rclone:1.69}"
  for wait in 20 60 180 0; do
    if docker image inspect "$rclone_image" >/dev/null 2>&1 || timeout 600 docker pull -q "$rclone_image" >/dev/null </dev/null; then break; fi
    [ "$wait" != 0 ] || { log "The upload tool could not be downloaded in four tries."; exit 1; }
    sleep "$wait"
  done
  rclone() {
    docker run --rm --network bridge --memory 256m --env-file "$store_env" \
      -v "$MATLAO_BACKUP_DIR:/data" "$rclone_image" "$@"
  }
  bucket="$(envval MATLAO_BACKUP_S3_BUCKET)"; prefix="$(envval MATLAO_BACKUP_S3_PREFIX)"; prefix="${prefix:-matlao-production}"
  [ -n "$bucket" ] || { log "MATLAO_BACKUP_S3_BUCKET is empty."; exit 1; }
  remote="offsite:$bucket/$prefix"
  for f in "$(basename "$enc")" "$(basename "$enc").sha256"; do rclone copyto "/data/$f" "$remote/$f" </dev/null; done
  log "Encrypted copy uploaded off the host."
  if [ "$restore_check" = 1 ]; then
    # The drill reads the copy back from the bucket, so it proves the off-host copy, the
    # passphrase and the restore together.
    drill="$MATLAO_BACKUP_DIR/drill"; rm -rf -- "$drill"; mkdir -p "$drill"
    rclone copyto "$remote/$(basename "$enc")" "/data/drill/$(basename "$enc")" </dev/null
    rclone copyto "$remote/$(basename "$enc").sha256" "/data/drill/$(basename "$enc").sha256" </dev/null
    ( cd "$drill" && sha256sum -c "$(basename "$enc").sha256" ) </dev/null
    POSTGRES_IMAGE="$pg_image" MATLAO_BACKUP_PASSPHRASE_FILE="$passphrase" bash "$src/scripts/restore-check.sh" "$drill/$(basename "$enc")" </dev/null
    rm -rf -- "$drill"
  fi
  # The plain dump stays only as long as the local retention allows; the encrypted copy is
  # the recovery point that counts.
fi

if [ -n "${MATLAO_BACKUP_COPY_CMD:-}" ]; then $MATLAO_BACKUP_COPY_CMD "$dump"; log "Copied off host."
elif [ "${MATLAO_BACKUP_OFFSITE:-}" != s3 ]; then log "No off-host copy configured."; fi
if [[ "${MATLAO_BACKUP_KEEP_DAYS:-}" =~ ^[0-9]+$ ]] && [ "$MATLAO_BACKUP_KEEP_DAYS" -ge 7 ]; then
  find "$MATLAO_BACKUP_DIR" -maxdepth 1 -name 'matlao-*.dump*' -mtime +"$MATLAO_BACKUP_KEEP_DAYS" -print -delete
else
  log "No retention set; keeping every dump."
fi
if [[ "${MATLAO_BACKUP_HOURLY_DAYS:-}" =~ ^[1-9][0-9]?$ ]]; then
  # The names carry the UTC time and sort by it: matlao-20270105T211500Z.dump
  edge="$(date -u -d "$MATLAO_BACKUP_HOURLY_DAYS days ago" +%Y%m%dT%H%M%SZ)"; kept=""
  for old in "$MATLAO_BACKUP_DIR"/matlao-*.dump; do
    stamp="$(basename "$old" .dump)"; stamp="${stamp#matlao-}"
    [[ "$stamp" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] && [[ "$stamp" < "$edge" ]] || continue
    slot="${stamp:0:8}-$(( 10#${stamp:9:2} / 6 ))"
    if [ "$slot" = "$kept" ]; then rm -f -- "$old" "$old.sha256" "$old.gpg" "$old.gpg.sha256"; else kept="$slot"; fi
  done
fi
drill_note="restore-check=$([ "$restore_check" = 1 ] && echo yes || echo skipped)"
status "backup $dump ok $drill_note $(date -u +%FT%TZ)"
log "Backup $dump verified ($drill_note)."
tell backup ok "$drill_note" "$expect"
