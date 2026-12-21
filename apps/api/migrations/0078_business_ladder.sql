-- M-131 · Business ladder (owner, 21 December 2026).
-- 1. Free members may list a few services (default 3), so every stylist can be found.
--    A Free account's services are shown only up to that number, oldest first, so a paid
--    member who drops to Free keeps their first services visible and the rest wait.
-- 2. Pro, Max and Ultra get a monthly Promote credit. It is not wallet money: it pays for
--    Promote only, is never cashed out, and lapses at the end of each calendar month.

CREATE OR REPLACE FUNCTION matlao_free_service_slots() RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT COALESCE((
    SELECT CASE WHEN jsonb_typeof(value->'plans'->'Free'->'allowances'->'activeServices') = 'number'
      THEN GREATEST((value->'plans'->'Free'->'allowances'->>'activeServices')::int, 0) END
    FROM commercial_settings WHERE key = 'plans'), 3)
$$;

-- True when a service of this owner may be shown to others. Paid plans show every active
-- service; Free shows its first matlao_free_service_slots() active services.
CREATE OR REPLACE FUNCTION matlao_service_shown(owner_plan text, offering uuid, owner uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT owner_plan <> 'Free' OR offering IN (
    SELECT f.id FROM content_offerings f
    WHERE f.account_id = owner AND f.kind = 'service' AND f.status = 'active'
    ORDER BY f.created_at, f.id
    LIMIT matlao_free_service_slots())
$$;

-- Stored plan settings keep the admin's numbers; only the old default of 0 services on Free
-- moves to the new default of 3 (the terms version moves with it).
UPDATE commercial_settings
SET value = jsonb_set(
      jsonb_set(value, '{plans,Free,allowances,activeServices}', '3'::jsonb),
      '{termsVersion}', to_jsonb(COALESCE((value->>'termsVersion')::int, 1) + 1)),
    updated_by = 'migration 0078', updated_at = now()
WHERE key = 'plans' AND value->'plans'->'Free'->'allowances'->>'activeServices' = '0';

CREATE TABLE IF NOT EXISTS promote_plan_credits (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  month date NOT NULL,
  plan text NOT NULL,
  granted_minor bigint NOT NULL CHECK (granted_minor >= 0),
  used_minor bigint NOT NULL DEFAULT 0 CHECK (used_minor >= 0),
  currency text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, month),
  CHECK (used_minor <= granted_minor)
);

-- The credit month a campaign was paid from; unspent budget goes back to that month's
-- credit, never to the wallet.
ALTER TABLE IF EXISTS promotion_campaigns ADD COLUMN IF NOT EXISTS paid_from_plan_credit date;

-- 3. Promote price approved by the owner on 21 December 2026: GHS 0.025 a view
--    (GHS 25 per 1,000). Sets the stored price and the approval; the click and enquiry
--    multiples and every other Promote setting stay as the admin left them.
UPDATE commercial_settings
SET value = jsonb_set(jsonb_set(value, '{baseImpressionMicros}', '25000'::jsonb), '{basePriceApproved}', 'true'::jsonb),
    updated_by = 'migration 0078 (owner-approved Promote price)', updated_at = now()
WHERE key = 'promotion';
