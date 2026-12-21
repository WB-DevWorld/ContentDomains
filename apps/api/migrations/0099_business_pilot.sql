-- Business pilot offer (M-135, 21 December 2026): one free month of Pro for the first
-- 100 businesses. Nothing is charged, so the prepaid rule holds. A claim starts an
-- ordinary monthly Pro term with one period already covered; after it the normal renewal
-- reminders, grace and move to Free apply. Settings: commercial_settings key 'pilot'.
-- One row per account, so an account can claim once; the cap is checked under a lock.
CREATE TABLE IF NOT EXISTS business_pilot_claims (
  account_id uuid PRIMARY KEY REFERENCES accounts(id),
  claimed_by uuid NOT NULL,
  plan text NOT NULL CHECK (plan IN ('Basic','Plus','Pro','Max','Ultra')),
  months integer NOT NULL CHECK (months BETWEEN 1 AND 12),
  granted_through timestamptz NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS business_pilot_claims_order ON business_pilot_claims(claimed_at);
