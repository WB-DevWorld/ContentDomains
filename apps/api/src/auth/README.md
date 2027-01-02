# AccessLobby-only Matlao authentication

This implements the public personal-account slice. It does not collect passwords,
offer a second identity provider, grant an account from email matching, or enable
a local-owner bypass.

## Configuration for Cursor

AccessLobby staging client
matlao-staging is active on the new AccessLobby staging (16 December 2026), with
authorization code, PKCE S256 and a client secret kept only on the server. The
history below is about the earlier staging client, which had no secret. Protected
HTTPS works. Earlier unverified callbacks were refused before
resolveAndAdmit and created no local account/session.

The latest owner/operator report records the intended verified member's successful
sign-in at 23:51 UTC on 9 December 2026: one personal Free account, owner membership
and one active session. A refused attempt was a different unverified identity.
The earlier zero-account count was at 23:50, before this success. The 10 December
operator follow-up reports repeated account reuse, ordinary local logout/SSO
re-entry and API restart survival at 00:26 UTC. The first session expired after
about five minutes under the shorter provider lifetime; historical rows are not
active sessions. Provider/all-app logout, independent-user isolation and new signup
remain untested. Later uploads demonstrated stale UI and lost retry state at
expiry; the source repair now preserves work in the original tab, pins recovery to
the same person/account and adds owned-asset resume. Deployment/live acceptance
are separate from the local fixture tests.
See ../../../../docs/STAGING-SETUP-RECORD-2026-12-09.md for the reported chronology
and ../../../../docs/STAGING-NEXT-STEPS.md for remaining acceptance.

Do not repeat the completed client request/proof/review/activation or targeted
verification for this member. ../../../../docs/ACCESSLOBBY-EMAIL-VERIFICATION.md
retains the authorized procedure for other explicit account-verification work.
Production remains separately unqualified; preserve issuer/application boundaries
and keep credentials out of source.

Required server settings:

- AUTH_MODE=accesslobby. Any other value leaves sign-in unavailable.
- NODE_ENV=production in both public deployments.
- APP_ORIGIN: exact HTTPS Matlao origin, independently set for staging/production.
- ACCESSLOBBY_ISSUER: exact approved issuer, including its realm path.
- ACCESSLOBBY_API_URL: approved versioned identity API base; distinct from issuer.
- ACCESSLOBBY_CLIENT_ID: that environment's activated, approved client ID.
- ACCESSLOBBY_CLIENT_SECRET: only if the registered client uses client_secret_basic.
  The supported public-client method uses PKCE and no secret.
- AUTH_ENCRYPTION_KEY: 32 cryptographically random bytes encoded as canonical
  base64. Keep it in managed server secrets. Changing it invalidates encrypted
  flows/session capabilities; coordinated key rotation is not implemented yet.
- SESSION_LIFETIME_SECONDS: 60–2592000 (30 days, M-045), default 3600. Without
  renewal the session ends with AccessLobby's short-lived tokens and receipt, so
  the longer limit only matters with ACCESSLOBBY_SESSION_RENEWAL_ENABLED=true.
  STAFF_SESSION_LIFETIME_SECONDS stays at most 3600. No frontend action can
  extend an expired receipt.
- MATLAO_SIGNUP_MODE: open (default) or invite (M-066); MATLAO_INVITES_PER_MEMBER (codes per member per UTC month, default 3; M-090). Both are defaults only: Admin › Invites overrides them once saved
  0–20, default 3.
- AUTH_TRUST_CF_CONNECTING_IP: literal true/false, default false. Every request
  reaches the API from the web container, so the socket address is the same for
  all visitors and a per-socket sign-in budget is one budget for everybody. Set
  true only when the deployment is reachable solely through Cloudflare, which
  overwrites CF-Connecting-IP. Each visitor then gets 30 sign-in starts a minute,
  with a 2,000-a-minute backstop for all starts together. A missing or malformed
  header falls back to the socket budget of 100.
- ACCESSLOBBY_SESSION_RENEWAL_ENABLED: literal true/false, default false. Enable
  only after qualifying the existing client's online refresh lifetime and replay
  policy. The backend may proactively use an actually issued, bounded encrypted
  online refresh credential through the discovered token endpoint, while the old
  receipt is still active. It must obtain fresh receipt/admission, preserve all
  identity/session bindings and never move the original absolute local deadline.
  A committed one-use claim prevents replay after an uncertain result or crash.
  There is no public Matlao refresh route; /auth/me may trigger the bounded
  server-side renewal. Legacy/missing-credential/expired sessions use Code+PKCE.
  See ../../../../docs/SESSION-UPLOAD-RECOVERY.md for details and qualification.

The callback is APP_ORIGIN + /api/auth/callback and issuer logout returns to
APP_ORIGIN + /. Check that these match the existing approved registration.
If existing routes differ, adapt the consumer route mapping in a reviewed change;
do not silently alter the identity-provider client or allow arbitrary callbacks.

The first-party client must be active and admit the intended users. Public launch
normally uses authenticated_open admission. The client needs access-token audience
accesslobby-api and its own azp. The callback requires verified email, exact ID
token audience, nonce, subject/session binding and RS256 signature validation.

New sessions require both the current /v1/me peer-session receipt and a positive
/v1/application-entry response. There is deliberately no legacy missing-receipt,
allowlist or missing-admission fallback. Missing deployment settings return 503;
anonymous /me returns 401. Do not describe configuration presence as a verified
live sign-in.

## Browser/API contract

- GET /api/auth/login?returnTo=/path starts Authorization Code + PKCE S256.
- GET /api/auth/signup?returnTo=/path adds prompt=create at the existing issuer.
- GET /api/auth/callback consumes the browser-bound, expiring, single-use flow.
- GET /api/auth/me returns account, user, csrfToken, current effective expiresAt
  (UTC ISO) and enabled capabilities. This is current authority, not cookie expiry.
- POST /api/auth/logout requires exact Origin and x-csrf-token. The JSON scope is
  this_app (default) or all_connected_apps.

Use neutral Sign in / Create account labels. Credentials are entered at the
AccessLobby-controlled authentication origin. No native credential-proxy contract
has been established. The redirect completes at Matlao with a host-only HttpOnly
cookie; the HTTPS session cookie has the __Host- prefix.

All state/session endpoints are no-store. PKCE verifiers, receipts and retained
provider tokens are encrypted at rest. Browser/session tokens are stored as
hashes. Provider credentials and JWTs must never be copied into logs or errors.

The local session is rechecked against current local membership and account plan.
Receipt checks occur at the negotiated interval, at most 30 seconds; reads permit
only the negotiated outage grace, at most 90 seconds, measured from the last
successful check's start. Mutations always recheck and have no outage grace.
Expired/revoked sessions cannot be revived by an older response. Local logout
works during issuer outage. All-app logout first ends this local session, then
requests central browser-session ending and returns the issuer confirmation URL;
the API does not claim that browser confirmation or every peer has completed.

No Matlao backchannel endpoint is implemented in this slice. Do not register one
that returns a placeholder success. Receipt reconciliation is the current
revocation mechanism; qualify its live behavior before launch. Acting for an
organization is off unless MATLAO_ORGANIZATIONS=true. AccessLobby's read-only
/v1/my-organizations says which organizations a person shares (M-149: memberships
v0.3, where they choose one, with v0.1 as the fallback); Matlao rechecks it live
and enforces roles itself. Organization creation stays in AccessLobby's portal.
An owner can hand their own profile to the organization (M-241,
profile-to-organization.ts): a new column that names an account must be put in one of its lists.

## Source and verification

Protocol design reviewed against WB-DevWorld/AccessLobby at
850c95a1921ee88c6fe3f2d987130033a4fb1626:
docs/integration-contract-v0.1.md, docs/consumer-onboarding.md, and the reference
consumer receipt/membership helpers. The POII donor
673a5d30afd1ac230cd0b4165250756700ffb4e6 supplies useful verification patterns but
its AccessLobby flow links only an existing owner. That flow is not copied as
public Matlao signup.

Tests use an isolated local issuer with genuinely signed RSA JWTs and an embedded
PostgreSQL engine, never production identities or credentials. They exercise
admission denial, required receipts, one-time browser binding, token substitution,
email non-linking, encryption, CSRF/Origin, revocation and outage behavior.

Before claiming production login: verify the activated client/redirect settings,
actual signup and verified-email completion, an existing-person login, local and
shared logout, denial/revocation, cookie handling through the deployed proxy,
database persistence after restart, and approved AccessLobby operational status.
The live staging discovery/API checks alone do not establish these outcomes.

Waitlist invites by email (M-104): `waitlist.ts` gives each waitlist entry a random due time (admin range, default 2–72 hours) and the worker emails due codes through `../mailer.ts` when `MATLAO_SMTP_URL` and `MATLAO_MAIL_FROM` are set on the worker. Without them invites are held, not skipped. The API sends too: **Send now** and **Send me a test email** in Admin › Invites use the API's own copy of the same settings and show the provider's answer (M-212). Taken by the provider is not arrived: look in the inbox.

### Mail provider: Forward Email (M-120)

The owner chose [Forward Email](https://forwardemail.net) for Matlao's outgoing mail
(waitlist invites and other invites) on 18 December 2026. Set on the worker only, in the
environment file of each environment:

```text
MATLAO_SMTP_URL=smtps://<alias>%40matlao.com:<generated password>@smtp.forwardemail.net:465
MATLAO_MAIL_FROM="Matlao <<alias>@matlao.com>"
```

- The user name is the full alias address with `@` written as `%40`; the password is the one
  Forward Email generates for that alias ("Generate Password" next to the alias). Any other
  character in the password that is not allowed in a URL must be percent-encoded too.
- Host `smtp.forwardemail.net`, port 465 with SSL/TLS (`smtps://`), as in Forward Email's
  [SMTP guide](https://forwardemail.net/en/guides/send-email-with-custom-domain-smtp) and
  [FAQ](https://forwardemail.net/en/faq), read 18 December 2026. Port 2465 is their other TLS
  port; 587 uses STARTTLS (`smtp://`), which this URL form does not need.
- Before it works: `matlao.com` must be added in Forward Email on a plan with outbound SMTP, and
  the domain needs Forward Email's DNS records: MX (`mx1.forwardemail.net`,
  `mx2.forwardemail.net`) and its TXT verification record, SPF including Forward Email, the
  DKIM and Return-Path records shown under Domains › Settings › Outbound SMTP Configuration,
  and a DMARC record. Outbound SMTP is approved for the domain once those records verify.
  Then create the alias with SMTP enabled and generate its password.
- **Blocked mail ports (M-120 addendum, 18 Dec 2026).** Some hosting providers block outgoing
  mail ports, so SMTP times out on staging. Set `FORWARDEMAIL_API_TOKEN` (Forward Email › My
  Account › Security › Developer Access) instead: the worker then sends through
  `POST https://api.forwardemail.net/v1/emails` on port 443, with the token as the Basic-auth
  user. When both are set, the API is used. `MATLAO_MAIL_FROM` is still required.
- Matlao's sign-in, verification and recovery mail stay with AccessLobby; this provider is only
  for mail Matlao itself sends.
- Nothing is sent until both variables are set and the worker restarts. Until then invites
  wait in Admin › Invites. Never commit the generated password; keep it in the server's
  environment file only.
