select 1 from kind limit 1; select page(1) \g /dev/null
select clock(:'way','one page','cold',array(select page(p) from some_products)) \g /dev/null
