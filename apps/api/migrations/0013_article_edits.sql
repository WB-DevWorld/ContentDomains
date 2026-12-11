-- Creators may edit their published article (M-018). Record when, so the page can
-- say an AI-assisted article was edited by its creator.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS article_edited_at timestamptz;
