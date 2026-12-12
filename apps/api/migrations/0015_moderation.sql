-- One moderation system for posts, products and services (M-020). Staff can flag
-- content, move it back to draft, hide it, restore it or delete it, always with a
-- listed reason. Every action is kept in moderation_actions.
ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_status_check;
ALTER TABLE posts ADD CONSTRAINT posts_status_check
  CHECK (status IN ('draft', 'processing', 'needs_review', 'published', 'failed', 'removed', 'deleted', 'hidden', 'returned'));
ALTER TABLE posts ADD COLUMN IF NOT EXISTS flagged_at timestamptz;

ALTER TABLE content_offerings DROP CONSTRAINT IF EXISTS content_offerings_status_check;
ALTER TABLE content_offerings ADD CONSTRAINT content_offerings_status_check
  CHECK (status IN ('active', 'archived', 'removed', 'hidden', 'returned'));
ALTER TABLE content_offerings ADD COLUMN IF NOT EXISTS flagged_at timestamptz;

CREATE TABLE IF NOT EXISTS moderation_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_kind text NOT NULL CHECK (target_kind IN ('post', 'offering')),
  target_id uuid NOT NULL,
  target_account_id uuid NOT NULL REFERENCES accounts(id),
  action text NOT NULL CHECK (action IN ('flag', 'unflag', 'return_to_draft', 'hide', 'restore', 'delete')),
  reason text NOT NULL,
  note text NOT NULL DEFAULT '',
  previous_status text NOT NULL,
  new_status text NOT NULL,
  actor_identity_id uuid NOT NULL REFERENCES identities(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS moderation_actions_target ON moderation_actions(target_kind, target_id, created_at);
