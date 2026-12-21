-- Prices shown in other currencies (M-129, 21 December 2026). Additive only.
-- Paystack Ghana charges only GHS, so invoices stay in GHS (amount, currency). A member who
-- sees prices in another currency (Admin › Countries rates, Admin › Plans prices in other
-- currencies) keeps a record of what they were shown and the rate used:
--   shown_currency  ISO 4217 code of the price the member saw, for example USD
--   shown_amount    that price
--   fx_rate         cedis for one unit of shown_currency at the time of the invoice
-- All three are empty for GHS invoices and for invoices from before this change; the API
-- writes them together.
ALTER TABLE billing_invoices ADD COLUMN IF NOT EXISTS shown_currency char(3) CHECK (shown_currency ~ '^[A-Z]{3}$');
ALTER TABLE billing_invoices ADD COLUMN IF NOT EXISTS shown_amount numeric(12,2) CHECK (shown_amount >= 0);
ALTER TABLE billing_invoices ADD COLUMN IF NOT EXISTS fx_rate numeric(18,6) CHECK (fx_rate > 0);
