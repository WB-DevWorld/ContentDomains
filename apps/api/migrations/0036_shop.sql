-- The official Matlao shop (M-057, 12 December 2026). Additive only.
-- WooCommerce stays the catalogue and order authority; Matlao keeps each member's bag,
-- an order record with the v10 stages, and links to the WooCommerce goods and delivery orders.
INSERT INTO commercial_settings(key,value,updated_by) VALUES ('shop', '{
 "officialEnabled":true,"officialCountries":["GH"],"deliveryCountries":["GH"],
 "pickupEnabled":true,"pickupDesk":"Osu pickup desk",
 "externalEnabled":true,"externalCountries":["GH"],"externalCategories":["Wigs"],
 "externalProducts":[
  {"id":"curl-20","category":"Wigs","title":"20-inch kinky curl lace-front wig","url":"https://flairoc.com/intl/buy/20-inch-kinky-curl-lace-front-synthetic-wig-burgundy-red-wig-best-natural-looking-curly-wig-for-daily-wear-usa/"},
  {"id":"straight-32","category":"Wigs","title":"32-inch straight blonde synthetic wig","url":"https://flairoc.com/intl/buy/32-inch-straight-blonde-synthetic-wig-long-heat-resistant-synthetic-hair-for-women/"}],
 "domains":["Hair"],"countries":{"GH":"Ghana","NG":"Nigeria","US":"United States"}}'::jsonb, 'migration 0036')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS shop_bag_items (
  account_id uuid NOT NULL REFERENCES accounts(id),
  product_id text NOT NULL CHECK (product_id ~ '^(woo-[0-9]{1,18}|sample-[a-z0-9-]{1,40})$'),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, product_id)
);

CREATE TABLE IF NOT EXISTS shop_orders (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  stage text NOT NULL CHECK (stage IN ('awaiting-payment','awaiting-quote','quote-ready','delivery-due','ready-to-dispatch','dispatched','pickup','collected','refund-pending','refunded','cancelled','needs-review')),
  method text NOT NULL CHECK (method IN ('pickup','delivery')),
  country char(2) NOT NULL,
  area text NOT NULL,
  lines jsonb NOT NULL,
  goods_total numeric(12,2) NOT NULL CHECK (goods_total >= 0),
  currency char(3) NOT NULL,
  simulated boolean NOT NULL DEFAULT false,
  goods_woo_order_id bigint UNIQUE,
  goods_payment_url text,
  goods_paid_at timestamptz,
  delivery_quote numeric(12,2),
  delivery_woo_order_id bigint UNIQUE,
  delivery_payment_url text,
  delivery_paid_at timestamptz,
  refund_amount numeric(12,2),
  note text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_orders_account ON shop_orders(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS shop_orders_stage ON shop_orders(stage, updated_at);
