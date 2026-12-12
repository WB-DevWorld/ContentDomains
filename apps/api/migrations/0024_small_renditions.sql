-- Smaller photo renditions for Data Saver and feed tiles (v10 integration map,
-- section on responsive images; owner message 11 December 2026). Each ready image
-- gets a 720-pixel-wide WebP next to its 1600-pixel rendition.
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS small_key text;
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS small_width integer CHECK (small_width IS NULL OR small_width > 0);
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS small_height integer CHECK (small_height IS NULL OR small_height > 0);
CREATE INDEX IF NOT EXISTS media_assets_missing_small ON media_assets(created_at) WHERE kind = 'image' AND status = 'ready' AND small_key IS NULL;
