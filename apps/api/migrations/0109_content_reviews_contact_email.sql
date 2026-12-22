-- M-146 (22 December 2026). Additive only.
-- 1. A member whose post, product, service, comment, review, message or profile staff hid,
--    returned to draft or removed can ask once, within 7 days, for another look. Staff keep the
--    decision or put the content back. Each request belongs to one row of moderation_actions.
CREATE TABLE IF NOT EXISTS moderation_reviews (
  id uuid PRIMARY KEY,
  action_id uuid NOT NULL UNIQUE REFERENCES moderation_actions(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 800),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'kept', 'changed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid REFERENCES identities(id) ON DELETE SET NULL,
  decided_at timestamptz,
  decision_note text
);
CREATE INDEX IF NOT EXISTS moderation_reviews_pending ON moderation_reviews(created_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS moderation_reviews_account ON moderation_reviews(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS moderation_actions_owner ON moderation_actions(target_account_id, created_at DESC);

-- 2. Staff's answer to a signed-out visitor goes to the visitor by email. The worker sends it,
--    because only the worker holds the mail settings. email_due_at is empty when nothing is to
--    be sent, as for every message that exists today.
ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS email_due_at timestamptz;
ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS email_sent_at timestamptz;
ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS email_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS email_error text;
CREATE INDEX IF NOT EXISTS contact_messages_email_due ON contact_messages(email_due_at) WHERE email_due_at IS NOT NULL AND email_sent_at IS NULL;
