-- Commerce events (M-074, 13 December 2026). Additive only.
-- An append-only record of commercial steps: FLAIROC outbound clicks, official product
-- impressions and views, bag additions and checkout starts. Money is never read from
-- here; the revenue report reads paid billing invoices and shop orders instead.
-- visitor_hash is a hash of the address and browser with a daily salt held only in the
-- API's memory, so it cannot be linked across days or back to an address.
CREATE TABLE IF NOT EXISTS commerce_events (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('flairoc_outbound','product_view','product_impression','bag_add','checkout_start')),
  surface text NOT NULL CHECK (surface IN ('shop','feed','explore','post')),
  product_ref text CHECK (product_ref ~ '^(woo-[0-9]{1,18}|sample-[a-z0-9-]{1,40}|flairoc:[a-z0-9-]{1,60})$'),
  account_id uuid REFERENCES accounts(id),
  visitor_hash text CHECK (visitor_hash ~ '^[a-f0-9]{32}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS commerce_events_kind_time ON commerce_events(kind, created_at);
CREATE INDEX IF NOT EXISTS commerce_events_dedup ON commerce_events(kind, product_ref, created_at);
CREATE INDEX IF NOT EXISTS commerce_events_account ON commerce_events(account_id, created_at) WHERE account_id IS NOT NULL;

-- Append-only: rows are never changed or removed by the application. The one exception is
-- account deletion (M-063), which may clear account_id and nothing else.
CREATE OR REPLACE FUNCTION commerce_events_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.account_id IS NULL AND OLD.account_id IS NOT NULL
     AND NEW.id = OLD.id AND NEW.kind = OLD.kind AND NEW.surface = OLD.surface
     AND NEW.product_ref IS NOT DISTINCT FROM OLD.product_ref
     AND NEW.visitor_hash IS NOT DISTINCT FROM OLD.visitor_hash AND NEW.created_at = OLD.created_at THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'commerce_events is append-only';
END;
$$;
DROP TRIGGER IF EXISTS commerce_events_append_only ON commerce_events;
CREATE TRIGGER commerce_events_append_only BEFORE UPDATE OR DELETE ON commerce_events
  FOR EACH ROW EXECUTE FUNCTION commerce_events_append_only();
