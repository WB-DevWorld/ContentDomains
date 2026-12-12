#!/usr/bin/env bash
set -euo pipefail
# Run from the repository root with the protected deployment environment selected.
task_compose_file="${MATLAO_COMPOSE_FILE:-ops/compose.yml}"
task_env_file="${MATLAO_ENV_FILE:?Select the protected deployment environment file}"
task_backup_dir="${1:?Pass backup output directory}"
mkdir -p "$task_backup_dir"
chmod 700 "$task_backup_dir"
task_timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
task_dump="$task_backup_dir/matlao-$task_timestamp.dump"
umask 077
docker compose --env-file "$task_env_file" -f "$task_compose_file" exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$task_dump"
test -s "$task_dump"
sha256sum "$task_dump" > "$task_dump.sha256"
printf 'Created backup and checksum; off-host copy and restore verification remain required.\n'

