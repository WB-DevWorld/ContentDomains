-- Featured members (M-050, 12 December 2026). Max and Ultra members activate a feature
-- from a newly published post; staff can also feature members. The numbers and rules
-- live in commercial_settings so admins can change them without a release.
CREATE TABLE IF NOT EXISTS commercial_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Defaults from the 8 December commercial design, approved by the owner on 12 December.
INSERT INTO commercial_settings(key,value) VALUES ('featured', '{
  "monthly": {"Free":0,"Basic":0,"Plus":0,"Pro":0,"Max":20,"Ultra":60},
  "daily": {"Free":0,"Basic":0,"Plus":0,"Pro":0,"Max":1,"Ultra":2},
  "postsBehind": {"Free":1,"Basic":1,"Plus":1,"Pro":1,"Max":1,"Ultra":2},
  "windowHours": 24,
  "claimHours": 24,
  "railSize": 10,
  "appearancesPerViewerPerDay": 2
}'::jsonb) ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS featured_members (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  -- Ultra shows up to two qualifying posts behind one avatar; the second is optional.
  extra_post_id uuid REFERENCES posts(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'staff' CHECK (source IN ('staff','member')),
  country_code char(2),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz NOT NULL,
  ended_at timestamptz,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at AND ends_at <= starts_at + interval '30 days'),
  CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$')
);
-- One open feature per member at a time; ending or expiring frees the slot.
CREATE UNIQUE INDEX IF NOT EXISTS featured_members_open ON featured_members(account_id) WHERE ended_at IS NULL;
CREATE INDEX IF NOT EXISTS featured_members_window ON featured_members(ends_at) WHERE ended_at IS NULL;

-- Each member activation is counted here, so extending a window also uses one, and one
-- publication can fund at most one activation.
CREATE TABLE IF NOT EXISTS featured_activations (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE UNIQUE,
  feature_id uuid NOT NULL REFERENCES featured_members(id) ON DELETE CASCADE,
  plan text NOT NULL,
  activated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS featured_activations_account ON featured_activations(account_id, activated_at);

-- Visible appearances and opens, counted only for signed-in viewers other than the member.
CREATE TABLE IF NOT EXISTS featured_appearances (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  viewer_account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  feature_id uuid REFERENCES featured_members(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('seen','open')),
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS featured_appearances_account ON featured_appearances(account_id, at);
CREATE INDEX IF NOT EXISTS featured_appearances_viewer ON featured_appearances(viewer_account_id, account_id, at);
