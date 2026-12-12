-- One current studio draft per account. Discarding it does not delete media.
CREATE TABLE IF NOT EXISTS post_drafts (
  account_id uuid PRIMARY KEY REFERENCES accounts(id),
  generation uuid NOT NULL,
  version integer NOT NULL CHECK (version >= 1),
  caption text NOT NULL DEFAULT '',
  private_context text NOT NULL DEFAULT '',
  media_ids uuid[] NOT NULL DEFAULT '{}',
  narration_asset_id uuid,
  narration_visibility text NOT NULL DEFAULT 'public' CHECK (narration_visibility IN ('public', 'private')),
  collection_id uuid,
  place_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (char_length(caption) <= 5000),
  CHECK (char_length(private_context) <= 20000),
  CHECK (cardinality(media_ids) <= 4)
);
