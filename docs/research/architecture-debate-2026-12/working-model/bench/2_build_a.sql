-- (a) one row per value; older values stay as rows that are not current
\timing on
begin; -- one transaction, so that building it writes no recovery log. "said" is dropped at the end only to save disk: "val" holds the same rows.
create table val as select s.product_id, s.attribute_id, s.source_id, p.kind_id, p.business_id, s.unit, s.state, s.is_current, false as withdrawn, p.shared, s.confidence, s.at, s.num, s.txt from said s join product p on p.id=s.product_id order by s.id;
create unique index val_current on val(product_id,attribute_id) where is_current;
create index val_older on val(product_id,attribute_id) where not is_current;
create index val_choice on val(kind_id,attribute_id,txt,product_id) where is_current and txt is not null;
create index val_number on val(kind_id,attribute_id,num,product_id) where is_current and num is not null;
create index val_source on val(source_id);
create index val_business on val(business_id,attribute_id,txt) where is_current;
drop table said; commit;
vacuum analyze val;
insert into sizes select 'a','table',pg_table_size('val') union all select 'a',indexrelname,pg_relation_size(indexrelid) from pg_stat_user_indexes where relname='val';
create or replace function page(p bigint) returns text language sql as $$ select format('select length(jsonb_object_agg(attribute_id,coalesce(txt,num::text))::text) from val where product_id=%s and is_current',p) $$;
create or replace function page_sources(p bigint) returns text language sql as $$ select format('select length(jsonb_agg(jsonb_build_array(attribute_id,txt,num,state,unit,source_id,confidence,at))::text) from val where product_id=%s and is_current',p) $$;
create or replace function filt(k int, c1 int, v1 text, c2 int, v2 text, n int, lo int, hi int, extra text default '') returns text language sql as $$ select format('select count(*) from val x join val y using(product_id) join val z using(product_id) where x.kind_id=%1$s and x.attribute_id=%2$s and x.txt=%3$L and x.is_current and y.kind_id=%1$s and y.attribute_id=%4$s and y.txt=%5$L and y.is_current and z.kind_id=%1$s and z.attribute_id=%6$s and z.num between %7$s and %8$s and z.is_current',k,c1,v1,c2,v2,n,lo,hi)||replace(extra,'T.','x.') $$;
create or replace function mine(v text, extra text default '') returns text language sql as $$ select format('select count(*) from val t where attribute_id=1 and txt=%L and is_current',v)||replace(extra,'T.','t.') $$;
create or replace function incomplete(k int, a int) returns text language sql as $$ select format('with recursive ks as (select %s id union all select k.id from kind k join ks on k.parent_id=ks.id) select count(*) from product p where kind_id in (select id from ks) and not exists(select 1 from val v where v.product_id=p.id and v.attribute_id=%s and v.is_current and v.state=''v'')',k,a) $$;
create or replace function source_values(s int) returns text language sql as $$ select format('select count(*)||'' ''||sum(length(coalesce(txt,num::text,''''))) from val where source_id=%s',s) $$;
create or replace function undo(s int) returns bigint language plpgsql as $$ declare c bigint; begin
 execute format('update val set withdrawn=true, is_current=false where source_id=%s',s); get diagnostics c=row_count;
 execute format('update val v set is_current=true from (select distinct on (o.product_id,o.attribute_id) o.ctid c from val g join val o using(product_id,attribute_id) where g.source_id=%s and not o.is_current and not o.withdrawn and not exists(select 1 from val x where x.product_id=g.product_id and x.attribute_id=g.attribute_id and x.is_current) order by o.product_id,o.attribute_id,o.at desc) b where v.ctid=b.c',s); return c; end $$;
create or replace function change_one(p bigint, a int, v text) returns bigint language plpgsql as $$ begin update val set is_current=false where product_id=p and attribute_id=a and is_current;
 insert into val select product_id,a,29999,kind_id,business_id,null,'v',true,false,shared,1,now(),null,v from val where product_id=p and is_current limit 1; return 1; end $$;
grant select on val to shop; alter table val enable row level security;
create or replace function policy(kind text) returns void language plpgsql as $$ begin drop policy if exists p on val; if kind='own' then create policy p on val using (business_id=(select current_setting('app.business')::int)); else create policy p on val using (shared or business_id=(select current_setting('app.business')::int)); end if; end $$;
