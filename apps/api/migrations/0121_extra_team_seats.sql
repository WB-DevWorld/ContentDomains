-- M-156: extra team seats for organisations, bought from the Matlao wallet.
-- Selling them is off until an admin switches it on (commercial_settings 'business',
-- extraSeatsOnSale), so this only prepares the tables. Additive: the previous API release
-- keeps working against this schema, and re-running is harmless.
--   extra_team_seats   one row per payment: how many seats, for which dates, and what was paid.
--                      A renewal is a new row that starts when the one it renews ends.
--   ended_noticed_at   when the owners were told that these seats ended.
--   settled_at         when the seats were taken back after the days of grace, or needed no change.
--   joined_at          when a person took a team seat. People who had one before this migration
--                      all get the time it ran.
-- Rollback: DROP TABLE extra_team_seats; restore wallet_entries_kind_check from 0069 (only
-- possible while no 'extra_seats' entry exists); the joined_at column can stay.
ALTER TABLE account_memberships ADD COLUMN IF NOT EXISTS joined_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS extra_team_seats (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  bought_by uuid,
  seats integer NOT NULL CHECK (seats BETWEEN 1 AND 100),
  months integer NOT NULL CHECK (months IN (1,3,12)),
  seat_minor integer NOT NULL CHECK (seat_minor > 0),
  total_minor bigint NOT NULL CHECK (total_minor = seat_minor::bigint * seats * months),
  currency char(3) NOT NULL,
  simulated boolean NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  renews_id uuid UNIQUE REFERENCES extra_team_seats(id),
  ended_noticed_at timestamptz,
  settled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS extra_team_seats_account ON extra_team_seats(account_id, ends_at DESC);
CREATE INDEX IF NOT EXISTS extra_team_seats_unsettled ON extra_team_seats(ends_at) WHERE settled_at IS NULL;

ALTER TABLE wallet_entries DROP CONSTRAINT IF EXISTS wallet_entries_kind_check;
ALTER TABLE wallet_entries ADD CONSTRAINT wallet_entries_kind_check
  CHECK (kind IN ('top_up','plan','promotion','campaign_credit','adjustment','forfeit','store_fee','store_fee_refund','extra_seats'));
