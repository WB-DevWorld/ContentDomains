-- (c) a small document of current values, plus the add-only log "said"
\timing on
set default_toast_compression=lz4;
create index said_source on said(source_id); create index said_product on said(product_id,attribute_id);
create table withdrawn(source_id int primary key, at timestamptz default now());
create table prod_c as select p.id, p.kind_id, p.business_id, p.shared, d.doc from product p join (select product_id, jsonb_object_agg(attribute_id, coalesce(to_jsonb(txt),to_jsonb(num))) doc from said where is_current group by 1) d on d.product_id=p.id;
alter table prod_c add primary key(id); create index c_business on prod_c(business_id); create index c_kind on prod_c(kind_id);
create index c_doc on prod_c using gin(kind_id, doc jsonb_path_ops);
vacuum analyze prod_c; vacuum analyze said;
insert into sizes select 'c','documents',pg_table_size('prod_c') union all select 'c','log',pg_table_size('said') union all select 'c',indexrelname,pg_relation_size(indexrelid) from pg_stat_user_indexes where relname in ('prod_c','said');
select round(avg(pg_column_size(doc))) bytes_per_document_stored from prod_c tablesample system(1);
create or replace function page(p bigint) returns text language sql as $$ select format('select length(doc::text) from prod_c where id=%s',p) $$;
create or replace function page_sources(p bigint) returns text language sql as $$ select format('select length((select doc::text from prod_c where id=%1$s))+length(jsonb_agg(e)::text) from (select distinct on (attribute_id) jsonb_build_array(attribute_id,txt,num,state,unit,source_id,confidence,at) e from said where product_id=%1$s and not exists(select 1 from withdrawn w where w.source_id=said.source_id) order by attribute_id, at desc, id desc) x',p) $$;
create or replace function filt(k int, c1 int, v1 text, c2 int, v2 text, n int, lo int, hi int, extra text default '') returns text language sql as $$ select format('select count(*) from prod_c t where kind_id=%s and doc @> %L and (doc->>%L)::numeric between %s and %s',k,jsonb_build_object(c1,v1,c2,v2),n::text,lo,hi)||replace(extra,'T.','t.') $$;
create or replace function mine(v text, extra text default '') returns text language sql as $$ select format('select count(*) from prod_c t where doc @> %L',jsonb_build_object('1',v))||replace(extra,'T.','t.') $$;
create or replace function incomplete(k int, a int) returns text language sql as $$ select format('with recursive ks as (select %s id union all select k.id from kind k join ks on k.parent_id=ks.id) select count(*) from prod_c where kind_id in (select id from ks) and (doc->>%L) is null',k,a::text) $$;
create or replace function source_values(s int) returns text language sql as $$ select format('select count(*)||'' ''||sum(length(coalesce(txt,num::text,''''))) from said where source_id=%s',s) $$;
create or replace function undo(s int) returns bigint language plpgsql as $$ declare c bigint; begin insert into withdrawn values(s);
 execute format('update prod_c p set doc=(p.doc-x.gone)||x.back from (select g.product_id, array_agg(g.attribute_id::text) gone, coalesce(jsonb_object_agg(g.attribute_id,coalesce(to_jsonb(b.txt),to_jsonb(b.num))) filter(where b.id is not null),''{}'') back
   from said g left join lateral (select * from said o where o.product_id=g.product_id and o.attribute_id=g.attribute_id and not exists(select 1 from withdrawn w where w.source_id=o.source_id) order by at desc, id desc limit 1) b on true where g.source_id=%s group by 1) x where p.id=x.product_id',s); get diagnostics c=row_count; return c; end $$;
create or replace function change_one(p bigint, a int, v text) returns bigint language sql as $$ insert into said select 1000000000+p,p,a,29999,v,null,'v',null,1,now(),true; update prod_c set doc=doc||jsonb_build_object(a,v) where id=p returning 1::bigint $$;
grant select on prod_c, said, withdrawn to shop; alter table prod_c enable row level security;
create or replace function policy(kind text) returns void language plpgsql as $$ begin drop policy if exists p on prod_c; if kind='own' then create policy p on prod_c using (business_id=(select current_setting('app.business')::int)); else create policy p on prod_c using (shared or business_id=(select current_setting('app.business')::int)); end if; end $$;
