-- Member safety (v10 parity): an author can delete their own comment. The row is
-- kept with status 'deleted' so replies keep their place and staff keep the audit
-- trail; members see "Deleted by its author". Open reports on it are closed.
ALTER TABLE post_comments DROP CONSTRAINT IF EXISTS post_comments_status_check;
ALTER TABLE post_comments ADD CONSTRAINT post_comments_status_check CHECK (status IN ('visible', 'hidden', 'removed', 'deleted'));
CREATE INDEX IF NOT EXISTS account_blocks_blocker ON account_blocks(blocker_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS content_reports_account ON content_reports(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS member_reports_account ON member_reports(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS message_reports_account ON message_reports(account_id, created_at DESC);
