-- M-156: the first Data & Intelligence reports. One report for each finished month or quarter.
--   matlao    what the server counted from Matlao's own activity, exactly as counted: only groups of
--             50 people or more, rounded down. Staff can leave lines out but cannot type a figure here.
--   findings  research staff add, each with its source, web address and date.
--   counted_at  when the server counted. A draft can be counted again; a published report never changes.
--   announced_at  when plan holders were first told. A report they were told about is never deleted.
-- Additive: the previous API release does not know the table. Rollback: DROP TABLE intel_reports.
CREATE TABLE IF NOT EXISTS intel_reports (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('month','quarter')),
  starts_on date NOT NULL,
  ends_on date NOT NULL CHECK (ends_on > starts_on),
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  matlao jsonb NOT NULL,
  left_out jsonb NOT NULL DEFAULT '[]'::jsonb,
  findings jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  version integer NOT NULL DEFAULT 1,
  counted_at timestamptz NOT NULL,
  created_by uuid,
  published_by uuid,
  published_at timestamptz,
  announced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, starts_on),
  CHECK (status <> 'published' OR published_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS intel_reports_published ON intel_reports(starts_on DESC) WHERE status = 'published';
