-- Plans, prices and WooCommerce billing (M-052, 12 December 2026). Additive only.
-- commercial_settings is created here too, with the same shape as migration 0034
-- (featured members), so either migration can be applied first.
CREATE TABLE IF NOT EXISTS commercial_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The owner-approved 8 December proposals. Admins change them in Admin > Plans.
INSERT INTO commercial_settings(key,value,updated_by) VALUES
('plans', '{"currency":"GHS","termsVersion":1,"plans":{
 "Free":{"prices":{"monthly":0,"quarterly":0,"annual":0},"summary":"Build collections and attach your own product. Follow 20 eligible accounts to receive new followers.","allowances":{"storageGb":1,"articleGenerations":20,"narrationMinutes":40,"videoPublications":10,"activeProducts":20,"activeServices":0,"attachmentsOnOthers":0,"organizationSeats":1,"bioCharacters":0}},
 "Basic":{"prices":{"monthly":40,"quarterly":108,"annual":384},"summary":"Introduce services and attach one to your own post.","allowances":{"storageGb":3,"articleGenerations":40,"narrationMinutes":80,"videoPublications":10,"activeProducts":40,"activeServices":10,"attachmentsOnOthers":0,"organizationSeats":2,"bioCharacters":0}},
 "Plus":{"prices":{"monthly":80,"quarterly":216,"annual":768},"summary":"Attach your service to relevant work in a different locality.","allowances":{"storageGb":8,"articleGenerations":80,"narrationMinutes":160,"videoPublications":10,"activeProducts":80,"activeServices":25,"attachmentsOnOthers":30,"organizationSeats":3,"bioCharacters":3000}},
 "Pro":{"prices":{"monthly":150,"quarterly":405,"annual":1440},"summary":"Choose private narration, add listing video and control service attachments.","allowances":{"storageGb":20,"articleGenerations":160,"narrationMinutes":320,"videoPublications":30,"activeProducts":160,"activeServices":50,"attachmentsOnOthers":100,"organizationSeats":5,"bioCharacters":3000}},
 "Max":{"prices":{"monthly":300,"quarterly":810,"annual":2880},"summary":"Offer relevant services in the same locality and activate Featured members.","allowances":{"storageGb":50,"articleGenerations":320,"narrationMinutes":640,"videoPublications":80,"activeProducts":500,"activeServices":150,"attachmentsOnOthers":300,"organizationSeats":10,"bioCharacters":5000}},
 "Ultra":{"prices":{"monthly":600,"quarterly":1620,"annual":5760},"summary":"Publish with 30 seconds of narration and feature a pair of new posts.","allowances":{"storageGb":100,"articleGenerations":600,"narrationMinutes":1200,"videoPublications":160,"activeProducts":1000,"activeServices":300,"attachmentsOnOthers":1000,"organizationSeats":20,"bioCharacters":5000}}}}'::jsonb, 'migration 0035'),
('billing', '{"reminderDays":[-7,-3,-1,0,2,3,5,7],"graceDays":7,"cleanupDays":30,"intervals":{"monthly":true,"quarterly":true,"annual":true},"checkoutEnabled":false}'::jsonb, 'migration 0035')
ON CONFLICT (key) DO NOTHING;

-- One paid term per account. accounts.plan stays the field every check reads; billing
-- keeps it in step. anchor_at is the billing and monthly-usage anniversary.
CREATE TABLE IF NOT EXISTS account_subscriptions (
  account_id uuid PRIMARY KEY REFERENCES accounts(id),
  plan text NOT NULL CHECK (plan IN ('Basic','Plus','Pro','Max','Ultra')),
  billing_interval text NOT NULL CHECK (billing_interval IN ('monthly','quarterly','annual')),
  anchor_at timestamptz NOT NULL,
  anniversary_day smallint NOT NULL CHECK (anniversary_day BETWEEN 1 AND 31),
  paid_periods integer NOT NULL CHECK (paid_periods >= 0),
  paid_through timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','grace','lapsed','ended')),
  scheduled_plan text CHECK (scheduled_plan IN ('Free','Basic','Plus','Pro','Max','Ultra')),
  scheduled_interval text CHECK (scheduled_interval IN ('monthly','quarterly','annual')),
  lapsed_at timestamptz,
  cleanup_due_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS account_subscriptions_due ON account_subscriptions(paid_through) WHERE status IN ('active','grace');

-- One WooCommerce order per invoice. The quote is fixed when the invoice is made and
-- applies only if the term has not changed since (term_version).
CREATE TABLE IF NOT EXISTS billing_invoices (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  kind text NOT NULL CHECK (kind IN ('new','upgrade','renewal','reactivation')),
  plan text NOT NULL CHECK (plan IN ('Basic','Plus','Pro','Max','Ultra')),
  billing_interval text NOT NULL CHECK (billing_interval IN ('monthly','quarterly','annual')),
  amount numeric(12,2) NOT NULL CHECK (amount >= 0),
  currency char(3) NOT NULL,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  next_term jsonb NOT NULL,
  term_version integer,
  terms_version integer NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','awaiting_payment','paid','void','needs_review')),
  woo_order_id bigint UNIQUE,
  payment_url text,
  payment_method text,
  -- Staging only (MATLAO_BILLING_MODE=simulate): paid by the v10 simulated step, no money moved.
  simulated boolean NOT NULL DEFAULT false,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  note text
);
CREATE UNIQUE INDEX IF NOT EXISTS billing_invoices_one_open ON billing_invoices(account_id) WHERE status IN ('open','awaiting_payment');
CREATE INDEX IF NOT EXISTS billing_invoices_account ON billing_invoices(account_id, created_at DESC);

-- Every webhook delivery, kept for duplicate protection and reconciliation.
CREATE TABLE IF NOT EXISTS billing_events (
  id uuid PRIMARY KEY,
  source text NOT NULL,
  delivery_id text NOT NULL,
  topic text,
  woo_order_id bigint,
  invoice_id uuid,
  outcome text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, delivery_id)
);
