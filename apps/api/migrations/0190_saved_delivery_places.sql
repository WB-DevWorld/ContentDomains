-- M-243: the delivery addresses a member chose to keep, such as "Home" and "Work". Additive: the previous
-- API release ignores this table. Re-running is harmless.
--   kind     'address' is a street in a listed delivery area; 'station' is the Accra bus station that sends
--            goods to a town. Each is offered only for the way of delivery it belongs to.
--   area     the delivery area, or for a station the town the goods go to.
--   address  the street or landmark, or for a station its name.
--   usual    the one that is filled in, and named, until the member picks another. At most one of each kind.
-- An order keeps its own copy in shop_orders, so changing or removing a row here never changes an order.
-- The rows go when the member removes them and when the account is deleted.
-- Rollback: drop the table once nothing reads it.
CREATE TABLE IF NOT EXISTS shop_places (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('address','station')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  area text NOT NULL CHECK (char_length(area) BETWEEN 1 AND 120),
  address text NOT NULL CHECK (char_length(address) BETWEEN 3 AND 200),
  phone text NOT NULL CHECK (phone ~ '^\+233[0-9]{9}$'),
  usual boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS shop_places_name ON shop_places(account_id, lower(name));
CREATE UNIQUE INDEX IF NOT EXISTS shop_places_usual ON shop_places(account_id, kind) WHERE usual;
