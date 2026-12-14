-- M-117 addendum: sales tracking for stores connected in "send out" mode (owner, 14 Dec 2026
-- 21:00 UTC). Each buyer sent is a click with an id that travels to the store as ?matlao_click=;
-- the store's WooCommerce plugin or Medusa subscriber reports orders made from it, and Matlao
-- bills its commission. A click is charged once per visitor and product within 30 minutes.
-- Rollback: DROP TABLE shop_store_conversions, shop_store_clicks.

CREATE TABLE IF NOT EXISTS shop_store_clicks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_key text NOT NULL CHECK (store_key ~ '^[a-z0-9]{1,16}$'),
  product_id text NOT NULL CHECK (length(product_id) BETWEEN 1 AND 120),
  account_id uuid REFERENCES accounts(id),
  visitor_hash text,
  price_minor bigint,
  charged boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_store_clicks_recent ON shop_store_clicks(store_key, product_id, visitor_hash, created_at DESC);

CREATE TABLE IF NOT EXISTS shop_store_conversions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_key text NOT NULL CHECK (store_key ~ '^[a-z0-9]{1,16}$'),
  external_order text NOT NULL CHECK (length(external_order) BETWEEN 1 AND 64),
  click_id uuid NOT NULL REFERENCES shop_store_clicks(id),
  total_minor bigint NOT NULL CHECK (total_minor >= 0),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  commission_minor bigint NOT NULL DEFAULT 0,
  status text NOT NULL CHECK (status IN ('paid','refunded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_key, external_order)
);
