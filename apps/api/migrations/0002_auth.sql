ALTER TABLE identities ADD COLUMN accesslobby_person_id uuid;
CREATE UNIQUE INDEX identities_accesslobby_person_unique
  ON identities(issuer, accesslobby_person_id) WHERE accesslobby_person_id IS NOT NULL;

CREATE TABLE auth_oidc_states (
  state_hash text PRIMARY KEY,
  binding_hash text NOT NULL,
  nonce text NOT NULL,
  verifier_ciphertext text NOT NULL,
  return_to text NOT NULL,
  intent text NOT NULL CHECK (intent IN ('login', 'signup')),
  issuer text NOT NULL,
  client_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_oidc_states_expiry ON auth_oidc_states(expires_at);

CREATE TABLE auth_sessions (
  id uuid PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  identity_id uuid NOT NULL REFERENCES identities(id),
  active_account_id uuid NOT NULL REFERENCES accounts(id),
  issuer text NOT NULL,
  client_id text NOT NULL,
  subject text NOT NULL,
  provider_sid text NOT NULL,
  provider_issued_at timestamptz NOT NULL,
  receipt_ciphertext text NOT NULL,
  access_token_ciphertext text NOT NULL,
  id_token_ciphertext text NOT NULL,
  receipt_expires_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  last_verified_at timestamptz NOT NULL,
  check_after_seconds integer NOT NULL CHECK (check_after_seconds BETWEEN 1 AND 30),
  offline_grace_seconds integer NOT NULL CHECK (offline_grace_seconds BETWEEN 1 AND 90),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (offline_grace_seconds >= check_after_seconds)
);
CREATE INDEX auth_sessions_identity ON auth_sessions(identity_id);
CREATE INDEX auth_sessions_expiry ON auth_sessions(expires_at);
CREATE INDEX auth_sessions_provider ON auth_sessions(issuer, client_id, provider_sid);

CREATE TABLE auth_login_limits (
  bucket_key text PRIMARY KEY,
  hits integer NOT NULL,
  expires_at timestamptz NOT NULL
);
