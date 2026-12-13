-- Reliability fixes from the 13 December 2026 production-readiness review (M-071).

-- Stored files whose delete failed (B2 timeout) are retried by the worker, so a deleted
-- photo, recording or account never leaves private originals in the bucket for good.
CREATE TABLE IF NOT EXISTS storage_deletions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  object_key text NOT NULL CHECK (length(object_key) BETWEEN 1 AND 1024),
  version_id text,
  attempts integer NOT NULL DEFAULT 0,
  next_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS storage_deletions_due ON storage_deletions (next_at);

-- Worker sweeps that run every minute: backfill checks and blocked-job resumption.
CREATE INDEX IF NOT EXISTS jobs_asset_backfill ON jobs ((payload->>'assetId'), kind) WHERE kind IN ('waveform', 'small-rendition');
CREATE INDEX IF NOT EXISTS jobs_blocked ON jobs (updated_at) WHERE status = 'blocked';
CREATE INDEX IF NOT EXISTS media_assets_missing_waveform ON media_assets (created_at) WHERE kind = 'audio' AND status = 'ready' AND waveform IS NULL;
