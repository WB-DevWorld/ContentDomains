-- M-184: staff asked purchasing again for this request, because the goods that came for it were sold to
-- others. Purchasing may then hear of it whatever the shop's list says of the product by now. Additive:
-- the previous API release ignores it. Re-running is harmless.
-- Rollback: drop the column once nothing reads it.
ALTER TABLE shop_requests ADD COLUMN IF NOT EXISTS ask_again boolean NOT NULL DEFAULT false;
