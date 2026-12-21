-- Member country, currency and time zone (M-129, 21 December 2026). Additive only.
-- The owner asked for Matlao to be ready for global users and payments by February 2027.
-- Each account may now record where its member lives, the currency they see prices in and
-- their time zone. All three start empty for existing accounts:
--   country         ISO 3166-1 alpha-2, suggested at sign-up from the trusted network
--                   country (Cloudflare), then the member's own choice
--   country_source  how the country was set: network (suggested), member or staff
--   currency        ISO 4217, the member's own choice among Admin › Countries' currencies;
--                   empty means it follows the country's currency
--   time_zone       IANA name, for example Africa/Accra
-- The per-country sign-up rules and currencies live in commercial_settings key 'countries'.
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS country text CHECK (country ~ '^[A-Z]{2}$');
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS country_source text CHECK (country_source IN ('network','member','staff'));
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS currency text CHECK (currency ~ '^[A-Z]{3}$');
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS time_zone text CHECK (length(time_zone) BETWEEN 1 AND 64);
CREATE INDEX IF NOT EXISTS accounts_country ON accounts(country) WHERE country IS NOT NULL;
