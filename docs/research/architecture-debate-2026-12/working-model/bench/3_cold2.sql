select clock(:'way','filter by 3, '||grp,'cold',array_agg(filt(k,c1,v1,c2,v2,n,lo,hi) order by k)) from some_filters where grp='big kind' group by grp \g /dev/null
