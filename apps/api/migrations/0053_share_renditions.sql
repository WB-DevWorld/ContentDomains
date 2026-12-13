-- Link-preview photos as JPEG (M-085, 13 December 2026). Not every app that unfurls links
-- shows a WebP picture; JPEG is the format they all read. Each ready photo gets a JPEG copy of its 720-pixel rendition, used only
-- for og:image. Photos processed earlier get one from the worker's background sweep.
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS share_key text;
CREATE INDEX IF NOT EXISTS media_assets_missing_share ON media_assets(created_at)
  WHERE kind = 'image' AND status = 'ready' AND small_key IS NOT NULL AND share_key IS NULL;
