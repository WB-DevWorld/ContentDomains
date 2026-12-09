-- These identity grants are provisioned by an operator. There is no self-grant API.
CREATE TABLE staff_roles (
  identity_id uuid NOT NULL REFERENCES identities(id),
  role text NOT NULL CHECK (role IN ('admin','moderator')),
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by uuid REFERENCES identities(id),
  PRIMARY KEY (identity_id,role)
);

ALTER TABLE posts ADD COLUMN article_origin text CHECK (article_origin IN ('human_reviewed','ai_assisted'));
ALTER TABLE posts ADD COLUMN reviewed_by uuid REFERENCES identities(id);
ALTER TABLE posts ADD COLUMN reviewed_at timestamptz;

CREATE TABLE post_reviews (
  id uuid PRIMARY KEY,
  post_id uuid NOT NULL REFERENCES posts(id),
  post_version integer NOT NULL,
  reviewer_identity_id uuid NOT NULL REFERENCES identities(id),
  transcript text NOT NULL,
  article text NOT NULL,
  article_word_count integer NOT NULL CHECK (article_word_count >= 300),
  facts_checked boolean NOT NULL CHECK (facts_checked),
  rights_reviewed boolean NOT NULL CHECK (rights_reviewed),
  transcript_checked boolean NOT NULL CHECK (transcript_checked),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id,post_version)
);

CREATE TABLE notifications (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  event_key text NOT NULL UNIQUE,
  kind text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  post_id uuid REFERENCES posts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);
CREATE INDEX notifications_account ON notifications(account_id,created_at DESC,id DESC);

ALTER TABLE content_reports ADD COLUMN resolved_at timestamptz;
ALTER TABLE content_reports ADD COLUMN resolved_by uuid REFERENCES identities(id);
ALTER TABLE content_reports ADD COLUMN resolution_note text;

CREATE TABLE place_reviews (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL UNIQUE REFERENCES place_requests(id),
  place_id uuid NOT NULL REFERENCES places(id),
  reviewer_identity_id uuid NOT NULL REFERENCES identities(id),
  evidence_note text NOT NULL,
  source_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
