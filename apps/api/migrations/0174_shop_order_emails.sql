-- M-224: one email to the person who ordered, once the payment of a shop order is confirmed. Additive:
-- the previous API release ignores this table. Re-running is harmless.
-- The row is written with the order and names who placed it (an organisation's account has several
-- people). due_at stays empty until the payment is confirmed, in the same transaction that says so, so
-- an order has one email however often the payment is reported. No address or content is kept here.
-- It goes with the order, with the person, and when the account is deleted.
-- Rollback: drop the table once nothing reads it.
CREATE TABLE IF NOT EXISTS shop_order_emails (
  order_id uuid PRIMARY KEY REFERENCES shop_orders(id) ON DELETE CASCADE,
  identity_id uuid NOT NULL REFERENCES identities(id) ON DELETE CASCADE,
  due_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  sent_at timestamptz,
  error text CHECK (char_length(error) <= 200),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS shop_order_emails_due ON shop_order_emails(due_at) WHERE due_at IS NOT NULL AND sent_at IS NULL;
CREATE INDEX IF NOT EXISTS shop_order_emails_identity ON shop_order_emails(identity_id);
