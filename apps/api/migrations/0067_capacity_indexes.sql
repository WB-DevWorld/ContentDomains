-- M-116: capacity for 20,000 daily members (thread "Check Matlao can handle 20,000 daily users").
-- Measured on a local copy with 1M posts: search read every post's caption, article and transcript
-- with ILIKE and hit the 15 s statement limit; a place filter walked every public post.

-- Search words for each post: caption, article and, only when public, the narration transcript.
-- 'simple' keeps words as written (no English stemming), so Twi, Ga and style names match.
-- An expression index, not a column, so `SELECT p.*` never carries it. The expression must
-- stay identical to POST_SEARCH_DOCUMENT in apps/api/src/content/content.service.ts.
CREATE INDEX posts_public_search ON posts USING gin ((
  to_tsvector('simple'::regconfig,
    coalesce(caption, '') || ' ' || coalesce(article, '') || ' ' ||
    CASE WHEN narration_visibility = 'public' THEN coalesce(narration_transcript, '') ELSE '' END)
)) WHERE status = 'published' AND visibility = 'public';

-- Feed and search by place, newest first.
CREATE INDEX posts_public_place ON posts (place_id, published_at DESC NULLS LAST, id DESC)
  WHERE status = 'published' AND visibility = 'public';

-- Search matches by collection: the newest public posts of each matching collection.
CREATE INDEX posts_public_collection ON posts (collection_id, published_at DESC NULLS LAST, id DESC)
  WHERE status = 'published' AND visibility = 'public';

-- Search also matches the words of collection, place and people names (M-116), read through
-- these indexes instead of an ILIKE over every row. Expressions must stay identical to
-- the ones in searchPublic.
CREATE INDEX collections_name_words ON collections USING gin (to_tsvector('simple'::regconfig, name));
CREATE INDEX accounts_name_words ON accounts USING gin (to_tsvector('simple'::regconfig, display_name));
CREATE INDEX places_name_words ON places USING gin (to_tsvector('simple'::regconfig, name || ' ' || coalesce(parent_name, '')));
