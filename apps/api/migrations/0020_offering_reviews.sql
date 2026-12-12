-- Reviews of products and services (owner decision M-025). Only someone who dealt
-- with the seller may review: today that means an enquiry; a shop purchase is
-- reserved for when checkout exists. Reviews belong to the seller as well as the
-- offering, so archiving an offering never erases them, and offerings are archived,
-- never deleted, by their owners.
CREATE TABLE IF NOT EXISTS offering_reviews (
  id uuid PRIMARY KEY,
  offering_id uuid NOT NULL REFERENCES content_offerings(id),
  seller_account_id uuid NOT NULL REFERENCES accounts(id),
  reviewer_account_id uuid NOT NULL REFERENCES accounts(id),
  basis text NOT NULL CHECK (basis IN ('enquiry', 'purchase')),
  enquiry_id uuid REFERENCES enquiries(id),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 3000),
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'hidden', 'removed')),
  flagged_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  edited_at timestamptz,
  seller_reply text CHECK (seller_reply IS NULL OR length(seller_reply) BETWEEN 1 AND 2000),
  seller_replied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (offering_id, reviewer_account_id),
  CHECK (seller_account_id <> reviewer_account_id),
  CHECK (basis <> 'enquiry' OR enquiry_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS offering_reviews_offering ON offering_reviews(offering_id, created_at) WHERE status = 'visible';
CREATE INDEX IF NOT EXISTS offering_reviews_seller ON offering_reviews(seller_account_id, created_at) WHERE status = 'visible';

ALTER TABLE content_offerings ADD COLUMN IF NOT EXISTS archived_at timestamptz;

ALTER TABLE moderation_actions DROP CONSTRAINT IF EXISTS moderation_actions_target_kind_check;
ALTER TABLE moderation_actions ADD CONSTRAINT moderation_actions_target_kind_check CHECK (target_kind IN ('post', 'offering', 'comment', 'profile', 'message', 'review'));
