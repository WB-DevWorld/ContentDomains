-- M-150: plan payments through CETECH's Medusa, beside Paystack (0072) and WooCommerce (0035).
-- One Matlao invoice is one Medusa plan payment and one Medusa order. Matlao stays the only
-- subscription scheduler; the plan changes only after Matlao has read the payment back.
-- Safe to run again. Rollback: the columns can stay; restore the shorter provider check only
-- once no invoice has provider 'medusa'.
ALTER TABLE billing_invoices DROP CONSTRAINT IF EXISTS billing_invoices_provider_check;
ALTER TABLE billing_invoices ADD CONSTRAINT billing_invoices_provider_check
  CHECK (provider IN ('woocommerce','paystack','simulated','wallet','medusa'));

-- Paystack's reference as Medusa gave it: Paystack adds it to the member's return address.
ALTER TABLE billing_invoices ADD COLUMN IF NOT EXISTS payment_reference text;
-- The Medusa order, for staff to find it: its id, and the number Medusa Admin shows.
ALTER TABLE billing_invoices ADD COLUMN IF NOT EXISTS medusa_order_id text;
ALTER TABLE billing_invoices ADD COLUMN IF NOT EXISTS medusa_display_id bigint;
-- When Medusa was last asked about a closed or paid invoice (late payments and refunds).
ALTER TABLE billing_invoices ADD COLUMN IF NOT EXISTS provider_checked_at timestamptz;
-- Since when a waiting payment has had no final answer from Medusa; staff get it after a day.
ALTER TABLE billing_invoices ADD COLUMN IF NOT EXISTS provider_unsettled_since timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS billing_invoices_payment_reference ON billing_invoices(payment_reference) WHERE payment_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS billing_invoices_medusa_recheck ON billing_invoices(provider_checked_at) WHERE provider = 'medusa' AND status IN ('paid','void');
