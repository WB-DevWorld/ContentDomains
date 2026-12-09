# AccessLobby-only Matlao authentication

This implements the public personal-account slice. It does not collect passwords,
offer a second identity provider, grant an account from email matching, or enable
a local-owner bypass.

## Configuration for Cursor

The owner's latest 9 December staging report records completed AccessLobby
activation at 15:40:25 UTC. Registry application
5ce18982-9c43-4a08-ac8f-0b070cedbd87 / client matlao-staging is active, with a
public authorization-code/PKCE S256 profile and no client secret. The approved
client ID is in the protected staging environment. Protected public HTTPS now works;
the latest callback reached Matlao and was refused for email_verified=false with
no local account/session creation. Successful /v1/me receipt, application admission
and session remain unaccepted: validateTokens rejects before resolveAndAdmit.
Cursor now reports that the authorized operator sent the exact member's Verify
Email action with a 12-hour expiry. Mailbox completion remains pending. Follow
../../../../docs/ACCESSLOBBY-EMAIL-VERIFICATION.md from mailbox completion, then
use a fresh Matlao login; the refused callback cannot be replayed. Preserve the
activated client; do not repeat request, DNS proof,
independent review or provisioning. Production remains a separate unqualified
environment. Do not create an IAM-only replacement, alter legacy allowlists,
weaken issuer gates or put secrets into source control. See
../../../../docs/STAGING-NEXT-STEPS.md for current evidence and next steps.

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
- SESSION_LIFETIME_SECONDS: 60–3600, default 3600. Actual lifetime is the minimum
  of this limit, signed ID/access-token expiry and AccessLobby receipt expiry.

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
- GET /api/auth/me returns account, user, csrfToken and enabled capabilities.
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
revocation mechanism; qualify its live behavior before launch. Organization
management and acting as an organization are explicitly disabled. The current
AccessLobby peer contract provides read-only /v1/my-organizations; organization
creation belongs to its first-party portal. Enabling organizational publishing
needs a live membership selector and local account-role enforcement.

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
