-- A person suspended in AccessLobby (M-149): their public posts and profile are hidden here too,
-- as "account unavailable", until AccessLobby admits them again.
--
-- The time is AccessLobby's signal, kept apart from Matlao's own decisions: no staff page writes
-- it, and lifting it never undoes an owner's or moderation's deactivation. While it is the only
-- reason an account is hidden, deactivated_by says 'accesslobby', so every page that already
-- leaves deactivated accounts out leaves these out too.
--
-- Additive and safe to run again. The earlier release reads the new value as an owner's
-- deactivation, so the account stays hidden if the images are rolled back, until that release
-- lets the person, or staff, bring it back.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS accesslobby_suspended_at timestamptz;
ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_deactivated_by_check;
ALTER TABLE accounts ADD CONSTRAINT accounts_deactivated_by_check
  CHECK (deactivated_by IS NULL OR deactivated_by IN ('owner','moderation','accesslobby'));
