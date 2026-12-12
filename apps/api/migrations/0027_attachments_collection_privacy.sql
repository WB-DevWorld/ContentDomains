-- M-036. Services attach without approval when the plan allows; a report can name the
-- attached service so staff review the attachment, the post and the reasons together.
ALTER TABLE content_reports ADD COLUMN IF NOT EXISTS attachment_id uuid REFERENCES post_attachments(id);
CREATE INDEX IF NOT EXISTS content_reports_attachment ON content_reports(attachment_id) WHERE attachment_id IS NOT NULL;

-- Collections are public by default. Basic and above may make one private, Plus and
-- above may share it with one chosen account, Pro and above may share it by link
-- with anyone, signed in or not. The plan is enforced by the API when it is set.
ALTER TABLE collections ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public';
ALTER TABLE collections ADD COLUMN IF NOT EXISTS shared_with_account_id uuid REFERENCES accounts(id);
ALTER TABLE collections ADD COLUMN IF NOT EXISTS link_token text;
ALTER TABLE collections DROP CONSTRAINT IF EXISTS collections_visibility_check;
ALTER TABLE collections ADD CONSTRAINT collections_visibility_check CHECK (
  (visibility = 'public' AND shared_with_account_id IS NULL AND link_token IS NULL)
  OR (visibility = 'private' AND shared_with_account_id IS NULL AND link_token IS NULL)
  OR (visibility = 'person' AND shared_with_account_id IS NOT NULL AND link_token IS NULL)
  OR (visibility = 'link' AND shared_with_account_id IS NULL AND link_token ~ '^[A-Za-z0-9_-]{32,64}$'));
CREATE UNIQUE INDEX IF NOT EXISTS collections_link_token ON collections(link_token) WHERE link_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS collections_not_public ON collections(id) WHERE visibility <> 'public';
