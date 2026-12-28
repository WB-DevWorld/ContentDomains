#!/usr/bin/env bash
# Brings Matlao back on an EMPTY server from one database backup (M-172).
# Read docs/knowledge/INCIDENT_AND_RECOVERY.md first: it says what must be ready before this runs.
#
#   recover.sh --env-file <file> --project <name> [--override ops/compose.production.yml]
#              [--with-worker] [--skip-removals | --accept-missing-removals] <backup.dump | backup.dump.gpg>
#
# Run it from the release folder to bring back (it uses this folder's Compose files). The
# environment file must name that release's images. An encrypted copy also needs
# MATLAO_BACKUP_PASSPHRASE_FILE (a root-only file).
#   --with-worker     also start the worker. Without it the worker stays off, because it sends
#                     emails and checks payments: start it after someone has looked at the site.
#   --skip-removals   do not take away again what was removed after the backup was made. For a
#                     rehearsal without file storage only.
#   --accept-missing-removals  go on although no removal file is in the file storage, because they
#                     are lost for good. What was removed after the backup must be checked by hand.
#
# It never touches existing data: it stops when the project already has a database volume or a
# container. It ends with one line "RECOVERY DONE ... seconds=<n>" or "RECOVERY STOPPED ...".
set -euo pipefail
umask 077
started="$(date +%s)"
env_file=""; project=""; override=""; with_worker=0; skip_removals=0; removals=(); input=""
while [ $# -gt 0 ]; do
  case "$1" in
    --env-file) env_file="${2:-}"; shift;;
    --project) project="${2:-}"; shift;;
    --override) override="${2:-}"; shift;;
    --with-worker) with_worker=1;;
    --skip-removals) skip_removals=1;;
    --accept-missing-removals) removals=(--accept-missing-files);;
    -*) echo "Unknown option $1" >&2; exit 2;;
    *) input="$1";;
  esac
  shift
done
step="reading the settings"; work=""
say() { printf '%s +%ss %s\n' "$(date -u +%T)" "$(( $(date +%s) - started ))" "$*"; }
finish() {
  local rc=$?
  [ -z "$work" ] || rm -rf -- "$work"
  [ "$rc" = 0 ] || printf 'RECOVERY STOPPED while %s, seconds=%s\n' "$step" "$(( $(date +%s) - started ))"
}
trap finish EXIT
stop() { echo "$*" >&2; exit 1; }
# pg_restore repeats the row it stopped at, so only fixed words, the table and the line may pass: the
# output ends in a log, and the row is a member's. A row can hold line breaks and imitate a message,
# so never let free text through here.
restore_words() {
  local all said; all="$(cat)"; [ -n "$all" ] || return 0
  said="$(grep -oE '^pg_restore: error: (COPY failed for table "[A-Za-z0-9_]+"|could not (execute query|read from input file|open input file)|input file does not appear to be a valid archive|input file is too short|unsupported version)|^CONTEXT: +COPY [A-Za-z0-9_]+, line [0-9]+' <<< "$all" || true)"
  printf '%s\n' "${said:-The restore said something that is kept back here, because it can hold details of a member.}" >&2
}
[ -r "$env_file" ] || stop "Give --env-file, the protected environment file."
[[ "$project" =~ ^[a-z0-9][a-z0-9_-]{2,60}$ ]] || stop "Give --project (production: matlao-prod, staging: matlao)."
[ -s "$input" ] || stop "Give the backup file. It is missing or empty."
release="$(cd "$(dirname "$0")/.." && pwd)"
files=(-f "$release/ops/compose.yml")
if [ -n "$override" ]; then [ -r "$release/$override" ] || stop "$override is not in this release."; files+=(-f "$release/$override"); fi
envval() { sed -n "s/^$1=//p" "$env_file" | tail -1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"; }
compose() { docker compose -p "$project" --env-file "$env_file" "${files[@]}" "$@" </dev/null; }

step="checking that the server is empty"
[ -z "$(docker ps -aq --filter "label=com.docker.compose.project=$project")" ] || stop "The project $project already has containers here. This script only fills an empty server."
volume="${project}_postgres_data"; [ "$override" != ops/compose.production.yml ] || volume=matlao-prod-postgres-data
if docker volume inspect "$volume" >/dev/null 2>&1; then stop "A database volume named $volume already exists here. Nothing was changed."; fi
network="$(envval MATLAO_PROXY_NETWORK)"; network="${network:-dokploy-network}"
docker network inspect "$network" >/dev/null 2>&1 || stop "The network $network is missing. Set up the reverse proxy first (or: docker network create $network)."

step="opening the backup"
work="$(mktemp -d)"
if [ -r "$input.sha256" ]; then
  [ "$(cut -d' ' -f1 "$input.sha256")" = "$(sha256sum "$input" | cut -d' ' -f1)" ] || stop "The backup does not match its checksum."
fi
dump="$input"
if [[ "$input" == *.gpg ]]; then
  passphrase="${MATLAO_BACKUP_PASSPHRASE_FILE:-}"
  [ -n "$passphrase" ] && [ -r "$passphrase" ] || stop "MATLAO_BACKUP_PASSPHRASE_FILE is not readable."
  dump="$work/restore.dump"
  gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$passphrase" --decrypt --output "$dump" "$input" || stop "The backup could not be decrypted."
fi
say "Backup opened."

step="starting the new database"
chmod 0644 "$release/ops/init-database.sh"
compose up -d --wait postgres
database="$(compose ps -q postgres)"
# The first start restarts the server once after making the roles; wait for the roles over TCP.
ready=0
for _ in $(seq 1 60); do
  roles="$(docker exec -i "$database" sh -c 'PGPASSWORD="$POSTGRES_PASSWORD" exec psql -h 127.0.0.1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At' 2>/dev/null <<'SQL' || true
SELECT count(*) FROM pg_roles WHERE rolname IN ('matlao_migrator','matlao_runtime');
SQL
)"
  [ "$roles" != 2 ] || { ready=1; break; }
  sleep 1
done
[ "$ready" = 1 ] || stop "The database did not make its roles."
say "Database started with its own roles."

step="restoring the data"
# As the administrator, keeping owners and rights: the application's roles exist already. The
# setting keeps a refused row out of the database's own log too.
docker exec -i -e PGOPTIONS='-c log_min_messages=fatal' "$database" sh -c 'exec pg_restore --exit-on-error --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$dump" 2>&1 >/dev/null | restore_words \
  || stop "The backup could not be restored. Nothing of it was kept."
docker exec "$database" sh -c 'exec psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c ANALYZE'
say "Data restored."

step="applying migrations and rights"
compose up -d --no-deps migrate
migrate="$(compose ps -a -q migrate)"
[ "$(docker wait "$migrate")" = 0 ] || { docker logs --tail 20 "$migrate" >&2; exit 1; }
say "Migrations and rights applied."

step="taking away what was removed after the backup"
image="$(envval MATLAO_API_IMAGE)"
if [ "$skip_removals" = 1 ]; then say "Removals skipped. Do not open this copy to members."
elif docker run --rm --network none --entrypoint test "$image" -f dist/removals.js </dev/null; then
  compose run --rm --no-deps -T worker node dist/removals.js "${removals[@]}"
  say "Later removals applied again."
else say "This release cannot reapply later removals (it is from before M-166). Check them by hand."; fi

step="starting the site"
compose up -d --wait --wait-timeout 180 api web
if [ "$with_worker" = 1 ]; then compose up -d worker; say "Worker started."; else say "The worker is off. Start it once the site has been looked at."; fi
step="reading the site"
revision="$(envval APP_REVISION)"
docker exec "$(compose ps -q web)" node -e "fetch('http://matlao-api:3001/api/health/ready').then(async r=>{const t=await r.text();process.exit(r.ok&&t.includes(process.argv[1])?0:1)}).catch(()=>process.exit(1))" "$revision"
counts="$(docker exec -i "$database" sh -c 'exec psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At' <<'SQL'
SELECT 'migrations='||(SELECT count(*) FROM schema_migrations)||' accounts='||(SELECT count(*) FROM accounts)||' posts='||(SELECT count(*) FROM posts);
SQL
)"
printf 'RECOVERY DONE project=%s %s seconds=%s\n' "$project" "$counts" "$(( $(date +%s) - started ))"
