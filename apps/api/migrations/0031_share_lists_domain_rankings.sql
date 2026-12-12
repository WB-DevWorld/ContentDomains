-- M-047. Share lists (originally drafted as 0028; renumbered to 0031 on 12 December 2026). Plus and above share a collection, post or library file with a list of chosen
-- accounts instead of one. The 'person' setting keeps its name; its people move to
-- share tables. shared_with_account_id stays for rollback and is no longer written.
CREATE TABLE IF NOT EXISTS collection_shares (
  collection_id uuid NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_id, account_id)
);
CREATE INDEX IF NOT EXISTS collection_shares_account ON collection_shares(account_id);
CREATE TABLE IF NOT EXISTS post_shares (
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, account_id)
);
CREATE INDEX IF NOT EXISTS post_shares_account ON post_shares(account_id);
CREATE TABLE IF NOT EXISTS media_shares (
  asset_id uuid NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (asset_id, account_id)
);
CREATE INDEX IF NOT EXISTS media_shares_account ON media_shares(account_id);

INSERT INTO collection_shares(collection_id, account_id)
  SELECT id, shared_with_account_id FROM collections WHERE visibility='person' AND shared_with_account_id IS NOT NULL ON CONFLICT DO NOTHING;
INSERT INTO post_shares(post_id, account_id)
  SELECT id, shared_with_account_id FROM posts WHERE visibility='person' AND shared_with_account_id IS NOT NULL ON CONFLICT DO NOTHING;
INSERT INTO media_shares(asset_id, account_id)
  SELECT id, shared_with_account_id FROM media_assets WHERE visibility='person' AND shared_with_account_id IS NOT NULL ON CONFLICT DO NOTHING;

ALTER TABLE collections DROP CONSTRAINT IF EXISTS collections_visibility_check;
ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_visibility_check;
ALTER TABLE media_assets DROP CONSTRAINT IF EXISTS media_assets_visibility_check;
UPDATE collections SET shared_with_account_id=NULL WHERE shared_with_account_id IS NOT NULL;
UPDATE posts SET shared_with_account_id=NULL WHERE shared_with_account_id IS NOT NULL;
UPDATE media_assets SET shared_with_account_id=NULL WHERE shared_with_account_id IS NOT NULL;
ALTER TABLE collections ADD CONSTRAINT collections_visibility_check CHECK (
  (visibility IN ('public', 'private', 'person') AND link_token IS NULL)
  OR (visibility = 'link' AND link_token ~ '^[A-Za-z0-9_-]{32,64}$'));
ALTER TABLE posts ADD CONSTRAINT posts_visibility_check CHECK (
  (visibility IN ('public', 'private', 'person') AND link_token IS NULL)
  OR (visibility = 'link' AND link_token ~ '^[A-Za-z0-9_-]{32,64}$'));
ALTER TABLE media_assets ADD CONSTRAINT media_assets_visibility_check CHECK (
  (visibility IN ('public', 'private', 'person') AND link_token IS NULL)
  OR (visibility = 'link' AND link_token ~ '^[A-Za-z0-9_-]{32,64}$'));

-- A post can follow its collection's setting and a file can follow the post it is in,
-- or keep its own. A following post holds a copy of the collection's setting, renewed
-- whenever the collection's setting changes.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS privacy_from text NOT NULL DEFAULT 'own'
  CHECK (privacy_from IN ('own', 'collection'));
ALTER TABLE media_assets ADD COLUMN IF NOT EXISTS privacy_from text NOT NULL DEFAULT 'own'
  CHECK (privacy_from IN ('own', 'post'));

-- Content domains an admin has switched on. Hair is on. Switching a domain on opens its
-- rankings; publishing in other domains stays closed until that capability is built.
CREATE TABLE IF NOT EXISTS content_domains (
  id text PRIMARY KEY CHECK (id ~ '^[a-z][a-z-]{1,39}$'),
  active boolean NOT NULL DEFAULT false,
  changed_by uuid REFERENCES identities(id),
  changed_at timestamptz
);
INSERT INTO content_domains(id, active) VALUES
  ('hair', true), ('tailoring', false), ('nails', false), ('makeup', false), ('event-styling', false),
  ('cakes', false), ('photo-video', false), ('interior-styling', false), ('furniture', false),
  ('architecture', false), ('interior-finishes', false), ('outdoor-fabrication', false), ('gifts', false),
  ('occasion-design', false), ('brand-design', false), ('catering', false), ('accessories', false),
  ('commercial-spaces', false), ('experiences', false), ('technology', false)
ON CONFLICT (id) DO NOTHING;

-- Rankings in any domain: the topic is named by staff, and a list can cover everyone.
ALTER TABLE ranking_lists DROP CONSTRAINT IF EXISTS ranking_lists_topic_check;
ALTER TABLE ranking_lists ADD CONSTRAINT ranking_lists_topic_check CHECK (length(topic) BETWEEN 2 AND 80);
ALTER TABLE ranking_lists DROP CONSTRAINT IF EXISTS ranking_lists_audience_check;
ALTER TABLE ranking_lists ADD CONSTRAINT ranking_lists_audience_check CHECK (audience IN ('female', 'male', 'everyone'));
ALTER TABLE ranking_lists DROP CONSTRAINT IF EXISTS ranking_lists_domain_fk;
ALTER TABLE ranking_lists ADD CONSTRAINT ranking_lists_domain_fk FOREIGN KEY (domain_id) REFERENCES content_domains(id);
