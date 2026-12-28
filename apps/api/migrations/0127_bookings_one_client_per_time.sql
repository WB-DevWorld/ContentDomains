-- M-167: a seller's time belongs to one client at a time.
-- Until now two clients could pay for the same seller and the same time. The API refuses a
-- time that is taken; this rule makes the database refuse it too, whatever code writes the row.
-- It is a trigger and not an exclusion constraint because that needs the btree_gist extension
-- (Matlao installs none) and would fail on servers that already hold two bookings for one time.

-- When the appointment ends: its start plus the service's length when it was booked. A service
-- without a length holds one hour (DEFAULT_BOOKING_MINUTES in booking.service.ts).
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS ends_at timestamptz;
UPDATE bookings SET ends_at = starts_at + make_interval(mins => coalesce((offering_snapshot->>'durationMinutes')::int, 60)) WHERE ends_at IS NULL;

CREATE INDEX IF NOT EXISTS bookings_seller_times ON bookings(seller_account_id, starts_at)
  WHERE status IN ('awaiting_payment','requested','confirmed');

CREATE OR REPLACE FUNCTION matlao_booking_time_free() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  -- An API release from before this migration does not write ends_at.
  IF NEW.ends_at IS NULL THEN
    NEW.ends_at := NEW.starts_at + make_interval(mins => coalesce((NEW.offering_snapshot->>'durationMinutes')::int, 60));
  END IF;
  IF NEW.status NOT IN ('requested','confirmed') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = NEW.status AND OLD.starts_at = NEW.starts_at AND OLD.ends_at IS NOT DISTINCT FROM NEW.ends_at
     AND OLD.seller_account_id = NEW.seller_account_id THEN
    RETURN NEW;
  END IF;
  -- One change to a seller's times at a time: the same lock the API takes before booking.
  PERFORM 1 FROM booking_payouts p WHERE p.account_id = NEW.seller_account_id FOR UPDATE;
  -- Two paid bookings made before this rule may share a time: the seller can still confirm one
  -- of them, never both, and decline the other with a refund.
  IF EXISTS (
    SELECT 1 FROM bookings b
    WHERE b.seller_account_id = NEW.seller_account_id AND b.id <> NEW.id
      AND b.starts_at < NEW.ends_at AND b.ends_at > NEW.starts_at
      AND (b.status = 'confirmed'
        OR (b.status = 'requested' AND NOT (TG_OP = 'UPDATE' AND NEW.status = 'confirmed')))
  ) THEN
    RAISE EXCEPTION 'This seller already has a booking at that time.' USING ERRCODE = 'exclusion_violation', CONSTRAINT = 'bookings_time_free';
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS bookings_time_free ON bookings;
CREATE TRIGGER bookings_time_free BEFORE INSERT OR UPDATE OF status, starts_at, ends_at, seller_account_id ON bookings
  FOR EACH ROW EXECUTE FUNCTION matlao_booking_time_free();
