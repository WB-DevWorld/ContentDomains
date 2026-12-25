-- M-166, second part: a restored backup must not show again what was hidden after it was made.
-- removal_log (0125) now also notes who may see a post, collection or file, people taken off a
-- share list, deactivated and suspended accounts, profiles staff hid or cleared, and products staff
-- hid from the shop. Still ids, states and times: never a name, a text, a reason or a link.
--   post_privacy, collection_privacy, media_privacy   state: who may see it now; for a post, detail
--              says whether it follows its collection
--   post_share, collection_share, media_share         other_id: the person taken off the list
--   account_deactivated   state: who did it. account_suspended: AccessLobby's hold
--   profile, profile_text  the profile itself, and its photo and bio being cleared
--   shop_hide              subject_id is the hide; detail has the product or owner code it hides
-- Additive: the previous release copies these rows out without knowing them. Rollback: DROP FUNCTION
-- removal_log_add_hidden() CASCADE. Keep the rows and the wider CHECK lists.
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION removal_log_add_hidden() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  was text;
  is_now text;
BEGIN
  IF TG_TABLE_NAME = 'posts' THEN
    -- A deactivation hides posts and shows them again by itself. That is noted once, for the account:
    -- as a note on the post it would look like a choice the member made about it.
    IF NEW.status = 'deleted' OR (NEW.hidden_by_deactivation AND NOT OLD.hidden_by_deactivation)
      OR (OLD.hidden_by_deactivation AND NOT NEW.hidden_by_deactivation AND NEW.visibility = 'public') THEN RETURN NULL; END IF;
    -- Or the same setting with another link, taken out of the collection's setting (which may open
    -- later without it), with the collection's list of people in place of its own, or closed by the
    -- member during a deactivation, whose end must not open it.
    IF OLD.visibility <> NEW.visibility OR (NEW.visibility = 'link' AND NEW.link_token IS NOT NULL AND OLD.link_token IS DISTINCT FROM NEW.link_token)
      OR (NEW.visibility <> 'public' AND OLD.privacy_from = 'collection' AND NEW.privacy_from = 'own')
      OR (OLD.hidden_by_deactivation AND NOT NEW.hidden_by_deactivation)
      OR (NEW.visibility = 'person' AND OLD.privacy_from = 'own' AND NEW.privacy_from = 'collection') THEN
      INSERT INTO removal_log(kind, subject_id, state, detail) VALUES ('post_privacy', NEW.id, NEW.visibility, jsonb_build_object('from', NEW.privacy_from));
    END IF;
  ELSIF TG_TABLE_NAME = 'collections' THEN
    IF NEW.deleted_at IS NULL AND (OLD.visibility <> NEW.visibility OR NEW.link_token IS NOT NULL) THEN
      INSERT INTO removal_log(kind, subject_id, state) VALUES ('collection_privacy', NEW.id, NEW.visibility);
    END IF;
  ELSIF TG_TABLE_NAME = 'media_assets' THEN
    -- A file that follows its post has no setting of its own.
    was := CASE WHEN OLD.privacy_from = 'post' THEN 'public' ELSE OLD.visibility END;
    is_now := CASE WHEN NEW.privacy_from = 'post' THEN 'public' ELSE NEW.visibility END;
    IF NEW.status <> 'deleted' AND (was <> is_now OR (is_now = 'link' AND NEW.link_token IS NOT NULL AND OLD.link_token IS DISTINCT FROM NEW.link_token)) THEN
      INSERT INTO removal_log(kind, subject_id, state) VALUES ('media_privacy', NEW.id, is_now);
    END IF;
  -- Only while the item is still shared with chosen people. Otherwise its own setting says enough.
  -- A post that follows its collection is left to the collection's note: a list of 100 people on
  -- 1,000 posts would be 100,000 notes, and too slow for the member who shortens it.
  ELSIF TG_TABLE_NAME = 'post_shares' THEN
    INSERT INTO removal_log(kind, subject_id, other_id, state) SELECT 'post_share', p.id, OLD.account_id, 'removed' FROM posts p WHERE p.id = OLD.post_id AND p.visibility = 'person' AND p.privacy_from = 'own' AND p.status <> 'deleted';
  ELSIF TG_TABLE_NAME = 'collection_shares' THEN
    INSERT INTO removal_log(kind, subject_id, other_id, state) SELECT 'collection_share', c.id, OLD.account_id, 'removed' FROM collections c WHERE c.id = OLD.collection_id AND c.visibility = 'person' AND c.deleted_at IS NULL;
  ELSIF TG_TABLE_NAME = 'media_shares' THEN
    INSERT INTO removal_log(kind, subject_id, other_id, state) SELECT 'media_share', m.id, OLD.account_id, 'removed' FROM media_assets m WHERE m.id = OLD.asset_id AND m.visibility = 'person' AND m.status <> 'deleted';
  ELSIF TG_TABLE_NAME = 'accounts' THEN
    -- AccessLobby's hold is noted apart, because it can stand beside a deactivation.
    was := CASE WHEN OLD.deactivated_by IN ('owner', 'moderation') THEN OLD.deactivated_by ELSE 'back' END;
    is_now := CASE WHEN NEW.deactivated_by IN ('owner', 'moderation') THEN NEW.deactivated_by ELSE 'back' END;
    IF was <> is_now THEN INSERT INTO removal_log(kind, subject_id, state) VALUES ('account_deactivated', NEW.id, is_now); END IF;
    IF (OLD.accesslobby_suspended_at IS NULL) <> (NEW.accesslobby_suspended_at IS NULL) THEN
      INSERT INTO removal_log(kind, subject_id, state) VALUES ('account_suspended', NEW.id, CASE WHEN NEW.accesslobby_suspended_at IS NULL THEN 'back' ELSE 'suspended' END);
    END IF;
    -- The profile's own state, without what a deactivation does to it.
    was := coalesce(CASE WHEN OLD.deactivated_at IS NULL THEN OLD.profile_status ELSE OLD.deactivated_profile_status END, 'visible');
    is_now := coalesce(CASE WHEN NEW.deactivated_at IS NULL THEN NEW.profile_status ELSE NEW.deactivated_profile_status END, 'visible');
    IF was <> is_now THEN INSERT INTO removal_log(kind, subject_id, state) VALUES ('profile', NEW.id, CASE WHEN is_now = 'visible' THEN 'back' ELSE 'hidden' END); END IF;
    -- Never "back": a new bio says nothing about the cleared one, which an older backup still has.
    IF NEW.bio = '' AND NEW.portrait_asset_id IS NULL AND (OLD.bio <> '' OR OLD.portrait_asset_id IS NOT NULL) THEN
      INSERT INTO removal_log(kind, subject_id, state) VALUES ('profile_text', NEW.id, 'deleted');
    END IF;
  ELSIF TG_TABLE_NAME = 'shop_hides' THEN
    INSERT INTO removal_log(kind, subject_id, state, detail) VALUES ('shop_hide', NEW.id, CASE WHEN NEW.lifted_at IS NULL THEN 'hidden' ELSE 'back' END,
      jsonb_build_object('what', NEW.kind, 'store', NEW.store, 'target', NEW.target));
  END IF;
  RETURN NULL;
END;
$fn$;

DROP TRIGGER IF EXISTS removal_log_add_hidden ON posts;
CREATE TRIGGER removal_log_add_hidden AFTER UPDATE OF visibility, link_token, privacy_from ON posts
  FOR EACH ROW WHEN (OLD.hidden_by_deactivation <> NEW.hidden_by_deactivation OR OLD.visibility <> NEW.visibility OR OLD.link_token IS DISTINCT FROM NEW.link_token OR OLD.privacy_from <> NEW.privacy_from) EXECUTE FUNCTION removal_log_add_hidden();
DROP TRIGGER IF EXISTS removal_log_add_hidden ON collections;
CREATE TRIGGER removal_log_add_hidden AFTER UPDATE OF visibility, link_token ON collections
  FOR EACH ROW WHEN (OLD.visibility <> NEW.visibility OR OLD.link_token IS DISTINCT FROM NEW.link_token) EXECUTE FUNCTION removal_log_add_hidden();
DROP TRIGGER IF EXISTS removal_log_add_hidden ON media_assets;
CREATE TRIGGER removal_log_add_hidden AFTER UPDATE OF visibility, link_token, privacy_from ON media_assets
  FOR EACH ROW WHEN (OLD.visibility <> NEW.visibility OR OLD.link_token IS DISTINCT FROM NEW.link_token OR OLD.privacy_from <> NEW.privacy_from) EXECUTE FUNCTION removal_log_add_hidden();
DROP TRIGGER IF EXISTS removal_log_add_hidden ON post_shares;
CREATE TRIGGER removal_log_add_hidden AFTER DELETE ON post_shares FOR EACH ROW EXECUTE FUNCTION removal_log_add_hidden();
DROP TRIGGER IF EXISTS removal_log_add_hidden ON collection_shares;
CREATE TRIGGER removal_log_add_hidden AFTER DELETE ON collection_shares FOR EACH ROW EXECUTE FUNCTION removal_log_add_hidden();
DROP TRIGGER IF EXISTS removal_log_add_hidden ON media_shares;
CREATE TRIGGER removal_log_add_hidden AFTER DELETE ON media_shares FOR EACH ROW EXECUTE FUNCTION removal_log_add_hidden();
DROP TRIGGER IF EXISTS removal_log_add_hidden ON accounts;
CREATE TRIGGER removal_log_add_hidden AFTER UPDATE OF deactivated_at, deactivated_by, deactivated_profile_status, accesslobby_suspended_at, profile_status, bio, portrait_asset_id ON accounts
  FOR EACH ROW WHEN (OLD.deactivated_at IS DISTINCT FROM NEW.deactivated_at OR OLD.deactivated_by IS DISTINCT FROM NEW.deactivated_by
    OR OLD.deactivated_profile_status IS DISTINCT FROM NEW.deactivated_profile_status OR OLD.accesslobby_suspended_at IS DISTINCT FROM NEW.accesslobby_suspended_at
    OR OLD.profile_status IS DISTINCT FROM NEW.profile_status OR OLD.bio IS DISTINCT FROM NEW.bio OR OLD.portrait_asset_id IS DISTINCT FROM NEW.portrait_asset_id)
  EXECUTE FUNCTION removal_log_add_hidden();
DROP TRIGGER IF EXISTS removal_log_add_hidden ON shop_hides;
CREATE TRIGGER removal_log_add_hidden AFTER INSERT OR UPDATE OF lifted_at ON shop_hides FOR EACH ROW EXECUTE FUNCTION removal_log_add_hidden();

-- After the triggers: members change a post first and removal_log second, so this waits in the same order.
ALTER TABLE removal_log DROP CONSTRAINT IF EXISTS removal_log_kind_check, DROP CONSTRAINT IF EXISTS removal_log_state_check;
ALTER TABLE removal_log
  ADD CONSTRAINT removal_log_kind_check CHECK (kind IN ('post', 'offering', 'comment', 'review', 'product_review', 'message', 'collection', 'media', 'block', 'account_deletion',
    'post_privacy', 'collection_privacy', 'media_privacy', 'post_share', 'collection_share', 'media_share', 'account_deactivated', 'account_suspended', 'profile', 'profile_text', 'shop_hide')),
  ADD CONSTRAINT removal_log_state_check CHECK (state IN ('deleted', 'removed', 'hidden', 'returned', 'archived', 'blocked', 'requested', 'cancelled', 'completed', 'back',
    'public', 'private', 'person', 'link', 'owner', 'moderation', 'suspended'));

-- What is hidden now, for backups made before this migration, with the same old, fixed time as in
-- 0125. Skipped when run again. Cleared profiles are not in it: an empty bio does not say why.
INSERT INTO removal_log(kind, subject_id, state, detail, at)
SELECT hidden.*, '2026-12-24T00:00:00Z'::timestamptz FROM (
  SELECT 'post_privacy', id, visibility, jsonb_build_object('from', privacy_from) FROM posts WHERE visibility <> 'public' AND status <> 'deleted' AND NOT hidden_by_deactivation
  UNION ALL SELECT 'collection_privacy', id, visibility, '{}' FROM collections WHERE visibility <> 'public' AND deleted_at IS NULL
  UNION ALL SELECT 'media_privacy', id, visibility, '{}' FROM media_assets WHERE visibility <> 'public' AND privacy_from <> 'post' AND status <> 'deleted'
  UNION ALL SELECT 'account_deactivated', id, deactivated_by, '{}' FROM accounts WHERE deactivated_by IN ('owner', 'moderation')
  UNION ALL SELECT 'account_suspended', id, 'suspended', '{}' FROM accounts WHERE accesslobby_suspended_at IS NOT NULL
  UNION ALL SELECT 'profile', id, 'hidden', '{}' FROM accounts WHERE coalesce(CASE WHEN deactivated_at IS NULL THEN profile_status ELSE deactivated_profile_status END, 'visible') <> 'visible'
  UNION ALL SELECT 'shop_hide', id, 'hidden', jsonb_build_object('what', kind, 'store', store, 'target', target) FROM shop_hides WHERE lifted_at IS NULL
) AS hidden
WHERE NOT EXISTS (SELECT 1 FROM removal_log WHERE kind IN ('post_privacy', 'collection_privacy', 'media_privacy', 'account_deactivated', 'account_suspended', 'profile', 'shop_hide'));

-- Those notes are in the file of that first day, so a backup made between 0125 and this migration
-- must read from there once more.
UPDATE removal_log_state SET checked_at = LEAST(checked_at, '2026-12-24T00:00:00Z');
