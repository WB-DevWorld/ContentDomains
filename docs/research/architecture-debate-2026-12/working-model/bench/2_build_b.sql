-- (b) one document per product; each value carries its source, date, state and older values
\timing on
set default_toast_compression=lz4;
create table prod_b as select p.id, p.kind_id, p.business_id, p.shared, d.doc, d.sources from product p join (
 select product_id, jsonb_object_agg(attribute_id, e) doc, array(select distinct unnest(array_agg(source_id)||array_agg(old_source) filter(where old_source is not null))) sources from (
  select c.product_id,c.attribute_id,c.source_id,o.source_id old_source, jsonb_strip_nulls(jsonb_build_object('v',coalesce(to_jsonb(c.txt),to_jsonb(c.num)),'s',c.source_id,'st',c.state,'u',c.unit,'c',c.confidence,'t',c.at::date,
     'h',case when o.source_id is not null then jsonb_build_array(jsonb_build_object('v',coalesce(to_jsonb(o.txt),to_jsonb(o.num)),'s',o.source_id,'st',o.state,'c',o.confidence,'t',o.at::date)) end)) e
  from said c left join said o on o.product_id=c.product_id and o.attribute_id=c.attribute_id and not o.is_current where c.is_current) x group by 1) d on d.product_id=p.id;
alter table prod_b add primary key(id);
create index b_business on prod_b(business_id); create index b_kind on prod_b(kind_id);
create index b_doc on prod_b using gin(kind_id, doc jsonb_path_ops);
create index b_sources on prod_b using gin(sources);
vacuum analyze prod_b;
insert into sizes select 'b','table and its overflow',pg_table_size('prod_b') union all select 'b',indexrelname,pg_relation_size(indexrelid) from pg_stat_user_indexes where relname='prod_b';
select round(avg(pg_column_size(doc))) bytes_per_document_stored from prod_b tablesample system(1);
create or replace function page(p bigint) returns text language sql as $$ select format('select length(doc::text) from prod_b where id=%s',p) $$;
create or replace function page_sources(p bigint) returns text language sql as $$ select page(p) $$;
create or replace function filt(k int, c1 int, v1 text, c2 int, v2 text, n int, lo int, hi int, extra text default '') returns text language sql as $$ select format('select count(*) from prod_b t where kind_id=%s and doc @> %L and (doc->%L->>''v'')::numeric between %s and %s',k,jsonb_build_object(c1,jsonb_build_object('v',v1),c2,jsonb_build_object('v',v2)),n::text,lo,hi)||replace(extra,'T.','t.') $$;
create or replace function mine(v text, extra text default '') returns text language sql as $$ select format('select count(*) from prod_b t where doc @> %L',jsonb_build_object('1',jsonb_build_object('v',v)))||replace(extra,'T.','t.') $$;
create or replace function incomplete(k int, a int) returns text language sql as $$ select format('with recursive ks as (select %s id union all select k.id from kind k join ks on k.parent_id=ks.id) select count(*) from prod_b where kind_id in (select id from ks) and (doc->%L->>''v'') is null',k,a::text) $$;
create or replace function source_values(s int) returns text language sql as $$ select format('select count(*)||'' ''||sum(length(e.value->>''v'')) from prod_b, jsonb_each(doc) e where sources @> array[%1$s] and (e.value->>''s''=''%1$s'' or e.value->''h''->0->>''s''=''%1$s'')',s) $$;
create or replace function without(doc jsonb, s int) returns jsonb immutable parallel safe language sql as $$ select coalesce(jsonb_object_agg(key,nv) filter(where nv is not null),'{}') from jsonb_each(doc) e cross join lateral (select case
  when e.value->>'s'=s::text then e.value->'h'->0 when e.value->'h'->0->>'s'=s::text then e.value-'h' else e.value end nv) q $$;
create or replace function undo(s int) returns bigint language plpgsql as $$ declare c bigint; begin execute format('update prod_b set doc=without(doc,%1$s), sources=array_remove(sources,%1$s) where sources @> array[%1$s]',s); get diagnostics c=row_count; return c; end $$;
create or replace function change_one(p bigint, a int, v text) returns bigint language sql as $$ update prod_b set doc=doc||jsonb_build_object(a,jsonb_build_object('v',v,'s',29999,'st','v','c',1,'t',current_date,'h',jsonb_build_array((doc->a::text)-'h'))), sources=sources||29999 where id=p returning 1::bigint $$;
grant select on prod_b to shop; alter table prod_b enable row level security;
create or replace function policy(kind text) returns void language plpgsql as $$ begin drop policy if exists p on prod_b; if kind='own' then create policy p on prod_b using (business_id=(select current_setting('app.business')::int)); else create policy p on prod_b using (shared or business_id=(select current_setting('app.business')::int)); end if; end $$;
