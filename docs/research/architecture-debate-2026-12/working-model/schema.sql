-- REFERENCE MODEL, repaired design. PostgreSQL 16.
-- "CHANGED Hn" marks what the first design (schema_v1.sql) lacked, and the case that showed it.
create extension if not exists btree_gist;

-- 1. PEOPLE AND PLACES -------------------------------------------------------
create table party(                       -- business, person, machine, authority
  id bigint generated always as identity primary key, name text unique not null, type text not null default 'business',
  left_on date,                                                                -- CHANGED H15
  taken_over_by bigint references party);                                      -- CHANGED H15
create table language(code text primary key, name text not null, direction text not null default 'ltr');   -- CHANGED H16 direction
create table place(code text primary key, name text not null, currency text not null, language text not null references language);
create table unit(code text primary key, dimension text not null, factor numeric not null check (factor>0));  -- factor to the base unit
-- who may decide about what, and where. Topics: 'medicine law', 'air transport', 'recall', 'battery law' ...
create table permit(party_id bigint references party, topic text, place text references place, primary key(party_id,topic,place)); -- CHANGED H8

-- 2. MEANING -----------------------------------------------------------------
create table kind(id bigint generated always as identity primary key, code text unique not null, parent_id bigint references kind);
create table attribute(
  id bigint generated always as identity primary key, code text unique not null,
  data_type text not null check (data_type in ('number','text','boolean','choice','date','file')),
  dimension text,                                                              -- numbers only: mass, length, ...
  audience text not null default 'public',                                     -- CHANGED H14: public | repairer | authority
  topic text,                                                                  -- CHANGED H8, second round: only a party with a permit may state it
  changes_identity boolean not null default false);                            -- CHANGED H7, second round: a later claim never wins silently
create table kind_attribute(              -- what a kind asks for. Children inherit. Versioned by date.
  kind_id bigint not null references kind, attribute_id bigint not null references attribute,
  need text not null check (need in ('required','useful','not asked')), at_level text not null,
  valid daterange not null default '[-infinity,infinity)',
  exclude using gist (kind_id with =, attribute_id with =, valid with &&));

-- 3. THINGS ------------------------------------------------------------------
create table thing(                       -- one lasting id for everything that facts can be about
  id uuid primary key default gen_random_uuid(), label text unique,
  level text not null check (level in ('product','version','trade_item','lot','piece')),
  parent_id uuid references thing,        -- facts fall down this line until a nearer one is found
  kind_id bigint references kind, steward_id bigint references party,          -- who looks after the shared record; not who sells it
  base_unit text references unit, step numeric not null default 1,             -- smallest amount that can be sold
  one_cut boolean not null default false,                                      -- CHANGED H2: an amount must come from one lot
  same_as uuid references thing,                                               -- CHANGED H10/H15: joined duplicates keep their old id
  retired_on date, keep_until date);                                           -- CHANGED H14: may not be removed before this
create index on thing(parent_id); create index on thing(kind_id);
create table content(                     -- pallet of bags, set, power bank inside a rucksack
  whole_id uuid references thing, part_id uuid references thing, quantity numeric not null check (quantity>0),
  packed text,                            -- null = nobody has said, which is not the same as safe
  primary key(whole_id,part_id));
create table relation(from_id uuid references thing, to_id uuid references thing, type text, primary key(from_id,to_id,type));
create table identifier(                  -- outside numbers. Evidence, never our own key.
  scheme text, value text, thing_id uuid references thing, valid daterange not null default '[-infinity,infinity)',
  primary key(scheme,value,thing_id));                                         -- CHANGED H7: one barcode may lead to several things
create table choice(                      -- CHANGED H6: a choice made at ordering, which does not change physical facts
  thing_id uuid references thing, attribute_id bigint references attribute, value text, not_with jsonb,
  valid daterange not null default '[-infinity,infinity)', primary key(thing_id,attribute_id,value));

-- 4. WHAT WE WERE TOLD -------------------------------------------------------
create table source(                      -- one supplier file, one AI run, one person's sitting
  id bigint generated always as identity primary key, type text not null check (type in ('person','maker','file','ai','authority')),
  party_id bigint references party, label text not null, trust int not null,   -- higher wins
  may_keep boolean not null default true,                                      -- CHANGED H15: may we keep it after they leave?
  at timestamptz not null default now());
create table claim(                       -- append only. No row at all = nobody looked.
  id bigint generated always as identity primary key,
  thing_id uuid not null references thing, attribute_id bigint not null references attribute,
  state text not null default 'value' check (state in ('value','unknown','does not apply')),
  value jsonb, as_written text, unit text references unit,
  language text references language, place text references place, channel text,
  source_id bigint not null references source, source_line int, confidence numeric, at timestamptz not null default now(),
  check ((state='value')=(value is not null)));
create index on claim(source_id); create index on claim(thing_id,attribute_id);
create table withdrawal(                  -- CHANGED H11: taking back is also only added, never deleted
  id bigint generated always as identity primary key, source_id bigint references source, claim_id bigint references claim,
  by_id bigint references party, why text not null, at timestamptz not null default now(), check (num_nonnulls(source_id,claim_id)=1));
create unique index on withdrawal(claim_id); create unique index on withdrawal(source_id);
create view live_claim with (security_invoker) as select c.*, s.trust, s.type source_type, s.party_id from claim c join source s on s.id=c.source_id
  where not exists(select 1 from withdrawal w where w.claim_id=c.id) and not exists(select 1 from withdrawal w where w.source_id=c.source_id);
create table card(                        -- current values, rebuilt from claims. One document per audience.
  thing_id uuid references thing, audience text, doc jsonb not null, primary key(thing_id,audience));  -- CHANGED H14: audience in the key
create index on card using gin(doc jsonb_path_ops);

create table alias(                       -- CHANGED H10: what a supplier's word means here
  party_id bigint references party, about text, their_word text, our_code text not null, primary key(party_id,about,their_word));
create table inbound_line(                -- CHANGED H10: every line as sent, matched or not
  source_id bigint references source, line int, raw jsonb not null, thing_id uuid references thing, outcome text, primary key(source_id,line));

-- 5. RULES AS DATA -----------------------------------------------------------
create table rule(
  id bigint generated always as identity primary key, topic text not null,
  kind_id bigint references kind, thing_id uuid references thing,              -- CHANGED H5: a rule may be about one lot
  place text references place, channel text, transport text,                   -- CHANGED H4: transport. Null = everywhere
  effect text not null check (effect in ('block','needs prescription','warn')),
  condition jsonb not null default '[]',  -- all must hold: [{"attr":"battery","op":"is","value":"lithium"}]
  message text not null, valid daterange not null default '[-infinity,infinity)',
  decided_by bigint not null references party);                                -- CHANGED H8: with a permit, or refused

-- 6. SELLING -----------------------------------------------------------------
create table offer(
  id bigint generated always as identity primary key, seller_id bigint not null references party, thing_id uuid not null references thing,
  currency text not null, ships_from text references place, for_group text,
  supply text not null default 'stock' check (supply in ('stock','made to order','time')),   -- CHANGED H6, H13
  lead_days int, ended_on date);
create index on offer(thing_id);
create table price(
  id bigint generated always as identity primary key, offer_id bigint not null references offer, min_quantity numeric not null default 0,   -- CHANGED H2, second round: was 1, so half a yard had no price
 
  choice jsonb not null default '{}',                                          -- CHANGED H6: {} = base price, else added when chosen
  amount numeric not null, valid tstzrange not null default '[-infinity,infinity)');
create index on price(offer_id);
create table tax(place text references place, name text, rate numeric not null, kind_id bigint references kind,
  on_top boolean not null default false,                                       -- CHANGED H16: charged on price plus the earlier taxes
  only_from_abroad boolean not null default false, primary key(place,name));   -- CHANGED H9
create table stock(                       -- goods in one place, or one person's time
  id bigint generated always as identity primary key, thing_id uuid not null references thing, owner_id bigint not null references party,
  place text references place, quantity numeric not null, promised numeric not null default 0, check (promised>=0 and promised<=quantity));
create index on stock(thing_id);
create table quote(                       -- CHANGED H12: an answer a machine may rely on, with an end
  id uuid primary key default gen_random_uuid(), offer_id bigint not null references offer, quantity numeric not null, choices jsonb not null default '{}',
  unit_price numeric not null, currency text not null, expires_at timestamptz not null);
create table sales_order(id bigint generated always as identity primary key, buyer_id bigint references party, placed_by bigint references party,
  to_place text references place, at timestamptz not null default now());
create table delivery(                    -- CHANGED H9, H1, H13: one per seller and starting place. parcel | lorry | visit
  id bigint generated always as identity primary key, order_id bigint not null references sales_order, seller_id bigint references party, from_place text, mode text not null);
create table order_line(
  id bigint generated always as identity primary key, order_id bigint not null references sales_order, delivery_id bigint references delivery, offer_id bigint references offer,
  quantity numeric not null, unit_price numeric not null, currency text not null,             -- CHANGED H9: currency on the line
  choices jsonb not null default '{}',                                         -- CHANGED H6
  during tstzrange, snapshot jsonb not null);                                  -- what the buyer was shown, word for word
create table commitment(
  id bigint generated always as identity primary key, stock_id bigint not null references stock, order_line_id bigint not null references order_line,
  quantity numeric not null, state text not null default 'committed' check (state in ('committed','released','done')),
  during tstzrange,                                                            -- CHANGED H13
  exclude using gist (stock_id with =, during with &&) where (during is not null and state='committed'));

-- 7. WHO MAY SEE -------------------------------------------------------------
-- app.audience and app.party are set by the server for each request.
create function my_audiences() returns text[] stable language sql as $$ select string_to_array(coalesce(nullif(current_setting('app.audience',true),''),'public'),',') $$;
create function my_party() returns bigint stable language sql as $$ select nullif(current_setting('app.party',true),'')::bigint $$;
alter table card enable row level security;
create policy see on card for select using (audience = any(my_audiences()));
alter table claim enable row level security;
create policy see on claim for select using ((select audience from attribute a where a.id=attribute_id) = any(my_audiences()));
alter table stock enable row level security;
create policy own on stock using (owner_id=my_party());
