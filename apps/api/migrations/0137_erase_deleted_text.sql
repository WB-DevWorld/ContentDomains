-- M-177: text a member deleted is erased for good, not only hidden.
-- An account's text goes when the account goes. A post, comment, collection or file someone deleted
-- keeps its text for 30 more days (reports and mistakes), then the worker erases it
-- (apps/api/src/content/erase-text.ts). These columns say that it was done.
-- Nothing is erased by this migration itself. Additive: the previous release works without knowing them.
-- Rollback: leave the columns. Text that the worker already erased cannot come back.
SET LOCAL lock_timeout = '5s';

ALTER TABLE posts ADD COLUMN IF NOT EXISTS text_erased_at timestamptz;
ALTER TABLE post_comments ADD COLUMN IF NOT EXISTS text_erased_at timestamptz;
-- When a comment was deleted was never kept. The worker fills it in when it first sees the comment.
ALTER TABLE post_comments ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE collections ADD COLUMN IF NOT EXISTS text_erased_at timestamptz;
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS text_erased_at timestamptz;
ALTER TABLE account_deletions ADD COLUMN IF NOT EXISTS text_erased_at timestamptz;
-- The member agreed that wallet credit left on the day the account goes is given up.
ALTER TABLE account_deletions ADD COLUMN IF NOT EXISTS gives_up_credit boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS posts_text_to_erase ON posts(deleted_at) WHERE status = 'deleted' AND text_erased_at IS NULL;
CREATE INDEX IF NOT EXISTS post_comments_text_to_erase ON post_comments(deleted_at) WHERE status = 'deleted' AND text_erased_at IS NULL;
CREATE INDEX IF NOT EXISTS collections_text_to_erase ON collections(deleted_at) WHERE deleted_at IS NOT NULL AND text_erased_at IS NULL;
CREATE INDEX IF NOT EXISTS media_assets_text_to_erase ON media_assets(deleted_at) WHERE status = 'deleted' AND text_erased_at IS NULL;
