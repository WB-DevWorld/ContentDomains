create table result(id serial, hard_case text, what text, ok boolean, saw text);
create function ok(c text, w text, b boolean, saw text default '') returns void language sql as 'insert into result(hard_case,what,ok,saw) values(c,w,coalesce(b,false),saw)';
-- runs a statement that must be refused, with the expected words in the message
create function refused(c text, w text, stmt text, want text) returns void language plpgsql as $$ begin begin execute stmt; exception when others then insert into result(hard_case,what,ok,saw) values(c,w,sqlerrm like '%'||want||'%',sqlerrm); return; end; insert into result(hard_case,what,ok,saw) values(c,w,false,'was accepted'); end $$;
insert into language values('en','English','ltr');
insert into place values('GH','Ghana','GHS','en'),('GB','United Kingdom','GBP','en'),('US','United States','USD','en'),('SG','Singapore','SGD','en'),('EU','European Union','EUR','en'),('WORLD','Everywhere','USD','en');
insert into unit values('kg','mass',1),('g','mass',0.001),('t','mass',1000),('m','length',1),('cm','length',0.01),('in','length',0.0254),('yd','length',0.9144),('each','count',1),('bag','count',1),('mAh','charge',1);
insert into party(name,type) values('Seller A','business'),('Seller B','business'),('Seller Abroad','business'),('Buyer','person'),('AI buyer','machine'),('Editor','person'),('Law office','authority'),('Clerk','person'),('Supplier 1','business'),('Supplier 2','business');
insert into permit select who('Law office'),t,p from unnest(array['medicine law','air transport','recall','trade']) t, unnest(array['GH','GB','US','SG','WORLD']) p;
insert into permit values(who('Seller A'),'recall','WORLD');
insert into kind(code) values('goods'),('service'); insert into kind(code,parent_id) values('building',k('goods')),('cloth',k('goods')),('machine',k('goods')),('battery',k('goods')),('food',k('goods')),('furniture',k('goods')),('medicine',k('goods')),('phone',k('goods')),('bag',k('goods'));
insert into kind(code,parent_id) values('generator',k('machine')),('drill',k('machine')),('ev battery',k('battery')),('rice',k('food')),('repair',k('service'));
insert into attribute(code,data_type,dimension) values('net weight','number','mass'),('name','text',null),('delivery','choice',null),('condition','choice',null),('faults','text',null),('photo','file',null),('shade','choice',null),('battery','choice',null),
 ('origin','choice',null),('best before','date',null),('fabric','choice',null),('legs','choice',null),('width','number','length'),('waterproof','boolean',null),('active ingredient','text',null),('power','number','power');
update attribute set changes_identity=true where code='net weight';
insert into attribute(code,data_type,audience) values('carbon footprint','number','public'),('state of health','number','repairer'),('test report','file','authority');
insert into source(type,party_id,label,trust) values('person',who('Editor'),'typed by the editor',90),('file',who('Supplier 1'),'supplier 1 list',50),('file',who('Supplier 2'),'supplier 2 list',50);
create function src(t text) returns bigint stable language sql as 'select id from source where label=t';
