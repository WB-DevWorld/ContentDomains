create temp table before16 as select count(*) c from information_schema.columns where table_schema='public';
insert into language values('ar','Arabic','rtl'); insert into place values('ZZ','A new country','ZZD','ar'); insert into unit values('mann','mass',37.3242); insert into tax(place,name,rate,on_top) values('ZZ','levy',0.05,false),('ZZ','vat',0.15,true);
select told(n('rice 5 kg'),'name','"Rice"',1,null,'en'); select told(n('rice 5 kg'),'name','"أرز"',1,null,'ar'); select told(n('cement bag'),'name','"Cement"',1,null,'en');
select ok('H16','name in the new script, with its direction',known(n('rice 5 kg'),'name','ZZ','ar')->>'v'='أرز' and (select l.direction from place p join language l on l.code=p.language where p.code='ZZ')='rtl');
select ok('H16','no Arabic name yet: English is used, and says so',known(n('cement bag'),'name','ZZ','ar')->>'lang'='en');
select ok('H16','a tax on top of a tax: 100 becomes 120.75',with_tax(100,'ZZ')=120.75);
select ok('H16','a new unit works at once: 50 kg is 1.34 mann',round(in_base(known(n('cement bag'),'net weight'))/(select factor from unit where code='mann'),2)=1.34);
select ok('H16','no column was added',(select count(*) from information_schema.columns where table_schema='public')=(select c from before16));
select ok('H16','search finds the Arabic word without its article (needs a language-aware search)',to_tsvector('simple','الأرز') @@ to_tsquery('simple','أرز'),'plain text search does not');
