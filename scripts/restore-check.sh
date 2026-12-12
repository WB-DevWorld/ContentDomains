#!/usr/bin/env bash
set -euo pipefail
# Restore ONLY into a disposable PostgreSQL container, never into the application database.
# Run on the staging host after copying an encrypted backup from its off-host destination.
task_dump="${1:?Pass a custom-format PostgreSQL dump file}"
test -s "$task_dump"
task_container="matlao-restore-check-$(date -u +%Y%m%d%H%M%S)"
task_image="${POSTGRES_IMAGE:-postgres:17-bookworm}"
task_password="$(openssl rand -hex 24)"
trap 'docker rm -fv "$task_container" >/dev/null 2>&1 || true' EXIT
docker run --rm -d --name "$task_container" --network none -e POSTGRES_PASSWORD="$task_password" -e POSTGRES_DB=restore_check "$task_image" >/dev/null
for task_attempt in {1..30}; do
  if docker exec "$task_container" pg_isready -U postgres -d restore_check >/dev/null 2>&1; then break; fi
  sleep 1
done
docker exec -i "$task_container" pg_restore --exit-on-error --no-owner --no-acl -U postgres -d restore_check < "$task_dump"
docker exec "$task_container" psql -v ON_ERROR_STOP=1 -U postgres -d restore_check -c 'SELECT count(*) AS applied_migrations FROM schema_migrations; SELECT count(*) AS accounts FROM accounts; SELECT count(*) AS posts FROM posts;'
printf 'Restore succeeded in a disposable container. Record elapsed time and verify an authorized sample separately.\n'

