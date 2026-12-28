-- M-150 addendum (28 December 2026): wallet top-ups through CETECH's Medusa, like plan payments
-- (0118). One top-up is one Medusa payment and one Medusa order; the wallet is credited only after
-- Matlao has read the payment back. Additive. Safe to run again. Rollback: the columns can stay.
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS provider text;
ALTER TABLE wallet_topups DROP CONSTRAINT IF EXISTS wallet_topups_provider_check;
-- Null for top-ups through WooCommerce, Matlao's own Paystack key or a simulated payment.
ALTER TABLE wallet_topups ADD CONSTRAINT wallet_topups_provider_check CHECK (provider IN ('medusa'));
-- Paystack's reference as Medusa gave it: Paystack adds it to the member's return address.
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS payment_reference text;
-- The Medusa order, for staff to find it: its id, and the number Medusa Admin shows.
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS medusa_order_id text;
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS medusa_display_id bigint;
-- When Medusa was last asked about a closed or paid top-up (late payments and refunds).
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS provider_checked_at timestamptz;
-- Since when a waiting payment has had no final answer from Medusa; staff get it after a day.
ALTER TABLE wallet_topups ADD COLUMN IF NOT EXISTS provider_unsettled_since timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS wallet_topups_payment_reference ON wallet_topups(payment_reference) WHERE payment_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS wallet_topups_medusa_recheck ON wallet_topups(provider_checked_at) WHERE provider = 'medusa' AND status IN ('paid','void');
