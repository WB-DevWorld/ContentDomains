-- M-108: several Promote campaigns bought in one payment (wallet, or one WooCommerce
-- checkout by card or mobile money). Everything is prepaid: campaigns in a checkout bundle
-- stay "awaiting payment" until the one order is read back as paid.
CREATE TABLE IF NOT EXISTS promotion_bundles (
  id uuid PRIMARY KEY,
  payer_account_id uuid NOT NULL REFERENCES accounts(id),
  currency text NOT NULL,
  total_minor bigint NOT NULL CHECK (total_minor > 0),
  campaigns integer NOT NULL CHECK (campaigns BETWEEN 1 AND 20),
  method text NOT NULL CHECK (method IN ('wallet','checkout')),
  status text NOT NULL CHECK (status IN ('awaiting_payment','paid','cancelled','needs_review')),
  simulated boolean NOT NULL DEFAULT false,
  woo_order_id bigint UNIQUE,
  payment_url text,
  note text,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS promotion_bundles_payer ON promotion_bundles(payer_account_id, created_at DESC);
ALTER TABLE promotion_campaigns ADD COLUMN IF NOT EXISTS bundle_id uuid REFERENCES promotion_bundles(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS promotion_campaigns_bundle ON promotion_campaigns(bundle_id) WHERE bundle_id IS NOT NULL;
