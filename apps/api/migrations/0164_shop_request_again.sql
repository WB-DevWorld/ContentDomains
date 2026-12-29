-- M-184: staff asked purchasing again for this request, because the goods that came for it were sold to
-- others. Up to this many of it may be on order, whatever the shop's list says of the product by now; 0
-- when nobody asked again. Additive: the previous API release ignores it. Re-running is harmless.
-- Rollback: drop the column once nothing reads it.
ALTER TABLE shop_requests ADD COLUMN IF NOT EXISTS ask_up_to integer NOT NULL DEFAULT 0;
