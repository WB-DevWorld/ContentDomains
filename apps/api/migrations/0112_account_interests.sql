-- The hair styles a member wants to see first (M-017, M-146, 22 December 2026). Additive only.
-- NULL means Matlao has not asked yet; an empty list means the member skipped or cleared it.
-- Rollback: drop the column. For you goes back to follows first, then newest.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS interests text[] CHECK (cardinality(interests) <= 20);
