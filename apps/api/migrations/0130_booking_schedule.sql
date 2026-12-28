-- M-170: when a seller takes bookings. No row = any time, as before, and the seller confirms.
CREATE TABLE IF NOT EXISTS booking_schedules (
  account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  time_zone text NOT NULL,
  -- Open days by weekday (0 = Sunday), in minutes from midnight:
  -- {"1":{"opens":480,"closes":1080,"breakFrom":780,"breakTo":840}}. A day that is missing is closed.
  days jsonb NOT NULL CHECK (jsonb_typeof(days) = 'object'),
  finish_by_close boolean NOT NULL DEFAULT true,
  -- Closed on the public holidays listed in Admin > Bookings.
  closed_on_holidays boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Holidays, leave and single days off, first and last day included, in the seller's time zone.
CREATE TABLE IF NOT EXISTS booking_days_off (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  first_day date NOT NULL,
  last_day date NOT NULL,
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (last_day >= first_day)
);
CREATE INDEX IF NOT EXISTS booking_days_off_account ON booking_days_off(account_id, last_day);
