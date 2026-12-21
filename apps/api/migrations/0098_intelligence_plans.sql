-- Data & Intelligence plans (M-135, 21 December 2026). A separate, self-serve range for
-- marketers, researchers, sales teams, consultants and investors: Insight Reports, Insight
-- Pro and Insight Enterprise. It sits beside the member plan ladder (M-052) and never
-- changes accounts.plan, so an account can hold both. Prices are admin-editable test prices
-- (commercial_settings key 'intelligence'). Prepaid only: nothing renews by itself.
-- Paystack transactions for these plans are kept on the invoice itself (reference
-- mtl-intel-<invoice id>), so paystack_transactions and its purpose list stay untouched.

CREATE TABLE IF NOT EXISTS intel_subscriptions (
  account_id uuid PRIMARY KEY REFERENCES accounts(id),
  plan text NOT NULL CHECK (plan IN ('reports','pro','enterprise')),
  started_at timestamptz NOT NULL DEFAULT now(),
  paid_through timestamptz NOT NULL,
  -- active: paid through a future date; lapsed: the paid period ended without renewal.
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','lapsed')),
  version integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS intel_subscriptions_due ON intel_subscriptions(status, paid_through);

-- Invoice numbers run MDI-<year>-<000001>, one sequence for all years.
CREATE SEQUENCE IF NOT EXISTS intel_invoice_number_seq;

CREATE TABLE IF NOT EXISTS intel_invoices (
  id uuid PRIMARY KEY,
  number text NOT NULL UNIQUE,
  account_id uuid NOT NULL REFERENCES accounts(id),
  created_by uuid,
  plan text NOT NULL CHECK (plan IN ('reports','pro','enterprise')),
  months integer NOT NULL CHECK (months IN (1,3,12)),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL CHECK (period_end > period_start),
  -- The intel_subscriptions.version this invoice was priced against (null: no subscription yet).
  term_version integer,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','awaiting_payment','paid','void','needs_review')),
  provider text NOT NULL DEFAULT 'paystack' CHECK (provider IN ('paystack','simulated')),
  simulated boolean NOT NULL DEFAULT false,
  -- Who the invoice is made out to, as the buyer typed it at checkout.
  bill_to jsonb NOT NULL,
  -- The seller block and footer as they stood when the invoice was made.
  issuer jsonb NOT NULL,
  -- Paystack (M-119 rules): the plan changes only after Matlao verifies the transaction.
  reference text UNIQUE CHECK (reference ~ '^[A-Za-z0-9.=-]{6,100}$'),
  paystack_mode text CHECK (paystack_mode IN ('test','live')),
  paystack_status text,
  payment_url text,
  payment_method text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS intel_invoices_one_open ON intel_invoices(account_id) WHERE status IN ('open','awaiting_payment');
CREATE INDEX IF NOT EXISTS intel_invoices_account ON intel_invoices(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS intel_invoices_waiting ON intel_invoices(status, updated_at) WHERE status = 'awaiting_payment';
