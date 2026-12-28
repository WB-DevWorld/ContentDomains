#!/usr/bin/env bash
# The second copy of members' files (M-172). Original uploads used to exist once, in the
# storage bucket. This keeps the same files in a second bucket, with a key of its own and
# preferably at another provider, so that neither a mistake nor a lost account takes them.
#
# Usage: media-copy.sh [--check]
#   --check   only counts what is missing from the copy; changes nothing
#
# It reads $MATLAO_DEPLOY_CONF like backup-nightly.sh, and from the protected environment file:
#   B2_ENDPOINT, B2_REGION, B2_BUCKET, B2_ACCESS_KEY_ID, B2_SECRET_ACCESS_KEY   the original
#   MATLAO_MEDIA_COPY_S3_ENDPOINT, _REGION, _BUCKET, _ACCESS_KEY_ID, _SECRET_ACCESS_KEY   the copy
#
# How deletion works: a file that a member deleted leaves "current/" at the next run and waits in
# "removed/<day>/" for MATLAO_MEDIA_COPY_KEEP_DAYS (default 30, at most 30), then it is gone for
# good. So a mistake can be undone for a month, and a deletion is final after it.
# A run that would take away more than MATLAO_MEDIA_COPY_MAX_REMOVED files (default 500), or more
# than a tenth of them once there are over 100, stops: that is not how members delete.
set -euo pipefail
umask 077
conf="${MATLAO_DEPLOY_CONF:-/etc/matlao/deploy.conf}"
check=0
while [ $# -gt 0 ]; do case "$1" in --check) check=1;; *) echo "Unknown option $1" >&2; exit 2;; esac; shift; done
set -a
# shellcheck disable=SC1090
. "$conf"
set +a
: "${MATLAO_ENV_FILE:?}" "${MATLAO_STATE_DIR:?}"
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
envval() { sed -n "s/^$1=//p" "$MATLAO_ENV_FILE" | tail -1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"; }
here="$(cd "$(dirname "$0")" && pwd)"
tell() { # beside this file in a release folder, or in the running release when installed on its own
  local script="$here/signal.sh" current
  current="$(envval APP_REVISION)"
  [ -f "$script" ] || script="${MATLAO_BUILD_ROOT:-/nonexistent}/src-${current:0:7}/scripts/signal.sh"
  [ ! -f "$script" ] || bash "$script" "$@" </dev/null || true
}
reason="stopped unexpectedly"
work="$(mktemp -d)"
on_exit() {
  local rc=$?
  rm -rf -- "$work"
  [ "$rc" = 0 ] || { log "File copy FAILED: $reason"
    # Looking, or the first try of media-copy-setup.sh: whoever runs it reads this, nobody else needs to hear.
    [ "$check" = 1 ] || [ -n "${MATLAO_MEDIA_COPY_FIRST:-}" ] || tell file-copy failed "$reason" 1560; }
}
trap on_exit EXIT
fail() { reason="$1"; exit 1; }

for name in B2_ENDPOINT B2_BUCKET B2_ACCESS_KEY_ID B2_SECRET_ACCESS_KEY MATLAO_MEDIA_COPY_S3_ENDPOINT MATLAO_MEDIA_COPY_S3_BUCKET \
  MATLAO_MEDIA_COPY_S3_ACCESS_KEY_ID MATLAO_MEDIA_COPY_S3_SECRET_ACCESS_KEY; do
  [ -n "$(envval "$name")" ] || fail "$name is not set"
done
from_bucket="$(envval B2_BUCKET)"; to_bucket="$(envval MATLAO_MEDIA_COPY_S3_BUCKET)"
[ "$from_bucket" != "$to_bucket" ] || fail "the copy must be in another bucket than the original"
[ "$(envval B2_ACCESS_KEY_ID)" != "$(envval MATLAO_MEDIA_COPY_S3_ACCESS_KEY_ID)" ] || fail "the copy needs a key of its own"
[ "$to_bucket" != "$(envval R2_BUCKET)" ] || fail "the copy must not be in the public media bucket"
keep="${MATLAO_MEDIA_COPY_KEEP_DAYS:-30}"
[[ "$keep" =~ ^[0-9]+$ ]] && [ "$keep" -ge 1 ] && [ "$keep" -le 30 ] || fail "MATLAO_MEDIA_COPY_KEEP_DAYS must be 1 to 30"
max_removed="${MATLAO_MEDIA_COPY_MAX_REMOVED:-500}"
[[ "$max_removed" =~ ^[0-9]+$ ]] || fail "MATLAO_MEDIA_COPY_MAX_REMOVED must be a number"

exec 8>"$MATLAO_STATE_DIR/media-copy.lock"
flock -n 8 || { log "Another file copy is running."; trap - EXIT; rm -rf -- "$work"; exit 0; }

# rclone in a throwaway container. The keys go in through a file only root can read, never on a
# command line. MATLAO_RCLONE replaces the container with a program of the same behaviour (tests).
printf '%s\n' RCLONE_LOG_LEVEL=ERROR RCLONE_CONFIG_FROM_TYPE=s3 "RCLONE_CONFIG_FROM_PROVIDER=${MATLAO_MEDIA_FROM_PROVIDER:-Other}" \
  "RCLONE_CONFIG_FROM_ENDPOINT=$(envval B2_ENDPOINT)" "RCLONE_CONFIG_FROM_REGION=$(envval B2_REGION)" \
  "RCLONE_CONFIG_FROM_ACCESS_KEY_ID=$(envval B2_ACCESS_KEY_ID)" "RCLONE_CONFIG_FROM_SECRET_ACCESS_KEY=$(envval B2_SECRET_ACCESS_KEY)" \
  RCLONE_CONFIG_FROM_NO_CHECK_BUCKET=true \
  RCLONE_CONFIG_TO_TYPE=s3 "RCLONE_CONFIG_TO_PROVIDER=${MATLAO_MEDIA_COPY_S3_PROVIDER:-Other}" \
  "RCLONE_CONFIG_TO_ENDPOINT=$(envval MATLAO_MEDIA_COPY_S3_ENDPOINT)" "RCLONE_CONFIG_TO_REGION=$(envval MATLAO_MEDIA_COPY_S3_REGION)" \
  "RCLONE_CONFIG_TO_ACCESS_KEY_ID=$(envval MATLAO_MEDIA_COPY_S3_ACCESS_KEY_ID)" "RCLONE_CONFIG_TO_SECRET_ACCESS_KEY=$(envval MATLAO_MEDIA_COPY_S3_SECRET_ACCESS_KEY)" \
  RCLONE_CONFIG_TO_NO_CHECK_BUCKET=true > "$work/rclone.env"
rclone() {
  if [ -n "${MATLAO_RCLONE:-}" ]; then "$MATLAO_RCLONE" "$@"; return; fi
  docker run --rm -i --network "${MATLAO_RCLONE_NETWORK:-bridge}" --memory 512m --env-file "$work/rclone.env" "${MATLAO_RCLONE_IMAGE:-rclone/rclone:1.69}" "$@"
}
from="from:$from_bucket"; to="to:$to_bucket"

# 1. What is there, and what would go.
rclone lsf -R --files-only "$from" </dev/null | LC_ALL=C sort > "$work/from" || fail "the original files could not be listed"
rclone lsf -R --files-only "$to/current" </dev/null 2>"$work/error" | LC_ALL=C sort > "$work/to" || {
  grep -qi 'directory not found' "$work/error" || fail "the copy could not be listed"; : > "$work/to"; }
originals="$(wc -l < "$work/from")"; copies="$(wc -l < "$work/to")"
missing="$(LC_ALL=C comm -23 "$work/from" "$work/to" | wc -l)"; gone="$(LC_ALL=C comm -13 "$work/from" "$work/to" | wc -l)"
log "Originals $originals, copies $copies, not copied yet $missing, deleted since $gone."
if [ "$check" = 1 ]; then echo "FILE COPY $([ "$missing" = 0 ] && echo COMPLETE || echo BEHIND) originals=$originals missing=$missing"; exit 0; fi
[ "$originals" -gt 0 ] || [ "$copies" -eq 0 ] || fail "the original bucket looks empty, so nothing was changed"
if [ "$gone" -gt "$max_removed" ] || { [ "$copies" -gt 100 ] && [ $((gone * 10)) -gt "$copies" ]; }; then
  fail "$gone files are missing from the original bucket. Nothing was changed. Look before running it again"
fi

# 2. Copy, and set deleted or changed files aside under today's date.
today="$(date -u +%F)"
rclone sync "$from" "$to/current" --backup-dir "$to/removed/$today" --transfers 4 --checkers 8 --retries 3 </dev/null || fail "copying did not finish"

# 3. Files deleted longer ago than the days they are kept go for good.
limit="$(date -u -d "$keep days ago" +%F)"
{ rclone lsf --dirs-only "$to/removed" </dev/null 2>/dev/null || true; } | tr -d / > "$work/days"
while read -r day; do
  if [[ "$day" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] && [[ "$day" < "$limit" ]]; then
    rclone purge "$to/removed/$day" </dev/null || fail "old deleted files could not be removed"
    log "Removed for good what was deleted on $day."
  fi
done < "$work/days"

# 4. Read it back: every original is in the copy with the same size.
matches() { rclone check "$from" "$to/current" --one-way --size-only </dev/null; }
# Members add files while this runs. Those are copied once more, without removing anything.
matches || { rclone copy "$from" "$to/current" --backup-dir "$to/removed/$today" </dev/null && matches; } || fail "the copy does not match the original"
printf 'file copy ok originals=%s %s\n' "$originals" "$(date -u +%FT%TZ)" > "$MATLAO_STATE_DIR/last-media-copy-status.txt"
tell file-copy ok "$originals files" 1560
log "File copy verified."
