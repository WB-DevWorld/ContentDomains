-- Connected stores for the Matlao shop (M-117, 14 December 2026). Additive only.
-- Matlao sells from many WooCommerce and Medusa stores at once (MATLAO_SHOP_STORES). New
-- product ids: med-<store>-<variant>, med-<store>-<product> or med-<store>-<product>-<variant>
-- for a connected Medusa store, and wcs-<store>-<id> for a WooCommerce store connected in
-- redirect mode (listed, bought on the store's own site). The checks from 0049 are widened to
-- accept them and keep refusing anything else; commerce_events gains 'store_outbound' for
-- redirect clicks. Orders record which backend made them, the connected store, the Medusa cart
-- and order, and the ERPNext company whose goods they are (one company per order).
-- Every id and kind the old checks accepted is still accepted and the new columns have
-- defaults, so the previous API release keeps working against this schema. Re-running is harmless.
-- Rollback: drop the five shop_orders columns once no connected-store order exists; restore the
-- 0047/0049 checks once no med-/wcs- ids or store_outbound rows remain.
ALTER TABLE shop_bag_items DROP CONSTRAINT IF EXISTS shop_bag_items_product_id_check;
ALTER TABLE shop_bag_items ADD CONSTRAINT shop_bag_items_product_id_check
  CHECK (product_id ~ '^(woo-[0-9]{1,18}(-[0-9]{1,18})?|sample-[a-z0-9-]{1,40}|med-[a-z0-9]{1,16}-(prod_[0-9A-Z]{20,32}(-variant_[0-9A-Z]{20,32})?|variant_[0-9A-Z]{20,32}))$');

ALTER TABLE commerce_events DROP CONSTRAINT IF EXISTS commerce_events_product_ref_check;
ALTER TABLE commerce_events ADD CONSTRAINT commerce_events_product_ref_check
  CHECK (product_ref ~ '^(woo-[0-9]{1,18}(-[0-9]{1,18})?|sample-[a-z0-9-]{1,40}|flairoc:[a-z0-9-]{1,60}|med-[a-z0-9]{1,16}-(prod_[0-9A-Z]{20,32}(-variant_[0-9A-Z]{20,32})?|variant_[0-9A-Z]{20,32})|wcs-[a-z0-9]{1,16}-[0-9]{1,18})$');
ALTER TABLE commerce_events DROP CONSTRAINT IF EXISTS commerce_events_kind_check;
ALTER TABLE commerce_events ADD CONSTRAINT commerce_events_kind_check
  CHECK (kind IN ('flairoc_outbound','product_view','product_impression','bag_add','checkout_start','store_outbound'));

ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS backend text NOT NULL DEFAULT 'woocommerce';
ALTER TABLE shop_orders DROP CONSTRAINT IF EXISTS shop_orders_backend_check;
ALTER TABLE shop_orders ADD CONSTRAINT shop_orders_backend_check CHECK (backend IN ('woocommerce','medusa'));
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS store text;
ALTER TABLE shop_orders DROP CONSTRAINT IF EXISTS shop_orders_store_check;
ALTER TABLE shop_orders ADD CONSTRAINT shop_orders_store_check CHECK (store IS NULL OR store ~ '^[a-z0-9]{1,16}$');
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS medusa_cart_id text;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS medusa_order_id text;
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS company text;
CREATE UNIQUE INDEX IF NOT EXISTS shop_orders_medusa_cart ON shop_orders(medusa_cart_id) WHERE medusa_cart_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS shop_orders_medusa_order ON shop_orders(medusa_order_id) WHERE medusa_order_id IS NOT NULL;
-- The five-minute worker reads connected-store orders still waiting for payment.
CREATE INDEX IF NOT EXISTS shop_orders_medusa_waiting ON shop_orders(updated_at) WHERE backend='medusa' AND stage='awaiting-payment';
