-- M-133: bookings with a seller-set booking fee and Matlao's new-client fee.
-- Owner, 21 Dec 2026: any member who lists a service (creators included) can take bookings.
-- Each seller sets a non-refundable booking fee the client prepays through Paystack; a seller
-- offering both salon and home service must charge more for home service. The fee is refunded
-- only when the seller cancels or does not show. Matlao's new-client fee: each seller's first
-- 50 new-client bookings are free, then 5 more free each month, then 10% of the first booking
-- with a new client (minimum GHS 5, maximum GHS 30). Returning clients and clients who come
-- through the seller's own link are never charged. Every number is admin-set under
-- commercial_settings key 'bookings' (defaults live in booking-settings.ts).
-- Money goes straight to the seller's Paystack subaccount; Matlao's fee is the split's
-- transaction_charge, so Matlao never holds seller money (BoG notice, platform lessons).

-- Where a seller is paid: one Paystack subaccount per account (bank or Mobile Money).
CREATE TABLE IF NOT EXISTS booking_payouts (
  account_id uuid PRIMARY KEY REFERENCES accounts(id),
  business_name text NOT NULL CHECK (length(business_name) BETWEEN 2 AND 100),
  settlement_kind text NOT NULL CHECK (settlement_kind IN ('bank','mobile_money')),
  bank_code text NOT NULL CHECK (length(bank_code) BETWEEN 1 AND 20),
  bank_name text,
  -- Only the last four digits are kept; Paystack holds the full number.
  account_last4 text NOT NULL CHECK (account_last4 ~ '^[0-9]{2,4}$'),
  subaccount_code text NOT NULL CHECK (length(subaccount_code) BETWEEN 3 AND 60),
  mode text NOT NULL CHECK (mode IN ('test','live','simulate')),
  -- The secret in the seller's own booking link; clients who arrive through it are never charged.
  link_key text NOT NULL UNIQUE CHECK (link_key ~ '^[A-Za-z0-9_-]{16,64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- A service's booking fees. A set fee means that kind of visit is offered.
CREATE TABLE IF NOT EXISTS offering_booking_fees (
  offering_id uuid PRIMARY KEY REFERENCES content_offerings(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT true,
  salon_fee_minor bigint CHECK (salon_fee_minor IS NULL OR salon_fee_minor > 0),
  home_fee_minor bigint CHECK (home_fee_minor IS NULL OR home_fee_minor > 0),
  currency char(3) NOT NULL DEFAULT 'GHS',
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (salon_fee_minor IS NOT NULL OR home_fee_minor IS NOT NULL),
  -- Home service costs more than the salon visit whenever both are offered (owner rule).
  CHECK (salon_fee_minor IS NULL OR home_fee_minor IS NULL OR home_fee_minor > salon_fee_minor)
);

CREATE TABLE IF NOT EXISTS bookings (
  id uuid PRIMARY KEY,
  client_account_id uuid NOT NULL REFERENCES accounts(id),
  seller_account_id uuid NOT NULL REFERENCES accounts(id),
  offering_id uuid NOT NULL REFERENCES content_offerings(id),
  client_request_id text NOT NULL,
  offering_snapshot jsonb NOT NULL,
  mode text NOT NULL CHECK (mode IN ('salon','home')),
  starts_at timestamptz NOT NULL,
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
  -- awaiting_payment → requested (paid, seller to confirm) → confirmed → completed.
  -- expired: never paid. declined / cancelled_by_seller / seller_no_show: fee refunded.
  -- cancelled_by_client / client_no_show: fee kept (non-refundable). disputed: staff decide.
  status text NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN (
    'awaiting_payment','expired','requested','confirmed','completed','declined',
    'cancelled_by_seller','cancelled_by_client','seller_no_show','client_no_show','disputed','needs_review')),
  currency char(3) NOT NULL,
  fee_minor bigint NOT NULL CHECK (fee_minor > 0),
  -- What Matlao's new-client fee was worked out from (the service price, or the fee when no price is set).
  basis_minor bigint NOT NULL CHECK (basis_minor > 0),
  -- Matlao's share of the fee, taken by the Paystack split. 0 when free.
  matlao_fee_minor bigint NOT NULL DEFAULT 0 CHECK (matlao_fee_minor >= 0 AND matlao_fee_minor <= fee_minor),
  -- returning | seller_link | intro_free | monthly_free | charged
  fee_reason text NOT NULL CHECK (fee_reason IN ('returning','seller_link','intro_free','monthly_free','charged')),
  new_client boolean NOT NULL,
  via_seller_link boolean NOT NULL DEFAULT false,
  simulated boolean NOT NULL DEFAULT false,
  paystack_mode text CHECK (paystack_mode IN ('test','live')),
  paystack_reference text UNIQUE CHECK (paystack_reference IS NULL OR paystack_reference ~ '^[A-Za-z0-9.=-]{6,100}$'),
  subaccount_code text,
  payment_url text,
  payment_status text NOT NULL DEFAULT 'none',
  paystack_id bigint,
  paid_at timestamptz,
  payment_expires_at timestamptz NOT NULL,
  refund_status text NOT NULL DEFAULT 'none' CHECK (refund_status IN ('none','due','requested','refunded','failed','simulated')),
  refund_reference text,
  refund_note text,
  refunded_at timestamptz,
  cancel_reason text CHECK (cancel_reason IS NULL OR length(cancel_reason) <= 500),
  dispute_note text CHECK (dispute_note IS NULL OR length(dispute_note) <= 1000),
  staff_note text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_account_id, client_request_id),
  CHECK (client_account_id <> seller_account_id)
);
CREATE INDEX IF NOT EXISTS bookings_seller ON bookings(seller_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bookings_client ON bookings(client_account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS bookings_pair ON bookings(seller_account_id, client_account_id) WHERE paid_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS bookings_open_payment ON bookings(payment_expires_at) WHERE status = 'awaiting_payment';
CREATE INDEX IF NOT EXISTS bookings_staff ON bookings(updated_at DESC) WHERE status IN ('disputed','needs_review') OR refund_status IN ('due','failed','requested');
