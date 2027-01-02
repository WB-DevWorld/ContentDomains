#!/usr/bin/env bash
# Pull-based continuous deployment for STAGING (M-038). Run by a systemd timer on the
# staging host. It needs no credentials in GitHub: it reads the public repository and
# the public CI results, builds the images on the host and redeploys the "matlao"
# Compose project. Never point this at production.
#
# Host settings live in /etc/matlao/deploy.conf (root-only, no secrets):
#   MATLAO_ENV_FILE=/etc/matlao/staging.env         protected environment file
#   MATLAO_SRC=/opt/matlao/src                      git checkout of the repository
#   MATLAO_BUILD_ROOT=/opt/matlao/build             per-release source folders
#   MATLAO_ROUTING_FILE=/opt/matlao/staging/compose.routing.yml
#   MATLAO_REGISTRY=<local-registry>                  local registry
#   MATLAO_BACKUP_DIR=/opt/matlao/backups
#   MATLAO_STATE_DIR=/opt/matlao/staging
#   MATLAO_ENVIRONMENT=staging                      refuses anything else
#   MATLAO_KEEP_RELEASES=3                          build folders and images kept (min 2)
#   MATLAO_MIN_FREE_MB=4000                         free disk space a release needs
#   MATLAO_IMAGE_SOURCE=build                       "github" downloads the images GitHub built
#                                                   instead of building them here (M-242)
# Usage: deploy-staging.sh [--sha <40-char sha>] [--dry-run]
# A commit whose release failed is written to $MATLAO_STATE_DIR/failed-revisions and the
# timer never retries it. Retry it by hand with --sha after fixing the cause.
set -euo pipefail
umask 077
conf=/etc/matlao/deploy.conf
test -r "$conf" || { echo "Missing $conf" >&2; exit 2; }
# Export every setting so scripts/backup.sh and restore-check.sh receive them.
set -a
# shellcheck disable=SC1090
. "$conf"
set +a
[ "${MATLAO_ENVIRONMENT:-}" = staging ] || { echo "deploy-staging.sh only deploys staging" >&2; exit 2; }
: "${MATLAO_ENV_FILE:?}" "${MATLAO_SRC:?}" "${MATLAO_BUILD_ROOT:?}" "${MATLAO_ROUTING_FILE:?}" "${MATLAO_REGISTRY:?}" "${MATLAO_BACKUP_DIR:?}" "${MATLAO_STATE_DIR:?}"
repo=WB-DevWorld/ContentDomains
dry_run=0; want_sha=""
while [ $# -gt 0 ]; do case "$1" in --dry-run) dry_run=1;; --sha) want_sha="$2"; shift;; *) echo "Unknown option $1" >&2; exit 2;; esac; shift; done

lock="$MATLAO_STATE_DIR/deploy.lock"
exec 9>"$lock"; flock -n 9 || { echo "Another deployment is running."; exit 0; }
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
status() { printf '%s\n' "$*" > "$MATLAO_STATE_DIR/last-deploy-status.txt"; }
# M-172: people hear about a release that failed. The helper comes from a release folder, because
# this script is installed on its own; releases from before M-172 have none.
tell() {
  local dir
  for dir in "${src:-}" "$MATLAO_BUILD_ROOT/src-${current:0:7}"; do
    [ -n "$dir" ] && [ -f "$dir/scripts/signal.sh" ] || continue
    MATLAO_COMPOSE_PROJECT=matlao bash "$dir/scripts/signal.sh" "$@" </dev/null || true
    return 0
  done
}
fault=""
on_exit() { local rc=$?; [ "$rc" = 0 ] || tell release failed "${sha:0:7} ${fault:-stopped before the switch, see the release log}"; }

# M-242: the images that GitHub built and published for this exact commit, so that the server does not
# build them a second time. Off unless MATLAO_IMAGE_SOURCE=github. Sets api_ref and web_ref.
# GitHub's web image is made for matlao.com. Once the owner opens matlao.com to search engines it is open
# to them too, and staging must never be: such an image is refused here, and staging builds its own.
github_images=ghcr.io/wb-devworld
from_github() {
  local component image ref
  for component in web api; do
    image="$github_images/matlao-$component:$1"
    timeout 1200 docker pull -q "$image" </dev/null >/dev/null || { log "Could not download $image."; return 1; }
    if [ "$component" = web ] && ! docker image inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$image" | grep -x 'MATLAO_INDEXING_ENABLED=false' >/dev/null; then
      log "GitHub's web image is not closed to search engines."; return 1
    fi
    ref="$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$image" | sed -n "s|^\($github_images/matlao-$component@sha256:[0-9a-f]\{64\}\)\$|\1|p" | sed -n 1p)"
    [ -n "$ref" ] || { log "$image has no fixed identity."; return 1; }
    if [ "$component" = api ]; then api_ref="$ref"; else web_ref="$ref"; fi
  done
}
# For --dry-run: asks GitHub only, downloads nothing.
say_image_source() {
  local component
  if [ "${MATLAO_IMAGE_SOURCE:-build}" = github ]; then log "Images: would be downloaded from GitHub."
  else log "Images: would be built here. MATLAO_IMAGE_SOURCE=github would download them instead."; fi
  for component in web api; do
    if timeout 60 docker manifest inspect "$github_images/matlao-$component:$1" </dev/null >/dev/null 2>&1; then log "GitHub has matlao-$component:$1."
    else log "GitHub gave no answer with matlao-$component:$1; it would be built here."; fi
  done
  log "A release also builds here when GitHub's web image is open to search engines; only a download shows that."
}

git -C "$MATLAO_SRC" fetch -q origin main
# Before the checks below, which stop early when there is nothing new to release.
[ "$dry_run" = 0 ] || say_image_source "${want_sha:-$(git -C "$MATLAO_SRC" rev-parse origin/main)}"
current="$(sed -n 's/^APP_REVISION=//p' "$MATLAO_ENV_FILE" | tail -1)"
failed_list="$MATLAO_STATE_DIR/failed-revisions"

# Deploy only a commit whose own checks passed: every workflow its merge started, and with them
# verify and both container builds. "none" means GitHub ran none for it; that is reported in the
# status file and the next merge to main supersedes it. Runs on a schedule and runs that answer
# for pull requests (M-172) also hang on main's newest commit. They say nothing about it, and there
# are many, so only event=push counts.
ci_state() {
  curl -fsS -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/$repo/actions/runs?head_sha=$1&event=push&per_page=100" | python3 -c '
import json,sys
runs=json.load(sys.stdin)["workflow_runs"]
ended=[r for r in runs if r["status"]=="completed"]
failed=[r for r in ended if r["conclusion"] not in ("success","skipped","neutral")]
built=any(r["path"].split("@")[0]==".github/workflows/verify.yml" and r["conclusion"]=="success" for r in ended)
print("failed" if failed else "ok" if built and len(ended)==len(runs) else "none" if not runs else "pending")'
}

if [ -n "$want_sha" ]; then
  sha="$want_sha"
  [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { log "Bad revision $sha"; exit 2; }
  if [ "$sha" = "$current" ]; then log "Already running $sha"; exit 0; fi
  ci_ok="$(ci_state "$sha")"
else
  # The newest main commit whose CI passed. On a busy day each merge landed before the
  # previous commit's CI finished, so "newest only" found it pending every time and
  # staging stood still (14 December). Look back along main's merges, at most three
  # commits (GitHub's unauthenticated limit is 60 calls an hour), never past the
  # running release, and never at a commit that failed before.
  sha=""; ci_ok="none"; newest="$(git -C "$MATLAO_SRC" rev-parse origin/main)"
  for candidate in $(git -C "$MATLAO_SRC" rev-list --first-parent --max-count=3 origin/main); do
    if [ "$candidate" = "$current" ]; then
      [ -n "$sha" ] || { log "Already running $candidate"; exit 0; }
      break
    fi
    if [ -f "$failed_list" ] && grep -qx "$candidate" "$failed_list"; then
      [ "$candidate" = "$newest" ] && log "Release of $candidate failed before; not retrying automatically. Use --sha to retry."
      continue
    fi
    state="$(ci_state "$candidate")"
    [ -n "$sha" ] || { sha="$candidate"; ci_ok="$state"; }
    if [ "$state" = ok ]; then sha="$candidate"; ci_ok=ok; break; fi
    [ "$state" = failed ] && continue
  done
  [ -n "$sha" ] || { log "Nothing new to release."; exit 0; }
  # Never move backwards: the chosen commit must contain the running one.
  if [ -n "$current" ] && ! git -C "$MATLAO_SRC" merge-base --is-ancestor "$current" "$sha" 2>/dev/null; then
    log "$sha does not contain the running $current; not deploying."; exit 0
  fi
fi
if [ "$ci_ok" != ok ]; then log "CI for $sha is $ci_ok; not deploying."; status "skipped $sha ci=$ci_ok $(date -u +%FT%TZ)"; exit 0; fi
log "Deploying $sha (running $current)"
[ "$dry_run" = 1 ] && { log "Dry run: stopping before any change."; exit 0; }
trap on_exit EXIT
# Building images on a nearly full disk could stop every app on this shared server
# (23 December: 99% full). Wait for space; this does not count as an attempt.
min_free_mb="${MATLAO_MIN_FREE_MB:-4000}"; [[ "$min_free_mb" =~ ^[0-9]+$ ]] || min_free_mb=4000
free_mb="$(df -Pm "$MATLAO_BUILD_ROOT" | awk 'NR==2{print $4}')"
if [ "$free_mb" -lt "$min_free_mb" ]; then
  log "Only $free_mb MB free, $min_free_mb MB needed; not deploying $sha."
  fault="is waiting for disk space"
  status "waiting for disk space: $free_mb MB free, $min_free_mb MB needed, for $sha $(date -u +%FT%TZ)"; exit 1
fi
# A release that stops before the switch (backup, restore check, build) is not in
# failed-revisions, so count attempts and stop retrying a commit after three.
attempts_file="$MATLAO_STATE_DIR/deploy-attempts"
tries="$(grep -cx "$sha" "$attempts_file" 2>/dev/null || true)"
if [ -z "$want_sha" ] && [ "${tries:-0}" -ge 3 ]; then
  log "Gave up on $sha after $tries attempts. Use --sha to retry."; status "gave up $sha after $tries attempts $(date -u +%FT%TZ)"; exit 0
fi
printf '%s\n' "$sha" >> "$attempts_file"

short="${sha:0:7}"; src="$MATLAO_BUILD_ROOT/src-$short"; stamp="$(date -u +%Y%m%dT%H%M%SZ)"
if [ ! -d "$src" ]; then git -C "$MATLAO_SRC" worktree add --detach "$src" "$sha" >/dev/null; fi
[ "$(git -C "$src" rev-parse HEAD)" = "$sha" ] || { log "Source folder is not at $sha"; exit 1; }
# umask 077 makes the checkout root-only, but PostgreSQL runs its first-time setup
# script as its own user: on an empty volume it failed with "Permission denied".
chmod 0644 "$src/ops/init-database.sh"

compose_old() { docker compose -p matlao --env-file "$MATLAO_ENV_FILE" -f "$MATLAO_BUILD_ROOT/src-${current:0:7}/ops/compose.yml" -f "$MATLAO_ROUTING_FILE" "$@"; }
compose_new() { docker compose -p matlao --env-file "$MATLAO_ENV_FILE" -f "$src/ops/compose.yml" -f "$MATLAO_ROUTING_FILE" "$@"; }

# 1. Recovery point, checked by a real restore into a throwaway container.
# `sed -n 1p` reads the whole list. `head -1` closed the pipe early, and once there were
# enough backups ls failed and pipefail stopped the release by chance (23 December).
( cd "$src" && MATLAO_COMPOSE_FILE="$MATLAO_BUILD_ROOT/src-${current:0:7}/ops/compose.yml" bash scripts/backup.sh "$MATLAO_BACKUP_DIR" ) </dev/null
dump="$(ls -1t "$MATLAO_BACKUP_DIR"/matlao-*.dump | sed -n 1p)"
( cd "$MATLAO_BACKUP_DIR" && sha256sum -c "$(basename "$dump").sha256" ) </dev/null
POSTGRES_IMAGE="$(sed -n 's/^POSTGRES_IMAGE=//p' "$MATLAO_ENV_FILE" | tail -1)" bash "$src/scripts/restore-check.sh" "$dump" </dev/null
log "Recovery point $dump"

# 2. Get both images of the exact commit: downloaded from GitHub where that is chosen and works,
# otherwise built here and pushed to the local registry.
api_ref=""; web_ref=""
if [ "${MATLAO_IMAGE_SOURCE:-build}" = github ] && from_github "$sha"; then
  log "Images downloaded from GitHub; nothing was built here."
else
  [ "${MATLAO_IMAGE_SOURCE:-build}" != github ] || log "Building the images here instead."
  for component in api web; do
    docker build -q -f "$src/ops/Dockerfile.$component" -t "$MATLAO_REGISTRY/matlao-$component:$sha" "$src" >/dev/null
    docker push -q "$MATLAO_REGISTRY/matlao-$component:$sha" >/dev/null
  done
  api_ref="$(docker inspect --format '{{index .RepoDigests 0}}' "$MATLAO_REGISTRY/matlao-api:$sha")"
  web_ref="$(docker inspect --format '{{index .RepoDigests 0}}' "$MATLAO_REGISTRY/matlao-web:$sha")"
fi

# 3. Switch, keeping the previous environment file for rollback.
cp -p "$MATLAO_ENV_FILE" "$MATLAO_ENV_FILE.pre-$short-$stamp"
printf 'previous_revision=%s\nprevious_env=%s\nrecovery_point=%s\n' "$current" "$MATLAO_ENV_FILE.pre-$short-$stamp" "$dump" > "$MATLAO_STATE_DIR/rollback-pre-$short-$stamp.txt"
sed -i -e "s|^APP_REVISION=.*|APP_REVISION=$sha|" -e "s|^MATLAO_API_IMAGE=.*|MATLAO_API_IMAGE=$api_ref|" -e "s|^MATLAO_WEB_IMAGE=.*|MATLAO_WEB_IMAGE=$web_ref|" "$MATLAO_ENV_FILE"

fault="stopped in the middle of the switch: look at staging now"

rollback() {
  log "Release failed: $1. Restoring $current."
  fault="$1, so the version before it was put back"
  cp -p "$MATLAO_ENV_FILE.pre-$short-$stamp" "$MATLAO_ENV_FILE"
  compose_old up -d --no-deps --remove-orphans api worker web </dev/null || true
  status "failed $sha: $1; rolled back to $current $(date -u +%FT%TZ)"
  printf '%s\n' "$sha" >> "$failed_list"
  exit 1
}
# The database keeps running across releases. Its bind-mounted init script lives in
# each revision's source folder, so a plain `up` saw a changed path and recreated
# PostgreSQL on every release (staging, 12 December). --no-recreate starts it only if
# it is missing; changing its image or settings stays an operator step. The app
# services use --no-deps so their depends_on cannot recreate it either.
compose_new up -d --no-recreate --wait postgres </dev/null || rollback "database start"
db_running_image="$(docker inspect --format '{{.Config.Image}}' "$(compose_new ps -q postgres)" 2>/dev/null || true)"
db_wanted_image="$(grep -m1 '^postgres' < <(compose_new config --images 2>/dev/null) || true)"
[ -z "$db_wanted_image" ] || [ "$db_running_image" = "$db_wanted_image" ] ||
  log "Note: the database runs $db_running_image but compose.yml now asks for $db_wanted_image. Recreating it is an operator step."
compose_new up -d --no-deps --force-recreate migrate </dev/null || rollback "compose up or migrations"
docker wait "$(compose_new ps -a -q migrate)" >/dev/null || rollback "migrations did not finish"
migrate_exit="$(docker inspect --format '{{.State.ExitCode}}' "$(compose_new ps -a -q migrate)")"
[ "$migrate_exit" = 0 ] || rollback "migrations exited $migrate_exit"
# Switch the api first and wait for it to answer, while the old web
# keeps serving pages. Only then replace web, so the public site is gone only for the
# seconds the new web takes to start (13 December: recreating all three together left
# no web container for about 17 s, shown by Cloudflare as a 502).
# The worker is replaced last: compose waited for the old worker (6 min stop grace for
# a running decode) before starting the new api, which could keep /api down for minutes.
# The old worker already runs against the migrated database, so it can briefly run
# beside the new api.
compose_new up -d --no-deps --remove-orphans api </dev/null || rollback "compose up (api)"
for _ in $(seq 1 60); do
  [ "$(docker inspect --format '{{.State.Health.Status}}' "$(compose_new ps -q api)")" = healthy ] && break; sleep 1
done
# Never replace the working web while the new api is not answering.
[ "$(docker inspect --format '{{.State.Health.Status}}' "$(compose_new ps -q api)")" = healthy ] || rollback "api did not become healthy"
compose_new up -d --no-deps web </dev/null || rollback "compose up (web)"
compose_new up -d --no-deps worker </dev/null || rollback "compose up (worker)"
for _ in $(seq 1 40); do
  unhealthy="$(for c in api web; do docker inspect --format '{{.State.Health.Status}}' "$(compose_new ps -q "$c")"; done | grep -vc '^healthy$' || true)"
  [ "$unhealthy" = 0 ] && break; sleep 3
done
[ "$unhealthy" = 0 ] || rollback "api or web did not become healthy"

# 4. Verify from inside the project network.
web_container="$(compose_new ps -q web)"
for path in /api/health/live /api/health/ready; do
  body="$(docker exec "$web_container" node -e "fetch('http://matlao-api:3001'+process.argv[1]).then(async r=>{if(r.status!==200)process.exit(1);process.stdout.write(await r.text())}).catch(()=>process.exit(1))" "$path")" || rollback "$path did not return 200"
  grep -q "\"$sha\"" <<<"$body" || rollback "$path reported another revision"
done
log "Deployed $sha; health and revision verified."
status "deployed $sha $(date -u +%FT%TZ) recovery_point=$dump"
tell release ok "$short"
trap - EXIT

# 5. Keep only the newest releases (running one and the one before it at least). This
# removes Matlao's own build folders and image tags only, never other projects' images.
keep="${MATLAO_KEEP_RELEASES:-3}"; [ "$keep" -ge 2 ] 2>/dev/null || keep=3
prev_short="${current:0:7}"
# The running database still mounts its init script from the release that created it
# (it is no longer recreated each release), so that folder must survive cleanup or the
# database would fail to start after its next restart.
db_short="$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/docker-entrypoint-initdb.d/10-matlao-roles.sh"}}{{.Source}}{{end}}{{end}}' "$(compose_new ps -q postgres)" 2>/dev/null | sed -n 's|.*/src-\([^/]*\)/ops/init-database.sh$|\1|p')"
ls -1dt "$MATLAO_BUILD_ROOT"/src-* 2>/dev/null | tail -n +"$((keep + 1))" | while read -r old; do
  old_short="${old##*/src-}"
  [ "$old_short" = "$short" ] || [ "$old_short" = "$prev_short" ] || [ "$old_short" = "$db_short" ] && continue
  old_sha="$(git -C "$old" rev-parse HEAD 2>/dev/null || true)"
  git -C "$MATLAO_SRC" worktree remove --force "$old" 2>/dev/null || rm -rf -- "$old"
  if [[ "$old_sha" =~ ^[0-9a-f]{40}$ ]]; then
    docker image rm "$MATLAO_REGISTRY/matlao-api:$old_sha" "$MATLAO_REGISTRY/matlao-web:$old_sha" >/dev/null 2>&1 || true
  fi
  log "Removed old release $old_short"
done
git -C "$MATLAO_SRC" worktree prune
