-- Members can see where they are signed in to Matlao and end it from another device (M-146,
-- 22 December 2026). Additive only. Rollback: drop the three columns and the index.
--
-- A short name for the browser behind each sign-in, such as "Chrome on Android". The browser's
-- full description and the network address are not stored here. NULL means the sign-in is older
-- than this change, or the browser was not recognised.
ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS device text CHECK (char_length(device) <= 60);
CREATE INDEX IF NOT EXISTS auth_sessions_identity_open ON auth_sessions(identity_id) WHERE revoked_at IS NULL;
-- When the person last ended a sign-in from another device. A browser that is not still signed in
-- must then show a password entered after this moment, so AccessLobby's remembered sign-in
-- cannot reopen the account by itself. Kept on the person, because old sign-in rows are deleted.
ALTER TABLE identities ADD COLUMN IF NOT EXISTS password_needed_after timestamptz;
-- Who turned notifications on for a device. The account can be an organisation others share.
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS identity_id uuid REFERENCES identities(id) ON DELETE SET NULL;
