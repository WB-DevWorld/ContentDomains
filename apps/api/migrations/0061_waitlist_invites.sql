-- Waitlist invites sent by email at a random time after joining (M-104). The delay range and
-- the on/off switch live in commercial_settings key 'waitlist'; nothing here is sent until the
-- worker has mail settings (MATLAO_SMTP_URL, MATLAO_MAIL_FROM).
ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS invite_due_at timestamptz;
ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS invite_sent_at timestamptz;
ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS send_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE waitlist_entries ADD COLUMN IF NOT EXISTS last_error text CHECK (last_error IS NULL OR length(last_error) <= 200);
CREATE INDEX IF NOT EXISTS waitlist_entries_due ON waitlist_entries(invite_due_at) WHERE invite_sent_at IS NULL;
