-- Organisation accounts (owner decisions M-025 and M-027). An organisation comes from
-- AccessLobby, which stays the only identity authority; Matlao keeps a local account
-- linked by the AccessLobby organisation ID and rechecks the membership live. The
-- organisation's owner chooses its type in Matlao, and Matlao shows it as stated
-- (self-described) until AccessLobby can verify organisation types.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS accesslobby_organization_id uuid UNIQUE;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS organization_type text CHECK (organization_type IN (
  'business', 'supplier', 'farm', 'school', 'agency', 'manufacturer', 'retailer', 'logistics',
  'nonprofit', 'professional', 'other'));
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS organization_type_label text CHECK (organization_type_label IS NULL OR length(organization_type_label) BETWEEN 2 AND 40);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS organization_type_set_at timestamptz;
ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_organization_fields;
ALTER TABLE accounts ADD CONSTRAINT accounts_organization_fields CHECK (
  (kind = 'organization' OR (accesslobby_organization_id IS NULL AND organization_type IS NULL AND organization_type_label IS NULL))
  AND (organization_type = 'other' OR organization_type_label IS NULL));
