-- Per-account write limits (M-065, 13 December 2026). One account could flood comments,
-- reports, enquiries, follows, uploads, posts, offerings, likes and saves; only sign-in
-- had a budget. Each row counts one account's writes of one kind in one fixed window
-- (minute, hour or UTC day). The worker deletes rows once their window has passed.
-- The numbers live in commercial_settings under 'limits', editable at /admin/limits/.
-- 'ai_article' counts automatic AI articles per account and UTC day (the same table).
-- commercial_settings first appeared in 0034; created here too (IF NOT EXISTS), as 0035 does.
CREATE TABLE IF NOT EXISTS commercial_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS write_limit_counts (
  account_id uuid NOT NULL,
  action text NOT NULL CHECK (action ~ '^[a-z_]{2,40}$'),
  period text NOT NULL CHECK (period IN ('minute','hour','day')),
  window_start timestamptz NOT NULL,
  hits integer NOT NULL DEFAULT 0 CHECK (hits >= 0),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (account_id, action, period, window_start)
);
CREATE INDEX IF NOT EXISTS write_limit_counts_expires ON write_limit_counts(expires_at);

INSERT INTO commercial_settings(key,value) VALUES ('limits', '{
  "newAccountHours": 24,
  "aiArticlesPerDay": 5,
  "standard": {
    "post":     {"minute": null, "hour": null, "day": 20},
    "comment":  {"minute": 10,   "hour": null, "day": 200},
    "report":   {"minute": null, "hour": null, "day": 20},
    "enquiry":  {"minute": null, "hour": null, "day": 20},
    "reply":    {"minute": 10,   "hour": null, "day": 200},
    "follow":   {"minute": null, "hour": 60,   "day": 300},
    "upload":   {"minute": null, "hour": 60,   "day": 300},
    "offering": {"minute": null, "hour": null, "day": 20},
    "reaction": {"minute": 120,  "hour": null, "day": 2000}
  },
  "newAccount": {
    "post":     {"minute": null, "hour": null, "day": 5},
    "comment":  {"minute": 5,    "hour": null, "day": 50},
    "report":   {"minute": null, "hour": null, "day": 10},
    "enquiry":  {"minute": null, "hour": null, "day": 5},
    "reply":    {"minute": 5,    "hour": null, "day": 50},
    "follow":   {"minute": null, "hour": 30,   "day": 100},
    "upload":   {"minute": null, "hour": 30,   "day": 100},
    "offering": {"minute": null, "hour": null, "day": 3},
    "reaction": {"minute": 60,   "hour": null, "day": 500}
  }
}'::jsonb) ON CONFLICT (key) DO NOTHING;
