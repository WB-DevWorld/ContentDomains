-- Members delete their own account with 30 days to change their mind (M-063, owner
-- decision 12 December 2026). The worker removes content once due_at passes.
CREATE TABLE IF NOT EXISTS account_deletions (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  requested_by uuid REFERENCES identities(id),
  requested_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz NOT NULL,
  cancelled_at timestamptz,
  completed_at timestamptz,
  CHECK (due_at > requested_at)
);
-- At most one open request per account.
CREATE UNIQUE INDEX IF NOT EXISTS account_deletions_open ON account_deletions(account_id) WHERE cancelled_at IS NULL AND completed_at IS NULL;
CREATE INDEX IF NOT EXISTS account_deletions_due ON account_deletions(due_at) WHERE cancelled_at IS NULL AND completed_at IS NULL;
