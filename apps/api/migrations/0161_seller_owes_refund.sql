-- M-211 addendum (owner, 28 December 2026): when a booking is refunded because the seller declined,
-- cancelled, did not answer or did not show, the seller's share of the booking fee is recorded as
-- owed to Matlao. The share went to the seller in the split; the whole fee goes back to the client.
-- refunded_share: that share, once per booking (booking_seller_ledger_booking_kind).
-- Additive: the previous API release adds up every entry and never writes this kind. Re-running is harmless.
-- Rollback: turn off "Sellers owe back their share" in Admin > Bookings. Keep the constraint while such entries exist.
ALTER TABLE booking_seller_ledger DROP CONSTRAINT IF EXISTS booking_seller_ledger_kind_check;
ALTER TABLE booking_seller_ledger ADD CONSTRAINT booking_seller_ledger_kind_check
  CHECK (kind IN ('shortfall','recovered','reversed_shortfall','reversed_recovered','refunded_share','paid','adjusted'));
