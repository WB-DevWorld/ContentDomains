#!/usr/bin/env bash
# Manual, approved release of Matlao PRODUCTION (matlao.com, M-121). Mirrors
# deploy-staging.sh, but nothing runs on a timer and every change needs --yes-production.
# It only ever touches the Compose project "matlao-prod"; other projects on the shared
# server are never stopped, recreated, pruned or inspected beyond their names.
#
# Host settings live in $MATLAO_DEPLOY_CONF (default /etc/matlao/deploy-production.conf,
# root-only, no secrets):
#   MATLAO_ENVIRONMENT=production                 refuses anything else
#   MATLAO_ENV_FILE=/etc/matlao/production.env    protected environment file
#   MATLAO_SRC=/opt/matlao-prod/src               git checkout of the public repository
#   MATLAO_BUILD_ROOT=/opt/matlao-prod/build      per-release source folders
#   MATLAO_BACKUP_DIR=/opt/matlao-prod/backups
#   MATLAO_STATE_DIR=/opt/matlao-prod/state
#   MATLAO_IMAGE_REPO=ghcr.io/wb-devworld         where CI publishes matlao-api/matlao-web
#   MATLAO_COMPOSE_PROJECT=matlao-prod            (fixed; anything else is refused)
#   MATLAO_COMPOSE_OVERRIDE=ops/compose.production.yml
#   MATLAO_BACKUP_OFFSITE=s3                      used by backup-nightly.sh
#   MATLAO_APP_DOCKER, MATLAO_DATABASE_DOCKER     only when the work is split over servers (M-217):
#                                                 ssh://<server> where web and API run, and where the
#                                                 database runs. The worker runs here. Empty: all here.
#
# Usage:
#   deploy-production.sh --sha <40-char sha> [--first-install] --dry-run
#   deploy-production.sh --sha <40-char sha> [--first-install] --yes-production
#   deploy-production.sh --rollback <state-dir>/rollback-<...>.txt --yes-production
#   deploy-production.sh --compose <compose args...>     (ps, logs, config --services,
#                                                         images, top need no flag; any other
#                                                         command needs --yes-production first)
#   --expect-origin <origin>  rehearsal only, together with --dry-run (default https://matlao.com)
#   --first-install           no database exists yet, so there is nothing to back up
#
# Images: the exact commit's images that CI published on main (ghcr.io/.../matlao-api:<sha>),
# resolved to digests and pinned in the environment file. The commit must be on main and
# its CI (verify, containers (api), containers (web)) green.
set -euo pipefail
umask 077
conf="${MATLAO_DEPLOY_CONF:-/etc/matlao/deploy-production.conf}"
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
die() { printf 'REFUSED: %s\n' "$*" >&2; exit 2; }

mode=deploy; sha=""; yes=0; dry_run=0; first_install=0; rollback_file=""
expected_origin="https://matlao.com"; origin_overridden=0; compose_args=()
while [ $# -gt 0 ]; do
  case "$1" in
    --sha) sha="${2:-}"; shift;;
    --yes-production) yes=1;;
    --dry-run) dry_run=1;;
    --first-install) first_install=1;;
    --expect-origin) expected_origin="${2:-}"; origin_overridden=1; shift;;
    --rollback) mode=rollback; rollback_file="${2:-}"; shift;;
    --compose) mode=compose; shift; compose_args=("$@"); break;;
    *) die "unknown option $1";;
  esac
  shift
done

test -r "$conf" || die "missing $conf"
set -a
# shellcheck disable=SC1090
. "$conf"
set +a
[ "${MATLAO_ENVIRONMENT:-}" = production ] || die "deploy-production.sh only deploys production (MATLAO_ENVIRONMENT=production in $conf)"
: "${MATLAO_ENV_FILE:?}" "${MATLAO_SRC:?}" "${MATLAO_BUILD_ROOT:?}" "${MATLAO_BACKUP_DIR:?}" "${MATLAO_STATE_DIR:?}"
project="${MATLAO_COMPOSE_PROJECT:-matlao-prod}"
[ "$project" = matlao-prod ] || die "the production Compose project must be matlao-prod"
override="${MATLAO_COMPOSE_OVERRIDE:-ops/compose.production.yml}"
image_repo="${MATLAO_IMAGE_REPO:-ghcr.io/wb-devworld}"
test -r "$MATLAO_ENV_FILE" || die "missing $MATLAO_ENV_FILE"
envval() { sed -n "s/^$1=//p" "${2:-$MATLAO_ENV_FILE}" | tail -1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"; }

if [ "$origin_overridden" = 1 ] && [ "$dry_run" != 1 ]; then die "--expect-origin is for a --dry-run rehearsal only"; fi
[[ "$expected_origin" =~ ^https://[a-z0-9.-]+$ ]] || die "--expect-origin needs a bare https origin"
# Refusals that need only the environment file come first, before git or docker.
[ "$(envval MATLAO_BILLING_MODE)" != simulate ] || die "MATLAO_BILLING_MODE=simulate is staging only (M-056)"
app_origin="$(envval APP_ORIGIN)"; app_origin="${app_origin%/}"
[ "$app_origin" = "$expected_origin" ] || die "APP_ORIGIN must be $expected_origin"
case "$(envval MATLAO_SIGNUP_MODE)" in ""|invite) ;; *) log "Note: MATLAO_SIGNUP_MODE is not invite; the pilot is invite-only.";; esac

current="$(envval APP_REVISION)"
# The Docker of the server that runs this part (M-217). Everything is on this server when none is named.
docker_of() {
  case "$1" in
    postgres) printf '%s' "${MATLAO_DATABASE_DOCKER:-}" ;;
    api|web|migrate|caddy) printf '%s' "${MATLAO_APP_DOCKER:-}" ;;
  esac
}
at() { # at <part> <command...>
  local host; host="$(docker_of "$1")"; shift
  if [ -n "$host" ]; then DOCKER_HOST="$host" "$@"; else "$@"; fi
}
# Docker reads mounted files on the server it runs on, so a release's settings files go there first.
share_release() { # share_release <release folder>
  local dir="$1" host seen=" "
  for host in "${MATLAO_APP_DOCKER:-}" "${MATLAO_DATABASE_DOCKER:-}"; do
    [[ "$host" == ssh://* && "$seen" != *" $host "* ]] || continue
    seen="$seen$host "
    tar -C "$dir" -c ops | ssh "$host" "mkdir -p '$dir' && tar -C '$dir' -x" || return 1
  done
}
compose_for() { # compose_for <release folder> <env file> <args...>
  local dir="$1" env="$2"; shift 2
  docker compose -p "$project" --env-file "$env" -f "$dir/ops/compose.yml" -f "$dir/$override" "$@"
}
# A server of its own has its own https door; on the shared server the neighbour's proxy is the door.
start_door() { # start_door <release folder> <env file>
  if grep -qx caddy <<<"$(compose_for "$@" config --services)"; then at caddy compose_for "$@" up -d --no-deps caddy; fi
}

if [ "$mode" = compose ]; then
  [[ "$current" =~ ^[0-9a-f]{40}$ ]] || die "no release is recorded in APP_REVISION yet"
  case "${compose_args[0]:-}" in
    ps|logs|images|top) ;;
    config) [[ " ${compose_args[*]} " == *" --services "* || " ${compose_args[*]} " == *" --images "* ]] ||
      die "config prints secrets; only 'config --services' or 'config --images' are allowed";;
    *) [ "$yes" = 1 ] || die "'${compose_args[0]:-}' changes production; put --yes-production before --compose";;
  esac
  # Split over servers: the last word names the part, and with it the server.
  at "${compose_args[-1]}" compose_for "$MATLAO_BUILD_ROOT/src-${current:0:7}" "$MATLAO_ENV_FILE" "${compose_args[@]}"
  exit
fi

if [ "$mode" = rollback ]; then
  [ "$yes" = 1 ] || die "rollback changes production; add --yes-production"
  [ -r "$rollback_file" ] || die "missing rollback file $rollback_file"
  prev_rev="$(envval previous_revision "$rollback_file")"; prev_env="$(envval previous_env "$rollback_file")"
  [[ "$prev_rev" =~ ^[0-9a-f]{40}$ ]] && [ -r "$prev_env" ] || die "the rollback file names no earlier release (first install: stop with --compose stop instead)"
  [ "$(envval MATLAO_BILLING_MODE "$prev_env")" != simulate ] || die "the earlier environment file uses simulate"
  exec 9>"$MATLAO_STATE_DIR/deploy.lock"; flock -n 9 || die "another production deployment is running"
  cp -p "$MATLAO_ENV_FILE" "$MATLAO_ENV_FILE.before-rollback-$(date -u +%Y%m%dT%H%M%SZ)"
  cp -p "$prev_env" "$MATLAO_ENV_FILE"
  compose_for "$MATLAO_BUILD_ROOT/src-${prev_rev:0:7}" "$MATLAO_ENV_FILE" up -d --no-deps worker </dev/null
  at api compose_for "$MATLAO_BUILD_ROOT/src-${prev_rev:0:7}" "$MATLAO_ENV_FILE" up -d --no-deps api web </dev/null
  start_door "$MATLAO_BUILD_ROOT/src-${prev_rev:0:7}" "$MATLAO_ENV_FILE" </dev/null
  log "Rolled back to $prev_rev. Migrations are not undone; check /api/health/ready and the runbook."
  printf 'rolled back to %s %s\n' "$prev_rev" "$(date -u +%FT%TZ)" > "$MATLAO_STATE_DIR/last-deploy-status.txt"
  exit 0
fi

# ---- deploy ----
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || die "--sha needs the full 40-character commit"
[ "$yes" = 1 ] || [ "$dry_run" = 1 ] || die "production changes need --yes-production (or use --dry-run)"
[ "$yes" = 0 ] || [ "$dry_run" = 0 ] || die "choose --dry-run or --yes-production, not both"
[ "$sha" != "$current" ] || { log "Production already runs $sha."; exit 0; }
if [ "$first_install" = 1 ] && [[ "$current" =~ ^[0-9a-f]{40}$ ]]; then die "--first-install, but $MATLAO_ENV_FILE already records release $current"; fi
if [ "$first_install" = 0 ] && ! [[ "$current" =~ ^[0-9a-f]{40}$ ]]; then die "no running release recorded; use --first-install for the first deployment"; fi
mkdir -p "$MATLAO_STATE_DIR" "$MATLAO_BUILD_ROOT"
exec 9>"$MATLAO_STATE_DIR/deploy.lock"; flock -n 9 || die "another production deployment is running"

repo=WB-DevWorld/ContentDomains
git -C "$MATLAO_SRC" fetch -q origin main
git -C "$MATLAO_SRC" merge-base --is-ancestor "$sha" origin/main || die "$sha is not on main"
if [ -n "$current" ] && [ "$first_install" = 0 ] && ! git -C "$MATLAO_SRC" merge-base --is-ancestor "$current" "$sha"; then
  die "$sha does not contain the running $current (use --rollback to go back)"
fi
# Only what the merge itself started: scheduled runs hang on the same commit (M-172).
ci="$(curl -fsS -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/$repo/actions/runs?head_sha=$sha&event=push&per_page=100" | python3 -c '
import json,sys
# Green means that verify, both containers and both published images succeeded.
runs=[r for r in json.load(sys.stdin)["workflow_runs"] if r["path"].split("@")[0]==".github/workflows/verify.yml"]
print("ok" if any(r["status"]=="completed" and r["conclusion"]=="success" for r in runs) else "Verify and package has not succeeded")')"
[ "$ci" = ok ] || die "CI for $sha is not green ($ci)"

# Resolve the published images to digests.
docker pull -q "$image_repo/matlao-api:$sha" >/dev/null || die "cannot pull $image_repo/matlao-api:$sha (log in to the registry if the package is private)"
docker pull -q "$image_repo/matlao-web:$sha" >/dev/null || die "cannot pull $image_repo/matlao-web:$sha"
api_ref="$(docker inspect --format '{{index .RepoDigests 0}}' "$image_repo/matlao-api:$sha")"
web_ref="$(docker inspect --format '{{index .RepoDigests 0}}' "$image_repo/matlao-web:$sha")"

short="${sha:0:7}"; src="$MATLAO_BUILD_ROOT/src-$short"; stamp="$(date -u +%Y%m%dT%H%M%SZ)"
[ -d "$src" ] || git -C "$MATLAO_SRC" worktree add --detach "$src" "$sha" >/dev/null
[ "$(git -C "$src" rev-parse HEAD)" = "$sha" ] || die "source folder is not at $sha"
chmod 0644 "$src/ops/init-database.sh"
[ -r "$src/$override" ] || die "$sha has no $override"

# Candidate environment file: the new pins, checked by check-env --production before use.
candidate="$MATLAO_STATE_DIR/candidate-$short-$stamp.env"
cp -p "$MATLAO_ENV_FILE" "$candidate"
for kv in "APP_REVISION=$sha" "MATLAO_API_IMAGE=$api_ref" "MATLAO_WEB_IMAGE=$web_ref"; do
  k="${kv%%=*}"
  if grep -q "^$k=" "$candidate"; then sed -i "s|^$k=.*|$kv|" "$candidate"; else printf '%s\n' "$kv" >> "$candidate"; fi
done
check_args=(--production)
[ "$origin_overridden" = 0 ] || check_args+=(--expect-origin "$expected_origin")
docker run --rm --network none --memory 256m --user 0:0 -v "$candidate:/run/matlao.env:ro" -v "$src/scripts:/run/matlao-scripts:ro" \
  --entrypoint node "$api_ref" --env-file=/run/matlao.env /run/matlao-scripts/check-env.mjs "${check_args[@]}" ||
  { rm -f "$candidate"; die "check-env --production found problems (names above)"; }
compose_for "$src" "$candidate" config --quiet || { rm -f "$candidate"; die "compose configuration does not resolve"; }

log "Plan: deploy $sha to $project (running: ${current:-nothing})."
log "  api $api_ref"
log "  web $web_ref"
if [ "$dry_run" = 1 ]; then rm -f "$candidate"; log "Dry run: every check passed; nothing was changed."; exit 0; fi

# 1. Recovery point (skipped only on the very first install: there is no database yet).
dump="none (first install)"
if [ "$first_install" = 0 ]; then
  ( cd "$src" && at postgres env MATLAO_COMPOSE_PROJECT="$project" MATLAO_COMPOSE_FILE="$MATLAO_BUILD_ROOT/src-${current:0:7}/ops/compose.yml:$MATLAO_BUILD_ROOT/src-${current:0:7}/$override" \
      bash scripts/backup.sh "$MATLAO_BACKUP_DIR" ) </dev/null
  dump="$(ls -1t "$MATLAO_BACKUP_DIR"/matlao-*.dump | sed -n 1p)"
  ( cd "$MATLAO_BACKUP_DIR" && sha256sum -c "$(basename "$dump").sha256" ) </dev/null
  POSTGRES_IMAGE="$(envval POSTGRES_IMAGE)" bash "$src/scripts/restore-check.sh" "$dump" </dev/null
  log "Recovery point $dump"
fi

# 2. Switch, keeping the previous environment file for rollback.
prev_env="$MATLAO_ENV_FILE.pre-$short-$stamp"
cp -p "$MATLAO_ENV_FILE" "$prev_env"
rollback_record="$MATLAO_STATE_DIR/rollback-pre-$short-$stamp.txt"
printf 'previous_revision=%s\nprevious_env=%s\nrecovery_point=%s\n' "$current" "$prev_env" "$dump" > "$rollback_record"
mv "$candidate" "$MATLAO_ENV_FILE"
share_release "$src" || { cp -p "$prev_env" "$MATLAO_ENV_FILE"; die "cannot copy the release's settings files to the other servers; nothing was restarted"; }
compose_new() { compose_for "$src" "$MATLAO_ENV_FILE" "$@"; }
tell() { [ ! -f "$src/scripts/signal.sh" ] || at postgres env MATLAO_COMPOSE_PROJECT="$project" bash "$src/scripts/signal.sh" "$@" </dev/null || true; } # M-172
rollback() {
  log "Release failed: $1."
  tell release failed "$short $1"
  if [ "$first_install" = 1 ]; then
    compose_new stop worker </dev/null || true
    at api compose_new stop api web </dev/null || true
    printf 'failed first install %s: %s %s\n' "$sha" "$1" "$(date -u +%FT%TZ)" > "$MATLAO_STATE_DIR/last-deploy-status.txt"
    log "First install: api, worker and web stopped; the database is left running for inspection."
  else
    cp -p "$prev_env" "$MATLAO_ENV_FILE"
    compose_for "$MATLAO_BUILD_ROOT/src-${current:0:7}" "$MATLAO_ENV_FILE" up -d --no-deps worker </dev/null || true
    at api compose_for "$MATLAO_BUILD_ROOT/src-${current:0:7}" "$MATLAO_ENV_FILE" up -d --no-deps api web </dev/null || true
    start_door "$MATLAO_BUILD_ROOT/src-${current:0:7}" "$MATLAO_ENV_FILE" </dev/null || true
    printf 'failed %s: %s; rolled back to %s %s\n' "$sha" "$1" "$current" "$(date -u +%FT%TZ)" > "$MATLAO_STATE_DIR/last-deploy-status.txt"
    log "Restored $current. Migrations are not undone; the recovery point is $dump."
  fi
  exit 1
}
at postgres compose_new up -d --no-recreate --wait postgres </dev/null || rollback "database start"
at migrate compose_new up -d --no-deps --force-recreate migrate </dev/null || rollback "migrations start"
at migrate docker wait "$(at migrate compose_new ps -a -q migrate)" >/dev/null || rollback "migrations did not finish"
migrate_exit="$(at migrate docker inspect --format '{{.State.ExitCode}}' "$(at migrate compose_new ps -a -q migrate)")"
[ "$migrate_exit" = 0 ] || rollback "migrations exited $migrate_exit"
at api compose_new up -d --no-deps api </dev/null || rollback "api start"
for _ in $(seq 1 90); do
  [ "$(at api docker inspect --format '{{.State.Health.Status}}' "$(at api compose_new ps -q api)")" = healthy ] && break; sleep 1
done
[ "$(at api docker inspect --format '{{.State.Health.Status}}' "$(at api compose_new ps -q api)")" = healthy ] || rollback "api did not become healthy"
at web compose_new up -d --no-deps web </dev/null || rollback "web start"
start_door "$src" "$MATLAO_ENV_FILE" </dev/null || rollback "https door start"
compose_new up -d --no-deps worker </dev/null || rollback "worker start"
unhealthy=1
for _ in $(seq 1 40); do
  unhealthy="$(for c in api web; do at "$c" docker inspect --format '{{.State.Health.Status}}' "$(at "$c" compose_new ps -q "$c")"; done | grep -vc '^healthy$' || true)"
  [ "$unhealthy" = 0 ] && break; sleep 3
done
[ "$unhealthy" = 0 ] || rollback "api or web did not become healthy"

# 3. Verify from inside the project network: both health endpoints name the new revision.
web_container="$(at web compose_new ps -q web)"
for path in /api/health/live /api/health/ready; do
  body="$(at web docker exec "$web_container" node -e "fetch('http://matlao-api:3001'+process.argv[1]).then(async r=>{if(r.status!==200)process.exit(1);process.stdout.write(await r.text())}).catch(()=>process.exit(1))" "$path")" || rollback "$path did not return 200"
  grep -q "\"$sha\"" <<<"$body" || rollback "$path reported another revision"
done
printf 'deployed %s %s recovery_point=%s\n' "$sha" "$(date -u +%FT%TZ)" "$dump" > "$MATLAO_STATE_DIR/last-deploy-status.txt"
log "Deployed $sha to $project; health and revision verified."
tell release ok "$short"
if [ "$first_install" = 0 ]; then
  log "Rollback: $0 --rollback $rollback_record --yes-production"
else
  log "Rollback (first install): $0 --yes-production --compose stop <part>, for api, web and worker"
fi
log "Old release folders and images are kept; remove them by hand once this release is accepted."
