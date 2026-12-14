-- Member names, handles and staff approvals (M-108, owner 14 December 2026).
--
-- Display name: members set their own Matlao name in Edit profile. display_name_source says
-- where the current name came from: 'accesslobby' (copied at sign-in, the default for every
-- existing account), 'member' (the member set it) or 'staff' (staff renamed it). A sign-in
-- refresh may only overwrite a name whose source is 'accesslobby'. display_name_changed_at is
-- when the member last set it, for the 14-day limit.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS display_name_source text NOT NULL DEFAULT 'accesslobby';
ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_display_name_source;
ALTER TABLE accounts ADD CONSTRAINT accounts_display_name_source CHECK (display_name_source IN ('accesslobby', 'member', 'staff'));
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS display_name_changed_at timestamptz;

-- The name WooCommerce receipts use. Private to the account; empty means the display name.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS billing_name text;
ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_billing_name_length;
ALTER TABLE accounts ADD CONSTRAINT accounts_billing_name_length CHECK (billing_name IS NULL OR char_length(billing_name) BETWEEN 2 AND 120);

-- A freed handle stays unavailable for 30 days. Only the account, or the person, that held it
-- may take it back in that time.
CREATE TABLE IF NOT EXISTS handle_holds (
  handle text PRIMARY KEY CHECK (handle ~ '^[a-z][a-z0-9_]{2,29}$'),
  account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  identity_id uuid REFERENCES identities(id) ON DELETE SET NULL,
  reason text NOT NULL CHECK (reason IN ('changed', 'deleted', 'cleared_by_staff')),
  released_at timestamptz NOT NULL DEFAULT now(),
  held_until timestamptz NOT NULL,
  CHECK (held_until > released_at)
);

-- Staff changes that wait for an admin: a real member's plan (approved by a second admin, or
-- confirmed twice when there is only one), and an account manager's curated account, curated
-- plan, rename or handle clear. account_id is empty only for a curated account not yet created.
CREATE TABLE IF NOT EXISTS staff_requests (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('member_plan', 'curated_create', 'curated_plan', 'rename', 'clear_handle')),
  account_id uuid REFERENCES accounts(id),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  requested_by uuid NOT NULL REFERENCES identities(id),
  requested_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by uuid REFERENCES identities(id),
  decided_at timestamptz,
  decision_note text CHECK (decision_note IS NULL OR char_length(decision_note) <= 500),
  CHECK ((status = 'pending') = (decided_at IS NULL)),
  CHECK (kind = 'curated_create' OR account_id IS NOT NULL)
);
-- One open request of each kind per account.
CREATE UNIQUE INDEX IF NOT EXISTS staff_requests_one_open ON staff_requests(account_id, kind) WHERE status = 'pending' AND account_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS staff_requests_pending ON staff_requests(requested_at) WHERE status = 'pending';
