#!/usr/bin/env bash
# Patroni runs this once, in the very first copy of a new database: makes Matlao's database and its
# separate logins with the same script as a single server (init-database.sh).
set -Eeuo pipefail
export PGHOST=/var/run/postgresql PGDATA=/data/main
psql --no-psqlrc -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres -v name="$POSTGRES_DB" <<'SQL'
CREATE DATABASE :"name";
SQL
bash /opt/matlao/init-database.sh
