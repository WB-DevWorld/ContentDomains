-- Shop hides (M-130, 21 December 2026). Staff can hide a product, or every product of one
-- owner in one connected store, from Matlao only. A hide never makes anything sellable: what
-- may be sold is decided upstream (PIM, Commerce Bridge, Medusa's Matlao channel). Each hide
-- keeps who set it, why and when, and who lifted it, so long-standing hides can be moved
-- upstream. Additive: the previous API release ignores this table. Re-running is harmless.
-- Rollback: drop the table once nothing reads it.
CREATE TABLE IF NOT EXISTS shop_hides (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('product','owner')),
  store text NOT NULL CHECK (store ~ '^[a-z0-9]{1,16}$'),
  target text NOT NULL CHECK (char_length(target) BETWEEN 1 AND 160),
  label text NOT NULL DEFAULT '' CHECK (char_length(label) <= 200),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 500),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  lifted_by uuid,
  lifted_at timestamptz,
  lift_reason text CHECK (lift_reason IS NULL OR char_length(lift_reason) <= 500)
);
CREATE UNIQUE INDEX IF NOT EXISTS shop_hides_active_once ON shop_hides(kind, store, target) WHERE lifted_at IS NULL;
CREATE INDEX IF NOT EXISTS shop_hides_created ON shop_hides(created_at DESC);
