-- M-211 addendum (owner, 28 December 2026): when a booking is refunded because the seller declined,
-- cancelled, did not answer or did not show, the seller's share of the booking fee is recorded as
-- owed to Matlao. The share went to the seller in the split; the whole fee goes back to the client.
-- refunded_share: that share, once per booking (booking_seller_ledger_booking_kind).
-- payment_recorded_at: when Matlao learned of the payment (paid_at is the provider's time). The seller's time
-- to answer counts from it, because an outage or a lost message can keep a booking from them for days.
-- refund_share_waived: paid or reported after the time to pay, with the visit closer than the seller's time to
-- answer. They owe no share for turning it down or missing it; confirming it clears the mark.
-- Additive: the previous API release adds up every entry, never writes this kind and ignores the columns
-- (empty means paid_at). Re-running is harmless.
-- Rollback: turn off "Sellers owe back their share" in Admin > Bookings. Keep the constraint while such entries exist.
ALTER TABLE booking_seller_ledger DROP CONSTRAINT IF EXISTS booking_seller_ledger_kind_check;
-- lock-ok: a few entries per paid booking, and bookings take no real money yet; every existing kind stays allowed.
ALTER TABLE booking_seller_ledger ADD CONSTRAINT booking_seller_ledger_kind_check
  CHECK (kind IN ('shortfall','recovered','reversed_shortfall','reversed_recovered','refunded_share','paid','adjusted'));
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS payment_recorded_at timestamptz;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS refund_share_waived boolean NOT NULL DEFAULT false;
