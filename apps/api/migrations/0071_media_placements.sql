-- M-118: public media served from Cloudflare R2 behind a fixed media hostname (owner, 18 Dec 2026).
-- media_placements records where each served copy of a public rendition lives. The worker writes
-- the copy and the row; the API embeds the fixed address only while the row is active and the asset
-- has no pending check. media_placement_checks is the worker's queue of assets whose public state may
-- have changed; triggers below fill it, so every path that makes media private (post privacy,
-- delete, moderation, account deletion, plan or profile changes) leads to removal of the copy.
-- The triggers only queue while the worker has the feature on, or for assets that still have copies.
-- Rollback: DROP the triggers and function, DROP TABLE media_placement_checks, media_placements;
-- ALTER TABLE storage_deletions DROP COLUMN provider, DROP COLUMN purge_url (after its r2 rows are done).

CREATE TABLE IF NOT EXISTS media_placements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- No foreign key: a placement outlives a hard-deleted asset row until its copy is removed.
  asset_id uuid NOT NULL,
  account_id uuid NOT NULL,
  rendition text NOT NULL CHECK (rendition IN ('full', 'small', 'poster', 'share')),
  provider text NOT NULL CHECK (provider IN ('r2')),
  object_key text NOT NULL CHECK (length(object_key) BETWEEN 1 AND 1024),
  public_url text NOT NULL CHECK (public_url ~ '^https://'),
  content_type text NOT NULL,
  byte_length bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS media_placements_active ON media_placements (asset_id, rendition) WHERE removed_at IS NULL;
CREATE INDEX IF NOT EXISTS media_placements_account ON media_placements (account_id) WHERE removed_at IS NULL;

CREATE TABLE IF NOT EXISTS media_placement_checks (
  asset_id uuid PRIMARY KEY,
  queued_at timestamptz NOT NULL DEFAULT now(),
  next_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS media_placement_checks_due ON media_placement_checks (next_at);

-- Failed R2 deletes join the existing retry queue (M-071). B2 rows keep provider 'b2'.
ALTER TABLE storage_deletions ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'b2';
ALTER TABLE storage_deletions DROP CONSTRAINT IF EXISTS storage_deletions_provider_check;
ALTER TABLE storage_deletions ADD CONSTRAINT storage_deletions_provider_check CHECK (provider IN ('b2', 'r2'));
ALTER TABLE storage_deletions ADD COLUMN IF NOT EXISTS purge_url text;
CREATE INDEX IF NOT EXISTS storage_deletions_provider_due ON storage_deletions (provider, next_at);

-- One trigger function for every table whose change can alter whether a file is public.
-- It is inlined (no helper function) because the runtime role has no EXECUTE on functions.
CREATE OR REPLACE FUNCTION media_placement_mark() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE
  ids uuid[];
BEGIN
  IF TG_TABLE_NAME = 'posts' THEN
    ids := ARRAY(SELECT pm.asset_id FROM post_media pm WHERE pm.post_id = NEW.id)
      || ARRAY[OLD.narration_asset_id, NEW.narration_asset_id];
  ELSIF TG_TABLE_NAME = 'post_media' OR TG_TABLE_NAME = 'offering_media' THEN
    IF TG_OP = 'DELETE' THEN ids := ARRAY[OLD.asset_id]; ELSE ids := ARRAY[NEW.asset_id]; END IF;
  ELSIF TG_TABLE_NAME = 'media_assets' THEN
    IF TG_OP = 'DELETE' THEN ids := ARRAY[OLD.id]; ELSE ids := ARRAY[NEW.id]; END IF;
  ELSIF TG_TABLE_NAME = 'content_offerings' THEN
    ids := ARRAY(SELECT om.asset_id FROM offering_media om WHERE om.offering_id = NEW.id);
  ELSIF TG_TABLE_NAME = 'accounts' THEN
    ids := ARRAY[OLD.portrait_asset_id, NEW.portrait_asset_id]
      || ARRAY(SELECT om.asset_id FROM offering_media om JOIN content_offerings o ON o.id = om.offering_id WHERE o.account_id = NEW.id)
      || ARRAY(SELECT p.asset_id FROM media_placements p WHERE p.account_id = NEW.id AND p.removed_at IS NULL);
  END IF;
  ids := ARRAY(SELECT DISTINCT x FROM unnest(ids) AS x WHERE x IS NOT NULL);
  IF cardinality(ids) = 0 THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM platform_settings s WHERE s.key = 'media_edge' AND s.value->>'enabled' = 'true')
     AND NOT EXISTS (SELECT 1 FROM media_placements p WHERE p.asset_id = ANY(ids) AND p.removed_at IS NULL) THEN
    RETURN NULL;
  END IF;
  INSERT INTO media_placement_checks(asset_id) SELECT unnest(ids)
    ON CONFLICT (asset_id) DO UPDATE SET queued_at = now(), next_at = now(), attempts = 0;
  RETURN NULL;
END;
$fn$;

DROP TRIGGER IF EXISTS media_placement_mark ON posts;
CREATE TRIGGER media_placement_mark AFTER UPDATE OF status, visibility, narration_visibility, narration_asset_id ON posts
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.visibility IS DISTINCT FROM NEW.visibility
    OR OLD.narration_visibility IS DISTINCT FROM NEW.narration_visibility OR OLD.narration_asset_id IS DISTINCT FROM NEW.narration_asset_id)
  EXECUTE FUNCTION media_placement_mark();
DROP TRIGGER IF EXISTS media_placement_mark ON post_media;
CREATE TRIGGER media_placement_mark AFTER INSERT OR DELETE ON post_media
  FOR EACH ROW EXECUTE FUNCTION media_placement_mark();
DROP TRIGGER IF EXISTS media_placement_mark ON offering_media;
CREATE TRIGGER media_placement_mark AFTER INSERT OR DELETE ON offering_media
  FOR EACH ROW EXECUTE FUNCTION media_placement_mark();
DROP TRIGGER IF EXISTS media_placement_mark ON media_assets;
CREATE TRIGGER media_placement_mark AFTER UPDATE OF status, visibility, privacy_from, derivative_key, small_key, share_key ON media_assets
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.visibility IS DISTINCT FROM NEW.visibility
    OR OLD.privacy_from IS DISTINCT FROM NEW.privacy_from OR OLD.derivative_key IS DISTINCT FROM NEW.derivative_key
    OR OLD.small_key IS DISTINCT FROM NEW.small_key OR OLD.share_key IS DISTINCT FROM NEW.share_key)
  EXECUTE FUNCTION media_placement_mark();
DROP TRIGGER IF EXISTS media_placement_mark_delete ON media_assets;
CREATE TRIGGER media_placement_mark_delete AFTER DELETE ON media_assets
  FOR EACH ROW EXECUTE FUNCTION media_placement_mark();
DROP TRIGGER IF EXISTS media_placement_mark ON content_offerings;
CREATE TRIGGER media_placement_mark AFTER UPDATE OF status ON content_offerings
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION media_placement_mark();
DROP TRIGGER IF EXISTS media_placement_mark ON accounts;
CREATE TRIGGER media_placement_mark AFTER UPDATE OF portrait_asset_id, profile_status, plan ON accounts
  FOR EACH ROW WHEN (OLD.portrait_asset_id IS DISTINCT FROM NEW.portrait_asset_id OR OLD.profile_status IS DISTINCT FROM NEW.profile_status
    OR OLD.plan IS DISTINCT FROM NEW.plan)
  EXECUTE FUNCTION media_placement_mark();
