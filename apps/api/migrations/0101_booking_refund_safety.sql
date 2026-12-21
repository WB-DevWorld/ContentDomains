-- Booking refunds: one Paystack refund per booking, and every refund reconciled (EA-049, EA-050).
-- requesting: a worker or a person has claimed the refund and is asking Paystack. Only one
-- caller can move a booking from due to requesting, so a booking is never refunded twice.
-- A claim whose answer was lost goes back to due only after Paystack's refund list shows
-- no refund for the transaction.
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_refund_status_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_refund_status_check
  CHECK (refund_status IN ('none','due','requesting','requested','refunded','failed','simulated'));
-- When the current claim was taken, when Paystack accepted the refund, and when Matlao last
-- asked Paystack how it is going (the worker checks refunds that stay requested too long).
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS refund_claimed_at timestamptz;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS refund_requested_at timestamptz;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS refund_checked_at timestamptz;
UPDATE bookings SET refund_requested_at = updated_at WHERE refund_status = 'requested' AND refund_requested_at IS NULL;
DROP INDEX IF EXISTS bookings_staff;
CREATE INDEX IF NOT EXISTS bookings_staff ON bookings(updated_at DESC)
  WHERE status IN ('disputed','needs_review') OR refund_status IN ('due','failed','requesting','requested');
