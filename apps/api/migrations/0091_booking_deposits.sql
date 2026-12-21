-- M-133 addendum (owner, 21 Dec 2026): the booking fee is a percentage of the service price,
-- set with the service and shown to the client as percentage and amount before booking.
-- Matlao's new-client fee is worked out from the service price and recorded as owed by the
-- seller when a booking is paid; the Paystack split takes it from the booking fee as far as
-- the fee covers it, and any shortfall stays on the seller's record as owed to Matlao. Owed
-- amounts are recovered from the seller's next bookings or paid off by the seller.

-- Booking fee per service as a percentage of the price, in basis points (1000 = 10%).
ALTER TABLE offering_booking_fees ADD COLUMN IF NOT EXISTS salon_fee_bps integer CHECK (salon_fee_bps IS NULL OR salon_fee_bps BETWEEN 1 AND 10000);
ALTER TABLE offering_booking_fees ADD COLUMN IF NOT EXISTS home_fee_bps integer CHECK (home_fee_bps IS NULL OR home_fee_bps BETWEEN 1 AND 10000);

-- Fees set as amounts before this change become percentages of the current price.
UPDATE offering_booking_fees f SET
  salon_fee_bps = CASE WHEN f.salon_fee_minor IS NULL THEN NULL ELSE LEAST(10000, GREATEST(1, round(f.salon_fee_minor * 10000.0 / o.price_minor)))::integer END,
  home_fee_bps = CASE WHEN f.home_fee_minor IS NULL THEN NULL ELSE LEAST(10000, GREATEST(1, round(f.home_fee_minor * 10000.0 / o.price_minor)))::integer END
FROM content_offerings o
WHERE o.id = f.offering_id AND o.price_minor > 0 AND f.salon_fee_bps IS NULL AND f.home_fee_bps IS NULL;
-- A service without a price cannot be booked.
UPDATE offering_booking_fees SET enabled = false WHERE salon_fee_bps IS NULL AND home_fee_bps IS NULL;

-- The amount columns are no longer written; the percentages decide.
ALTER TABLE offering_booking_fees DROP CONSTRAINT IF EXISTS offering_booking_fees_check;
ALTER TABLE offering_booking_fees DROP CONSTRAINT IF EXISTS offering_booking_fees_check1;

-- Per booking: the seller's percentage, Matlao's whole new-client fee, and the part of the
-- split that paid off earlier debt. matlao_fee_minor stays the whole Paystack charge:
-- min(matlao_due_minor, fee_minor) + debt_recovered_minor.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS fee_bps integer;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS matlao_due_minor bigint NOT NULL DEFAULT 0 CHECK (matlao_due_minor >= 0);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS debt_recovered_minor bigint NOT NULL DEFAULT 0 CHECK (debt_recovered_minor >= 0);
UPDATE bookings SET matlao_due_minor = matlao_fee_minor WHERE matlao_due_minor = 0 AND matlao_fee_minor > 0;

-- What each seller owes Matlao. Positive amounts add to the debt, negative amounts reduce it.
-- shortfall: Matlao's fee the booking fee did not cover. recovered: taken from a later booking.
-- reversed: a refunded booking undoes its shortfall or gives back what it recovered.
-- paid: the seller paid off debt. adjusted: staff change, with a reason.
CREATE TABLE IF NOT EXISTS booking_seller_ledger (
  id uuid PRIMARY KEY,
  seller_account_id uuid NOT NULL REFERENCES accounts(id),
  booking_id uuid REFERENCES bookings(id),
  payment_id uuid,
  kind text NOT NULL CHECK (kind IN ('shortfall','recovered','reversed_shortfall','reversed_recovered','paid','adjusted')),
  amount_minor bigint NOT NULL CHECK (amount_minor <> 0),
  currency char(3) NOT NULL DEFAULT 'GHS',
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  actor_identity_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS booking_seller_ledger_seller ON booking_seller_ledger(seller_account_id, created_at);
-- One entry of each kind per booking or payment, so retries never count twice.
CREATE UNIQUE INDEX IF NOT EXISTS booking_seller_ledger_booking_kind ON booking_seller_ledger(booking_id, kind) WHERE booking_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS booking_seller_ledger_payment ON booking_seller_ledger(payment_id) WHERE payment_id IS NOT NULL;

-- A seller paying off what they owe, through Paystack (to Matlao, no split).
CREATE TABLE IF NOT EXISTS booking_debt_payments (
  id uuid PRIMARY KEY,
  seller_account_id uuid NOT NULL REFERENCES accounts(id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL DEFAULT 'GHS',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','expired','needs_review')),
  simulated boolean NOT NULL DEFAULT false,
  paystack_mode text CHECK (paystack_mode IN ('test','live')),
  paystack_reference text NOT NULL UNIQUE CHECK (paystack_reference ~ '^[A-Za-z0-9.=-]{6,100}$'),
  payment_url text,
  paystack_id bigint,
  created_by_identity_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS booking_debt_payments_seller ON booking_debt_payments(seller_account_id, created_at DESC);
