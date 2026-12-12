-- Members report a comment or a profile (launch checklist 2.3). Staff see open
-- reports in Moderation and either act on the item with the usual reasons
-- (M-020) or close the report. One report per member and item; reporting again
-- updates the reason and reopens it.
CREATE TABLE IF NOT EXISTS member_reports (
  id uuid PRIMARY KEY,
  target_kind text NOT NULL CHECK (target_kind IN ('comment', 'profile')),
  target_id uuid NOT NULL,
  account_id uuid NOT NULL REFERENCES accounts(id),
  reason text NOT NULL,
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_by text,
  resolved_at timestamptz,
  UNIQUE (target_kind, target_id, account_id)
);
CREATE INDEX IF NOT EXISTS member_reports_pending ON member_reports(target_kind, target_id) WHERE status = 'pending';
