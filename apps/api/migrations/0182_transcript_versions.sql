-- M-233: what the AI heard and what the creator corrected are kept side by side. posts.narration_transcript stays the
-- text everybody sees, and posts.creator_transcript the creator's own. Additive: the previous API release ignores the
-- table and the columns. Re-running is harmless.
-- A recording belongs to one post (M-015), so the AI's text hangs on the recording: it can be made in Studio before
-- there is a post. Rows are added and never changed; they are deleted with the post's or the recording's text (M-177).
-- Older posts are not filled in here: their text is kept the first time their creator corrects it, with no time,
-- because nobody recorded one.
-- Rollback: drop the two columns and the table once nothing reads them. No text shown to members is lost.
CREATE TABLE IF NOT EXISTS transcript_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id uuid NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
  -- Empty for the AI's own text, which belongs to the recording.
  post_id uuid REFERENCES posts(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('ai', 'creator', 'staff')),
  transcript text NOT NULL CHECK (char_length(transcript) BETWEEN 1 AND 50000),
  actor_identity_id uuid REFERENCES identities(id),
  model text,
  -- Only for a transcript made before its post exists; otherwise the cost is in article_runs.
  estimated_cost_usd numeric(12,6),
  created_at timestamptz DEFAULT clock_timestamp()
);
-- The original is made once and can't be replaced.
CREATE UNIQUE INDEX IF NOT EXISTS transcript_versions_original ON transcript_versions(asset_id) WHERE source = 'ai';
CREATE INDEX IF NOT EXISTS transcript_versions_post ON transcript_versions(post_id, created_at DESC) WHERE post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS transcript_versions_asset ON transcript_versions(asset_id);
CREATE INDEX IF NOT EXISTS transcript_versions_cost ON transcript_versions(created_at) WHERE estimated_cost_usd IS NOT NULL;
-- lock-ok: small table of jobs still kept; the condition matches nothing yet.
CREATE INDEX IF NOT EXISTS jobs_transcribe_narration ON jobs((payload->>'assetId')) WHERE kind = 'transcribe-narration';
-- Which words an article was written from: what the AI heard, and the text shown at that moment.
-- lock-ok: new empty columns need no rewrite.
ALTER TABLE article_versions ADD COLUMN IF NOT EXISTS original_transcript_id uuid REFERENCES transcript_versions(id) ON DELETE SET NULL;
ALTER TABLE article_versions ADD COLUMN IF NOT EXISTS transcript_id uuid REFERENCES transcript_versions(id) ON DELETE SET NULL;
-- For deleting a version, which looks for the articles that name it.
-- lock-ok: a small table, and the condition matches no row yet.
CREATE INDEX IF NOT EXISTS article_versions_original_transcript ON article_versions(original_transcript_id) WHERE original_transcript_id IS NOT NULL;
-- lock-ok: a small table, and here too no row matches yet.
CREATE INDEX IF NOT EXISTS article_versions_transcript ON article_versions(transcript_id) WHERE transcript_id IS NOT NULL;
