-- M-119: Paystack hosted checkout for plan payments, beside WooCommerce (M-052).
-- Matlao stays the only subscription scheduler. One Paystack transaction per invoice;
-- the plan changes only after Matlao has verified the transaction with Paystack.

-- Which service collects an invoice. Existing invoices were all WooCommerce (or simulated).
ALTER TABLE billing_invoices ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'woocommerce'
  CHECK (provider IN ('woocommerce','paystack','simulated','wallet'));

-- Every Paystack transaction Matlao starts. purpose/target_id say what it pays for
-- ('plan' = billing_invoices.id); other purposes can follow without a new table.
CREATE TABLE IF NOT EXISTS paystack_transactions (
  reference text PRIMARY KEY CHECK (reference ~ '^[A-Za-z0-9.=-]{6,100}$'),
  purpose text NOT NULL CHECK (purpose IN ('plan','wallet_topup','promotion')),
  target_id uuid NOT NULL,
  account_id uuid NOT NULL REFERENCES accounts(id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL,
  mode text NOT NULL CHECK (mode IN ('test','live')),
  -- initialized → success | failed | abandoned | reversed | mismatch (as Paystack or Matlao's check reported it)
  status text NOT NULL DEFAULT 'initialized',
  authorization_url text,
  access_code text,
  paystack_id bigint,
  channel text,
  gateway_response text,
  paid_at timestamptz,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS paystack_transactions_target ON paystack_transactions(purpose, target_id, created_at DESC);

-- Provider events (WooCommerce and Paystack) share billing_events; Paystack ones carry the reference.
ALTER TABLE billing_events ADD COLUMN IF NOT EXISTS reference text;
CREATE INDEX IF NOT EXISTS billing_events_reference ON billing_events(reference) WHERE reference IS NOT NULL;
