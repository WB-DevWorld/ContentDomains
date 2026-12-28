-- The code the model needs. Data alone does not enforce these.
create function n(t text) returns uuid stable language sql as 'select id from thing where label=t';
create function a(t text) returns bigint stable language sql as 'select id from attribute where code=t';
create function k(t text) returns bigint stable language sql as 'select id from kind where code=t';
create function who(t text) returns bigint stable language sql as 'select id from party where name=t';

-- append-only log
create function refuse() returns trigger language plpgsql as $$ begin raise exception '% is add-only', tg_table_name; end $$;
create trigger add_only before update or delete on claim for each row execute function refuse();
create trigger add_only before update or delete on order_line for each row execute function refuse();
create function keep() returns trigger language plpgsql as $$ begin if old.keep_until>current_date then raise exception 'must be kept until %', old.keep_until; end if; return old; end $$;
create trigger keep before delete on thing for each row execute function keep();
create function may_decide() returns trigger language plpgsql as $$ begin
  if not exists(select 1 from permit p where p.party_id=new.decided_by and p.topic=new.topic and p.place is not distinct from coalesce(new.place,'WORLD')) then
    raise exception '% may not decide about % in %', (select name from party where id=new.decided_by), new.topic, coalesce(new.place,'WORLD'); end if; return new; end $$;
create trigger may_decide before insert or update on rule for each row execute function may_decide();

create function may_state() returns trigger language plpgsql as $$ declare tp text; begin
  select topic into tp from attribute where id=new.attribute_id;
  if tp is not null and not exists(select 1 from permit p join source s on s.party_id=p.party_id where s.id=new.source_id and p.topic=tp and p.place=coalesce(new.place,'WORLD')) then
    raise exception 'this source may not decide about % in %', tp, coalesce(new.place,'WORLD'); end if; return new; end $$;
create trigger may_state before insert on claim for each row execute function may_state();

-- rebuild current values from the claims: highest trust wins, then newest
-- (for facts that change what the thing is, such as net weight, the oldest stays until a more trusted source speaks)
create function settle(ids uuid[]) returns void language sql security definer as $$
  delete from card where thing_id=any(ids);
  insert into card select thing_id, audience, jsonb_object_agg(code, entries) from (
    select thing_id, audience, code, jsonb_agg(jsonb_strip_nulls(jsonb_build_object('state',state,'v',value,'unit',unit,'lang',language,'place',place,'channel',channel,'claim',id,'source',source_id))) entries from (
      select distinct on (c.thing_id,c.attribute_id,c.language,c.place,c.channel) c.*, t.code, t.audience from live_claim c join attribute t on t.id=c.attribute_id
      where c.thing_id=any(ids) order by c.thing_id,c.attribute_id,c.language,c.place,c.channel, c.trust desc, case when t.changes_identity then c.id end, c.id desc) x
    group by 1,2,3) y group by 1,2 $$;
create function told(t uuid, attr text, v jsonb, src bigint, u text default null, lang text default null, pl text default null, ch text default null, st text default 'value') returns bigint language plpgsql security definer as $$
declare i bigint; begin insert into claim(thing_id,attribute_id,value,unit,language,place,channel,source_id,state) values(t,a(attr),v,u,lang,pl,ch,src,st) returning id into i; perform settle(array[t]); return i; end $$;

-- nearest value going up from the thing; inside one level the best fit for place, language and channel
create function known(t uuid, attr text, pl text default null, lang text default null, ch text default null) returns jsonb stable language sql as $$
  with recursive up as (select id,parent_id,0 d from thing where id=t union all select p.id,p.parent_id,d+1 from thing p join up on p.id=up.parent_id)
  select e from up join card c on c.thing_id=up.id cross join jsonb_array_elements(c.doc->attr) e
  where (e->>'place' is null or e->>'place'=pl) and (e->>'channel' is null or e->>'channel'=ch) and (e->>'lang' is null or lang is null or e->>'lang' in (lang,'en'))
  order by d, (e->>'place'=pl) desc nulls last, (e->>'channel'=ch) desc nulls last, (e->>'lang'=lang) desc nulls last limit 1 $$;
create function in_base(e jsonb) returns numeric stable language sql as $$ select (e->>'v')::numeric*coalesce((select factor from unit where code=e->>'unit'),1) $$;

create function kinds_up(k0 bigint) returns setof bigint stable language sql as $$ with recursive u as (select id,parent_id from kind where id=k0 union all select p.id,p.parent_id from kind p join u on p.id=u.parent_id) select id from u $$;
create function kind_of(t uuid) returns bigint stable language sql as $$ with recursive u as (select id,parent_id,kind_id,0 d from thing where id=t union all select p.id,p.parent_id,p.kind_id,d+1 from thing p join u on p.id=u.parent_id) select kind_id from u where kind_id is not null order by d limit 1 $$;
create function ups(t uuid) returns setof uuid stable language sql as $$ with recursive u as (select id,parent_id from thing where id=t union all select p.id,p.parent_id from thing p join u on p.id=u.parent_id) select id from u $$;

-- everything inside, down to the smallest parts, with how each part is packed
create function inside(t uuid, q numeric default 1) returns table(thing_id uuid, quantity numeric, packed text, leaf boolean) stable language sql as $$
  with recursive d as (select t id,q quantity,'alone'::text packed union all select c.part_id,d.quantity*c.quantity,coalesce(c.packed,'nobody has said') from d join content c on c.whole_id=d.id)
  select id,quantity,packed,not exists(select 1 from content where whole_id=id) from d $$;

create function holds(cond jsonb, t uuid, packed text, pl text) returns boolean stable language plpgsql as $$
declare c jsonb; e jsonb; ok boolean; begin
  for c in select * from jsonb_array_elements(cond) loop
    if c->>'attr'='packed' then ok := case c->>'op' when 'is' then packed=c->>'value' when 'is not' then packed<>c->>'value' end;
    else e := known(t,c->>'attr',pl);
      ok := case c->>'op' when 'missing' then e is null or e->>'state'='unknown' when 'is' then e->'v'=c->'value' when 'is not' then e->'v'<>c->'value'
        when 'above' then in_base(e)>(c->>'value')::numeric when 'below' then in_base(e)<(c->>'value')::numeric end;
    end if;
    if ok is not true then return false; end if;
  end loop; return true; end $$;

-- what stops, or warns about, this thing here
create function stops(t uuid, pl text, transp text default null, ch text default null) returns table(effect text, message text, part uuid) stable language sql as $$
  select r.effect, r.message, p.thing_id from inside(t) p join rule r on (r.kind_id is null or r.kind_id in (select kinds_up(kind_of(p.thing_id)))) and (r.thing_id is null or r.thing_id in (select ups(p.thing_id)))
   where (r.place is null or r.place=pl) and (r.transport is null or r.transport=transp) and (r.channel is null or r.channel=ch) and r.valid @> current_date and holds(r.condition,p.thing_id,p.packed,pl)
  union all
  select 'block', 'missing: '||x.code, t from (select distinct on (ka.attribute_id) ka.*, at.code from kind_attribute ka join attribute at on at.id=ka.attribute_id
     join (with recursive u as (select id,parent_id,0 d from kind where id=kind_of(t) union all select p.id,p.parent_id,d+1 from kind p join u on p.id=u.parent_id) select * from u) u on u.id=ka.kind_id
     where ka.valid @> current_date order by ka.attribute_id, u.d) x
   where x.need='required' and coalesce(known(t,x.code,pl)->>'state','unknown')='unknown' $$;

create function price_of(o bigint, q numeric, ch jsonb default '{}', t timestamptz default now()) returns numeric stable language sql as $$
  select (select amount from price where offer_id=o and choice='{}' and min_quantity<=q and valid@>t order by min_quantity desc limit 1)
       + coalesce((select sum(amount) from price where offer_id=o and choice<>'{}' and ch @> choice and valid@>t),0) $$;
create function with_tax(amount numeric, pl text, k0 bigint default null, from_place text default null) returns numeric stable language sql as $$
  with t as (select * from tax where place=pl and (kind_id is null or kind_id in (select kinds_up(k0))) and (not only_from_abroad or from_place<>pl)),
  f as (select amount*(1+coalesce(sum(rate),0)) s from t where not on_top) select round(s*(1+coalesce((select sum(rate) from t where on_top),0)),2) from f $$;
create function choices_ok(t uuid, ch jsonb) returns text stable language sql as $$   -- null = fine
  select min(m) from (
    select 'choose '||at.code m from (select distinct attribute_id from choice where thing_id in (select ups(t))) c join attribute at on at.id=c.attribute_id where not ch ? at.code
    union all select 'cannot choose '||key||' '||value from jsonb_each_text(ch) where not exists(select 1 from choice c join attribute at on at.id=c.attribute_id where c.thing_id in (select ups(t)) and at.code=key and c.value=jsonb_each_text.value and c.valid@>current_date)
    union all select c.value||' does not go with '||c.not_with::text from choice c join attribute at on at.id=c.attribute_id where c.thing_id in (select ups(t)) and ch->>at.code=c.value and ch @> c.not_with) x $$;

create function ask_quote(o bigint, q numeric, ch jsonb default '{}', good_for interval default '2 minutes') returns uuid language sql as $$
  insert into quote(offer_id,quantity,choices,unit_price,currency,expires_at) select o,q,ch,price_of(o,q,ch),currency,clock_timestamp()+good_for from offer where id=o returning id $$;

-- One order, all or nothing. lines: [{"offer":1,"q":2,"choices":{},"quote":"..","max_price":5,"from":"..","to":"..","mode":"parcel"}]
create function place_order(buyer bigint, dest text, lines jsonb, agent bigint default null) returns bigint language plpgsql security definer as $$
declare l jsonb; o offer; t thing; so bigint; dl bigint; ol bigint; qv quote; q numeric; p numeric; ch jsonb; per tstzrange; bad text; part record; s record; need numeric; take numeric; rx text; begin
  insert into sales_order(buyer_id,placed_by,to_place) values(buyer,coalesce(agent,buyer),dest) returning id into so;
  for l in select * from jsonb_array_elements(lines) loop
    ch := coalesce(l->'choices','{}'); q := (l->>'q')::numeric; per := null;
    if l ? 'quote' then
      select * into qv from quote where id=(l->>'quote')::uuid;
      if qv.expires_at<clock_timestamp() then raise exception 'QUOTE_EXPIRED: price is now %', price_of(qv.offer_id,qv.quantity,qv.choices); end if;
      select * into o from offer where id=qv.offer_id; q := qv.quantity; ch := qv.choices; p := qv.unit_price;
    else select * into o from offer where id=(l->>'offer')::bigint; p := price_of(o.id,q,ch);
      if p>(l->>'max_price')::numeric then raise exception 'PRICE_ROSE: price is now %', p; end if;
    end if;
    if o.ended_on is not null then raise exception 'OFFER_ENDED'; end if;
    if p is null then raise exception 'NO_PRICE'; end if;
    select * into t from thing where id=o.thing_id;
    if mod(q,t.step)<>0 then raise exception 'BAD_AMOUNT: sold in steps of %', t.step; end if;
    bad := choices_ok(t.id,ch); if bad is not null then raise exception 'BAD_CHOICE: %', bad; end if;
    select string_agg(effect||': '||message,'; ') into bad from stops(t.id,dest,l->>'transport') where effect='block' or (effect='needs prescription' and not l ? 'prescription');
    if bad is not null then raise exception 'NOT_ALLOWED: %', bad; end if;
    select id into dl from delivery where order_id=so and seller_id=o.seller_id and from_place is not distinct from o.ships_from and mode=coalesce(l->>'mode','parcel');
    if dl is null then insert into delivery(order_id,seller_id,from_place,mode) values(so,o.seller_id,o.ships_from,coalesce(l->>'mode','parcel')) returning id into dl; end if;
    if o.supply='time' then per := tstzrange((l->>'from')::timestamptz,(l->>'to')::timestamptz); end if;
    insert into order_line(order_id,delivery_id,offer_id,quantity,unit_price,currency,choices,during,snapshot) values(so,dl,o.id,q,p,o.currency,ch,per,
      jsonb_build_object('thing',t.id,'label',t.label,'seller',(select name from party where id=o.seller_id),'with_tax',with_tax(p*q,dest,kind_of(t.id),o.ships_from),
       'facts',(select jsonb_object_agg(code,known(t.id,code,dest)) from attribute where audience='public' and known(t.id,code,dest) is not null))) returning id into ol;
    if o.supply='made to order' then continue; end if;
    if o.supply='time' then
      select st.id into s from stock st where st.owner_id=o.seller_id and st.thing_id in (select id from thing where parent_id=t.id) and not exists(select 1 from commitment c where c.stock_id=st.id and c.during&&per and c.state='committed') order by id limit 1;
      if s.id is null then raise exception 'NO_TIME_LEFT'; end if;
      insert into commitment(stock_id,order_line_id,quantity,during) values(s.id,ol,1,per); continue;
    end if;
    for part in select i.thing_id,sum(i.quantity) quantity from inside(t.id,q) i where leaf group by 1 order by 1 loop
      need := part.quantity;
      if mod(need,(select step from thing where id=part.thing_id))<>0 then raise exception 'BAD_AMOUNT: % of %', need,(select label from thing where id=part.thing_id); end if;
      for s in select st.*, th.level from stock st join thing th on th.id=st.thing_id where st.owner_id=o.seller_id and (st.thing_id=part.thing_id or th.parent_id=part.thing_id and th.level='lot')
        and st.quantity>st.promised and (not (select one_cut from thing where id=part.thing_id) or st.quantity-st.promised>=need)
        and not exists(select 1 from rule r where r.thing_id=st.thing_id and r.effect='block' and r.valid@>current_date and (r.place is null or r.place=dest))
        order by st.quantity-st.promised, st.id for update of st loop
        exit when need<=0; take := least(need, s.quantity-s.promised);
        if take>0 then update stock set promised=promised+take where id=s.id; insert into commitment(stock_id,order_line_id,quantity) values(s.id,ol,take); need := need-take; end if;
      end loop;
      if need>0 then select label into rx from thing where id=part.thing_id; raise exception 'NOT_ENOUGH: % of % short%', need, rx, case when (select one_cut from thing where id=part.thing_id) then ' (one piece needed)' else '' end; end if;
    end loop;
  end loop; return so; end $$;
