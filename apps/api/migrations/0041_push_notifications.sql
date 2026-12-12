-- Notifications on phones and computers (M-061, 12 December 2026). Members turn them on
-- per device; the worker sends web push messages for new account notifications, with
-- quiet hours, a daily limit and a daily summary for new followers.
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS push_state text CHECK (push_state IN ('sent','skipped','held','digest','old'));
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS pushed_at timestamptz;
-- Notifications from before this release are never pushed.
UPDATE notifications SET push_state='old', pushed_at=now() WHERE push_state IS NULL;
CREATE INDEX IF NOT EXISTS notifications_push_pending ON notifications(created_at) WHERE push_state IS NULL;

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE CHECK (endpoint ~ '^https://' AND char_length(endpoint) <= 1000),
  p256dh text NOT NULL CHECK (p256dh ~ '^[A-Za-z0-9_-]{80,100}$'),
  auth text NOT NULL CHECK (auth ~ '^[A-Za-z0-9_-]{16,32}$'),
  failures integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS push_subscriptions_account ON push_subscriptions(account_id);

-- One record per push message actually sent, for the daily limit.
CREATE TABLE IF NOT EXISTS push_sends (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_sends_account ON push_sends(account_id, sent_at DESC);

CREATE TABLE IF NOT EXISTS notification_settings (
  account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The server's push identity (VAPID). The private key is sealed with
-- MATLAO_SETTINGS_ENCRYPTION_KEY and created on first use.
CREATE TABLE IF NOT EXISTS push_identity (
  id integer PRIMARY KEY CHECK (id = 1),
  public_key text NOT NULL,
  private_key_sealed text NOT NULL,
  subject text NOT NULL CHECK (subject ~ '^https://'),
  created_at timestamptz NOT NULL DEFAULT now()
);
