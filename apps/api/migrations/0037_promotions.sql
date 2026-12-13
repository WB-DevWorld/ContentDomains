-- Promote: paid post promotion as one campaign system (M-058, owner rules M-017 and M-050).
-- Additive only. Every table it references exists by migration 0036, so this file may be
-- applied after 0038–0046 on databases that already have them (migrate.ts applies
-- unapplied files in name order).
--
-- Money: budgets and refunds are integer minor units (pesewas for GHS). Ledger charges
-- are integer micro units (millionths of the currency's major unit, so GHS 0.015 is
-- 15000) because one impression costs a fraction of a pesewa. No floating point.

-- The admin-set price catalogue. The GHS base impression price is a placeholder the owner
-- must approve (basePriceApproved=false blocks real, non-simulated checkout).
INSERT INTO commercial_settings(key,value,updated_by) VALUES ('promotion', '{
 "enabled":true,
 "currency":"GHS",
 "baseImpressionMicros":15000,
 "basePriceApproved":false,
 "clickMultiplier":4,
 "enquiryMultiplier":6,
 "minimumBudgetMinor":1500,
 "maximumBudgetMinor":1000000,
 "deliveryDays":7,
 "attributionHours":24,
 "settleWithinHours":24,
 "viewabilityPercent":50,
 "viewabilityMs":1000,
 "extensionsAllowed":1,
 "maxSponsoredSlots":3,
 "requireMeasuredAudience":true,
 "minimumWeeklyViewers":20,
 "fallbackCountry":"GH",
 "countries":{"GH":"Ghana","NG":"Nigeria","US":"United States"}}'::jsonb, 'migration 0037')
ON CONFLICT (key) DO NOTHING;

-- "Let others promote my posts" (default on). The creator's own campaigns are unaffected.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS allow_promotion boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS promotion_campaigns (
  id uuid PRIMARY KEY,
  payer_account_id uuid NOT NULL REFERENCES accounts(id),
  payer_identity_id uuid NOT NULL REFERENCES identities(id),
  post_id uuid NOT NULL REFERENCES posts(id),
  creator_account_id uuid NOT NULL REFERENCES accounts(id),
  beneficiary_account_id uuid REFERENCES accounts(id),
  beneficiary_offering_id uuid REFERENCES content_offerings(id),
  country char(2) NOT NULL,
  place_id uuid REFERENCES places(id),
  currency char(3) NOT NULL,
  budget_minor bigint NOT NULL CHECK (budget_minor > 0),
  base_micros bigint NOT NULL CHECK (base_micros > 0),
  click_multiplier integer NOT NULL CHECK (click_multiplier >= 1),
  enquiry_multiplier integer NOT NULL CHECK (enquiry_multiplier >= click_multiplier),
  guaranteed_impressions integer NOT NULL CHECK (guaranteed_impressions >= 0),
  delivery_days integer NOT NULL CHECK (delivery_days BETWEEN 1 AND 60),
  attribution_hours integer NOT NULL CHECK (attribution_hours BETWEEN 1 AND 168),
  extensions_allowed integer NOT NULL DEFAULT 1 CHECK (extensions_allowed BETWEEN 0 AND 3),
  extensions_used integer NOT NULL DEFAULT 0 CHECK (extensions_used >= 0),
  audience_viewers integer,
  audience_measured boolean NOT NULL DEFAULT false,
  status text NOT NULL CHECK (status IN ('draft','awaiting_payment','in_review','active','ended','settled','declined','cancelled','suspended','needs_review')),
  simulated boolean NOT NULL DEFAULT false,
  woo_order_id bigint UNIQUE,
  payment_url text,
  paid_at timestamptz,
  reviewed_by uuid REFERENCES identities(id),
  reviewed_at timestamptz,
  decision_reason text,
  starts_at timestamptz,
  ends_at timestamptz,
  ended_at timestamptz,
  settled_at timestamptz,
  spent_micros bigint,
  delivered_impressions integer,
  refund_minor bigint CHECK (refund_minor IS NULL OR refund_minor >= 0),
  refund_reason text,
  refund_status text NOT NULL DEFAULT 'none' CHECK (refund_status IN ('none','due','refunded','simulated')),
  refunded_at timestamptz,
  note text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (beneficiary_offering_id IS NULL OR beneficiary_account_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS promotion_campaigns_payer ON promotion_campaigns(payer_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS promotion_campaigns_live ON promotion_campaigns(country, status, ends_at) WHERE status='active';
CREATE INDEX IF NOT EXISTS promotion_campaigns_stage ON promotion_campaigns(status, updated_at);

-- One row per qualifying impression (a viewability beacon carrying a valid served-slot
-- token). The serve id inside the token is the primary key, so a replay cannot count
-- twice; a viewer counts at most once per campaign per UTC day.
CREATE TABLE IF NOT EXISTS promotion_impressions (
  id uuid PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES promotion_campaigns(id),
  viewer_key text NOT NULL,
  viewer_account_id uuid REFERENCES accounts(id),
  day date NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  window_ends_at timestamptz NOT NULL,
  UNIQUE (campaign_id, viewer_key, day)
);
CREATE INDEX IF NOT EXISTS promotion_impressions_window ON promotion_impressions(campaign_id, window_ends_at);
CREATE INDEX IF NOT EXISTS promotion_impressions_viewer ON promotion_impressions(viewer_account_id, window_ends_at) WHERE viewer_account_id IS NOT NULL;

-- Append-only charges. Each impression has at most one charge of each kind, so its total
-- is b (impression), clickMultiplier*b (click) or enquiryMultiplier*b (enquiry), never more.
CREATE TABLE IF NOT EXISTS promotion_ledger (
  id uuid PRIMARY KEY,
  campaign_id uuid NOT NULL REFERENCES promotion_campaigns(id),
  impression_id uuid NOT NULL REFERENCES promotion_impressions(id),
  kind text NOT NULL CHECK (kind IN ('impression','click','enquiry')),
  amount_micros bigint NOT NULL CHECK (amount_micros >= 0),
  enquiry_id uuid REFERENCES enquiries(id),
  idempotency_key text NOT NULL UNIQUE,
  at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (impression_id, kind)
);
CREATE UNIQUE INDEX IF NOT EXISTS promotion_ledger_enquiry ON promotion_ledger(campaign_id, enquiry_id) WHERE enquiry_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS promotion_ledger_campaign ON promotion_ledger(campaign_id, at);

-- Rejected beacons by reason, per campaign and day, for staff review of invalid traffic.
CREATE TABLE IF NOT EXISTS promotion_invalid_traffic (
  campaign_id uuid NOT NULL REFERENCES promotion_campaigns(id),
  day date NOT NULL,
  reason text NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (campaign_id, day, reason)
);

-- Distinct searchers by day, country and searched place ('' for any place): the measured
-- audience used to refuse campaigns where too few people explore. Kept 14 days.
CREATE TABLE IF NOT EXISTS promotion_audience (
  day date NOT NULL,
  country char(2) NOT NULL,
  area text NOT NULL DEFAULT '',
  viewer_key text NOT NULL,
  PRIMARY KEY (day, country, area, viewer_key)
);
