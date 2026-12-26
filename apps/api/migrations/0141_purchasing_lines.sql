-- M-184: what members wait for, sent to purchasing (ERPNext) as added-up lines, and the last day to
-- collect a ready pickup order. Additive: the previous API release ignores both. Re-running is harmless.
-- topic_hash is a fingerprint of shop_requests.topic, so a line never keeps what a member wrote.
-- A line is deleted once it is finished; purchasing keeps the history.
-- Rollback: clear MATLAO_PURCHASING_URL, then drop both tables and the column once nothing reads them.
CREATE TABLE IF NOT EXISTS shop_purchasing_lines (
  ref text PRIMARY KEY CHECK (ref ~ '^m_[0-9a-f]{20}$'),
  topic_hash text NOT NULL CHECK (topic_hash ~ '^[0-9a-f]{64}$'),
  sku text CHECK (char_length(sku) BETWEEN 1 AND 140),
  -- What purchasing last accepted; 0 until it has answered once.
  quantity integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  customers integer NOT NULL DEFAULT 0 CHECK (customers >= 0),
  -- What was sent and not answered yet: repeated exactly before anything else is said about the line.
  pending_quantity integer CHECK (pending_quantity > 0),
  pending_customers integer CHECK (pending_customers > 0),
  needed_by date,
  buying text,
  -- Its numbers can no longer change there: people who join later get a line of their own.
  settled boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'new' CHECK (char_length(status) BETWEEN 1 AND 30),
  expected_by date,
  -- Purchasing refused it: tried again from this moment.
  retry_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- At most one line of a topic can still change, so two workers never ask for the same goods twice.
CREATE UNIQUE INDEX IF NOT EXISTS shop_purchasing_lines_open_once ON shop_purchasing_lines(topic_hash) WHERE NOT settled;
CREATE INDEX IF NOT EXISTS shop_purchasing_lines_topic ON shop_purchasing_lines(topic_hash);
-- Which request a line covers, and how much of it. Gone with the request.
CREATE TABLE IF NOT EXISTS shop_purchasing_shares (
  ref text NOT NULL REFERENCES shop_purchasing_lines(ref) ON DELETE CASCADE,
  request_id uuid NOT NULL REFERENCES shop_requests(id) ON DELETE CASCADE,
  quantity integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  pending integer CHECK (pending >= 0),
  PRIMARY KEY (ref, request_id)
);
CREATE INDEX IF NOT EXISTS shop_purchasing_shares_request ON shop_purchasing_shares(request_id);
ALTER TABLE shop_orders ADD COLUMN IF NOT EXISTS collect_by date;
