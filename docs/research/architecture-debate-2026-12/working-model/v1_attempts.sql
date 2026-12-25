-- Each case tried on the first design. "HELD" = the first design took it. "BROKE" = it did not.
create table attempt(hard_case text, what text, held boolean, saw text);
create function n(t text) returns uuid language sql as 'select id from thing where label=t';
insert into party(name) values('A'),('B'),('Buyer'); insert into place values('GH','Ghana','GHS','en'),('GB','UK','GBP','en'),('US','USA','USD','en');
insert into language values('en','English'); insert into unit values('kg','mass',1),('g','mass',.001),('each','count',1),('yard','length',.9144);
insert into kind(code) values('any'); insert into attribute(code,data_type,dimension) values('net_weight','number','mass'),('waterproof','boolean',null),('text','text',null),('capacity_left','number',null);
insert into source(type,party_id,label,trust) values('file',1,'file',50),('ai',null,'run',10),('person',1,'person',90);

-- H1 packs
insert into thing(label,level) values('bag','trade_item'),('pallet','trade_item'),('tonne','trade_item'); insert into content values(n('pallet'),n('bag'),40),(n('tonne'),n('bag'),20);
insert into offer(seller_id,thing_id,currency) values(1,n('bag'),'GHS'); insert into price values(1,1,100),(1,40,95);
insert into attempt select 'H1','40 bags cost the pallet price and a tonne is 20 bags', (select amount from price where offer_id=1 and min_quantity<=40 order by min_quantity desc limit 1)=95 and (select quantity from content where whole_id=n('tonne'))=20,'quantity price and contents are data';

-- H2 cloth
insert into thing(label,level,parent_id) values('cloth','trade_item',null),('roll1','lot',null),('roll2','lot',null);
insert into stock(thing_id,owner_id,quantity) values(n('roll1'),1,2.5),(n('roll2'),1,2.0);
insert into attempt select 'H2','an order for 4 yards must be refused because no single roll has 4', not (sum(quantity)>=4), 'stock says '||sum(quantity)||' yards; nothing in the model says one cut comes from one roll' from stock where thing_id in(n('roll1'),n('roll2'));

-- H3 used piece
insert into thing(label,level,parent_id) values('generator','trade_item',null); insert into thing(label,level,parent_id) values('gen used 1','piece',n('generator'));
insert into offer(seller_id,thing_id,currency) values(1,n('generator'),'GHS'),(1,n('gen used 1'),'GHS');
insert into attempt select 'H3','one page finds the new offer and the used piece', count(*)=2,'offer may point at a piece' from offer o join thing t on t.id=o.thing_id where t.id=n('generator') or t.parent_id=n('generator');

-- H4 packed differently
insert into thing(label,level) values('power bank','trade_item'),('set','trade_item'),('rucksack set','trade_item'); insert into content values(n('set'),n('power bank'),1,'packed with equipment'),(n('rucksack set'),n('power bank'),1,'loose in a bag');
insert into attempt select 'H4','the rule can look at how a part is packed and for which transport', exists(select 1 from information_schema.columns where table_name='rule' and column_name='transport'),'how it is packed is stored, but a rule has no transport to speak about';

-- H5 lots
insert into thing(label,level) values('rice','trade_item'); insert into thing(label,level,parent_id) values('lot A','lot',n('rice')),('lot B','lot',n('rice')); insert into identifier values('gtin','5000000000005',n('rice'));
insert into attempt select 'H5','one lot can be stopped and the other sold', exists(select 1 from information_schema.columns where table_name='rule' and column_name='thing_id'),'rules hang on kinds only; one lot cannot be stopped';

-- H6 sofa
insert into attempt select 'H6','a sofa can be sold without storing 720 versions', exists(select 1 from information_schema.columns where table_name='order_line' and column_name='configuration'),'an offer needs a stored thing, so all 720 must exist first';

-- H7 same barcode, new weight
do $$ begin insert into thing(label,level) values('rice 1kg','trade_item'),('rice 900g','trade_item'); insert into identifier values('gtin','6000000000004',n('rice 1kg'));
 insert into identifier values('gtin','6000000000004',n('rice 900g')); insert into attempt values('H7','both packs keep the barcode while both are on the shelf',true,'');
exception when others then insert into attempt values('H7','both packs keep the barcode while both are on the shelf',false,sqlerrm); end $$;

-- H8 who may decide
do $$ begin insert into rule(place,effect) values('GB','block'); insert into attempt values('H8','a rule cannot be added by somebody with no right to decide',false,'the rule was accepted and nobody is recorded as having decided it'); end $$;

-- H9 two currencies in one basket
insert into attempt select 'H9','one basket holds a line in cedis and a line in dollars', exists(select 1 from information_schema.columns where table_name='order_line' and column_name='currency'),'currency was on the order, so one basket could hold one currency only; no delivery groups either';

-- H10 import
insert into attempt select 'H10','an unmatched line and a supplier''s own word for a category can be kept', to_regclass('alias') is not null and to_regclass('inbound_line') is not null,'the claims can be undone, but there is nowhere to keep unmatched lines or what a word means';

-- H11 AI
insert into thing(label,level) select 'phone '||i,'product' from generate_series(1,5000) i;
insert into claim(thing_id,attribute_id,value,source_id) select id,2,'true',2 from thing where label like 'phone %';
insert into attempt select 'H11','40 of 5,000 values can be taken back and the rest kept, without deleting history', to_regclass('withdrawal') is not null,'5,000 values are found by run, but taking back means deleting them';

-- H12 AI buyer
insert into attempt select 'H12','an answer given to a machine carries an expiry that the order checks', to_regclass('quote') is not null,'no promise exists between looking and ordering';

-- H13 visit
insert into thing(label,level) values('technician','piece'); insert into stock(thing_id,owner_id,quantity) values(n('technician'),1,1);
insert into attempt select 'H13','10:00-12:00 and 11:00-13:00 cannot both be booked', exists(select 1 from information_schema.columns where table_name='commitment' and column_name='during'),'stock is a number; time is not';

-- H14 passport
insert into attempt select 'H14','a value can be for authorities only', exists(select 1 from information_schema.columns where table_name='attribute' and column_name='audience'),'one document per thing shows everything to everyone who may read the row';

-- H15 leaving
insert into attempt select 'H15','we know what may stay when the business leaves', exists(select 1 from information_schema.columns where table_name='source' and column_name='may_keep'),'ownership of the record is stored, the right to keep their words and photos is not';

-- H16 new country
insert into place values('ZZ','New country','ZZD','ar'); insert into tax values('ZZ','levy',.05),('ZZ','vat',.15);
insert into attempt select 'H16','a tax charged on top of another tax, and a right-to-left language, are data', exists(select 1 from information_schema.columns where table_name='tax' and column_name='on_top') and exists(select 1 from information_schema.columns where table_name='language' and column_name='direction'),'no order of taxes, no writing direction';
select hard_case, case when held then 'HELD' else 'BROKE' end result, what, saw from attempt order by substr(hard_case,2)::int;
