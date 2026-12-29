-- M-151 addendum (28 December 2026): an order keeps the terms its delivery day is counted with.
--   delivery_terms  the hour, weekdays, closed and opened days and time zone the shop gave for the
--                   chosen delivery when the member checked out. Only when a day was named to them.
--                   The day itself is not stored: it is counted from the payment when it is read.
-- One nullable column without a default, so no row is written again. Orders made before stay empty and
-- show no day. The previous release ignores the column. Rollback: it can stay.
-- It may run after 0151 and 0154: it needs nothing from them, and they need nothing from it.
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS delivery_terms jsonb;
