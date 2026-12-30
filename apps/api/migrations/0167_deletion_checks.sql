-- M-219: each person chooses how often Matlao asks them to confirm it is them before a deletion.
-- Additive: the previous API release ignores these columns. Re-running is harmless.
-- The choice and the time of the last check belong to the person, so they count on every device. The one-time
-- check belongs to the sign-in that made it, so another device cannot use it up.
-- Rollback: drop the three columns once no release reads them. The wider intent rule can stay.
-- lock-ok: one row a person, read in milliseconds even at 100,000 people.
ALTER TABLE identities ADD COLUMN IF NOT EXISTS deletion_check text NOT NULL DEFAULT 'every_time'
  CHECK (deletion_check IN ('every_time', 'day', 'week', 'month', 'never'));
ALTER TABLE identities ADD COLUMN IF NOT EXISTS deletion_checked_at timestamptz;
ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS deletion_check_at timestamptz;
ALTER TABLE auth_oidc_states DROP CONSTRAINT IF EXISTS auth_oidc_states_intent_check;
-- lock-ok: holds only sign-ins under way, each for at most 45 minutes.
ALTER TABLE auth_oidc_states ADD CONSTRAINT auth_oidc_states_intent_check CHECK (intent IN ('login', 'signup', 'reauth', 'silent', 'deletion'));
