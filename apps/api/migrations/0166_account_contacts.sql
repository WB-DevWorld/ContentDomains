-- M-216: the people a member invited on WhatsApp, kept in that member's own contacts. Additive: the
-- previous API release ignores this table. Re-running is harmless.
-- A contact may be somebody who is not on Matlao, so only the account that saved it reads it. It is
-- erased with the account, or when the member removes it.
-- Rollback: drop the table once nothing reads it.
CREATE TABLE IF NOT EXISTS account_contacts (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  whatsapp_number text NOT NULL CHECK (whatsapp_number ~ '^[1-9][0-9]{7,14}$'),
  -- The single-use invite this person was last sent, so that it is not offered to somebody else.
  invite_code text CHECK (invite_code ~ '^[A-Z2-9]{10}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_invited_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, whatsapp_number)
);
CREATE INDEX IF NOT EXISTS account_contacts_newest ON account_contacts(account_id, last_invited_at DESC, id DESC);
