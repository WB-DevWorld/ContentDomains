#!/usr/bin/env bash
set -euo pipefail
# Run from the repository root with the protected deployment environment selected.
# MATLAO_COMPOSE_FILE may list several files separated by ':' (production adds
# ops/compose.production.yml); MATLAO_COMPOSE_PROJECT selects the Compose project
# (production uses matlao-prod). Without them this behaves as before (staging).
task_compose_files="${MATLAO_COMPOSE_FILE:-ops/compose.yml}"
task_env_file="${MATLAO_ENV_FILE:?Select the protected deployment environment file}"
task_backup_dir="${1:?Pass backup output directory}"
task_compose_args=()
if [ -n "${MATLAO_COMPOSE_PROJECT:-}" ]; then task_compose_args+=(-p "$MATLAO_COMPOSE_PROJECT"); fi
IFS=':' read -r -a task_files <<< "$task_compose_files"
for task_file in "${task_files[@]}"; do task_compose_args+=(-f "$task_file"); done
mkdir -p "$task_backup_dir"
chmod 700 "$task_backup_dir"
task_timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
task_dump="$task_backup_dir/matlao-$task_timestamp.dump"
umask 077
if [ -n "${MATLAO_REMOTE_IP:-}" ]; then # the database is on another server; backup-nightly.sh sets the PG names (M-217)
  docker run --rm --add-host "postgres:$MATLAO_REMOTE_IP" -e PGHOST -e PGPORT -e PGUSER -e PGPASSWORD -e PGDATABASE \
    -e PGSSLMODE=require --user postgres --entrypoint pg_dump "${MATLAO_REMOTE_IMAGE:?}" -Fc > "$task_dump"
else
  docker compose --env-file "$task_env_file" "${task_compose_args[@]}" exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$task_dump"
fi
test -s "$task_dump"
sha256sum "$task_dump" > "$task_dump.sha256"
printf 'Created backup and checksum; off-host copy and restore verification remain required.\n'
