-- M-173: find a maker by price or home visits, and ask about a look that has no listing.

-- A seller says that they go to the client. Until now only a home booking fee said so, and a
-- seller who takes enquiries only could not say it at all.
ALTER TABLE content_offerings ADD COLUMN IF NOT EXISTS home_visits boolean NOT NULL DEFAULT false;
ALTER TABLE content_offerings DROP CONSTRAINT IF EXISTS content_offerings_home_visits_check;
ALTER TABLE content_offerings ADD CONSTRAINT content_offerings_home_visits_check CHECK (NOT home_visits OR kind = 'service');
-- Services that already take home bookings. Guarded because some tests load only part of the schema.
DO $$ BEGIN
  IF to_regclass('offering_booking_fees') IS NOT NULL THEN
    UPDATE content_offerings o SET home_visits = true FROM offering_booking_fees f
    WHERE f.offering_id = o.id AND f.enabled AND f.home_fee_bps IS NOT NULL AND o.kind = 'service';
  END IF;
END $$;

-- An enquiry can now be about a post or a person, not only about a listing. The snapshot stays
-- required: it names the look or the person the message is about.
ALTER TABLE enquiries ALTER COLUMN offering_id DROP NOT NULL;

-- Each account decides whether people can ask about its looks.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS asks_open boolean NOT NULL DEFAULT true;
