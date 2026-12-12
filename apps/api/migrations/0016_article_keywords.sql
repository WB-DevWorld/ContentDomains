-- Staff AI panel (M-020 stage 2). Keywords used to write each article are kept for
-- staff only. Every article text is kept as a version, and the creator's approval
-- or edit locks the article and keywords against staff changes.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS article_keywords text[] NOT NULL DEFAULT '{}';
ALTER TABLE posts ADD COLUMN IF NOT EXISTS creator_locked_at timestamptz;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS article_regeneration text CHECK (article_regeneration IN ('pending', 'done', 'failed'));
ALTER TABLE posts ADD COLUMN IF NOT EXISTS article_regeneration_message text;

CREATE TABLE IF NOT EXISTS article_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES posts(id),
  article text NOT NULL,
  keywords text[] NOT NULL DEFAULT '{}',
  source text NOT NULL CHECK (source IN ('ai', 'regenerated', 'staff', 'creator', 'review')),
  actor_identity_id uuid REFERENCES identities(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS article_versions_post ON article_versions(post_id, created_at DESC);
