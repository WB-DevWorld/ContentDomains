#!/bin/sh
# usage: run_cases.sh   (needs a PostgreSQL 16 at the address in $PSQL)
cd "$(dirname "$0")"; PSQL=${PSQL:-"psql -h 127.0.0.1 -p 5599 -U arch"}
$PSQL postgres -qc 'drop database if exists v2' -c 'create database v2'
R="$PSQL v2 -X -q -v ON_ERROR_STOP=1 -o /dev/null"
$R -f ../schema.sql && $R -f ../functions.sql || exit 1
for f in 00_setup 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16; do echo "-- h$f"; $R -f h$f.sql; done
$PSQL v2 -X -f report.sql
