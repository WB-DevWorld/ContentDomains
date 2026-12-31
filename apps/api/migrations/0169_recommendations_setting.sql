-- M-220 (third part): "Let others recommend my services", on from the start for everybody (owner, 31 December 2026).
-- Off: nobody can put this account's services in a post of their own, and those already there are not shown.
-- Additive: the previous API release ignores the column. A constant default, so no row is rewritten.
-- Rollback: leave the column; without the new code every service can be recommended.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS recommendations_open boolean NOT NULL DEFAULT true;
