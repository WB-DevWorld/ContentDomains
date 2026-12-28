-- M-166: a restored backup must not bring back what was removed after the backup was made.
-- removal_log notes every removal, and every removal that was undone, as ids and a state: never
-- a name, a text or a reason. The worker copies new rows to the private file storage, outside
-- this database, and applies what a restored copy does not know (apps/api/src/removals.ts).
-- Its rows are never deleted: one that is missing here but in the files reads as a restored backup.
-- Triggers fill it, so every path that removes something is noted, now and later.
--   kind        what was removed; for a block, subject_id is who blocked and other_id who was
--               blocked; for account_deletion, subject_id is the account and other_id the request
--   state       the state it moved to. 'back' means the removal was undone
--   detail      the dates of an account deletion, nothing else
--   exported_at when the copy outside the database was written
-- Additive: the previous release does not know the tables. Rollback: DROP FUNCTION removal_log_add()
-- CASCADE (it takes the triggers with it), then DROP TABLE removal_log, removal_log_state.
-- Rather stop the release than make members wait behind these locks.
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS removal_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('post', 'offering', 'comment', 'review', 'product_review', 'message', 'collection', 'media', 'block', 'account_deletion')),
  subject_id uuid NOT NULL,
  other_id uuid,
  state text NOT NULL CHECK (state IN ('deleted', 'removed', 'hidden', 'returned', 'archived', 'blocked', 'requested', 'cancelled', 'completed', 'back')),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- The moment itself, not the start of the transaction, so two changes in one keep their order.
  at timestamptz NOT NULL DEFAULT clock_timestamp(),
  exported_at timestamptz
);
CREATE INDEX IF NOT EXISTS removal_log_waiting ON removal_log (at) WHERE exported_at IS NULL;
CREATE INDEX IF NOT EXISTS removal_log_subject ON removal_log (subject_id, at DESC);

-- One row: up to when this copy of the database is known to agree with the storage. It starts at
-- the first day the copy outside can exist, so a backup older than this migration is read from there.
CREATE TABLE IF NOT EXISTS removal_log_state (
  only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
  checked_at timestamptz NOT NULL
);
INSERT INTO removal_log_state(checked_at) VALUES ('2026-12-24T00:00:00Z') ON CONFLICT (only_row) DO NOTHING;

-- The triggers write as the app. ops/migrate-and-grant.mjs gives its rights only after the last
-- migration; without these, every removal would fail until then, or for good if a later step failed.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'matlao_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON removal_log, removal_log_state TO matlao_runtime;
  END IF;
END $$;

-- One function for every table. Like media_placement_mark (0071) it needs no EXECUTE grant: only
-- triggers call it. TG_ARGV[0] is the kind for the tables that keep their state in "status".
CREATE OR REPLACE FUNCTION removal_log_add() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF TG_TABLE_NAME = 'account_blocks' THEN
    IF TG_OP = 'DELETE' THEN
      INSERT INTO removal_log(kind, subject_id, other_id, state) VALUES ('block', OLD.blocker_account_id, OLD.blocked_account_id, 'back');
    ELSE
      INSERT INTO removal_log(kind, subject_id, other_id, state) VALUES ('block', NEW.blocker_account_id, NEW.blocked_account_id, 'blocked');
    END IF;
  ELSIF TG_TABLE_NAME = 'account_deletions' THEN
    INSERT INTO removal_log(kind, subject_id, other_id, state, detail) VALUES ('account_deletion', NEW.account_id, NEW.id,
      CASE WHEN NEW.completed_at IS NOT NULL THEN 'completed' WHEN NEW.cancelled_at IS NOT NULL THEN 'cancelled' ELSE 'requested' END,
      jsonb_build_object('requestedAt', NEW.requested_at, 'dueAt', NEW.due_at));
  ELSIF TG_TABLE_NAME = 'collections' THEN
    INSERT INTO removal_log(kind, subject_id, state) VALUES ('collection', NEW.id, CASE WHEN NEW.deleted_at IS NULL THEN 'back' ELSE 'deleted' END);
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO removal_log(kind, subject_id, state) VALUES (TG_ARGV[0], OLD.id, 'deleted');
  ELSIF NEW.status IN ('deleted', 'removed', 'hidden', 'returned', 'archived') THEN
    INSERT INTO removal_log(kind, subject_id, state) VALUES (TG_ARGV[0], NEW.id, NEW.status);
  ELSIF OLD.status IN ('deleted', 'removed', 'hidden', 'returned', 'archived') THEN
    INSERT INTO removal_log(kind, subject_id, state) VALUES (TG_ARGV[0], NEW.id, 'back');
  END IF;
  RETURN NULL;
END;
$fn$;

DROP TRIGGER IF EXISTS removal_log_add ON posts;
CREATE TRIGGER removal_log_add AFTER UPDATE OF status ON posts
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION removal_log_add('post');
DROP TRIGGER IF EXISTS removal_log_add ON content_offerings;
CREATE TRIGGER removal_log_add AFTER UPDATE OF status ON content_offerings
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION removal_log_add('offering');
DROP TRIGGER IF EXISTS removal_log_add ON post_comments;
CREATE TRIGGER removal_log_add AFTER UPDATE OF status ON post_comments
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION removal_log_add('comment');
DROP TRIGGER IF EXISTS removal_log_add ON enquiry_messages;
CREATE TRIGGER removal_log_add AFTER UPDATE OF status ON enquiry_messages
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION removal_log_add('message');
DROP TRIGGER IF EXISTS removal_log_add ON media_assets;
CREATE TRIGGER removal_log_add AFTER UPDATE OF status ON media_assets
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION removal_log_add('media');
-- A member's own review is deleted as a row, so these two also watch DELETE.
DROP TRIGGER IF EXISTS removal_log_add ON offering_reviews;
CREATE TRIGGER removal_log_add AFTER UPDATE OF status ON offering_reviews
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION removal_log_add('review');
DROP TRIGGER IF EXISTS removal_log_add_gone ON offering_reviews;
CREATE TRIGGER removal_log_add_gone AFTER DELETE ON offering_reviews
  FOR EACH ROW EXECUTE FUNCTION removal_log_add('review');
DROP TRIGGER IF EXISTS removal_log_add ON shop_product_reviews;
CREATE TRIGGER removal_log_add AFTER UPDATE OF status ON shop_product_reviews
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION removal_log_add('product_review');
DROP TRIGGER IF EXISTS removal_log_add_gone ON shop_product_reviews;
CREATE TRIGGER removal_log_add_gone AFTER DELETE ON shop_product_reviews
  FOR EACH ROW EXECUTE FUNCTION removal_log_add('product_review');
DROP TRIGGER IF EXISTS removal_log_add ON collections;
CREATE TRIGGER removal_log_add AFTER UPDATE OF deleted_at ON collections
  FOR EACH ROW WHEN ((OLD.deleted_at IS NULL) IS DISTINCT FROM (NEW.deleted_at IS NULL)) EXECUTE FUNCTION removal_log_add();
DROP TRIGGER IF EXISTS removal_log_add ON account_blocks;
CREATE TRIGGER removal_log_add AFTER INSERT OR DELETE ON account_blocks
  FOR EACH ROW EXECUTE FUNCTION removal_log_add();
DROP TRIGGER IF EXISTS removal_log_add ON account_deletions;
CREATE TRIGGER removal_log_add AFTER INSERT OR UPDATE OF cancelled_at, completed_at ON account_deletions
  FOR EACH ROW EXECUTE FUNCTION removal_log_add();

-- What is already gone, for the backups made before this migration. Skipped when run again. After
-- the triggers, so nothing removed meanwhile is missed. All of it gets one old, fixed time: an old
-- backup runs this too, and its older states must never look newer than what the files say.
INSERT INTO removal_log(kind, subject_id, other_id, state, detail, at)
SELECT gone.*, '2026-12-24T00:00:00Z'::timestamptz FROM (
  SELECT 'post', id, NULL::uuid, status, '{}'::jsonb FROM posts WHERE status IN ('deleted', 'removed', 'hidden', 'returned')
  UNION ALL SELECT 'offering', id, NULL, status, '{}' FROM content_offerings WHERE status IN ('archived', 'removed', 'hidden', 'returned')
  UNION ALL SELECT 'comment', id, NULL, status, '{}' FROM post_comments WHERE status IN ('deleted', 'removed', 'hidden')
  UNION ALL SELECT 'review', id, NULL, status, '{}' FROM offering_reviews WHERE status IN ('removed', 'hidden')
  UNION ALL SELECT 'product_review', id, NULL, status, '{}' FROM shop_product_reviews WHERE status IN ('removed', 'hidden')
  UNION ALL SELECT 'message', id, NULL, status, '{}' FROM enquiry_messages WHERE status IN ('removed', 'hidden')
  UNION ALL SELECT 'collection', id, NULL, 'deleted', '{}' FROM collections WHERE deleted_at IS NOT NULL
  UNION ALL SELECT 'media', id, NULL, 'deleted', '{}' FROM media_assets WHERE status = 'deleted'
  UNION ALL SELECT 'block', blocker_account_id, blocked_account_id, 'blocked', '{}' FROM account_blocks
  UNION ALL SELECT 'account_deletion', account_id, id,
    CASE WHEN completed_at IS NOT NULL THEN 'completed' WHEN cancelled_at IS NOT NULL THEN 'cancelled' ELSE 'requested' END,
    jsonb_build_object('requestedAt', requested_at, 'dueAt', due_at) FROM account_deletions
) AS gone
WHERE NOT EXISTS (SELECT 1 FROM removal_log);
