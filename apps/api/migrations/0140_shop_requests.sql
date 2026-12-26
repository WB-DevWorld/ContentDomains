-- M-182: a member asks the shop for something it does not have, or not enough of. Additive: the
-- previous API release ignores this table. Re-running is harmless.
-- topic groups equal requests: p:<product id> for something in the shop, w:<words> for anything else.
-- Deleted with the account, and by the worker 12 months after the last change.
-- Rollback: drop the table once nothing reads it.
CREATE TABLE IF NOT EXISTS shop_requests (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  topic text NOT NULL CHECK (char_length(topic) BETWEEN 3 AND 220),
  product_id text CHECK (char_length(product_id) BETWEEN 1 AND 120),
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 300),
  details text CHECK (char_length(details) <= 1000),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 100000),
  for_business boolean NOT NULL DEFAULT false,
  -- The shop had fewer than this when it was asked for, so Matlao says when there are enough.
  short boolean NOT NULL DEFAULT false,
  area text CHECK (char_length(area) <= 80),
  needed_by date,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','sourcing','available','declined')),
  answer text CHECK (char_length(answer) <= 500),
  handled_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- One waiting request for each member and thing: asking again changes it.
CREATE UNIQUE INDEX IF NOT EXISTS shop_requests_waiting_once ON shop_requests(account_id, topic) WHERE status IN ('open','sourcing');
CREATE INDEX IF NOT EXISTS shop_requests_topic ON shop_requests(topic, status);
CREATE INDEX IF NOT EXISTS shop_requests_updated ON shop_requests(updated_at);
