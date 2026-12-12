-- Keyword research records and hairstyle rankings (M-022, M-034).
-- Every keyword keeps its source, geography, language and date. Metrics are stored
-- only as a source reported them and only where that source measures them; an
-- unknown metric stays NULL and is never filled in. Keywords from the AI writer stay
-- on posts.article_keywords and are read from there, without metrics.
CREATE TABLE IF NOT EXISTS keyword_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL CHECK (source IN ('search_trends', 'dataforseo')),
  source_detail text NOT NULL CHECK (length(source_detail) BETWEEN 3 AND 500),
  domain_id text NOT NULL DEFAULT 'hair',
  country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  locality text CHECK (locality IS NULL OR length(locality) BETWEEN 1 AND 160),
  language text NOT NULL CHECK (language ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  observed_on date NOT NULL,
  period_start date,
  period_end date,
  row_count integer NOT NULL DEFAULT 0 CHECK (row_count >= 0),
  recorded_by uuid NOT NULL REFERENCES identities(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (period_start IS NULL OR period_end IS NULL OR period_end >= period_start)
);
CREATE INDEX IF NOT EXISTS keyword_batches_created ON keyword_batches(created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS keyword_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES keyword_batches(id) ON DELETE CASCADE,
  keyword text NOT NULL CHECK (length(keyword) BETWEEN 1 AND 120),
  keyword_key text NOT NULL CHECK (length(keyword_key) BETWEEN 1 AND 120),
  -- Search trends report relative interest (0 to 100) only. DataForSEO reports
  -- volume, competition and cost per click, never a trends index.
  source text NOT NULL CHECK (source IN ('search_trends', 'dataforseo')),
  monthly_search_volume integer CHECK (monthly_search_volume IS NULL OR monthly_search_volume >= 0),
  trend_index smallint CHECK (trend_index IS NULL OR trend_index BETWEEN 0 AND 100),
  competition numeric(4,3) CHECK (competition IS NULL OR competition BETWEEN 0 AND 1),
  cpc_usd numeric(10,4) CHECK (cpc_usd IS NULL OR cpc_usd >= 0),
  CHECK (source <> 'search_trends' OR (monthly_search_volume IS NULL AND competition IS NULL AND cpc_usd IS NULL)),
  CHECK (source <> 'dataforseo' OR trend_index IS NULL),
  UNIQUE (batch_id, keyword_key)
);
CREATE INDEX IF NOT EXISTS keyword_records_key ON keyword_records(keyword_key);

CREATE TABLE IF NOT EXISTS ranking_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  domain_id text NOT NULL DEFAULT 'hair',
  topic text NOT NULL DEFAULT 'hairstyles' CHECK (topic IN ('hairstyles')),
  audience text NOT NULL CHECK (audience IN ('female', 'male')),
  country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
  year smallint NOT NULL CHECK (year BETWEEN 2020 AND 2100),
  -- 'external' lists come from search trends, surveys and similar sources. A list
  -- from Matlao's own activity (from 2027) will be computed, not typed in.
  method text NOT NULL DEFAULT 'external' CHECK (method IN ('external', 'matlao_activity')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'withdrawn')),
  sources jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(sources) = 'array'),
  methodology text NOT NULL DEFAULT '' CHECK (length(methodology) <= 2000),
  withdrawn_reason text CHECK (withdrawn_reason IS NULL OR length(withdrawn_reason) <= 500),
  version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES identities(id),
  updated_by uuid REFERENCES identities(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  UNIQUE (domain_id, topic, audience, country_code, year, method)
);
CREATE INDEX IF NOT EXISTS ranking_lists_published ON ranking_lists(country_code, year DESC) WHERE status = 'published';

CREATE TABLE IF NOT EXISTS ranking_entries (
  list_id uuid NOT NULL REFERENCES ranking_lists(id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 100),
  style_name text NOT NULL CHECK (length(style_name) BETWEEN 1 AND 120),
  evidence text NOT NULL CHECK (length(evidence) BETWEEN 3 AND 500),
  PRIMARY KEY (list_id, position)
);
