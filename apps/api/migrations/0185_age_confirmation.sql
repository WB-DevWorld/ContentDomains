-- M-238: a new member says that they are 18 or older before their profile is made, and Matlao keeps when.
-- Empty for everybody who joined before this; nobody's access depends on it.
-- Additive: the previous API release ignores both columns. Re-running is harmless.
-- A sign-up under way during the release has no answer yet, so that person is asked once and continues.
-- Rollback: drop both columns once no release reads them.
-- lock-ok: a new empty column needs no rewrite.
ALTER TABLE identities ADD COLUMN IF NOT EXISTS age_confirmed_at timestamptz;
-- lock-ok: holds only sign-ins under way, each for at most 45 minutes.
ALTER TABLE auth_oidc_states ADD COLUMN IF NOT EXISTS age_confirmed_at timestamptz;
