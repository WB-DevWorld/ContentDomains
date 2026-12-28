-- M-201: a client can review a service because they booked it, and say later how it lasted.
-- Additive: the previous API release ignores the new columns and shows the new basis as plain text.
-- The rules are NOT VALID so that no row is checked while the table is held; new rows follow them.
-- Rollback: nothing to do. An older release still reads these reviews.
ALTER TABLE offering_reviews ADD COLUMN IF NOT EXISTS booking_id uuid REFERENCES bookings(id);
ALTER TABLE offering_reviews ADD COLUMN IF NOT EXISTS lasted text;
ALTER TABLE offering_reviews ADD COLUMN IF NOT EXISTS lasted_days integer;
ALTER TABLE offering_reviews ADD COLUMN IF NOT EXISTS lasted_at timestamptz;

ALTER TABLE offering_reviews DROP CONSTRAINT IF EXISTS offering_reviews_basis_check;
ALTER TABLE offering_reviews ADD CONSTRAINT offering_reviews_basis_check CHECK (basis IN ('enquiry', 'purchase', 'visit')) NOT VALID;
ALTER TABLE offering_reviews DROP CONSTRAINT IF EXISTS offering_reviews_visit_booking;
ALTER TABLE offering_reviews ADD CONSTRAINT offering_reviews_visit_booking CHECK (basis <> 'visit' OR booking_id IS NOT NULL) NOT VALID;
ALTER TABLE offering_reviews DROP CONSTRAINT IF EXISTS offering_reviews_lasted_check;
ALTER TABLE offering_reviews ADD CONSTRAINT offering_reviews_lasted_check
  CHECK (lasted IS NULL OR (lasted IN ('well', 'some', 'poor') AND lasted_days IS NOT NULL AND lasted_days >= 0 AND lasted_at IS NOT NULL)) NOT VALID;
