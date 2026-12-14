-- v10 Studio fields (M-105): an optional post title, style category and styling credit, and the
-- creator's own transcript of the narration. Drafts keep them too. All optional; existing posts
-- are unchanged.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS title text CHECK (title IS NULL OR char_length(title) BETWEEN 1 AND 100);
ALTER TABLE posts ADD COLUMN IF NOT EXISTS style_category text CHECK (style_category IS NULL OR style_category IN ('Braids','Natural','Cuts','Locs','Silk press','Colour','Wigs','Hair care'));
ALTER TABLE posts ADD COLUMN IF NOT EXISTS styling_credit text CHECK (styling_credit IS NULL OR char_length(styling_credit) BETWEEN 1 AND 100);
ALTER TABLE posts ADD COLUMN IF NOT EXISTS styling_credit_self boolean NOT NULL DEFAULT false;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS creator_transcript text CHECK (creator_transcript IS NULL OR char_length(creator_transcript) <= 16000);

ALTER TABLE post_drafts ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;
