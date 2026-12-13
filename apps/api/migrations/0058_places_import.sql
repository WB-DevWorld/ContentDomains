-- M-092: places come from a self-hosted, weekly import of GeoNames and CountryStateCity
-- (owner, 8 December 2026: host the catalogue ourselves and update it in the background;
-- confirmed 13 December 2026 with "Use my location" and a free map). Each import is staged,
-- staff activate it (or discard it), and the last activated import can be rolled back.

-- Coordinates make "Use my location" and pins possible. Staff-locked rows are never changed
-- by an import (staff corrections win).
ALTER TABLE places ADD COLUMN IF NOT EXISTS latitude double precision;
ALTER TABLE places ADD COLUMN IF NOT EXISTS longitude double precision;
ALTER TABLE places ADD COLUMN IF NOT EXISTS population integer;
ALTER TABLE places ADD COLUMN IF NOT EXISTS staff_locked boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS places_coordinates ON places(latitude, longitude) WHERE status = 'approved' AND is_fine AND latitude IS NOT NULL;

-- Every source record that maps to a Matlao place. A place keeps its permanent id while
-- sources rename, merge or drop records.
CREATE TABLE IF NOT EXISTS place_sources (
  source text NOT NULL,
  source_id text NOT NULL,
  place_id uuid NOT NULL REFERENCES places(id),
  source_version text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (source, source_id)
);
CREATE INDEX IF NOT EXISTS place_sources_place ON place_sources(place_id);
INSERT INTO place_sources(source, source_id, place_id, source_version)
  SELECT source, source_id, id, source_version FROM places
  WHERE source IS NOT NULL AND source_id IS NOT NULL
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS place_import_runs (
  id uuid PRIMARY KEY,
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'ready', 'active', 'discarded', 'rolled_back', 'failed')),
  countries text[] NOT NULL,
  sources jsonb NOT NULL DEFAULT '{}'::jsonb,
  counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  error text,
  requested_by uuid,
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS place_import_runs_recent ON place_import_runs(created_at DESC);

-- The staged changes of one import. 'before' keeps what an update or retirement replaced, so
-- a rollback can put it back.
CREATE TABLE IF NOT EXISTS place_import_changes (
  run_id uuid NOT NULL REFERENCES place_import_runs(id) ON DELETE CASCADE,
  position integer NOT NULL,
  action text NOT NULL CHECK (action IN ('add', 'update', 'retire')),
  place_id uuid NOT NULL,
  data jsonb NOT NULL,
  before jsonb,
  PRIMARY KEY (run_id, position)
);

-- "Can't find your place?" may carry an approximate pin (rounded to about 100 m).
ALTER TABLE place_requests ADD COLUMN IF NOT EXISTS pin_latitude double precision;
ALTER TABLE place_requests ADD COLUMN IF NOT EXISTS pin_longitude double precision;
