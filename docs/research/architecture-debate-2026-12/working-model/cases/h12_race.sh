#!/bin/sh
# 40 buyers try to buy the last piece at the same moment, over 40 connections; then 200 orders race for the 23 kettles added here.
H="-h 127.0.0.1 -p 5599 -U arch"; D=$(mktemp -d); chmod 755 $D
psql $H v2 -X -q <<S
create table race(outcome text);
create function try_buy(o bigint) returns void language plpgsql as \$\$ declare r text:='bought'; begin begin perform place_order(4,'GH',jsonb_build_array(jsonb_build_object('offer',o,'q',1))); exception when others then r:=split_part(sqlerrm,':',1); end; insert into race values(r); end \$\$;
S
echo "select try_buy(off('Seller A','last piece'));" > $D/a.sql
pgbench $H -n -c 40 -j 4 -t 1 -f $D/a.sql v2 2>&1 | grep -E 'processed|failed'
psql $H v2 -X -c "select 'last piece' what,outcome,count(*) from race group by 2 order by 2" -c "truncate race" -c "update stock set quantity=quantity+23 where thing_id=n('kettle')"
echo "select try_buy(off('Seller A','kettle'));" > $D/b.sql
pgbench $H -n -c 40 -j 4 -t 5 -f $D/b.sql v2 2>&1 | grep -E 'processed|failed'
psql $H v2 -X -c "select '23 kettles' what,outcome,count(*) from race group by 2 order by 2" -c "select promised,quantity from stock where thing_id=n('kettle')"
