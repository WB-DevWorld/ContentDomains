#!/bin/sh
# usage: run.sh a|b|c   (after 1_base.sql). Run as root: it restarts the private server and empties the file cache for the cold runs.
cd "$(dirname "$0")"; W=$1; P="psql -h 127.0.0.1 -p 5599 -U arch -X -v ON_ERROR_STOP=1 -v way=$W bench"
cold(){ setpriv --reuid=postgres --regid=postgres --init-groups /usr/lib/postgresql/16/bin/pg_ctl -D /tmp/arch/model/pg/data -l /tmp/arch/model/pg/log -w restart >/dev/null; sync; echo 3 > /proc/sys/vm/drop_caches; }
case $2 in build) $P -f 2_build_$W.sql; $P -q -f common.sql -c checkpoint;;
 read) $P -q -c "delete from took where way='$W'" ; cold; $P -q -f 3_cold.sql; cold; $P -q -f 3_cold2.sql; $P -q -f 4_warm.sql;;
 write) $P -q -f 5_writes.sql;; esac
