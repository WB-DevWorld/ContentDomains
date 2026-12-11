ALTER TABLE accounts
  ADD COLUMN handle text,
  ADD COLUMN bio text NOT NULL DEFAULT '',
  ADD COLUMN portrait_asset_id uuid REFERENCES media_assets(id) ON DELETE SET NULL;

ALTER TABLE accounts
  ADD CONSTRAINT accounts_handle_shape CHECK (handle IS NULL OR handle ~ '^[a-z][a-z0-9_]{2,29}$'),
  ADD CONSTRAINT accounts_bio_length CHECK (char_length(bio) <= 5000);

CREATE UNIQUE INDEX accounts_handle_lower ON accounts (lower(handle)) WHERE handle IS NOT NULL;
