-- M-117 addendum (owner, 14 Dec 2026 20:51 and 21:00 UTC): every connected store pays Matlao a
-- monthly connection fee and a commission. A "sell here" store pays commission on each sale; a
-- "send out" store chooses pay per click, sales tracking, or both, each with its own rate (a
-- percentage in basis points, or a fixed amount in minor units). Everything is prepaid: charges
-- come out of the store owner's Matlao wallet; what the wallet cannot cover is owed and the store
-- stops being listed until it is settled.
-- Rollback: DROP TABLE shop_store_charges, shop_store_terms; restore wallet_entries_kind_check
-- without 'store_fee' and 'store_fee_refund' (only if no such entries exist).

CREATE TABLE IF NOT EXISTS shop_store_terms (
  store_key text PRIMARY KEY CHECK (store_key ~ '^[a-z0-9]{1,16}$'),
  owner_account_id uuid REFERENCES accounts(id),
  currency text NOT NULL DEFAULT 'GHS' CHECK (currency ~ '^[A-Z]{3}$'),
  monthly_fee_minor bigint NOT NULL DEFAULT 0 CHECK (monthly_fee_minor BETWEEN 0 AND 100000000),
  paid_until timestamptz,
  sale_rate_kind text NOT NULL DEFAULT 'percent' CHECK (sale_rate_kind IN ('percent','fixed')),
  sale_rate_value bigint NOT NULL DEFAULT 0 CHECK (sale_rate_value >= 0),
  out_model text NOT NULL DEFAULT 'none' CHECK (out_model IN ('none','click','tracked','both')),
  click_rate_kind text NOT NULL DEFAULT 'fixed' CHECK (click_rate_kind IN ('percent','fixed')),
  click_rate_value bigint NOT NULL DEFAULT 0 CHECK (click_rate_value >= 0),
  tracked_rate_kind text NOT NULL DEFAULT 'percent' CHECK (tracked_rate_kind IN ('percent','fixed')),
  tracked_rate_value bigint NOT NULL DEFAULT 0 CHECK (tracked_rate_value >= 0),
  tracking_token_hash text,
  renewal_notified_until timestamptz,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sale_rate_kind <> 'percent' OR sale_rate_value <= 10000),
  CHECK (click_rate_kind <> 'percent' OR click_rate_value <= 10000),
  CHECK (tracked_rate_kind <> 'percent' OR tracked_rate_value <= 10000)
);

CREATE TABLE IF NOT EXISTS shop_store_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_key text NOT NULL CHECK (store_key ~ '^[a-z0-9]{1,16}$'),
  kind text NOT NULL CHECK (kind IN ('monthly','click','tracked_sale','tracked_refund','sale_commission')),
  reference text NOT NULL CHECK (length(reference) BETWEEN 1 AND 160),
  base_minor bigint,
  amount_minor bigint NOT NULL,
  currency text NOT NULL,
  status text NOT NULL CHECK (status IN ('paid','owed','credited','waived')),
  account_id uuid REFERENCES accounts(id),
  simulated boolean NOT NULL DEFAULT false,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  UNIQUE (store_key, kind, reference)
);
CREATE INDEX IF NOT EXISTS shop_store_charges_store ON shop_store_charges(store_key, created_at DESC);
CREATE INDEX IF NOT EXISTS shop_store_charges_owed ON shop_store_charges(store_key) WHERE status = 'owed';

ALTER TABLE wallet_entries DROP CONSTRAINT IF EXISTS wallet_entries_kind_check;
ALTER TABLE wallet_entries ADD CONSTRAINT wallet_entries_kind_check
  CHECK (kind IN ('top_up','plan','promotion','campaign_credit','adjustment','forfeit','store_fee','store_fee_refund'));
