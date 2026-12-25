-- a fairer index for (b): only the values, not the sources and dates around them
\timing on
\o /dev/null
create or replace function only_values(doc jsonb) returns jsonb immutable parallel safe strict language sql as $$ select jsonb_object_agg(key,value->'v') from jsonb_each(doc) $$;
drop index b_doc; create index b_values on prod_b using gin(kind_id, only_values(doc) jsonb_path_ops); vacuum analyze prod_b;
insert into sizes select 'b2','table and its overflow',pg_table_size('prod_b') union all select 'b2',indexrelname,pg_relation_size(indexrelid) from pg_stat_user_indexes where relname='prod_b';
create or replace function filt(k int, c1 int, v1 text, c2 int, v2 text, n int, lo int, hi int, extra text default '') returns text language sql as $$ select format('select count(*) from prod_b t where kind_id=%s and only_values(doc) @> %L and (doc->%L->>''v'')::numeric between %s and %s',k,jsonb_build_object(c1,v1,c2,v2),n::text,lo,hi)||replace(extra,'T.','t.') $$;
select clock('b2','filter by 3, '||grp,'warm',array_agg(filt(k,c1,v1,c2,v2,n,lo,hi) order by k),7) from some_filters group by grp;
call clock_commit('b2','one value changed',$$select format('select change_one(%s,2,''v5'')',p) from some_products$$);
call clock_commit('b2','undo one file',$$select format('select undo(%s)',i) from generate_series(150,550,100) i$$);
call clock_commit('b2','undo one AI run',$$select format('select undo(%s)',10000+i) from generate_series(15,55,10) i$$);
\o
