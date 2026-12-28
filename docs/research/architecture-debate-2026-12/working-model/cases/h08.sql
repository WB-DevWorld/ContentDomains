insert into thing(label,level,kind_id) values('medicine M','trade_item',k('medicine')); select told(n('medicine M'),'active ingredient','"substance x"',1);
insert into stock(thing_id,owner_id,place,quantity) values(n('medicine M'),1,'GH',100); insert into offer(seller_id,thing_id,currency,ships_from) values(1,n('medicine M'),'GHS','GH'); insert into price(offer_id,amount) values(off('Seller A','medicine M'),12);
-- forbidden unless a place says otherwise: a missing decision must stop the sale
insert into rule(topic,place,effect,condition,message,decided_by) values('medicine law','GB','needs prescription','[{"attr":"active ingredient","op":"is","value":"substance x"}]','prescription only',who('Law office')),('medicine law','SG','block','[{"attr":"active ingredient","op":"is","value":"substance x"}]','forbidden',who('Law office'));
insert into attribute(code,data_type,topic) values('allowed to sell','boolean','medicine law'); insert into source(type,party_id,label,trust) values('authority',who('Law office'),'law office decisions',100);
select told(n('medicine M'),'allowed to sell','true',src('law office decisions'),null,null,'GH'); select told(n('medicine M'),'allowed to sell','true',src('law office decisions'),null,null,'GB');
insert into rule(topic,kind_id,effect,condition,message,decided_by) values('medicine law',k('medicine'),'block','[{"attr":"allowed to sell","op":"missing"}]','nobody has decided for this place',who('Law office'));
create function med(p text) returns text stable language sql as $$ select coalesce(string_agg(effect||': '||message,'; ' order by effect,message),'free') from stops(n('medicine M'),p) $$;
select ok('H8','free, prescription, forbidden, undecided',med('GH')='free' and med('GB')='needs prescription: prescription only' and med('SG') like '%forbidden%' and med('US')='block: nobody has decided for this place',concat_ws(' | ',med('GH'),med('GB'),med('SG'),med('US')));
select refused('H8','the seller may not decide',$q$insert into rule(topic,place,effect,message,decided_by) values('medicine law','GB','warn','fine by me',who('Seller A'))$q$,'may not decide');
select refused('H8','a UK order without a prescription is refused',format($q$select place_order(4,'GB','[{"offer":%s,"q":1}]')$q$,off('Seller A','medicine M')),'prescription');
-- FAILED in the first run (out_cases_first_run.txt): 'allowed to sell' was an ordinary claim, so the seller could write it and open the USA.
insert into source(type,party_id,label,trust) values('file',who('Seller A'),'seller says so',50);
select refused('H8','a seller cannot open a country by writing the claim',$q$select told(n('medicine M'),'allowed to sell','true',src('seller says so'),null,null,'US')$q$,'may not decide');
