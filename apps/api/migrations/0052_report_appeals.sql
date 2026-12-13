-- A member asks for another review of a report they made, once it has been
-- reviewed (v10 Activity > Reports, M-083). One request per report, within 7 days
-- of the review, up to 800 characters. Staff keep or change the decision; the
-- member sees the outcome on the receipt and in Activity.
CREATE TABLE IF NOT EXISTS report_appeals (
  id uuid PRIMARY KEY,
  source text NOT NULL CHECK (source IN ('content', 'member', 'message')),
  report_id uuid NOT NULL,
  account_id uuid NOT NULL REFERENCES accounts(id),
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 800),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'kept', 'changed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text,
  UNIQUE (source, report_id)
);
CREATE INDEX IF NOT EXISTS report_appeals_pending ON report_appeals(created_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS report_appeals_account ON report_appeals(account_id, created_at DESC);
