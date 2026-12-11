-- Stage 4 seeding (M-020, M-022). Bulk imports of curated accounts carry an import
-- key so a retried batch never creates the same account twice.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS managed_import_key text;
CREATE UNIQUE INDEX IF NOT EXISTS accounts_managed_import_key ON accounts(managed_import_key) WHERE managed_import_key IS NOT NULL;
ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_import_key_managed;
ALTER TABLE accounts ADD CONSTRAINT accounts_import_key_managed CHECK (managed_import_key IS NULL OR (managed AND length(managed_import_key) BETWEEN 1 AND 128));
