-- Query indexes found by the 13 December 2026 screen-size and performance sweep (M-070).
-- Measured on 20,000 posts: a profile's latest posts went from 6.3 ms (sort of every
-- matching row) to 0.05 ms, related posts and search ordering from 5.2 ms (full scan) to
-- 0.07 ms. Plain CREATE INDEX: the tables are small today and migrations run in one transaction.

-- Public posts newest first by publication time: related posts, search, collections, places.
CREATE INDEX IF NOT EXISTS posts_public_published
  ON posts (published_at DESC NULLS LAST, id DESC)
  WHERE status = 'published' AND visibility = 'public';

-- A profile's public posts and its photo strip.
CREATE INDEX IF NOT EXISTS posts_account_public_published
  ON posts (account_id, published_at DESC NULLS LAST, created_at DESC, id DESC)
  WHERE status = 'published' AND visibility = 'public';

-- "Is this photo on a post?": the Library list (per file), delete checks and media access.
CREATE INDEX IF NOT EXISTS post_media_asset ON post_media (asset_id);
