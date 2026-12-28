-- FIRST DESIGN. Kept to show what broke. The repaired design is schema.sql.
create extension if not exists btree_gist;
create table party   (id bigint generated always as identity primary key, name text unique not null, type text not null default 'business');
create table place   (code text primary key, name text, currency text, language text);
create table language(code text primary key, name text);
create table unit    (code text primary key, dimension text not null, factor numeric not null);

create table kind     (id bigint generated always as identity primary key, code text unique not null, parent_id bigint references kind);
create table attribute(id bigint generated always as identity primary key, code text unique not null, data_type text not null, dimension text);
create table kind_attribute(kind_id bigint references kind, attribute_id bigint references attribute, need text not null, at_level text not null,
  valid daterange not null default '[-infinity,infinity)', exclude using gist (kind_id with =, attribute_id with =, valid with &&));

create table thing(id uuid primary key default gen_random_uuid(), label text unique, level text not null, parent_id uuid references thing,
  kind_id bigint references kind, steward_id bigint references party);
create table content (whole_id uuid references thing, part_id uuid references thing, quantity numeric not null, packed text, primary key(whole_id,part_id));
create table relation(from_id uuid references thing, to_id uuid references thing, type text, primary key(from_id,to_id,type));
-- One barcode leads to one thing at a time.
create table identifier(scheme text, value text, thing_id uuid references thing, valid daterange not null default '[-infinity,infinity)',
  exclude using gist (scheme with =, value with =, valid with &&));

create table source(id bigint generated always as identity primary key, type text not null, party_id bigint references party, label text, trust int not null, at timestamptz default now());
create table claim (id bigint generated always as identity primary key, thing_id uuid references thing, attribute_id bigint references attribute, state text not null default 'value',
  value jsonb, unit text references unit, language text references language, place text references place, channel text, source_id bigint references source, at timestamptz default now());
create table card  (thing_id uuid primary key references thing, doc jsonb not null);
create table rule  (id bigint generated always as identity primary key, kind_id bigint references kind, place text references place, effect text not null, condition jsonb, valid daterange default '[-infinity,infinity)');

create table offer(id bigint generated always as identity primary key, seller_id bigint references party, thing_id uuid references thing, currency text not null, ships_from text references place);
create table price(offer_id bigint references offer, min_quantity numeric not null default 1, amount numeric not null, primary key(offer_id,min_quantity));
create table tax  (place text references place, name text, rate numeric, primary key(place,name));
create table stock(id bigint generated always as identity primary key, thing_id uuid references thing, owner_id bigint references party, quantity numeric not null, promised numeric not null default 0, check (promised between 0 and quantity));
create table sales_order(id bigint generated always as identity primary key, buyer_id bigint references party, currency text not null, at timestamptz default now());
create table order_line (id bigint generated always as identity primary key, order_id bigint references sales_order, offer_id bigint references offer, quantity numeric, amount numeric, snapshot jsonb);
create table commitment (id bigint generated always as identity primary key, stock_id bigint references stock, order_line_id bigint references order_line, quantity numeric, state text default 'committed');
