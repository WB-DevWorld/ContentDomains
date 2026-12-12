-- Organisation accounts (owner decisions M-025 and M-027). An organisation comes from
-- AccessLobby, which stays the only identity authority; Matlao keeps a local account
-- linked by the AccessLobby organisation ID and rechecks the membership live.
-- The organisation's owner states its kind and business category in Matlao. The kinds
-- are AccessLobby's ten shared values (ADR 023, accepted by the owner on 11 December
-- 2026, Matlao option A), so a later move to AccessLobby is a copy, made only with the
-- owner's confirmation. Matlao shows them as self-described and grants nothing for them.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS accesslobby_organization_id uuid UNIQUE;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS organization_type text CHECK (organization_type IN (
  'business', 'sole_proprietor', 'nonprofit', 'educational_institution', 'association', 'cooperative',
  'community_organization', 'government_institution', 'project_organization', 'informal_group'));
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS organization_business_category text
  CHECK (organization_business_category IS NULL OR length(organization_business_category) BETWEEN 2 AND 80);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS organization_type_set_at timestamptz;
ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_organization_fields;
ALTER TABLE accounts ADD CONSTRAINT accounts_organization_fields CHECK (
  kind = 'organization' OR (accesslobby_organization_id IS NULL AND organization_type IS NULL AND organization_business_category IS NULL));
