-- The member's order number for a connected Medusa store's order (M-124, 20 December 2026).
-- ERPNext's ADR-0011 makes Medusa's display_id the "Store order number" on every ERPNext
-- document, so Matlao keeps it and shows it as the order number. Additive and nullable:
-- WooCommerce and older orders keep showing Matlao's own short id, and the previous API
-- release keeps working against this schema. Re-running is harmless.
-- Rollback: drop the column once nothing reads it.
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS medusa_display_id bigint;
ALTER TABLE shop_orders DROP CONSTRAINT IF EXISTS shop_orders_medusa_display_id_check;
ALTER TABLE shop_orders ADD CONSTRAINT shop_orders_medusa_display_id_check CHECK (medusa_display_id IS NULL OR medusa_display_id > 0);
