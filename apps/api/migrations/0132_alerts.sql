-- M-172: hearing about failures.
-- What each part of Matlao last said about itself: the API and the worker every minute, the
-- database backup, the release and the copy of members' files when they run. The host scripts
-- write here with psql (scripts/signal.sh). No personal data.
CREATE TABLE IF NOT EXISTS ops_signals (
  name text PRIMARY KEY CHECK (name ~ '^[a-z][a-z0-9:_-]{1,60}$'),
  state text NOT NULL CHECK (state IN ('ok','failed')),
  detail text NOT NULL DEFAULT '' CHECK (length(detail) <= 300),
  -- Something is wrong when nothing was heard for this long. Empty: only a failure counts.
  expect_minutes integer CHECK (expect_minutes BETWEEN 1 AND 44640),
  -- Failures in a row, back to 0 on success.
  failures integer NOT NULL DEFAULT 0 CHECK (failures >= 0),
  heard_at timestamptz NOT NULL DEFAULT now(),
  ok_at timestamptz
);

-- What is wrong now or was lately, and whether a person has been told.
CREATE TABLE IF NOT EXISTS ops_faults (
  key text PRIMARY KEY CHECK (length(key) <= 80),
  message text NOT NULL CHECK (length(message) <= 500),
  -- How many things are affected; a rise is told again.
  level integer NOT NULL DEFAULT 1,
  opened_at timestamptz NOT NULL DEFAULT now(),
  told_at timestamptz,
  told_level integer NOT NULL DEFAULT 0,
  closed_at timestamptz
);

-- Since when a client has waited for a booking refund. The worker's retries change updated_at
-- every few minutes, so that time cannot show that a refund is stuck. Back to empty once the
-- provider has accepted it, it failed, or it is done.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS refund_waiting_since timestamptz;
CREATE OR REPLACE FUNCTION matlao_refund_waiting() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW.refund_status IN ('due','requesting') THEN
    NEW.refund_waiting_since := coalesce(NEW.refund_waiting_since, now());
  ELSE
    NEW.refund_waiting_since := NULL;
  END IF;
  RETURN NEW;
END
$fn$;
DROP TRIGGER IF EXISTS bookings_refund_waiting ON bookings;
CREATE TRIGGER bookings_refund_waiting BEFORE INSERT OR UPDATE OF refund_status ON bookings
  FOR EACH ROW EXECUTE FUNCTION matlao_refund_waiting();
UPDATE bookings SET refund_waiting_since=now() WHERE refund_status IN ('due','requesting') AND refund_waiting_since IS NULL;
