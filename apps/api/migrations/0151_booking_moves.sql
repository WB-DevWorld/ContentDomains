-- M-200: the client or the seller suggests another time for a paid booking. The booking keeps its
-- time until the other side accepts. No words are stored here, only times and who asked.
CREATE TABLE IF NOT EXISTS booking_moves (
  id uuid PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  asked_by text NOT NULL CHECK (asked_by IN ('client','seller')),
  -- The booking's time when it was asked, and the time suggested.
  from_starts_at timestamptz NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','declined','withdrawn','lapsed')),
  -- Not answered by then, it lapses and the booking stays as it is.
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz,
  CHECK (ends_at > starts_at),
  CHECK (starts_at <> from_starts_at)
);
CREATE INDEX IF NOT EXISTS booking_moves_booking ON booking_moves(booking_id, created_at);
-- One suggestion waits at a time, whoever made it.
CREATE UNIQUE INDEX IF NOT EXISTS booking_moves_one_open ON booking_moves(booking_id) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS booking_moves_waiting ON booking_moves(expires_at) WHERE status = 'open';
