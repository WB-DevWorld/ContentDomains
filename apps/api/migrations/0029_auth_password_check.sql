-- M-045: a sign-in flow can be a password check for sensitive actions and staff work.
-- Additive: widens the allowed intents; existing rows stay valid.
ALTER TABLE auth_oidc_states DROP CONSTRAINT IF EXISTS auth_oidc_states_intent_check;
ALTER TABLE auth_oidc_states ADD CONSTRAINT auth_oidc_states_intent_check CHECK (intent IN ('login', 'signup', 'reauth'));
