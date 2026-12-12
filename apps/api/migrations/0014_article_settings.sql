-- Admin-chosen article writer and its prices (M-019), and a ledger of what each
-- automatic article cost. API keys never live here: they stay in the worker's
-- environment, and the worker reports only which providers it can reach.
CREATE TABLE IF NOT EXISTS platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES identities(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS article_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES posts(id),
  outcome text NOT NULL CHECK (outcome IN ('published', 'review')),
  transcribe_provider text NOT NULL,
  transcribe_model text NOT NULL,
  writer_provider text NOT NULL,
  writer_model text NOT NULL,
  audio_seconds numeric(10,2) NOT NULL DEFAULT 0,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  estimated_cost_usd numeric(12,6) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS article_runs_created ON article_runs(created_at);
