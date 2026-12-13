-- Offering price and duration (M-081, 13 December 2026). Additive only.
-- v10's Services cards show "From <price>" and "Approx. time". Both are optional: an
-- offering without them keeps working and shows "Ask the provider". The price is an integer
-- in the currency's minor unit (pesewas for GHS). Duration is for services only, in minutes.
-- The previous API release ignores these columns. Re-running this file is harmless.
-- Rollback: drop the three columns.
ALTER TABLE content_offerings ADD COLUMN IF NOT EXISTS price_minor integer;
ALTER TABLE content_offerings ADD COLUMN IF NOT EXISTS price_currency char(3);
ALTER TABLE content_offerings ADD COLUMN IF NOT EXISTS duration_minutes integer;

ALTER TABLE content_offerings DROP CONSTRAINT IF EXISTS content_offerings_price_check;
ALTER TABLE content_offerings ADD CONSTRAINT content_offerings_price_check
  CHECK ((price_minor IS NULL AND price_currency IS NULL)
    OR (price_minor BETWEEN 0 AND 100000000 AND price_currency ~ '^[A-Z]{3}$'));

ALTER TABLE content_offerings DROP CONSTRAINT IF EXISTS content_offerings_duration_check;
ALTER TABLE content_offerings ADD CONSTRAINT content_offerings_duration_check
  CHECK (duration_minutes IS NULL OR (kind = 'service' AND duration_minutes BETWEEN 5 AND 2880));
