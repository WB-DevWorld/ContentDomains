insert into source(type,party_id,label,trust,may_keep) values('file',who('Seller B'),'seller B own photos',60,false),('file',who('Seller B'),'seller B facts',60,true);
insert into thing(label,level,kind_id,steward_id) values('shared saw','trade_item',k('machine'),who('Seller B')),('B own brand glue','trade_item',k('goods'),who('Seller B'));
insert into offer(seller_id,thing_id,currency,ships_from) values(who('Seller B'),n('shared saw'),'GHS','GH'),(who('Seller A'),n('shared saw'),'GHS','GH'),(who('Seller B'),n('B own brand glue'),'GHS','GH'); insert into price(offer_id,amount) select id,75 from offer where thing_id in(n('shared saw'),n('B own brand glue'));
select told(n('shared saw'),'photo','"b.jpg"',src('seller B own photos')); select told(n('shared saw'),'net weight','3',src('seller B facts'),'kg'); insert into stock(thing_id,owner_id,place,quantity) values(n('shared saw'),who('Seller B'),'GH',4);
create temp table o15 as select place_order(4,'GH',format('[{"offer":%s,"q":1}]',off('Seller B','shared saw'))::jsonb) id;
create temp table ids as select id from thing where steward_id=who('Seller B');
-- it leaves, taking a copy with ids
create temp table export as select t.id,t.label,(select jsonb_agg(to_jsonb(i)) from identifier i where i.thing_id=t.id) outside,(select jsonb_agg(to_jsonb(c)) from claim c join source s on s.id=c.source_id where c.thing_id=t.id and s.party_id=who('Seller B')) claims from thing t where steward_id=who('Seller B');
update party set left_on=current_date where name='Seller B'; update offer set ended_on=current_date where seller_id=who('Seller B');
insert into withdrawal(source_id,by_id,why) select id,who('Seller B'),'left' from source where party_id=who('Seller B') and not may_keep; select settle(array(select id from ids));
update thing t set steward_id=null where steward_id=who('Seller B') and exists(select 1 from offer where thing_id=t.id and ended_on is null); update thing set retired_on=current_date where steward_id=who('Seller B');
select ok('H15','the copy has both products with their ids and words',(select count(*) from export)=2 and (select jsonb_array_length(claims) from export where label='shared saw')=2);
select ok('H15','the other seller''s page still works: weight stays, photo goes',known(n('shared saw'),'net weight')->>'v'='3' and known(n('shared saw'),'photo') is null and off('Seller A','shared saw') is not null);
select ok('H15','every id still resolves, and the old order still shows the photo it was sold with',(select count(*) from thing join ids using(id))=2 and (select snapshot->'facts'->'photo'->>'v' from order_line where order_id=(select id from o15))='b.jpg');
-- another business is bought
update party set taken_over_by=who('Seller A') where name='Seller Abroad';
select ok('H15','an offer of a bought business leads to the new owner without changing any id',(select o.name from offer f join party p on p.id=f.seller_id join party o on o.id=coalesce(p.taken_over_by,p.id) where f.id=off('Seller Abroad','drill D'))='Seller A');
