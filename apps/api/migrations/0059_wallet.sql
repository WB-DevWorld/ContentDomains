-- Matlao wallet (M-100, owner 13 December 2026: "build the wallet now and activate it fully").
-- A closed credit balance per account. It pays for Matlao plans and Promote campaigns only.
-- It cannot be withdrawn, sent to other members, or spent in the shop, and money in it is
-- not refunded. Money Matlao owes (a campaign staff decline, budget left when a promoted
-- post disappears) is credited here instead of refunded as cash.
--
-- Additive only. Amounts are integer minor units (pesewas for GHS). The balance is the sum
-- of the account's entries; it is never stored, so it cannot drift from the ledger.

INSERT INTO commercial_settings(key,value,updated_by) VALUES ('wallet', '{
 "enabled":true,
 "currency":"GHS",
 "minimumTopUpMinor":500,
 "maximumTopUpMinor":200000,
 "maximumBalanceMinor":500000,
 "presetsMinor":[2000,5000,10000,20000],
 "payPlans":true,
 "payPromotions":true
}'::jsonb, 'migration 0059') ON CONFLICT (key) DO NOTHING;

-- One top-up: a WooCommerce order (or a labelled simulated payment on staging, M-056)
-- that becomes a credit entry once Matlao has read the payment back.
CREATE TABLE IF NOT EXISTS wallet_topups (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  identity_id uuid,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL,
  status text NOT NULL CHECK (status IN ('open','awaiting_payment','paid','void','needs_review')),
  simulated boolean NOT NULL DEFAULT false,
  woo_order_id bigint UNIQUE,
  payment_url text,
  payment_method text,
  note text,
  terms_accepted_at timestamptz NOT NULL,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS wallet_topups_account ON wallet_topups(account_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS wallet_topups_one_open ON wallet_topups(account_id) WHERE status IN ('open','awaiting_payment');

-- The ledger. Append-only: credits are positive, spending is negative. Each source can
-- post one entry per kind (reference), so a retried webhook or a double tap cannot pay twice.
CREATE TABLE IF NOT EXISTS wallet_entries (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  kind text NOT NULL CHECK (kind IN ('top_up','plan','promotion','campaign_credit','adjustment','forfeit')),
  amount_minor bigint NOT NULL CHECK (amount_minor <> 0),
  currency text NOT NULL,
  reference_type text NOT NULL,
  reference_id text NOT NULL,
  simulated boolean NOT NULL DEFAULT false,
  note text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, reference_type, reference_id)
);
CREATE INDEX IF NOT EXISTS wallet_entries_account ON wallet_entries(account_id, created_at DESC);

-- A declined campaign is now credited to the payer's wallet rather than refunded (M-100).
ALTER TABLE promotion_campaigns DROP CONSTRAINT IF EXISTS promotion_campaigns_refund_status_check;
ALTER TABLE promotion_campaigns ADD CONSTRAINT promotion_campaigns_refund_status_check CHECK (refund_status IN ('none','due','refunded','simulated','credited'));
ALTER TABLE promotion_campaigns ADD COLUMN IF NOT EXISTS paid_from_wallet boolean NOT NULL DEFAULT false;

-- Owner, 13 December 2026: an account holding a wallet balance cannot be deleted. It can
-- be deactivated instead: hidden from the public (profile hidden, public posts made
-- private) while the member can still sign in, contact support and spend the balance on
-- promoting other members' posts. These columns let reactivation restore exactly what
-- deactivation changed, without undoing a moderation decision.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS deactivated_at timestamptz;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS deactivated_profile_status text;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS hidden_by_deactivation boolean NOT NULL DEFAULT false;
-- Who deactivated it: the owner, or Matlao moderation for breaking the community rules
-- (owner, 13 December 2026). Only staff undo a moderation deactivation, after review.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS deactivated_by text CHECK (deactivated_by IS NULL OR deactivated_by IN ('owner','moderation'));
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS deactivation_reason text;
