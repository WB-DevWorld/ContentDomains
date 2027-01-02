-- M-239: the weekly place check applies harmless changes by itself. What could take a place away
-- from a post, a service or a promotion, and anything unusual, still waits for staff in Admin > Places.
-- Nothing changes for an import that waits now: staff decide it as before.
-- Safe to run again. Rollback: switch "Apply harmless updates" off in Admin > Places, or put the
-- earlier code back; the columns and the table can stay.

-- automatic: applied by the check, not by a person. reasons: why something waits, as counts.
ALTER TABLE place_import_runs ADD COLUMN IF NOT EXISTS automatic boolean NOT NULL DEFAULT false;
ALTER TABLE place_import_runs ADD COLUMN IF NOT EXISTS reasons jsonb NOT NULL DEFAULT '{}'::jsonb;
-- held: why this one change waits; empty for a harmless one.
ALTER TABLE place_import_changes ADD COLUMN IF NOT EXISTS held text;
-- lock-ok: only an import writes this table, never a member.
CREATE INDEX IF NOT EXISTS place_import_changes_place ON place_import_changes(place_id);

-- Single changes staff said no to, so that the same change is not asked about again every week.
CREATE TABLE IF NOT EXISTS place_import_declines (
  change_key text NOT NULL,
  fingerprint text NOT NULL,
  declined_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (change_key, fingerprint)
);
