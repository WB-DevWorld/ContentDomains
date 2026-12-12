-- M-051: a sign-in flow can be a quiet return check (prompt=none) after a session ran out.
-- Additive: widens the allowed intents; existing rows stay valid.
ALTER TABLE auth_oidc_states DROP CONSTRAINT IF EXISTS auth_oidc_states_intent_check;
ALTER TABLE auth_oidc_states ADD CONSTRAINT auth_oidc_states_intent_check CHECK (intent IN ('login', 'signup', 'reauth', 'silent'));
