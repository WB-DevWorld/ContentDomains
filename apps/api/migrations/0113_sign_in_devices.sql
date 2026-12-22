-- A short name for the browser behind each sign-in, such as "Chrome on Android" (M-146,
-- 22 December 2026), so members can tell their sign-ins apart and end one. The browser's
-- full description and the network address are not stored here. Additive only.
-- NULL means the sign-in is older than this change, or the browser was not recognised.
-- Rollback: drop both columns and the index. Sign-ins keep working; the list shows no device names.
ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS device text CHECK (char_length(device) <= 60);
CREATE INDEX IF NOT EXISTS auth_sessions_identity_open ON auth_sessions(identity_id) WHERE revoked_at IS NULL;
-- True when the member ended this sign-in from another device. That browser must then enter the
-- password again, instead of AccessLobby's remembered sign-in opening the account by itself.
ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS ended_elsewhere boolean NOT NULL DEFAULT false;
