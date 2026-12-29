-- M-198: a search with several common words walks the newest posts and checks each one. The words
-- of a post were worked out again at every check, several times for one search, so on a copy with
-- 500,000 posts "braids osu" took 5.6 s and five common words together hit the 15 s limit.
--
-- The words are now kept with the post. PostgreSQL works them out itself whenever the caption,
-- article or transcript changes, so an erased text leaves its words too. As before (0067): caption,
-- article and, only when public, the narration transcript; 'simple' keeps words as written.
-- Adding the column rewrites the table once, during which posts wait. That is moments while there
-- are few posts (about two minutes at 500,000).
-- lock-ok: runs before the public opening, while there are few posts: about a second for 5,000
ALTER TABLE posts ADD COLUMN IF NOT EXISTS search_words tsvector GENERATED ALWAYS AS (
  to_tsvector('simple'::regconfig,
    coalesce(caption, '') || ' ' || coalesce(article, '') || ' ' ||
    CASE WHEN narration_visibility = 'public' THEN coalesce(narration_transcript, '') ELSE '' END)
) STORED;

-- lock-ok: the same few posts, still held by the statement above
CREATE INDEX IF NOT EXISTS posts_public_words ON posts USING gin (search_words)
  WHERE status = 'published' AND visibility = 'public';

-- The same words worked out per search. A version before this one still searches correctly without it.
DROP INDEX IF EXISTS posts_public_search;
