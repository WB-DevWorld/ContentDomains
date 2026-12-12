-- Where each photo, video or recording came from (owner message, 11 December 2026,
-- recorded as M-030). Staff mostly have the AI make realistic photos for curated
-- accounts from a detailed prompt, in Matlao or outside it; Matlao-owned, licensed
-- and creator-given media are recorded too. The prompt is staff-only and never public.
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'upload'
  CHECK (source IN ('upload', 'ai_generated', 'ai_external', 'owned', 'licensed', 'creator'));
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS source_credit text CHECK (source_credit IS NULL OR length(source_credit) BETWEEN 1 AND 200);
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS source_licence text CHECK (source_licence IS NULL OR length(source_licence) BETWEEN 1 AND 500);
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS generation_prompt text CHECK (generation_prompt IS NULL OR length(generation_prompt) BETWEEN 1 AND 4000);
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS generation_model text;
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS generation_options jsonb;
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS generation_tokens integer;
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS source_recorded_by uuid REFERENCES identities(id);
