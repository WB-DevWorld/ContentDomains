-- Existing sessions keep their original short expiry. An issued online refresh
-- credential may renew short authority only within the original login deadline.
ALTER TABLE auth_sessions
  ADD COLUMN absolute_expires_at timestamptz,
  ADD COLUMN refresh_token_ciphertext text,
  ADD COLUMN refresh_expires_at timestamptz,
  ADD COLUMN oidc_nonce text,
  ADD COLUMN provider_auth_time bigint,
  ADD COLUMN credential_generation integer NOT NULL DEFAULT 0 CHECK (credential_generation >= 0),
  ADD COLUMN renewal_attempt_id uuid,
  ADD COLUMN renewal_attempted_at timestamptz,
  ADD CONSTRAINT auth_renewal_deadline CHECK (absolute_expires_at IS NULL OR expires_at <= absolute_expires_at),
  ADD CONSTRAINT auth_renewal_binding CHECK (refresh_token_ciphertext IS NULL OR
    (absolute_expires_at IS NOT NULL AND refresh_expires_at IS NOT NULL AND oidc_nonce IS NOT NULL)),
  ADD CONSTRAINT auth_original_auth_time CHECK (provider_auth_time IS NULL OR provider_auth_time > 0);

-- A committed claim removes the old credential before sending it to the issuer.
-- A crash cannot roll back that claim and replay a possibly consumed token.
-- Only the matching attempt and generation may install its replacement.
