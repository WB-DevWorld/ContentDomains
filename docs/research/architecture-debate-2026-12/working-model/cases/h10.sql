-- 80,000 lines at full size, with 3,000 products we already have
insert into attribute(code,data_type,dimension) values('height','number','length'); insert into source(type,party_id,label,trust) values('file',who('Supplier 2'),'big list',50);
insert into thing(label,level,kind_id) select 'have '||i,'trade_item',k('goods') from generate_series(1,3000) i;
insert into identifier(scheme,value,thing_id) select 'gtin',(8000000000000+substr(label,6)::int)::text,id from thing where label like 'have %';
insert into claim(thing_id,attribute_id,value,unit,source_id) select id,a('height'),'50','cm',1 from thing where label like 'have %'; select settle(array(select id from thing where label like 'have %'));
insert into alias values(who('Supplier 2'),'kind','Power Tools (Hand)','drill'),(who('Supplier 2'),'kind','Bldg Mat.','building');
create temp table before10 as select thing_id,doc from card where thing_id in(select id from thing where label like 'have %');
insert into inbound_line(source_id,line,raw) select src('big list'),i,jsonb_build_object('barcode',(8000000000000+i)::text,'cat',(array['Power Tools (Hand)','Bldg Mat.','Misc 77'])[1+i%3],'height_in',(1+i%40)::text,'weight',case when i%4=0 then 'N/A' when i%4=1 then '' else (i%30+1)::text end) from generate_series(1,80000) i;
\timing on
update inbound_line l set thing_id=i.thing_id, outcome='already had' from identifier i where l.source_id=src('big list') and i.scheme='gtin' and i.value=l.raw->>'barcode';
create temp table fresh as select l.line, gen_random_uuid() id, al.our_code from inbound_line l left join alias al on al.party_id=who('Supplier 2') and al.about='kind' and al.their_word=l.raw->>'cat' where l.source_id=src('big list') and l.thing_id is null;
insert into thing(id,label,level,kind_id) select fresh.id,'new '||line,'trade_item',kd.id from fresh join kind kd on kd.code=our_code;
insert into identifier(scheme,value,thing_id) select 'gtin',l.raw->>'barcode',f.id from fresh f join inbound_line l on l.line=f.line and l.source_id=src('big list') where our_code is not null;
update inbound_line l set thing_id=case when f.our_code is not null then f.id end, outcome=case when f.our_code is null then 'category word not known' else 'new' end from fresh f where f.line=l.line and l.source_id=src('big list');
insert into claim(thing_id,attribute_id,state,value,as_written,unit,source_id,source_line) select thing_id,a('height'),'value',to_jsonb((raw->>'height_in')::numeric),raw->>'height_in','in',source_id,line from inbound_line where source_id=src('big list') and thing_id is not null
 union all select thing_id,a('net weight'),case when raw->>'weight'='N/A' then 'unknown' else 'value' end,case when raw->>'weight'<>'N/A' then to_jsonb((raw->>'weight')::numeric) end,raw->>'weight','kg',source_id,line from inbound_line where source_id=src('big list') and thing_id is not null and raw->>'weight'<>'';
select settle(array(select thing_id from inbound_line where source_id=src('big list') and thing_id is not null));
\timing off
select ok('H10','3,000 matched, the unknown category word waits for a person',count(*) filter(where outcome='already had')=3000 and count(*) filter(where outcome like 'category%')=25667,string_agg(distinct outcome,', ')||'; '||count(*) filter(where outcome like 'category%')||' waiting') from inbound_line where source_id=src('big list');
select ok('H10','all waiting lines share one unknown word, so one alias row would free them',count(distinct raw->>'cat')=1) from inbound_line where source_id=src('big list') and outcome like 'category%';
select ok('H10','N/A is kept as unknown, an empty cell as nobody looked, a number as a value',(known((select thing_id from inbound_line where line=4),'net weight')->>'state')='unknown' and known((select thing_id from inbound_line where line=1),'net weight') is null and (known((select thing_id from inbound_line where line=3003),'net weight')->>'v') is not null);
select ok('H10','our own height was not covered by theirs, and theirs is kept in inches',(known(n('have 5'),'height')->>'unit')='cm' and (select unit||' '||as_written from claim where source_id=src('big list') and thing_id=n('have 5') and attribute_id=a('height'))='in 6');
-- meanwhile one new product was ordered and one was improved by a person. Then the whole file is taken back.
insert into offer(seller_id,thing_id,currency,ships_from) values(1,n('new 3001'),'GHS','GH'); insert into price(offer_id,amount) values(off('Seller A','new 3001'),5); insert into stock(thing_id,owner_id,place,quantity) values(n('new 3001'),1,'GH',5);
select place_order(4,'GH',format('[{"offer":%s,"q":1}]',off('Seller A','new 3001'))::jsonb); select told(n('new 3003'),'name','"Improved by hand"',1);
\timing on
insert into withdrawal(source_id,by_id,why) values(src('big list'),6,'bad file'); select settle(array(select thing_id from inbound_line where source_id=src('big list') and thing_id is not null));
update thing t set retired_on=current_date from inbound_line l where l.source_id=src('big list') and l.outcome='new' and l.thing_id=t.id and not exists(select 1 from claim c where c.thing_id=t.id and c.source_id<>l.source_id) and not exists(select 1 from offer o where o.thing_id=t.id);
\timing off
select ok('H10','after taking it back the 3,000 are exactly as before',not exists(select 1 from before10 b left join card c using(thing_id) where c.doc is distinct from b.doc));
select ok('H10','the new ones are retired, except the ordered one and the improved one',count(*) filter(where t.retired_on is null)=2,count(*) filter(where t.retired_on is not null)||' retired, '||count(*) filter(where t.retired_on is null)||' kept') from inbound_line l join thing t on t.id=l.thing_id where l.source_id=src('big list') and outcome='new';
