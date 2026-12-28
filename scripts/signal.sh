#!/usr/bin/env bash
# Tells Matlao how a job on the server went (M-172), so that Admin > Alerts shows it and
# people hear about a failure. Used by the release, backup and file copy scripts.
#   signal.sh <name> ok|failed [detail] [expect-minutes]
# expect-minutes: Matlao raises an alert when it has heard nothing for that long.
# MATLAO_COMPOSE_PROJECT names the Compose project (default matlao). It writes one row through
# the running database container. It always ends well: a report must never break the job itself.
# When the database is down nothing is written, and the outside check notices that instead.
set -u
name="${1:-}"; state="${2:-}"; detail="${3:-}"; expect="${4:-}"
[[ "$name" =~ ^[a-z][a-z0-9:_-]{1,60}$ ]] && [[ "$state" =~ ^(ok|failed)$ ]] || { echo "signal.sh: usage: <name> ok|failed [detail] [minutes]" >&2; exit 0; }
[[ "$expect" =~ ^[0-9]{1,5}$ ]] || expect=""
# Plain words only: no quotes, addresses or line breaks can come from an error message.
detail="$(printf '%s' "$detail" | tr -c 'A-Za-z0-9 .,:;%()_-' ' ' | cut -c1-200)"
if [ -n "${MATLAO_REMOTE_IP:-}" ]; then # the database is on another server; backup-nightly.sh sets the PG names (M-217)
  client=(docker run --rm -i --add-host "postgres:$MATLAO_REMOTE_IP" -e PGHOST -e PGPORT -e PGUSER -e PGPASSWORD -e PGDATABASE
    -e PGSSLMODE=require --user postgres --entrypoint psql "${MATLAO_REMOTE_IMAGE:-}" -q -v ON_ERROR_STOP=1)
else
  container="$(docker ps -q --filter "label=com.docker.compose.project=${MATLAO_COMPOSE_PROJECT:-matlao}" --filter label=com.docker.compose.service=postgres 2>/dev/null | sed -n 1p)"
  [ -n "$container" ] || { echo "signal.sh: the database is not running; $name $state was not recorded." >&2; exit 0; }
  client=(docker exec -i "$container" sh -c 'exec psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"' sh)
fi
# psql fills :'name' as a quoted value; the variables work in a script read from standard input.
timeout 20 "${client[@]}" \
  -v name="$name" -v state="$state" -v detail="$detail" -v expect="$expect" >/dev/null 2>&1 <<'SQL' || echo "signal.sh: $name $state was not recorded." >&2
INSERT INTO public.ops_signals(name,state,detail,expect_minutes,failures,heard_at,ok_at)
VALUES(:'name',:'state',:'detail',nullif(:'expect','')::integer,CASE WHEN :'state'='failed' THEN 1 ELSE 0 END,now(),CASE WHEN :'state'='ok' THEN now() END)
ON CONFLICT(name) DO UPDATE SET state=excluded.state,detail=excluded.detail,expect_minutes=excluded.expect_minutes,heard_at=now(),
  failures=CASE WHEN excluded.state='failed' THEN ops_signals.failures+1 ELSE 0 END,ok_at=coalesce(excluded.ok_at,ops_signals.ok_at);
SQL
exit 0
