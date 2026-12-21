-- Analytics events (M-125, 21 December 2026). Additive only.
-- Matlao's own record of what members and visitors do, so Matlao owns its data before any
-- outside tool (decision M-125: Umami for site visits, Grafana for health, Metabase later).
-- Money never comes from here: payments, spend and commissions stay in billing, shop and
-- Promote tables. Rows hold no names, emails, phone numbers or free text except search
-- words, which only reach staff when at least three different people searched them.
--   name             one of the event dictionary's names (docs/analytics/EVENTS.md)
--   account_id       the signed-in account that acted, or null for a guest
--   visitor_hash     a hash of address and browser with a daily salt held only in the
--                    API's memory (as commerce_events, M-074); null when signed in
--   subject_id       the post or account the event is about
--   owner_account_id whose content it is, for that member's own insights
--   props            a few typed values from the dictionary (search words, result count)
-- Raw rows are kept 5 years and 3 months (63 months, owner 21 December 2026, for
-- year-on-year comparison); the worker deletes older ones. Deleting an account deletes
-- the rows it made and the rows about its content.
CREATE TABLE IF NOT EXISTS analytics_events (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (name ~ '^[a-z]+(_[a-z]+){1,3}$'),
  source text NOT NULL CHECK (source IN ('browser','server')),
  account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  visitor_hash text CHECK (visitor_hash ~ '^[a-f0-9]{32}$'),
  surface text CHECK (surface ~ '^[a-z]{2,20}$'),
  subject_id uuid,
  owner_account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  props jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(props) = 'object' AND length(props::text) <= 600),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (account_id IS NOT NULL OR visitor_hash IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS analytics_events_name_time ON analytics_events(name, created_at);
CREATE INDEX IF NOT EXISTS analytics_events_owner ON analytics_events(owner_account_id, name, created_at) WHERE owner_account_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS analytics_events_subject ON analytics_events(subject_id, name, created_at) WHERE subject_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS analytics_events_account ON analytics_events(account_id, created_at) WHERE account_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS analytics_events_time ON analytics_events(created_at);
