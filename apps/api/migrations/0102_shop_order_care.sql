-- M-143 (owner, 22 December 2026: "Start with the shop gaps"): what the connected shop needs to
-- keep its promises after payment. Additive and nullable, so the previous API release keeps working
-- against this schema; re-running is harmless.
--   contact_phone      the number the courier calls, as +233XXXXXXXXX (delivery orders only).
--   delivery_address   street, house number or landmark; area stays the listed delivery area.
--   ready_at           when the shop said a pickup order is ready to collect.
--   delivered_at       when the shop's records say a delivery arrived.
--   refunded_total     what Medusa has confirmed as refunded so far; refund_amount stays the
--                      amount due or finally refunded.
--   payment_refusal    why Medusa would not place a closed order. The member may have paid, so
--                      staff check Paystack. Never shown to members.
--   backend_checked_at when Matlao last asked Medusa about the order (late payments, refunds,
--                      dispatch). Never shown to members.
-- shop_order_refunds keeps each refund with its own amount and day, so the revenue report never
-- moves money that came back on one day to another. It holds no personal details.
-- shop_store_charges gains the kind 'sale_refund': commission returned when an order is refunded.
-- Rollback: the columns and the refunds table can stay. Restore the older kind check only once no 'sale_refund' row exists.
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS contact_phone text;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS delivery_address text;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS ready_at timestamptz;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS delivered_at timestamptz;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS refunded_total numeric(12,2) NOT NULL DEFAULT 0;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS payment_refusal text;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS backend_checked_at timestamptz;

ALTER TABLE shop_orders DROP CONSTRAINT IF EXISTS shop_orders_contact_check;
ALTER TABLE shop_orders ADD CONSTRAINT shop_orders_contact_check
  CHECK ((contact_phone IS NULL OR contact_phone ~ '^\+233[0-9]{9}$') AND (delivery_address IS NULL OR length(delivery_address) BETWEEN 1 AND 200));

CREATE TABLE IF NOT EXISTS shop_order_refunds (
  order_id uuid NOT NULL REFERENCES shop_orders(id) ON DELETE CASCADE,
  total_after numeric(12,2) NOT NULL,
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  refunded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, total_after)
);
CREATE INDEX IF NOT EXISTS shop_order_refunds_day ON shop_order_refunds(refunded_at);

CREATE INDEX IF NOT EXISTS shop_orders_medusa_check ON shop_orders(backend_checked_at NULLS FIRST) WHERE medusa_cart_id IS NOT NULL;

ALTER TABLE shop_store_charges DROP CONSTRAINT IF EXISTS shop_store_charges_kind_check;
ALTER TABLE shop_store_charges ADD CONSTRAINT shop_store_charges_kind_check
  CHECK (kind IN ('monthly','click','tracked_sale','tracked_refund','sale_commission','sale_refund'));
