-- Invite codes and a waitlist for an invite-only opening (M-066). Signing up needs a
-- code only when MATLAO_SIGNUP_MODE=invite; existing members are never affected.
ALTER TABLE auth_oidc_states ADD COLUMN IF NOT EXISTS invite_code text;
CREATE TABLE IF NOT EXISTS invite_codes (
  id uuid PRIMARY KEY,
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-HJ-NP-Z2-9]{10}$'),
  inviter_identity_id uuid REFERENCES identities(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  used_by uuid REFERENCES identities(id),
  used_at timestamptz,
  revoked_at timestamptz,
  CHECK ((used_by IS NULL) = (used_at IS NULL))
);
CREATE INDEX IF NOT EXISTS invite_codes_inviter ON invite_codes(inviter_identity_id);
CREATE TABLE IF NOT EXISTS waitlist_entries (
  id uuid PRIMARY KEY,
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
  created_at timestamptz NOT NULL DEFAULT now(),
  invite_code_id uuid REFERENCES invite_codes(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS waitlist_entries_email ON waitlist_entries(lower(email));
CREATE INDEX IF NOT EXISTS waitlist_entries_created ON waitlist_entries(created_at);
