-- M-178: a private WhatsApp number. It is never part of a post, a profile or any public answer.

-- A member's own number, used to fill in the shop checkout and, for sellers on the plans that have
-- it, given to a client who has paid a booking fee and chooses WhatsApp.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS whatsapp_number text;
ALTER TABLE accounts DROP CONSTRAINT IF EXISTS accounts_whatsapp_number_check;
ALTER TABLE accounts ADD CONSTRAINT accounts_whatsapp_number_check CHECK (whatsapp_number IS NULL OR whatsapp_number ~ '^[1-9][0-9]{7,14}$');

-- The number given for one shop order, kept with it like the courier's phone number and cleared with it.
ALTER TABLE IF EXISTS shop_orders ADD COLUMN IF NOT EXISTS contact_whatsapp text;
ALTER TABLE IF EXISTS shop_orders DROP CONSTRAINT IF EXISTS shop_orders_contact_whatsapp_check;
ALTER TABLE IF EXISTS shop_orders ADD CONSTRAINT shop_orders_contact_whatsapp_check CHECK (contact_whatsapp IS NULL OR contact_whatsapp ~ '^[1-9][0-9]{7,14}$');
