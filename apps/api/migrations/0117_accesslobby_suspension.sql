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

-- A deactivated owner's photos are not public (PUBLIC_REF_SQL), so their public copies are checked
-- again when that changes, not only when the profile's own state does. Otherwise as in 0071.
DROP TRIGGER IF EXISTS media_placement_mark ON accounts;
CREATE TRIGGER media_placement_mark AFTER UPDATE OF portrait_asset_id, profile_status, plan, deactivated_at ON accounts
  FOR EACH ROW WHEN (OLD.portrait_asset_id IS DISTINCT FROM NEW.portrait_asset_id OR OLD.profile_status IS DISTINCT FROM NEW.profile_status
    OR OLD.plan IS DISTINCT FROM NEW.plan OR OLD.deactivated_at IS DISTINCT FROM NEW.deactivated_at)
  EXECUTE FUNCTION media_placement_mark();

-- Accounts deactivated before this release: check the copies they still have once.
INSERT INTO media_placement_checks(asset_id)
  SELECT DISTINCT p.asset_id FROM media_placements p JOIN accounts a ON a.id = p.account_id
  WHERE p.removed_at IS NULL AND a.deactivated_at IS NOT NULL
  ON CONFLICT (asset_id) DO UPDATE SET queued_at = now(), next_at = now(), attempts = 0;
