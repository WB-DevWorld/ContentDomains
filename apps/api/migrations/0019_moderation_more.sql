-- The M-020 moderation tools extended to comments, profile photos and bios, and
-- private enquiry messages after a participant reports one (owner card answer in M-023).
ALTER TABLE post_comments DROP CONSTRAINT IF EXISTS post_comments_status_check;
ALTER TABLE post_comments ADD CONSTRAINT post_comments_status_check CHECK (status IN ('visible', 'hidden', 'removed'));
ALTER TABLE post_comments ADD COLUMN IF NOT EXISTS flagged_at timestamptz;
ALTER TABLE post_comments ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS profile_status text NOT NULL DEFAULT 'visible';
ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_profile_status_check;
ALTER TABLE accounts ADD CONSTRAINT accounts_profile_status_check CHECK (profile_status IN ('visible', 'hidden'));
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS profile_flagged_at timestamptz;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS profile_version integer NOT NULL DEFAULT 1;

ALTER TABLE enquiry_messages ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'visible';
ALTER TABLE enquiry_messages DROP CONSTRAINT IF EXISTS enquiry_messages_status_check;
ALTER TABLE enquiry_messages ADD CONSTRAINT enquiry_messages_status_check CHECK (status IN ('visible', 'hidden', 'removed'));
ALTER TABLE enquiry_messages ADD COLUMN IF NOT EXISTS flagged_at timestamptz;
ALTER TABLE enquiry_messages ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;

-- A participant reports a private message. Staff may read and moderate a private
-- message only once it has a report.
CREATE TABLE IF NOT EXISTS message_reports (
  id uuid PRIMARY KEY,
  message_id uuid NOT NULL REFERENCES enquiry_messages(id),
  account_id uuid NOT NULL REFERENCES accounts(id),
  reason text NOT NULL,
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (message_id, account_id)
);
CREATE INDEX IF NOT EXISTS message_reports_pending ON message_reports(created_at) WHERE status = 'pending';

ALTER TABLE moderation_actions DROP CONSTRAINT IF EXISTS moderation_actions_target_kind_check;
ALTER TABLE moderation_actions ADD CONSTRAINT moderation_actions_target_kind_check CHECK (target_kind IN ('post', 'offering', 'comment', 'profile', 'message'));
