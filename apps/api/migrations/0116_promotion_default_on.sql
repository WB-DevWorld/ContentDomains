-- "Let others promote my posts" is on by default (owner, 22 December 2026; supersedes M-091).
-- New accounts start on. Existing accounts turn on too, unless their last recorded choice was
-- off, or the account is deactivated, being deleted or deleted (those were switched off on purpose).
-- Safe to run again. Rollback: SET DEFAULT false; accounts whose latest 'promotion.permission'
-- audit event says true had chosen it themselves, all others can be set back to false.
-- The choices are read from the audit log once, so accounts are locked only for a moment.
ALTER TABLE accounts ALTER COLUMN allow_promotion SET DEFAULT true;
WITH last_choice AS (
  SELECT DISTINCT ON (account_id) account_id, metadata->>'allowOthers' AS allowed
  FROM audit_events WHERE action = 'promotion.permission' AND account_id IS NOT NULL
  ORDER BY account_id, created_at DESC
)
UPDATE accounts a SET allow_promotion = true
WHERE NOT a.allow_promotion
  AND a.deactivated_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM account_deletions d WHERE d.account_id = a.id AND d.cancelled_at IS NULL)
  AND NOT EXISTS (SELECT 1 FROM last_choice c WHERE c.account_id = a.id AND c.allowed = 'false');
