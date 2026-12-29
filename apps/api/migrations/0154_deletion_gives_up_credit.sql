-- M-203: what a deleted member gave up survives a restored backup, and Basic says what it adds.
--
-- 1. removal_log (M-166) also notes that a member agreed to give up what was left in the wallet
--    (M-177). After an older backup is put back, the worker then books the same money out again
--    instead of leaving it on a deleted account, or stopping a deletion the member had agreed to.
--    Notes made before this have no such key, and mean what they meant: the switch was off.
-- 2. Basic was described with "introduce services", which Free does too. Only the words the first
--    release stored are replaced; words written by an admin stay. No price or allowance changes.
--
-- Additive and repeatable: the previous release ignores the new key. Rollback: run the function of
-- 0125 again. CREATE OR REPLACE keeps the triggers and the rights as they are.
SET LOCAL lock_timeout = '5s';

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
      jsonb_build_object('requestedAt', NEW.requested_at, 'dueAt', NEW.due_at)
        || CASE WHEN NEW.gives_up_credit THEN '{"givesUpCredit": true}'::jsonb ELSE '{}'::jsonb END);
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

UPDATE commercial_settings
SET value = jsonb_set(value, '{plans,Basic,summary}', '"List more services and products than on Free, and keep collections private."'::jsonb)
WHERE key = 'plans' AND value #>> '{plans,Basic,summary}' = 'Introduce services and attach one to your own post.';
