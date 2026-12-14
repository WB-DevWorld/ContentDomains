-- Staff merge duplicate approved places (M-102). Pairs that staff say are different places
-- are remembered here so Admin › Places stops listing them as possible duplicates.
CREATE TABLE IF NOT EXISTS place_duplicate_dismissals (
  place_a uuid NOT NULL REFERENCES places(id),
  place_b uuid NOT NULL REFERENCES places(id),
  dismissed_by uuid REFERENCES identities(id),
  dismissed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (place_a, place_b),
  CHECK (place_a < place_b)
);
