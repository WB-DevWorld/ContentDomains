-- M-169: how many clients a seller can serve at the same time.
-- The default stays M-167's rule: one client at a time across all of a seller's services.
-- Sellers on the plans the admin setting names can say how many people serve clients, how
-- many clients one service takes at once and how many people each client needs.

-- People serving clients at the same moment, the seller included. No row = one.
CREATE TABLE IF NOT EXISTS booking_teams (
  account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  people integer NOT NULL CHECK (people BETWEEN 1 AND 500),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE offering_booking_fees
  ADD COLUMN IF NOT EXISTS clients_at_once integer NOT NULL DEFAULT 1 CHECK (clients_at_once BETWEEN 1 AND 500),
  ADD COLUMN IF NOT EXISTS people_per_client integer NOT NULL DEFAULT 1 CHECK (people_per_client BETWEEN 1 AND 500);

-- The limits a booking was accepted under. The database checks these, so the rule about plans
-- stays in the API and an API release from before this migration still means one client.
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS people_needed integer NOT NULL DEFAULT 1 CHECK (people_needed >= 1),
  ADD COLUMN IF NOT EXISTS team_size integer NOT NULL DEFAULT 1 CHECK (team_size >= 1),
  ADD COLUMN IF NOT EXISTS clients_at_once integer NOT NULL DEFAULT 1 CHECK (clients_at_once >= 1);

CREATE OR REPLACE FUNCTION matlao_booking_time_free() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  confirming boolean;
  team integer := NEW.team_size;
  clients integer := NEW.clients_at_once;
BEGIN
  -- An API release from before migration 0127 does not write ends_at.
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
  -- Confirming counts confirmed bookings only: two bookings paid before M-167 may share a time,
  -- and the seller can confirm one of them and decline the other with a refund.
  confirming := TG_OP = 'UPDATE' AND NEW.status = 'confirmed';
  IF confirming THEN
    -- A booking accepted before the seller raised their numbers sits beside later ones accepted
    -- under the higher numbers: the highest accepted limit holds for all of them.
    SELECT greatest(team, coalesce(max(b.team_size), 1)),
           greatest(clients, coalesce(max(b.clients_at_once) FILTER (WHERE b.offering_id = NEW.offering_id), 1))
      INTO team, clients
      FROM bookings b
      WHERE b.seller_account_id = NEW.seller_account_id AND b.id <> NEW.id AND b.status = 'confirmed'
        AND b.starts_at < NEW.ends_at AND b.ends_at > NEW.starts_at;
  END IF;
  -- The fullest moment is always the start of a booking: this one's, or one that starts during it.
  IF EXISTS (
    WITH held AS (
      SELECT b.starts_at, b.ends_at, b.offering_id, b.people_needed FROM bookings b
      WHERE b.seller_account_id = NEW.seller_account_id AND b.id <> NEW.id
        AND b.starts_at < NEW.ends_at AND b.ends_at > NEW.starts_at
        AND (b.status = 'confirmed' OR (b.status = 'requested' AND NOT confirming))
    ), moments AS (
      SELECT NEW.starts_at AS at UNION SELECT h.starts_at FROM held h WHERE h.starts_at > NEW.starts_at
    )
    SELECT 1 FROM moments m JOIN held h ON h.starts_at <= m.at AND h.ends_at > m.at
    GROUP BY m.at
    HAVING sum(h.people_needed) + NEW.people_needed > team
        OR count(*) FILTER (WHERE h.offering_id = NEW.offering_id) + 1 > clients
  ) THEN
    RAISE EXCEPTION 'This seller cannot take another booking at that time.' USING ERRCODE = 'exclusion_violation', CONSTRAINT = 'bookings_time_free';
  END IF;
  RETURN NEW;
END;
$fn$;
