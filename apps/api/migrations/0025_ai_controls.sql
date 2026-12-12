-- Estimated cost of each photo made with AI, so admin settings can show this month's
-- spend and stop at the monthly AI budget (M-032). Estimates only; the provider's
-- bill is authoritative.
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS generation_cost_usd numeric(12,6) CHECK (generation_cost_usd IS NULL OR generation_cost_usd >= 0);
CREATE INDEX IF NOT EXISTS media_assets_generation_cost_idx ON media_assets(updated_at) WHERE generation_cost_usd IS NOT NULL;
