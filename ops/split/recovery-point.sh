#!/usr/bin/env bash
# Step of a release on split servers (M-217): refuses to go on without a fresh, good backup, because
# changes to the database are not undone when a release goes back. An empty database needs none.
set -euo pipefail
# shellcheck source=ops/split/database-address.sh
. "$(dirname "${BASH_SOURCE[0]}")/database-address.sh"
database_address "${DATABASE_URL:?}"
ask() { psql -v ON_ERROR_STOP=1 -v minutes="${MAX_AGE:?}" -At; }
if [ "$(ask <<<"SELECT to_regclass('public.accounts') IS NULL")" = t ]; then
  echo 'Empty database: no backup is needed.'
  exit 0
fi
last="$(ask <<<"SELECT CASE WHEN ok_at > now() - make_interval(mins => :'minutes'::int) THEN 'fresh' ELSE to_char(ok_at,'YYYY-MM-DD HH24:MI') END FROM ops_signals WHERE name='backup'")"
if [ "$last" = fresh ]; then
  echo "Good backup in the last $MAX_AGE minutes."
  exit 0
fi
echo "REFUSED: the last good backup is from ${last:-never}. Run the schedule \"Matlao backup\" in Dokploy, then deploy again. Nothing was changed." >&2
exit 1
