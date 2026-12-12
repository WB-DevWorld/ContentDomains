-- Featured members, chosen by staff (12 December 2026). The v10 prototype makes this a
-- paid Max/Ultra benefit with monthly quotas; prices and quotas are unapproved (M-017),
-- so for now only staff choose who appears. Each row features one member with one of
-- their own public posts for a window of at most 30 days, optionally in one country.
CREATE TABLE IF NOT EXISTS featured_members (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  country_code char(2),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz NOT NULL,
  ended_at timestamptz,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at AND ends_at <= starts_at + interval '30 days'),
  CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$')
);
-- One open feature per member at a time; ending or expiring frees the slot.
CREATE UNIQUE INDEX IF NOT EXISTS featured_members_open ON featured_members(account_id) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS featured_members_window ON featured_members(ends_at) WHERE ended_at IS NULL;
