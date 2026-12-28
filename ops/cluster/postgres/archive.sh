#!/usr/bin/env bash
# Keeps every change of the database in storage in another region, encrypted before it leaves, and
# makes the database of a chosen minute beside the live one (M-217). Inside the postgres container:
#
#   archive.sh status                         what is kept and whether it is up to date
#   archive.sh back '2027-01-05 21:05 UTC'    that minute, as a second database beside the live one
#   archive.sh back latest                    the last stored change
#
# PostgreSQL and start.sh use: check, push, fetch, keep. After AccessLobby's HOST-004.
# Using a second database, comparing and removals: docs/PRODUCTION-CLUSTER.md.
set -Eeuo pipefail
umask 077
export PGDATA=/data/main PGHOST=/var/run/postgresql PGUSER="${POSTGRES_USER:?}"
work=/data/go-back gap=/data/archive-gap
say() { echo "archive: $1" >&2; }
fail() { say "$1"; exit 1; }
on() { [ -n "${ARCHIVE_S3_PREFIX:-}" ]; }
ask() { psql -d postgres -v ON_ERROR_STOP=1 -qAtXc "$1"; }
leading() { [ "$(ask 'SELECT pg_is_in_recovery()' 2>/dev/null)" = f ]; }

check() {
  on || return 0
  [[ "$ARCHIVE_S3_PREFIX" =~ ^[a-z0-9.-]+(/[A-Za-z0-9._-]+)+$ ]] || fail 'ARCHIVE_S3_PREFIX must be bucket/folder'
  [[ "${ARCHIVE_S3_ENDPOINT:-}" =~ ^https?://[A-Za-z0-9.:-]+$ ]] || fail 'ARCHIVE_S3_ENDPOINT must be an address'
  [[ "${ARCHIVE_ENCRYPTION_KEY:-}" =~ ^[0-9a-f]{64}$ ]] || fail 'ARCHIVE_ENCRYPTION_KEY must be 64 hexadecimal characters'
  [ -n "${ARCHIVE_S3_REGION:-}" ] && [ -n "${ARCHIVE_S3_KEY_ID:-}" ] && [ -n "${ARCHIVE_S3_SECRET:-}" ] || fail 'ARCHIVE_S3_REGION, ARCHIVE_S3_KEY_ID and ARCHIVE_S3_SECRET are needed too'
}
storage() {
  on || fail 'switched off: ARCHIVE_S3_PREFIX is empty'
  export AWS_ENDPOINT="$ARCHIVE_S3_ENDPOINT" AWS_REGION="$ARCHIVE_S3_REGION" AWS_S3_FORCE_PATH_STYLE=true
  export AWS_ACCESS_KEY_ID="$ARCHIVE_S3_KEY_ID" AWS_SECRET_ACCESS_KEY="$ARCHIVE_S3_SECRET"
  export WALG_LIBSODIUM_KEY="$ARCHIVE_ENCRYPTION_KEY" WALG_LIBSODIUM_KEY_TRANSFORM=hex
  export WALG_COMPRESSION_METHOD=zstd WALG_PREVENT_WAL_OVERWRITE=true PGDATABASE=postgres
  export WALG_UPLOAD_CONCURRENCY=2 WALG_UPLOAD_DISK_CONCURRENCY=1 WALG_DOWNLOAD_CONCURRENCY=2
  # Every new database has a number of its own: as a folder it keeps two installations apart.
  # ARCHIVE_CLUSTER names an older one, to rebuild after losing every server.
  local number="${ARCHIVE_CLUSTER:-$(pg_controldata -D "$PGDATA" | sed -n 's/^Database system identifier: *//p')}"
  [[ "$number" =~ ^[0-9]+$ ]] || fail 'the database has no number yet'
  export WALG_S3_PREFIX="s3://$ARCHIVE_S3_PREFIX/$number"
}
copies() { timeout 60 wal-g backup-list --detail --json 2>/dev/null; }

push() {
  on || return 0
  storage
  timeout 60 wal-g wal-push "$1" && return 0
  local waiting; waiting="$(find "$PGDATA/pg_wal/archive_status" -name '*.ready' | wc -l)"
  # 256 files are 4 GB. A full disk would stop Matlao, which is worse than a hole in the past.
  [ "$waiting" -gt 256 ] || fail "could not store $1; $waiting files wait"
  touch "$gap"; say "GAVE UP on $1: minutes from here to the next full copy are lost"
}
# One full copy a day from the main database; eight are kept, so every minute of seven days.
keep() {
  on || return 0
  while sleep "${ARCHIVE_CHECK_SECONDS:-600}"; do
    leading || continue
    (
      storage; kept="$(copies)" || kept='[]'
      if [ ! -e "$gap" ] && KEPT="$kept" python3 -c '
import datetime,json,os,sys
now=datetime.datetime.now(datetime.timezone.utc)
times=[datetime.datetime.fromisoformat(c["finish_time"]) for c in json.loads(os.environ["KEPT"] or "[]") or []]
sys.exit(not any(now-t<datetime.timedelta(hours=24) for t in times))'; then exit 0; fi
      wal-g backup-push "$PGDATA" >/data/archive-copy.log 2>&1 || fail "the full copy failed: $(tail -n 1 /data/archive-copy.log)"
      rm -f "$gap"; say 'made a full copy'
      # A key that cannot delete is safer; then the bucket's own rule removes old copies.
      wal-g delete retain FULL 8 --confirm >>/data/archive-copy.log 2>&1 || say 'old copies were not removed'
    ) || say 'the daily copy did not work'
  done
}
status() {
  storage
  KEPT="$(copies || echo '[]')" python3 -c '
import json,os
c=sorted(json.loads(os.environ["KEPT"] or "[]") or [],key=lambda x:x["finish_time"])
print("full copies:",len(c),"| goes back to:",c[0]["finish_time"] if c else "nothing yet","| newest:",c[-1]["finish_time"] if c else "none")'
  ask "SELECT 'last stored change: '||coalesce(last_archived_wal||' at '||last_archived_time,'none yet')||' | failed: '||failed_count FROM pg_stat_archiver"
  echo "waiting: $(find "$PGDATA/pg_wal/archive_status" -name '*.ready' | wc -l)$([ ! -e "$gap" ] || echo ' | HOLE: a new full copy is due')"
}
back() {
  storage
  leading || fail 'this server holds a copy: run it where the main database is'
  local target='' made label port=5499
  if [ "${1:-}" = latest ]; then made="${POSTGRES_DB}_at_latest"
  else
    [[ "${1:-}" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}\ [0-9]{2}:[0-9]{2}(:[0-9]{2})?\ UTC$ ]] || fail "write the minute as '2027-01-05 21:05 UTC'"
    target="$(ask "SELECT to_char(timestamptz '$1' AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS+00')")"
    [ "$(ask "SELECT timestamptz '$target'<now()")" = t ] || fail 'that minute has not happened yet'
    made="${POSTGRES_DB}_at_$(tr -dc 0-9 <<<"${target%+00}")"
  fi
  [ -z "$(ask "SELECT 1 FROM pg_database WHERE datname='$made'")" ] || fail "$made is there already"
  exec 9>"$work.lock"; flock -n 9 || fail 'another one is running'
  rm -rf "$work"; mkdir "$work"
  trap 'pg_ctl -D "$work/main" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$work"' EXIT
  label="$(KEPT="$(copies)" TARGET="$target" python3 -c '
import datetime,json,os
when=datetime.datetime.fromisoformat
c=sorted(json.loads(os.environ["KEPT"]) or [],key=lambda x:x["finish_time"])
t=os.environ["TARGET"]
c=[x for x in c if not t or when(x["finish_time"])<when(t)]
print(c[-1]["backup_name"] if c else "")')"
  [ -n "$label" ] || fail 'no full copy is older than that minute'
  if [ -z "${ARCHIVE_CLUSTER:-}" ]; then
    # Store what is still waiting. The empty change marks that time went on after the minute.
    ask "SELECT pg_logical_emit_message(true,'archive','')" >/dev/null
    local last; last="$(ask 'SELECT pg_walfile_name(pg_switch_wal())')"
    for _ in $(seq 60); do [ "$(ask "SELECT coalesce(last_archived_wal,'')>='$last' FROM pg_stat_archiver")" = t ] && break; sleep 1; done
  fi
  say "reading $label"
  wal-g backup-fetch "$work/main" "$label" >"$work/log" 2>&1 || fail "could not read the full copy: $(tail -n 1 "$work/log")"
  : >"$work/main/recovery.signal"; rm -f "$work/main/standby.signal"
  cat >"$work/main/pg_hba.conf" <<<'local all all trust'
  cat >"$work/main/postgresql.conf" <<CONF
listen_addresses=''
port=$port
unix_socket_directories='$work'
hba_file='$work/main/pg_hba.conf'
max_connections=200
max_wal_senders=10
shared_buffers=128MB
archive_mode=off
restore_command='bash /opt/matlao/archive.sh fetch "%f" "%p"'
recovery_target_action=promote
${target:+recovery_target_time='$target'}
CONF
  : >"$work/main/postgresql.auto.conf"
  export ARCHIVE_CLUSTER="${WALG_S3_PREFIX##*/}"
  pg_ctl -D "$work/main" -w -t 3600 -l "$work/server.log" start >/dev/null || fail "it did not start: $(tail -n 3 "$work/server.log")"
  for _ in $(seq 3600); do [ "$(psql -h "$work" -p $port -d postgres -qAtXc 'SELECT pg_is_in_recovery()' 2>/dev/null)" = f ] && break; sleep 1; done
  [ "$(psql -h "$work" -p $port -d postgres -qAtXc 'SELECT pg_is_in_recovery()')" = f ] || fail 'it did not reach that minute'
  ask "CREATE DATABASE $made" >/dev/null
  pg_dump -h "$work" -p $port -d "$POSTGRES_DB" -Fc | pg_restore -d "$made" --exit-on-error || { ask "DROP DATABASE $made"; fail 'copying it beside the live one failed'; }
  ask "REVOKE ALL ON DATABASE $made FROM PUBLIC" >/dev/null
  say "ready beside the live database: $made"
}
case "${1:-}" in
  check) check ;;
  push) push "$2" ;;
  fetch) storage; exec wal-g wal-fetch "$2" "$3" ;;
  keep) keep ;;
  status) status ;;
  back) back "${2:-}" ;;
  *) sed -n '5,7p' "$0"; exit 2 ;;
esac
