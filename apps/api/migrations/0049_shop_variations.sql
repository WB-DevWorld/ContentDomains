-- WooCommerce variable products in the official shop (M-077, 13 December 2026). Additive only.
-- A variation's id is woo-<parent>-<variation>. The checks from 0036 (shop_bag_items.product_id)
-- and 0047 (commerce_events.product_ref) are replaced by wider ones that accept it and keep
-- refusing anything else. Every id the old checks accepted is still accepted, so the
-- previous API release keeps working against this schema. Re-running this file is harmless.
-- Rollback: an older check can only be restored once no variation ids remain in either table.
ALTER TABLE shop_bag_items DROP CONSTRAINT IF EXISTS shop_bag_items_product_id_check;
ALTER TABLE shop_bag_items ADD CONSTRAINT shop_bag_items_product_id_check
  CHECK (product_id ~ '^(woo-[0-9]{1,18}(-[0-9]{1,18})?|sample-[a-z0-9-]{1,40})$');

ALTER TABLE commerce_events DROP CONSTRAINT IF EXISTS commerce_events_product_ref_check;
ALTER TABLE commerce_events ADD CONSTRAINT commerce_events_product_ref_check
  CHECK (product_ref ~ '^(woo-[0-9]{1,18}(-[0-9]{1,18})?|sample-[a-z0-9-]{1,40}|flairoc:[a-z0-9-]{1,60})$');
