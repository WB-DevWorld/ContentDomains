-- M-228 (owner, 31 December 2026): Matlao's new-client fee on the part of a service price above
-- GHS 1,000 is 7%, not 5%. The code's own number is 7% now; a server where staff have saved the
-- booking settings holds every number, so the old 5% saved there is changed too. Any other number
-- was chosen by staff and stays. Bookings already made keep the fee written on them.
-- Rollback: set "Matlao fee above that amount" back to 500 in Admin > Bookings.
UPDATE commercial_settings
SET value = jsonb_set(value, '{newClientUpperRateBps}', '700'::jsonb),
    updated_by = 'migration 0179 (owner-approved booking fee)', updated_at = now()
WHERE key = 'bookings' AND value->>'newClientUpperRateBps' = '500';
