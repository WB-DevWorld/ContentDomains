-- People named with @handle in a comment (M-146, 22 December 2026). Additive only.
-- The person is stored when the comment is written, so a link still leads to them after their
-- handle changes, and never to whoever takes the handle next.
-- Rollback: drop the table. Comments keep their text.
CREATE TABLE IF NOT EXISTS comment_mentions (
  comment_id uuid NOT NULL REFERENCES post_comments(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts(id),
  handle text NOT NULL,
  PRIMARY KEY (comment_id, account_id)
);
CREATE INDEX IF NOT EXISTS comment_mentions_account ON comment_mentions(account_id);
