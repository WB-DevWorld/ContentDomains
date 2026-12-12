-- Staff-managed accounts (M-020 stage 3, M-022). Staff holding the account_manager
-- role create these accounts and switch into them from the portal; every request
-- made while switched in is logged. They are always labelled "Curated by Matlao",
-- may post without narration and may carry an original publication date.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS managed boolean NOT NULL DEFAULT false;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS managed_by uuid REFERENCES identities(id);

ALTER TABLE staff_roles DROP CONSTRAINT IF EXISTS staff_roles_role_check;
ALTER TABLE staff_roles ADD CONSTRAINT staff_roles_role_check CHECK (role IN ('admin', 'moderator', 'account_manager'));

ALTER TABLE posts ALTER COLUMN narration_asset_id DROP NOT NULL;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS hashtags text[] NOT NULL DEFAULT '{}';
ALTER TABLE posts ADD COLUMN IF NOT EXISTS requested_published_at timestamptz;
ALTER TABLE post_media ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS accounts_managed ON accounts(managed) WHERE managed;
