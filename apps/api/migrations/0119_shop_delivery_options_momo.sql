-- M-151 (owner, 23 December 2026): the connected shop's delivery choices and manual Mobile Money.
-- Additive and nullable, so the previous API release keeps working against this schema; re-running
-- is harmless. The previous release does not know manual MoMo and would take a placed order for a
-- paid one, so the database itself refuses to call a MoMo order paid without momo_captured_at,
-- which only code that has checked the money sets. After a rollback those orders simply wait.
--   delivery_option       the choice the member made, without the seller's code: delivery-same-day,
--                         delivery-next-day, delivery-station, delivery or pickup.
--   delivery_option_name  its name as the member read it.
--   payment_method        'momo' when the member sends the money from their own phone; 'paystack'
--                         otherwise. Empty on orders made before this migration.
--   momo_expires_at       until when the shop holds the goods for a MoMo payment.
--   momo_submitted_at     when the member sent their proof. The transaction ID and the screenshot
--                         are kept only in Medusa, where staff check them; never here.
--   momo_captured_at      when Matlao read in Medusa that the full amount had been taken.
-- The pickup desk becomes CETECH Ghana's, but only where nobody had changed the first example.
-- Rollback: the columns can stay; change the pickup desk in Admin > Shop.
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS delivery_option text;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS delivery_option_name text;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS payment_method text;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS momo_expires_at timestamptz;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS momo_submitted_at timestamptz;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS momo_captured_at timestamptz;

ALTER TABLE shop_orders DROP CONSTRAINT IF EXISTS shop_orders_payment_method_check;
ALTER TABLE shop_orders ADD CONSTRAINT shop_orders_payment_method_check
  CHECK (payment_method IS NULL OR payment_method IN ('paystack','momo'));
ALTER TABLE shop_orders DROP CONSTRAINT IF EXISTS shop_orders_momo_paid_check;
ALTER TABLE shop_orders ADD CONSTRAINT shop_orders_momo_paid_check
  CHECK (payment_method IS DISTINCT FROM 'momo' OR goods_paid_at IS NULL OR momo_captured_at IS NOT NULL);

UPDATE commercial_settings
  SET value = jsonb_set(value, '{pickupDesk}', '"CETECH Ghana, School Junction, Ashaley Botwe"'::jsonb), updated_at = now()
  WHERE key = 'shop' AND value->>'pickupDesk' = 'Osu pickup desk';
