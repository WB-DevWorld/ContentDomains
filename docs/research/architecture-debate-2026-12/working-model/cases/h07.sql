insert into thing(label,level,kind_id) values('sugar 1 kg','trade_item',k('food')); insert into identifier(scheme,value,thing_id) values('gtin','6000000000004',n('sugar 1 kg')); select told(n('sugar 1 kg'),'net weight','1',2,'kg');
insert into stock(thing_id,owner_id,place,quantity) values(n('sugar 1 kg'),1,'GH',10); insert into offer(seller_id,thing_id,currency,ships_from) values(1,n('sugar 1 kg'),'GHS','GH'); insert into price(offer_id,amount) values(off('Seller A','sugar 1 kg'),18);
select place_order(4,'GH',format('[{"offer":%s,"q":1}]',off('Seller A','sugar 1 kg'))::jsonb);
create view disagreement as select thing_id,attribute_id,count(distinct (coalesce((value#>>'{}')::numeric*u.factor)::text)) from live_claim c join unit u on u.code=c.unit where jsonb_typeof(value)='number' group by 1,2 having count(distinct (value#>>'{}')::numeric*u.factor)>1;
select told(n('sugar 1 kg'),'net weight','1000',3,'g');
select ok('H7','1 kg and 1000 g do not disagree',not exists(select 1 from disagreement where thing_id=n('sugar 1 kg')));
create temp table c7 as select told(n('sugar 1 kg'),'net weight','900',3,'g') id;
select ok('H7','900 g for the same barcode is flagged',exists(select 1 from disagreement where thing_id=n('sugar 1 kg')));
-- In the first run (out_cases_first_run.txt) the new claim silently won here and the page showed 900 g.
select ok('H7','until a person looks, the page keeps the old weight',known(n('sugar 1 kg'),'net weight')->>'v'<>'900','shown now: '||(known(n('sugar 1 kg'),'net weight')->>'v')||' '||(known(n('sugar 1 kg'),'net weight')->>'unit'));
-- the person splits it
insert into thing(label,level,kind_id) values('sugar 900 g','trade_item',k('food')); insert into identifier(scheme,value,thing_id,valid) values('gtin','6000000000004',n('sugar 900 g'),'[2026-12-01,infinity)'); insert into relation values(n('sugar 900 g'),n('sugar 1 kg'),'replaces');
insert into withdrawal(claim_id,by_id,why) select id,who('Editor'),'belongs to the new pack' from c7; select settle(array[n('sugar 1 kg')]); select told(n('sugar 900 g'),'net weight','900',3,'g');
insert into stock(thing_id,owner_id,place,quantity) values(n('sugar 900 g'),1,'GH',40); insert into offer(seller_id,thing_id,currency,ships_from) values(1,n('sugar 900 g'),'GHS','GH'); insert into price(offer_id,amount) values(off('Seller A','sugar 900 g'),18);
select ok('H7','the barcode now honestly gives two packs, and a till must ask which',count(*)=2) from identifier where value='6000000000004';
select ok('H7','price per kilo shows the rise: 18.00 to 20.00',string_agg(round(price_of(o.id,1)/in_base(known(o.thing_id,'net weight')),2)::text,' to ' order by o.id)='18.00 to 20.00') from offer o where thing_id in(n('sugar 1 kg'),n('sugar 900 g'));
select ok('H7','the old order still says 1 kg',snapshot->'facts'->'net weight'->>'v'='1' and snapshot->'facts'->'net weight'->>'unit'='kg') from order_line where offer_id=off('Seller A','sugar 1 kg');
