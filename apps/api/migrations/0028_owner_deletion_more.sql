-- M-042: owners delete their own photos, videos and collections. A deleted collection
-- keeps its row (deleted posts still point at it) but frees its name for reuse.
ALTER TABLE collections ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
DROP INDEX IF EXISTS collections_owner_name;
CREATE UNIQUE INDEX IF NOT EXISTS collections_owner_name_live ON collections(account_id, lower(name)) WHERE deleted_at IS NULL;
