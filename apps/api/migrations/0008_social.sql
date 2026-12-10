-- Follows, likes and private saves for the connected v10 feed.
-- Free accounts accept a new incoming follow only after they follow 20
-- accounts. Existing follows stay until an unfollow or a block. A grace row
-- covers an involuntary loss at that threshold for 72 hours.

CREATE TABLE account_follows (
  follower_account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  followee_account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_account_id, followee_account_id),
  CHECK (follower_account_id <> followee_account_id)
);
CREATE INDEX account_follows_incoming ON account_follows (followee_account_id, created_at DESC);

CREATE TABLE account_follow_grace (
  account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  until_at timestamptz NOT NULL
);

CREATE TABLE post_likes (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, post_id)
);
CREATE INDEX post_likes_post ON post_likes (post_id);

CREATE TABLE post_saves (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, post_id)
);
CREATE INDEX post_saves_account ON post_saves (account_id, created_at DESC);
