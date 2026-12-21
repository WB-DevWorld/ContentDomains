-- Contact Matlao (M-137, 21 December 2026). Additive only.
-- Messages people send from Help > Contact Matlao, and the Admin > Contact inbox staff answer
-- them from. Owner asked "must it be an email?"; the answer (thread "Make Matlao's quality
-- standard permanent") was an in-app form first, with support@ and privacy@ kept as the
-- addresses the law asks for. Every message gets a reference people can quote.
--   reference   MT- and 6 letters or digits with no look-alikes (no 0, O, 1, I, L)
--   topic       see CONTACT_TOPICS in apps/api/src/contact/contact.ts
--   account_id  the signed-in member who wrote; null for a signed-out visitor
--   email       a visitor's address to answer (required for visitors, never shown publicly)
--   link        an optional Matlao address the message is about (a post, profile or order)
--   reply       staff's answer; a member also gets it in Activity > Updates
--   status      open (waiting for staff), answered, closed (no answer needed)
-- Messages leave with the account (ON DELETE CASCADE) and are deleted 24 months after they
-- were last handled (worker sweep), as the privacy notice says.
CREATE TABLE IF NOT EXISTS contact_messages (
  id uuid PRIMARY KEY,
  reference text NOT NULL UNIQUE CHECK (reference ~ '^MT-[2-9A-HJKMNP-Z]{6}$'),
  topic text NOT NULL CHECK (topic ~ '^[a-z_]{2,20}$'),
  message text NOT NULL CHECK (length(message) BETWEEN 10 AND 4000),
  account_id uuid REFERENCES accounts(id) ON DELETE CASCADE,
  name text CHECK (name IS NULL OR length(name) BETWEEN 1 AND 80),
  email text CHECK (email IS NULL OR (length(email) <= 254 AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  link text CHECK (link IS NULL OR length(link) <= 300),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','answered','closed')),
  reply text CHECK (reply IS NULL OR length(reply) BETWEEN 1 AND 4000),
  handled_by uuid REFERENCES identities(id) ON DELETE SET NULL,
  handled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (account_id IS NOT NULL OR email IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS contact_messages_inbox ON contact_messages(status, created_at DESC);
CREATE INDEX IF NOT EXISTS contact_messages_account ON contact_messages(account_id, created_at DESC) WHERE account_id IS NOT NULL;
