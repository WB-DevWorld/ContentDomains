-- Posts go live before their article (owner decision M-023). The article is
-- written afterwards by the AI writer, or by staff when the writer cannot ground it.
-- NULL means the post predates this flow or never needed the writer.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS article_status text;
ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_article_status_check;
ALTER TABLE posts ADD CONSTRAINT posts_article_status_check CHECK (article_status IS NULL OR article_status IN ('writing', 'ready', 'needs_staff'));
CREATE INDEX IF NOT EXISTS posts_article_needs_staff ON posts(updated_at) WHERE article_status = 'needs_staff';
