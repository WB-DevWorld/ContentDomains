CREATE TABLE IF NOT EXISTS collections (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS collections_owner_name ON collections(account_id, lower(name));

-- The catalogue starts empty. An authorized, reviewed import is required;
-- user requests do not become approved places or paid targeting areas.
CREATE TABLE IF NOT EXISTS places (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  parent_name text,
  region_name text,
  country_code char(2) NOT NULL,
  kind text NOT NULL DEFAULT 'locality',
  is_fine boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'retired', 'merged')),
  parent_id uuid REFERENCES places(id),
  aliases text[] NOT NULL DEFAULT '{}',
  source text,
  source_id text,
  source_license text,
  source_version text,
  replaced_by_id uuid REFERENCES places(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS places_country_name ON places(country_code, lower(name)) WHERE status = 'approved' AND is_fine;
CREATE UNIQUE INDEX IF NOT EXISTS places_source_identity ON places(source, source_id) WHERE source IS NOT NULL AND source_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS place_requests (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  name text NOT NULL,
  parent_name text NOT NULL,
  country_code char(2) NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'merged')),
  resolved_place_id uuid REFERENCES places(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS place_requests_pending_duplicate
  ON place_requests(account_id, lower(name), lower(parent_name), country_code) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS posts (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  client_request_id text NOT NULL,
  request_fingerprint text NOT NULL,
  collection_id uuid NOT NULL REFERENCES collections(id),
  domain_id text NOT NULL DEFAULT 'hair',
  place_id uuid NOT NULL REFERENCES places(id),
  caption text NOT NULL DEFAULT '',
  private_context text NOT NULL DEFAULT '',
  rights_confirmed_at timestamptz NOT NULL DEFAULT now(),
  rights_confirmed_by uuid REFERENCES identities(id),
  allow_public_narration_reuse boolean NOT NULL DEFAULT false,
  narration_asset_id uuid NOT NULL,
  narration_visibility text NOT NULL DEFAULT 'public' CHECK (narration_visibility IN ('public', 'private')),
  narration_transcript text,
  article text,
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('draft', 'processing', 'needs_review', 'published', 'failed', 'removed')),
  processing_message text,
  version integer NOT NULL DEFAULT 1,
  allow_service_attachments boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  UNIQUE (account_id, client_request_id)
);
CREATE INDEX IF NOT EXISTS posts_public_feed ON posts(created_at DESC, id DESC) WHERE status = 'published';
CREATE INDEX IF NOT EXISTS posts_owner ON posts(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS posts_collection ON posts(collection_id, created_at DESC);

-- media_assets is introduced by migration 0004, which adds these media FKs.
CREATE TABLE IF NOT EXISTS post_media (
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  PRIMARY KEY (post_id, asset_id),
  UNIQUE (post_id, position)
);

CREATE TABLE IF NOT EXISTS content_offerings (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  client_request_id text NOT NULL,
  request_fingerprint text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('product', 'service')),
  name text NOT NULL,
  description text NOT NULL,
  place_id uuid NOT NULL REFERENCES places(id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'removed')),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, client_request_id)
);
CREATE INDEX IF NOT EXISTS offerings_owner ON content_offerings(account_id, created_at DESC);
CREATE TABLE IF NOT EXISTS offering_areas (
  offering_id uuid NOT NULL REFERENCES content_offerings(id) ON DELETE CASCADE,
  place_id uuid NOT NULL REFERENCES places(id),
  PRIMARY KEY (offering_id, place_id)
);
CREATE TABLE IF NOT EXISTS offering_media (
  offering_id uuid NOT NULL REFERENCES content_offerings(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('image', 'video')),
  position integer NOT NULL,
  PRIMARY KEY (offering_id, asset_id),
  UNIQUE (offering_id, position)
);

CREATE TABLE IF NOT EXISTS enquiries (
  id uuid PRIMARY KEY,
  sender_account_id uuid NOT NULL REFERENCES accounts(id),
  recipient_account_id uuid NOT NULL REFERENCES accounts(id),
  client_request_id text NOT NULL,
  request_fingerprint text NOT NULL,
  offering_id uuid NOT NULL REFERENCES content_offerings(id),
  post_id uuid REFERENCES posts(id),
  offering_snapshot jsonb NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'responded', 'closed', 'reported')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sender_account_id, client_request_id),
  CHECK (sender_account_id <> recipient_account_id)
);
CREATE INDEX IF NOT EXISTS enquiries_recipient ON enquiries(recipient_account_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS enquiries_sender ON enquiries(sender_account_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS enquiry_messages (
  id uuid PRIMARY KEY,
  enquiry_id uuid NOT NULL REFERENCES enquiries(id),
  account_id uuid NOT NULL REFERENCES accounts(id),
  client_request_id text NOT NULL,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (enquiry_id, account_id, client_request_id)
);
CREATE INDEX IF NOT EXISTS enquiry_messages_thread ON enquiry_messages(enquiry_id, created_at, id);

CREATE TABLE IF NOT EXISTS post_comments (
  id uuid PRIMARY KEY,
  post_id uuid NOT NULL REFERENCES posts(id),
  account_id uuid NOT NULL REFERENCES accounts(id),
  client_request_id text NOT NULL,
  parent_id uuid REFERENCES post_comments(id),
  reply_to_id uuid REFERENCES post_comments(id),
  depth smallint NOT NULL CHECK (depth BETWEEN 1 AND 3),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 3000),
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id,account_id,client_request_id)
);
CREATE INDEX IF NOT EXISTS post_comments_order ON post_comments(post_id,created_at,id);
CREATE TABLE IF NOT EXISTS content_reports (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  post_id uuid NOT NULL REFERENCES posts(id),
  client_request_id text NOT NULL,
  reason text NOT NULL,
  details text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reviewing','resolved','dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id,client_request_id)
);
CREATE INDEX IF NOT EXISTS reports_pending ON content_reports(created_at) WHERE status='pending';
CREATE TABLE IF NOT EXISTS account_blocks (
  blocker_account_id uuid NOT NULL REFERENCES accounts(id),
  blocked_account_id uuid NOT NULL REFERENCES accounts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_account_id,blocked_account_id),
  CHECK (blocker_account_id <> blocked_account_id)
);
CREATE TABLE IF NOT EXISTS post_attachments (
  id uuid PRIMARY KEY,
  post_id uuid NOT NULL REFERENCES posts(id),
  offering_id uuid NOT NULL REFERENCES content_offerings(id),
  provider_account_id uuid NOT NULL REFERENCES accounts(id),
  kind text NOT NULL CHECK (kind IN ('own','third_party_service')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending_review','inactive')),
  relevance_note text NOT NULL DEFAULT '',
  reviewed_by uuid REFERENCES identities(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id,provider_account_id)
);
CREATE INDEX IF NOT EXISTS attachment_active_quota ON post_attachments(provider_account_id) WHERE status='active' AND kind='third_party_service';
