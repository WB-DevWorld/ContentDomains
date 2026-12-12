-- M-046: admins save AI provider keys in Matlao instead of on the server.
-- Keys are encrypted by the API and worker with MATLAO_SETTINGS_ENCRYPTION_KEY,
-- never returned to a browser; only the last four characters are kept readable.
CREATE TABLE IF NOT EXISTS platform_secrets (
  name text PRIMARY KEY CHECK (name IN ('openai_api_key', 'anthropic_api_key')),
  ciphertext text NOT NULL,
  last4 text NOT NULL CHECK (char_length(last4) = 4),
  updated_by uuid REFERENCES identities(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
