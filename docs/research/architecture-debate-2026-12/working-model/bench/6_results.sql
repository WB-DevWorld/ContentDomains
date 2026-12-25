\pset pager off
select way, part, round(bytes/1048576.0) mb from sizes union all select way,'TOTAL',round(sum(bytes)/1048576.0) from sizes group by way order by way, mb desc;
select test, way, state, count(*) runs, round((percentile_cont(0.5) within group(order by ms))::numeric,2) median_ms, round((percentile_cont(0.95) within group(order by ms))::numeric,2) p95_ms, round(max(ms),2) slowest_ms from took where state<>'drop' group by 1,2,3 order by 1,3,2;
-- a, b and c must give the same answers (b2 ran after changes had been made, so it is left out)
select test, count(*) ways, count(distinct answers) different from (select way,test,string_agg(distinct answer,' | ' order by answer) answers from took where way<>'b2' and (test like 'filter by 3%' or test like 'find all%' or test like 'new rule%' or test like 'market%') group by 1,2) x group by 1 order by 1;
