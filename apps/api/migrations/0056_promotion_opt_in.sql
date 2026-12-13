-- M-090: "Let others promote my posts" is off by default (owner, 13 December 2026).
-- Creators opt in on the Promote page. Nobody had chosen before launch, so existing
-- accounts start off too; only staging data exists.
ALTER TABLE accounts ALTER COLUMN allow_promotion SET DEFAULT false;
UPDATE accounts SET allow_promotion = false;
