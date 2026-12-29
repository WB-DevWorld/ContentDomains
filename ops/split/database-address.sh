#!/usr/bin/env bash
# Puts a database address into the PG... names that pg_dump and psql read by themselves (M-217). On a
# command line anybody on the server could read the password in the list of running programs.
# What follows the question mark goes: libpq does not know the application's sslmode=no-verify.
database_address() { # postgresql://user:password@host[:port]/database[?...]
  local address="${1%%\?*}" who where
  address="${address#*://}"; who="${address%@*}"; where="${address##*@}"
  [[ "$address" == *:*@*/* ]] || { echo "The database address cannot be read." >&2; return 1; }
  PGDATABASE="${where#*/}"; where="${where%%/*}"; PGHOST="${where%%:*}"; PGPORT=5432
  [[ "$where" != *:* ]] || PGPORT="${where#*:}"
  PGUSER="${who%%:*}"; PGPASSWORD="${who#*:}"
  # %40 and the like become the character itself.
  PGPASSWORD="${PGPASSWORD//\\/\\\\}"; printf -v PGPASSWORD '%b' "${PGPASSWORD//%/\\x}"
  export PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
}
