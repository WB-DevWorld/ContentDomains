CREATE TABLE media_assets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL REFERENCES accounts(id),
 kind text NOT NULL CHECK(kind IN('image','video','audio')),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','uploaded','processing','ready','failed')),
 file_name text NOT NULL,
 object_key text NOT NULL UNIQUE,
 upload_key text NOT NULL UNIQUE,
 derivative_key text,
 content_type text NOT NULL,
 rendered_content_type text,
 byte_length bigint NOT NULL CHECK(byte_length>0),
 duration_seconds numeric,
 width integer,
 height integer,
 upload_expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_account ON media_assets(account_id,created_at DESC);
ALTER TABLE posts ADD CONSTRAINT post_narration_asset FOREIGN KEY(narration_asset_id) REFERENCES media_assets(id);
ALTER TABLE post_media ADD CONSTRAINT post_visual_asset FOREIGN KEY(asset_id) REFERENCES media_assets(id);
ALTER TABLE offering_media ADD CONSTRAINT offering_visual_asset FOREIGN KEY(asset_id) REFERENCES media_assets(id);

