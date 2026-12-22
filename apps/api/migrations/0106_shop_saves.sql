-- Saved shop products with opt-in notices (M-145, 22 December 2026). Additive only.
-- A member saves a product to come back to it. Back-in-stock and price-drop notices are
-- off unless the member turns them on for that product (consent, COMMERCE-AUDIT §6 E).
-- seen_* remember what the member last saw, so a notice is sent only on a real change.
CREATE TABLE IF NOT EXISTS shop_saves (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  product_id text NOT NULL CHECK (length(product_id) BETWEEN 1 AND 120),
  notify_stock boolean NOT NULL DEFAULT false,
  notify_price boolean NOT NULL DEFAULT false,
  seen_in_stock boolean,
  seen_price_minor bigint,
  seen_currency char(3),
  notified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, product_id)
);
CREATE INDEX IF NOT EXISTS shop_saves_notify ON shop_saves(product_id) WHERE notify_stock OR notify_price;
