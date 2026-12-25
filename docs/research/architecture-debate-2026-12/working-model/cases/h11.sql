insert into source(type,label,trust) values('ai','AI run 7',20); insert into thing(label,level,kind_id) select 'phone '||i,'product',k('phone') from generate_series(1,5000) i;
insert into claim(thing_id,attribute_id,value,source_id) select n('phone '||i),a('waterproof'),'false',2 from generate_series(1,100) i;   -- 100 already had a supplier value
insert into claim(thing_id,attribute_id,value,source_id,confidence) select id,a('waterproof'),'true',src('AI run 7'),0.9 from thing where label like 'phone %' and kind_id=k('phone') and level='product';
select settle(array(select id from thing where label like 'phone %' and level='product'));
select ok('H11','the AI did not cover the 100 supplier values',count(*) filter(where doc->'waterproof'->0->>'v'='false')=100) from card where thing_id in (select id from thing where level='product' and kind_id=k('phone'));
insert into source(type,party_id,label,trust) values('person',6,'water test, 40 phones',90);
insert into claim(thing_id,attribute_id,value,source_id) select n('phone '||i),a('waterproof'),'false',src('water test, 40 phones') from generate_series(2001,2040) i;
with w as (insert into withdrawal(claim_id,by_id,why) select x.id,6,'test disagrees' from claim x join claim y using(thing_id,attribute_id) where x.source_id=src('AI run 7') and y.source_id=src('water test, 40 phones') and x.value<>y.value returning claim_id) select settle(array(select thing_id from claim where id in (select claim_id from w)));
select settle(array(select n('phone '||i) from generate_series(2001,2040) i));
select ok('H11','exactly 40 taken back; 4,860 AI values still shown; no history lost',(select count(*) from withdrawal where why='test disagrees')=40 and (select count(*) from card where doc->'waterproof'->0->>'source'=src('AI run 7')::text)=4860 and (select count(*) from claim where source_id=src('AI run 7'))=5000);
select refused('H11','nobody can quietly change the log','update claim set value=''false'' where source_id='||src('AI run 7'),'add-only');
