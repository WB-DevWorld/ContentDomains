-- Issue 15 (M-225): two-step sign-in is set up at AccessLobby in the same tab, and Matlao remembers that it was done.
-- Additive: the previous API release ignores the column and never writes the new intent. Re-running is harmless.
-- The time is only for the suggestion on Matlao's own pages. It gives nobody any right.
-- An older release would treat a set-up still under way as an ordinary sign-in of that person, for 45 minutes at most.
-- When rolling back: DELETE FROM auth_oidc_states WHERE intent='two_step';
-- Rollback: drop the column once no release reads it. The wider intent rule can stay.
-- lock-ok: a new empty column needs no rewrite.
ALTER TABLE identities ADD COLUMN IF NOT EXISTS two_step_set_at timestamptz;
ALTER TABLE auth_oidc_states DROP CONSTRAINT IF EXISTS auth_oidc_states_intent_check;
-- lock-ok: holds only sign-ins under way, each for at most 45 minutes.
ALTER TABLE auth_oidc_states ADD CONSTRAINT auth_oidc_states_intent_check CHECK (intent IN ('login', 'signup', 'reauth', 'silent', 'deletion', 'two_step'));
