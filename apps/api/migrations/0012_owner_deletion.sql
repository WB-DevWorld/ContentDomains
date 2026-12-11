-- Owners can delete their own posts and narration recordings (M-015).
-- A deleted post or recording keeps its row so ownership, quotas and audit
-- history stay intact, but it is never shown, played or reused again.
ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_status_check;
ALTER TABLE posts ADD CONSTRAINT posts_status_check
  CHECK (status IN ('draft', 'processing', 'needs_review', 'published', 'failed', 'removed', 'deleted'));
ALTER TABLE posts ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

ALTER TABLE media_assets DROP CONSTRAINT IF EXISTS media_assets_status_check;
ALTER TABLE media_assets ADD CONSTRAINT media_assets_status_check
  CHECK (status IN ('pending', 'uploaded', 'processing', 'ready', 'failed', 'deleted'));
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE INDEX IF NOT EXISTS posts_narration_asset ON posts(narration_asset_id);
