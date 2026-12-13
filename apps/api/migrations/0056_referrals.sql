-- Invites made prominent, member referral links and sign-up sources (M-090).
-- A member's personal link key (?ref=) for shared posts, profiles and the open-sign-up invite link.
CREATE TABLE IF NOT EXISTS referral_keys (
  account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  key text NOT NULL UNIQUE CHECK (key ~ '^[A-HJ-NP-Z2-9]{8}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Where each new member came from, recorded once when the account is created. No rewards are
-- attached to it yet; reward rules wait for the owner.
CREATE TABLE IF NOT EXISTS signup_sources (
  id uuid PRIMARY KEY,
  account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  via text NOT NULL CHECK (via IN ('invite', 'member_link', 'campaign', 'direct')),
  invite_code_id uuid REFERENCES invite_codes(id) ON DELETE SET NULL,
  referrer_account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  utm_source text CHECK (length(utm_source) <= 64),
  utm_medium text CHECK (length(utm_medium) <= 64),
  utm_campaign text CHECK (length(utm_campaign) <= 64),
  landing_path text CHECK (length(landing_path) <= 200),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS signup_sources_account ON signup_sources(account_id) WHERE account_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS signup_sources_referrer ON signup_sources(referrer_account_id);
CREATE INDEX IF NOT EXISTS signup_sources_created ON signup_sources(created_at);
