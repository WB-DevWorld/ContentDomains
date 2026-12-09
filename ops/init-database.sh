#!/usr/bin/env bash
set -Eeuo pipefail

# Official PostgreSQL image runs this only after initializing an empty volume.
# The Compose entry guard refuses an existing volume without this version marker.
: "${PGDATA:?PostgreSQL data directory is required}"
: "${POSTGRES_USER:?Bootstrap administrator is required}"
: "${POSTGRES_DB:?Application database is required}"
: "${POSTGRES_PASSWORD:?Bootstrap administrator password is required}"
: "${MATLAO_MIGRATOR_PASSWORD:?Migrator password is required}"
: "${MATLAO_RUNTIME_PASSWORD:?Runtime password is required}"
if [[ -e "$PGDATA/matlao-role-isolation-v1" ]]; then
  printf '%s\n' 'Role bootstrap was already completed; automatic changes refused.' >&2
  exit 1
fi
if [[ "$POSTGRES_USER" == 'matlao_migrator' || "$POSTGRES_USER" == 'matlao_runtime' ]]; then
  printf '%s\n' 'The bootstrap administrator must be distinct from application roles.' >&2
  exit 1
fi
for task_password_name in POSTGRES_PASSWORD MATLAO_MIGRATOR_PASSWORD MATLAO_RUNTIME_PASSWORD; do
  task_password="${!task_password_name}"
  if [[ ${#task_password} -lt 32 || "$task_password" == *CHANGE_ME* || "$task_password" == *REPLACE_ME* ]]; then
    printf '%s\n' 'Database bootstrap requires three distinct non-placeholder passwords of at least 32 characters.' >&2
    exit 1
  fi
done
unset task_password
if [[ "$POSTGRES_PASSWORD" == "$MATLAO_MIGRATOR_PASSWORD" || "$POSTGRES_PASSWORD" == "$MATLAO_RUNTIME_PASSWORD" || "$MATLAO_MIGRATOR_PASSWORD" == "$MATLAO_RUNTIME_PASSWORD" ]]; then
  printf '%s\n' 'Database bootstrap passwords must be distinct.' >&2
  exit 1
fi

# Read secrets from the process environment inside psql, never command arguments.
# Identifier/literal quoting is performed by PostgreSQL format(), not the shell.
psql --no-psqlrc --quiet --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\set ECHO none
\getenv database POSTGRES_DB
\getenv migrator_password MATLAO_MIGRATOR_PASSWORD
\getenv runtime_password MATLAO_RUNTIME_PASSWORD
BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('matlao_migrator','matlao_runtime'))
    OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f')) THEN
    RAISE EXCEPTION 'Existing roles or application objects require an operator-reviewed migration; bootstrap refused';
  END IF;
END
$$;
SET LOCAL password_encryption='scram-sha-256';
SELECT format('CREATE ROLE matlao_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD %L', :'migrator_password') \gexec
SELECT format('CREATE ROLE matlao_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD %L', :'runtime_password') \gexec
REVOKE ALL ON DATABASE :"database" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"database" TO matlao_migrator,matlao_runtime;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO matlao_migrator;
GRANT USAGE ON SCHEMA public TO matlao_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE matlao_migrator IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
COMMIT;
SQL
umask 077
printf '%s\n' 'matlao-role-isolation-v1' > "$PGDATA/matlao-role-isolation-v1"
printf '%s\n' 'Created isolated migration/runtime roles for the new Matlao database.'
