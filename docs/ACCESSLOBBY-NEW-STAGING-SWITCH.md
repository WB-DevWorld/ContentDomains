# Switch Matlao staging to the new AccessLobby staging

Prepared 15 December 2026. Status: **done, 16 December 2026**. Staging signs in through
`stagingiam.accesslobby.com`; the address, client and callback were read again on
23 December 2026. The steps below are kept as the record of the switch.

AccessLobby's runbook for its side is `docs/runbooks/move-matlao-to-new-staging.md`
in WB-DevWorld/AccessLobby (PR 213). This page is Matlao's side: what changes,
what happens to existing staging accounts, and how to test and undo.

## Where the old host appears in Matlao

The old AccessLobby staging host (its address is kept in the staging environment file, not in this repository) is **not in any
code, compose file or script**. Matlao reads every AccessLobby address from the
staging environment file at run time.

| Place | What it holds | Change needed |
| --- | --- | --- |
| `/etc/matlao/staging.env` on the staging server | `ACCESSLOBBY_ISSUER`, `ACCESSLOBBY_API_URL`, `ACCESSLOBBY_CLIENT_ID`, `ACCESSLOBBY_CLIENT_SECRET`, optional `ACCESSLOBBY_ACCOUNT_URL` | Yes: the switch itself |
| `docs/STAGING-SETUP-RECORD-2026-12-09.md` section 4 | Historical record of the old client | Add a note after the switch; keep the history |
| `ops/compose.yml`, `.env.example`, `scripts/check-env.mjs` | Variable names only, no host | None |
| `apps/web/next.config.ts` CSP | No AccessLobby host (sign-in is a server redirect) | None |
| Staging test data | Issuer `urn:matlao:test-data`, no AccessLobby link | None |

Matlao has no separate "AccessLobby web origin" setting. The only AccessLobby web
link is the optional `ACCESSLOBBY_ACCOUNT_URL` (Account and settings link).

## New values

| Variable | Old staging | New staging |
| --- | --- | --- |
| `ACCESSLOBBY_ISSUER` | the old issuer (as in `/etc/matlao/staging.env`) | `https://stagingiam.accesslobby.com/realms/accesslobby-first-party` (discovery read 15 Dec 2026: issuer matches exactly, all endpoints on the same origin, so Matlao's discovery check passes) |
| `ACCESSLOBBY_API_URL` | the old API address (as in `/etc/matlao/staging.env`) | `https://stagingapi.accesslobby.com` |
| `ACCESSLOBBY_CLIENT_ID` | `matlao-staging` | `matlao-staging` (new client in the new realm) |
| `ACCESSLOBBY_CLIENT_SECRET` | whatever the old client uses (empty if public) | **new secret from AccessLobby's step 5; never copy the old one** |
| `ACCESSLOBBY_ACCOUNT_URL` (if set) | old staging account page | `https://staging.accesslobby.com/account` |

Leave every other variable as it is, including `ACCESSLOBBY_SESSION_RENEWAL_ENABLED`
and `MATLAO_SIGNUP_MODE`.

## Values the new client must have (from Matlao's code)

AccessLobby's step 2 reads these from the old client; they must match:

- Callback: `https://staging.matlao.com/api/auth/callback` (APP_ORIGIN + `/api/auth/callback`)
- Sign-out return: `https://staging.matlao.com/`
- Back-channel logout: none. Matlao has no back-channel endpoint; do not register one.
- Authorization code + PKCE S256; access-token audience `accesslobby-api`; ID-token audience `matlao-staging`; verified email required.
- Sign-up uses `prompt=create`; silent sign-in uses `prompt=none`.

## What happens to existing staging accounts

Matlao keys a person on **issuer + subject** (and the AccessLobby person ID within
that issuer). Email never merges people. So after the switch:

- Every existing session is refused (each session row stores the old issuer), so everyone is signed out.
- Signing in through the new staging creates a **new, empty Matlao account**. The old account, its posts, follows and staff roles stay in the database but nobody can sign in to them.
- Test-data accounts are unaffected.

The switch therefore **does not need any data deletion**. "Start fresh" only
decides whether to tidy up the unreachable old accounts afterwards. That tidy-up
is a separate step and waits for the owner's explicit yes.

## Before the switch

1. **Invite codes.** If staging is invite-only (Admin > Invites, or `MATLAO_SIGNUP_MODE=invite`), every tester, the owner included, needs an unused code to create the new account. Make enough codes while still signed in on the old staging, or turn invite-only off on staging for the switch.
2. **Staff role.** The owner's admin role belongs to the old identity. After the owner's first new sign-in, an operator grants it again on the server: `node scripts/grant-review-role.mjs <new identity UUID> admin "<approval reference>"` with the protected `MIGRATION_DATABASE_URL`. Repeat for `account_manager` if wanted (needed for Curated accounts and switching into test-data accounts).
3. Keep a copy of the current `/etc/matlao/staging.env` for the undo.

## The switch (operator, on the staging server)

1. `cp -p /etc/matlao/staging.env /etc/matlao/staging.env.pre-new-accesslobby-$(date -u +%Y%m%dT%H%M%SZ)`
2. Edit the four (or five) values in the table above.
3. Run `node scripts/check-env.mjs` with that file, then recreate the API container with the same compose command `deploy-staging.sh` uses (`docker compose -p matlao --env-file … -f ops/compose.yml -f <routing> up -d api`). No image change and no migration.
4. `GET https://staging.matlao.com/api/auth/me` must answer 401 (not 503, which means a setting is missing or discovery failed).

## Tests on Matlao staging

1. Create account through `/api/auth/signup`, with email verification and an invite code if needed; land on the feed as a Free member.
2. Sign out, sign in again; the same Matlao account comes back.
3. Sign-in page shows "Sign in to Matlao" with the logo.
4. Both sign-out choices (this app, all apps).
5. After the role grant, `/admin` opens for the owner.
6. Renewal tests only if renewal is on.

## Undo

Copy the saved env file back and recreate the API container. Old-staging accounts
work again at once; accounts made on the new staging become unreachable until the
next switch. Nothing is deleted either way.

## Optional tidy-up (owner's yes only)

Old-issuer accounts can stay. If the owner wants them gone, use the existing
"Delete my account" path per account, or a reviewed one-off script that deletes
only rows whose identity issuer is the old issuer. Take a database backup first.
Never touch `urn:matlao:test-data`.
