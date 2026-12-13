-- Delivery quote validity and the WooCommerce dispatch hold for the official shop
-- (M-087, 13 December 2026). Additive only; re-running this file is harmless.
--   quote_expires_at  when an issued delivery quote stops being acceptable (admin-set
--                     validity, 'shop' settings quoteValidityHours, default 72 hours).
--   woo_synced_stage  the order stage whose WooCommerce status and note Matlao last wrote
--                     (on-hold "Do not ship" while delivery is unpaid, processing "Ready to
--                     dispatch" or "Ready for pickup"). NULL means not yet written.
-- The stage check gains 'quote-expired'; every stage the old check accepted is still
-- accepted, so the previous API release keeps working against this schema.
-- Rollback: the older check can only be restored once no row is in 'quote-expired'
-- (move such orders to 'awaiting-quote' first); the two columns can stay.
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS quote_expires_at timestamptz;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS woo_synced_stage text;

ALTER TABLE shop_orders DROP CONSTRAINT IF EXISTS shop_orders_stage_check;
ALTER TABLE shop_orders ADD CONSTRAINT shop_orders_stage_check
  CHECK (stage IN ('awaiting-payment','awaiting-quote','quote-ready','delivery-due','quote-expired','ready-to-dispatch','dispatched','pickup','collected','refund-pending','refunded','cancelled','needs-review'));
