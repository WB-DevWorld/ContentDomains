insert into thing(label,level,kind_id) values('generator G','trade_item',k('generator')); insert into thing(label,level,parent_id) values('generator G, used no. 1','piece',n('generator G'));
select told(n('generator G'),'power','5000',1); select told(n('generator G'),'condition','"new"',1); select told(n('generator G'),'photo','"maker.jpg"',1);
select told(n('generator G, used no. 1'),'condition','"used"',1); select told(n('generator G, used no. 1'),'faults','"starter sticks, scratched"',1); select told(n('generator G, used no. 1'),'photo','"own1.jpg"',1);
insert into stock(thing_id,owner_id,place,quantity) values(n('generator G'),1,'GH',20),(n('generator G, used no. 1'),1,'GH',1);
insert into offer(seller_id,thing_id,currency,ships_from) values(1,n('generator G'),'GHS','GH'),(1,n('generator G, used no. 1'),'GHS','GH'); insert into price(offer_id,amount) values(off('Seller A','generator G'),6000),(off('Seller A','generator G, used no. 1'),2500);
select ok('H3','one page: new and used, each with its own price, photo and faults',string_agg((known(t.id,'condition')->>'v')||' '||(known(t.id,'photo')->>'v')||' '||price_of(o.id,1),' / ' order by o.id)='new maker.jpg 6000 / used own1.jpg 2500'
   and bool_and((known(t.id,'power')->>'v')::int=5000),string_agg((known(t.id,'condition')->>'v')||' '||(known(t.id,'photo')->>'v')||' '||price_of(o.id,1),' / ' order by o.id)) from offer o join thing t on t.id=o.thing_id where t.id=n('generator G') or t.parent_id=n('generator G');
select refused('H3','21 new ones are refused: the used one is not counted as new',format($q$select place_order(4,'GH','[{"offer":%s,"q":21}]')$q$,off('Seller A','generator G')),'NOT_ENOUGH');
select place_order(4,'GH',format('[{"offer":%s,"q":1}]',off('Seller A','generator G, used no. 1'))::jsonb);
select refused('H3','the used one cannot be sold twice',format($q$select place_order(4,'GH','[{"offer":%s,"q":1}]')$q$,off('Seller A','generator G, used no. 1')),'NOT_ENOUGH');
-- it comes back with a new fault
with c as (update commitment c set state='released' from stock s where s.id=c.stock_id and s.thing_id=n('generator G, used no. 1') returning c.stock_id,c.quantity) update stock s set promised=promised-c.quantity from c where c.stock_id=s.id;
select told(n('generator G, used no. 1'),'faults','"starter sticks, scratched, handle broken on return"',1);
select ok('H3','a returned piece is the same piece with a new fault; the old order shows the old words',known(n('generator G, used no. 1'),'faults')->>'v' like '%handle%' and (select snapshot->'facts'->'faults'->>'v' from order_line order by id desc limit 1) not like '%handle%');
