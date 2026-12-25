-- Shared data for the three ways of storing values. Made-up, repeatable (hashes, no random()).
\timing on
create extension if not exists btree_gin; create extension if not exists pg_prewarm;
create function h(x bigint, seed int) returns bigint immutable parallel safe language sql as $$ select abs(hashint8extended(x,seed)) $$;
create table kind(id int primary key, parent_id int, level int);
insert into kind select 0,null,0; insert into kind select i,0,1 from generate_series(1,50) i; insert into kind select 100+i,1+(i%50),2 from generate_series(0,499) i; insert into kind select 1000+i,100+(i%500),3 from generate_series(0,4449) i;
create table kind_attribute(kind_id int, attribute_id int, primary key(kind_id,attribute_id));
insert into kind_attribute select 0,i from generate_series(1,5) i union all select k,6+(k-1)*5+j from generate_series(1,50) k,generate_series(0,4) j
 union all select 100+k,256+((k*7+j*13)%500) from generate_series(0,499) k,generate_series(0,4) j union all select 1000+k,756+((k*11+j*97)%1200) from generate_series(0,4449) k,generate_series(0,11) j;
create table asked as select l.id kind_id, array_agg(ka.attribute_id) attrs from kind l join kind m on m.id=l.parent_id join kind_attribute ka on ka.kind_id in (0,m.parent_id,m.id,l.id) where l.level=3 group by 1; create unique index on asked(kind_id);
-- 1,000,000 products, 5,000 businesses, few big kinds and many small ones
create table product as select i::bigint id, (1000+floor(4450*power((h(i,1)%1000000)/1000000.0,3)))::int kind_id, (1+floor(5000*power((h(i,2)%1000000)/1000000.0,2)))::int business_id, h(i,3)%10<>0 shared from generate_series(1,1000000) i;
alter table product add primary key(id); create index on product(kind_id); analyze;
-- every value that was ever said, in the order it arrived (file by file)
create table said as select row_number() over(order by ord,product_id,attribute_id) id, x.* from (
  select v.*, case when source_id>=5000 and source_id<10000 then source_id-5000 else source_id end ord from (
   select p.id product_id, a attribute_id,
     case when hh%10<6 then (1+p.id/1000)::int when hh%10<8 then (10001+h(p.id,4)%200)::int else (20001+h(p.id,5)%1000)::int end source_id,
     case when a%3<>0 and hh/100%100>=3 then 'v'||(1+floor(12*power((hh/10000%1000)/1000.0,2)))::int end txt,
     case when a%3=0 and hh/100%100>=3 then (hh/10000%1000)::numeric end num,
     case when hh/100%100<3 then 'u' else 'v' end::"char" state, case when a%3=0 then (a%7)::smallint end unit, (0.5+(hh/10%50)/100.0)::real confidence, '2026-01-01'::timestamptz+(hh/10%300)*interval '1 day' as at, true is_current
   from product p join asked k using(kind_id) cross join unnest(attrs) a cross join lateral (select h(p.id*2000+a,6) hh) q where h(p.id*2000+a,7)%100<93
   union all
   select p.id, a, (5001+p.id/1000)::int, case when a%3<>0 then 'v'||(1+hh%12)::int end, case when a%3=0 then (hh%1000)::numeric end, 'v', case when a%3=0 then (a%7)::smallint end, 0.5, '2025-06-01'::timestamptz, false
   from product p join asked k using(kind_id) cross join unnest(attrs) a cross join lateral (select h(p.id*2000+a,8) hh) q where h(p.id*2000+a,7)%100<10) v) x;
alter table said drop column ord; vacuum analyze said;
select count(*) said, count(*) filter(where is_current) current_values, round(count(*) filter(where is_current)/1e6,1) per_product, pg_size_pretty(pg_relation_size('said')) size from said;
select count(*) kinds, max(c) biggest_kind, percentile_disc(0.5) within group(order by c) middle_kind from (select kind_id,count(*) c from product group by 1) x;
-- where results go
create table took(way text, test text, state text, param text, ms numeric, answer text);
-- runs each statement once per round and keeps server time, planning included; with several rounds the first is marked "first" and not counted as warm
create function clock(way text, test text, state text, stmts text[], rounds int default 1) returns void language plpgsql as $$ declare s text; t timestamptz; r text; i int; begin
 for i in 1..rounds loop foreach s in array stmts loop t:=clock_timestamp(); execute s into r; insert into took values(way,test,case when i=1 and rounds>1 then 'first' else state end,s,extract(epoch from clock_timestamp()-t)*1000,left(r,60)); end loop; end loop; end $$;
create table sizes(way text, part text, bytes bigint);
do $$ begin create role shop; exception when duplicate_object then null; end $$; grant usage on schema public to shop; grant select on all tables in schema public to shop; grant insert,select on took to shop;
