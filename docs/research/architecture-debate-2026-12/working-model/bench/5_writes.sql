-- each statement is committed on its own and the commit is counted
call clock_commit(:'way','one value changed',$$select format('select change_one(%s,1,''v5'')',p) from some_products$$);
call clock_commit(:'way','undo one file',$$select format('select undo(%s)',i) from generate_series(100,500,100) i$$);
call clock_commit(:'way','undo one AI run',$$select format('select undo(%s)',10000+i) from generate_series(10,50,10) i$$);
select length(doc) from (select page(1) doc) x \g /dev/null
