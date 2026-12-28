select hard_case, case when ok then 'pass' else 'FAIL' end result, what, saw from result order by substr(hard_case,2)::int,id;
select count(*) filter(where ok) passed, count(*) filter(where not ok) failed from result;
