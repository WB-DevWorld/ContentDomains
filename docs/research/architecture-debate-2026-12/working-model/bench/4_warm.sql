\o /dev/null
-- first round only fills the caches and is thrown away
select clock(:'way','x','drop',array(select page(p) from some_products)||array(select page_sources(p) from some_products)||array(select filt(k,c1,v1,c2,v2,n,lo,hi) from some_filters));
select clock(:'way','one page','warm',array(select page(p) from some_products),3);
select clock(:'way','one page with sources','warm',array(select page_sources(p) from some_products),3);
select clock(:'way','filter by 3, '||grp,'warm',array_agg(filt(k,c1,v1,c2,v2,n,lo,hi) order by k),7) from some_filters group by grp;
select clock(:'way','new rule: one branch','warm',array(select incomplete(i,6+(i-1)*5) from generate_series(1,5) i),4);
select clock(:'way','new rule: all products','warm',array[incomplete(0,2)],5);
select clock(:'way','find all from one file','warm',array(select source_values(i) from generate_series(100,500,100) i),4);
select clock(:'way','find all from one AI run','warm',array(select source_values(10000+i) from generate_series(10,50,10) i),4);
-- row-level security: off = owner with the same condition written in the query; on = role "shop" and the policy
select policy('own');
select clock(:'way','own page, security off','warm',array(select page(min(id)) from product where business_id in(select b from some_shops) group by business_id),40);
select clock(:'way','own filter, security off '||b,'warm',array[mine('v2',' and T.business_id='||b)],7) from some_shops;
set role shop;
select set_config('app.business',b::text,false), clock(:'way','own page, security on','warm',array(select page(min(id)) from product where business_id=b),40) from some_shops;
select set_config('app.business',b::text,false), clock(:'way','own filter, security on '||b,'warm',array[mine('v2')],7) from some_shops;
reset role; select policy('shared or own');
select clock(:'way','market filter, security off','warm',array(select filt(k,c1,v1,c2,v2,n,lo,hi,' and (T.shared or T.business_id=50)') from some_filters where grp='big kind' order by k),7);
set role shop; set app.business='50';
select clock(:'way','market filter, security on','warm',array(select filt(k,c1,v1,c2,v2,n,lo,hi) from some_filters where grp='big kind' order by k),7);
-- the same again after telling PostgreSQL that "contains" leaks nothing (a superuser setting; only to find the cause)
reset role; alter function jsonb_contains(jsonb,jsonb) leakproof; set role shop;
select clock(:'way','market filter, security on, contains trusted','warm',array(select filt(k,c1,v1,c2,v2,n,lo,hi) from some_filters where grp='big kind' order by k),7);
reset role; alter function jsonb_contains(jsonb,jsonb) not leakproof;
\o
\echo === plans ===
reset role;
\pset format unaligned
\pset tuples_only on
select 'explain (analyze,buffers,timing off) '||page(4242) \gexec
select 'explain (analyze,buffers,timing off) '||page_sources(4242) \gexec
select 'explain (analyze,buffers,timing off) '||filt(k,c1,v1,c2,v2,n,lo,hi) from some_filters where k=1000 \gexec
select 'explain (analyze,buffers,timing off) '||incomplete(1,6) \gexec
select 'explain (analyze,buffers,timing off) '||incomplete(0,2) \gexec
select 'explain (analyze,buffers,timing off) '||source_values(100) \gexec
\echo === the market filter with row-level security on ===
set role shop;
select 'explain (analyze,buffers,timing off) '||filt(k,c1,v1,c2,v2,n,lo,hi) from some_filters where k=1000 \gexec
