-- Reviews of shop products (M-146, 22 December 2026). Additive only.
-- Only someone who received the product from a Matlao shop order may review it. A review belongs to
-- the product, not to one of its options, and stays when the product is no longer sold.
-- Rollback: drop the table, then put the earlier target_kind list back (0020) once no
-- moderation_actions row has target_kind 'product_review'. Before going back to earlier code, remove
-- those rows: it does not know that kind.
CREATE TABLE IF NOT EXISTS shop_product_reviews (
  id uuid PRIMARY KEY,
  product_id text NOT NULL CHECK (length(product_id) BETWEEN 1 AND 120),
  product_title text NOT NULL,
  reviewer_account_id uuid NOT NULL REFERENCES accounts(id),
  order_id uuid NOT NULL REFERENCES shop_orders(id),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 3000),
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden', 'removed')),
  flagged_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  edited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, reviewer_account_id)
);
CREATE INDEX IF NOT EXISTS shop_product_reviews_product ON shop_product_reviews(product_id, created_at DESC) WHERE status = 'visible';
CREATE INDEX IF NOT EXISTS shop_product_reviews_reviewer ON shop_product_reviews(reviewer_account_id);
CREATE INDEX IF NOT EXISTS shop_product_reviews_staff ON shop_product_reviews(created_at) WHERE flagged_at IS NOT NULL OR status = 'hidden';

ALTER TABLE moderation_actions DROP CONSTRAINT IF EXISTS moderation_actions_target_kind_check;
ALTER TABLE moderation_actions ADD CONSTRAINT moderation_actions_target_kind_check CHECK (target_kind IN ('post', 'offering', 'comment', 'profile', 'message', 'review', 'product_review'));
