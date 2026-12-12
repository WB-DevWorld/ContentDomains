#!/usr/bin/env bash
# Nightly Matlao database backup (M-038): dump, verify the checksum, prove it restores
# in a throwaway container, and optionally copy it off the host.
# Settings come from /etc/matlao/deploy.conf (see deploy-staging.sh). Optional:
#   MATLAO_BACKUP_COPY_CMD   command run with the dump path as its argument to copy
#                            it (and its .sha256) off the host, e.g. an rclone wrapper.
#   MATLAO_BACKUP_KEEP_DAYS  delete dumps older than this many days. Unset means keep
#                            everything: nothing is deleted until the owner sets it.
set -euo pipefail
umask 077
set -a
# shellcheck disable=SC1091
. /etc/matlao/deploy.conf
set +a
: "${MATLAO_ENV_FILE:?}" "${MATLAO_BUILD_ROOT:?}" "${MATLAO_BACKUP_DIR:?}" "${MATLAO_STATE_DIR:?}"
current="$(sed -n 's/^APP_REVISION=//p' "$MATLAO_ENV_FILE" | tail -1)"
src="$MATLAO_BUILD_ROOT/src-${current:0:7}"
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
( cd "$src" && MATLAO_COMPOSE_FILE="$src/ops/compose.yml" bash scripts/backup.sh "$MATLAO_BACKUP_DIR" ) </dev/null
dump="$(ls -1t "$MATLAO_BACKUP_DIR"/matlao-*.dump | head -1)"
( cd "$MATLAO_BACKUP_DIR" && sha256sum -c "$(basename "$dump").sha256" ) </dev/null
POSTGRES_IMAGE="$(sed -n 's/^POSTGRES_IMAGE=//p' "$MATLAO_ENV_FILE" | tail -1)" bash "$src/scripts/restore-check.sh" "$dump" </dev/null
if [ -n "${MATLAO_BACKUP_COPY_CMD:-}" ]; then $MATLAO_BACKUP_COPY_CMD "$dump"; log "Copied off host."; else log "No off-host copy configured."; fi
if [[ "${MATLAO_BACKUP_KEEP_DAYS:-}" =~ ^[0-9]+$ ]] && [ "$MATLAO_BACKUP_KEEP_DAYS" -ge 7 ]; then
  find "$MATLAO_BACKUP_DIR" -maxdepth 1 -name 'matlao-*.dump*' -mtime +"$MATLAO_BACKUP_KEEP_DAYS" -print -delete
else
  log "No retention set; keeping every dump."
fi
printf 'backup %s ok %s\n' "$dump" "$(date -u +%FT%TZ)" > "$MATLAO_STATE_DIR/last-backup-status.txt"
log "Backup $dump verified."
