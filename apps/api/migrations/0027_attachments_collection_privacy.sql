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
  (visibility IN ('public', 'private') AND shared_with_account_id IS NULL AND link_token IS NULL)
  OR (visibility = 'person' AND shared_with_account_id IS NOT NULL AND link_token IS NULL)
  OR (visibility = 'link' AND shared_with_account_id IS NULL AND link_token ~ '^[A-Za-z0-9_-]{32,64}$'));
CREATE UNIQUE INDEX IF NOT EXISTS collections_link_token ON collections(link_token) WHERE link_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS collections_not_public ON collections(id) WHERE visibility <> 'public';

-- Posts carry the same four settings with the same plan rules. A collection's setting
-- hides only the collection; a post is hidden only by its own setting.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public';
ALTER TABLE posts ADD COLUMN IF NOT EXISTS shared_with_account_id uuid REFERENCES accounts(id);
ALTER TABLE posts ADD COLUMN IF NOT EXISTS link_token text;
ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_visibility_check;
ALTER TABLE posts ADD CONSTRAINT posts_visibility_check CHECK (
  (visibility IN ('public', 'private') AND shared_with_account_id IS NULL AND link_token IS NULL)
  OR (visibility = 'person' AND shared_with_account_id IS NOT NULL AND link_token IS NULL)
  OR (visibility = 'link' AND shared_with_account_id IS NULL AND link_token ~ '^[A-Za-z0-9_-]{32,64}$'));
CREATE UNIQUE INDEX IF NOT EXISTS posts_link_token ON posts(link_token) WHERE link_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS posts_shared_with ON posts(shared_with_account_id) WHERE shared_with_account_id IS NOT NULL;

-- Each photo, video and recording in the Library has its own setting, public by
-- default, with the same plan rules. A post shows a library item only to the people
-- that item's own setting allows.
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public';
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS shared_with_account_id uuid REFERENCES accounts(id);
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS link_token text;
ALTER TABLE media_assets DROP CONSTRAINT IF EXISTS media_assets_visibility_check;
ALTER TABLE media_assets ADD CONSTRAINT media_assets_visibility_check CHECK (
  (visibility IN ('public', 'private') AND shared_with_account_id IS NULL AND link_token IS NULL)
  OR (visibility = 'person' AND shared_with_account_id IS NOT NULL AND link_token IS NULL)
  OR (visibility = 'link' AND shared_with_account_id IS NULL AND link_token ~ '^[A-Za-z0-9_-]{32,64}$'));
CREATE UNIQUE INDEX IF NOT EXISTS media_assets_link_token ON media_assets(link_token) WHERE link_token IS NOT NULL;
