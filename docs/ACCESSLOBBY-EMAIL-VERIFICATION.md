# Matlao: genuine email verification and first-session acceptance

The intended member completed the first verified Matlao login at 23:51 UTC on
9 December 2026. The 10 December operator follow-up reports repeat account reuse,
local logout/SSO re-entry, API restart survival at 00:26 UTC and a completed staging
web release. The initial session expired after about five minutes under the shorter
provider lifetime. These are supplied observations, not live checks repeated by
this documentation update. Preserve the accepted tunnel,
Access policy, active client, current images, database and authentication key.

## What the latest result establishes

Earlier unverified callbacks were correctly refused without local creation.
During the latest sequence, the refused attempt was a different unverified
identity; the intended member then signed in successfully at 23:51 UTC. The
23:50 zero-account observation predates that success. Preserve both outcomes
with their identities/times in the protected record.

Repeated account reuse, local logout/SSO re-entry and API restart continuity
are now reported passed. The next checks are real media publishing, expiry during
unfinished work, independent-user isolation and new-person signup. The current member does not need another
verification send. A successful assisted existing-member login does not establish
unassisted new-person signup.

The current code order is important:

1. AuthService.callback consumes the browser-bound, expiring login flow.
2. AccessLobbyClient.exchange validates the signed tokens, including email_verified.
3. Only a successful exchange proceeds to resolveAndAdmit, /v1/me and
   /v1/application-entry.
4. Only successful resolution/admission permits local account and session creation.

Therefore the reported false-claim callback does not establish downstream peer
receipt/application admission. Do not infer acceptance from the generic refusal
message or a separately decoded token. Keep raw tokens and authorization codes
out of reports; no extra manual code exchange is needed to repeat the finding.

## What AccessLobby already provides

Source reviewed: WB-DevWorld/AccessLobby at
850c95a1921ee88c6fe3f2d987130033a4fb1626.

- Its account page has no verification action. The recovery page points to resend
  on a native verification page; it does not itself initiate email verification.
- Its login handler accepts register, switch and operator intents. Do not invent
  an intent=verify-email route or inject a Keycloak-specific action into Matlao.
- Its public peer contract does not give Matlao IAM administration authority.
  The public AccessLobby web/API hold no IAM administrative credentials.
- Its existing operator runbook and reconciled qualification evidence record
  genuine targeted verification mail and mailbox completion while realm-wide
  verification remained off. That is historical evidence of a working route,
  not a guarantee of delivery to this account today.

Use the existing protected AccessLobby operator workflow. SSH root access,
Cloudflare approval and the application_reviewer role do not establish authority
to administer IAM users. Never give the public Matlao client that authority.

## Targeted procedure for this existing identity

### Current handoff: first verified member admitted

The authorized targeted send and mailbox action are complete for this member,
according to the supplied screenshots and subsequent successful login report.
At 23:51 UTC the intended identity reached the Matlao feed, with one personal
Free account, owner membership and one active session recorded by Cursor.

**Continue with media/publishing and focused expiry recovery in STAGING-NEXT-STEPS.md.**
Repeat login, local logout/re-entry, API restart and the web release are now reported
complete; do not restart those acceptance steps merely because older notes ask for them.
No repeat administrator sign-in, send or mailbox wait is required for this member.
The other unverified identity remains a separate account, not a failed verification
of the admitted member. Keep account identifiers and email-action links private.

Steps 1–4 below remain the procedure for another explicitly authorized account or
an actual future verification problem. They are not unfinished tasks for this one.

### 1. Inspect the exact account and established mail route

Through the already authorized private AccessLobby operator route, confirm the
exact intended existing user, enabled status, recorded mailbox, verification
state and availability of the VERIFY_EMAIL action. Match the identity to protected
login evidence; do not choose a different person by display name or replace its
email with the Cloudflare tester address. Keep the username/subject/mailbox in the
protected operator record rather than adding them to public Git.

Inspect the existing realm email configuration and relevant sanitized delivery
errors. Reuse the established route if healthy. A false claim or absent button is
not evidence that SMTP credentials need replacing. If blocked, identify the exact
missing operator permission, action, mail configuration, delivery or mailbox step.

Do not use or weaken the fixture helpers to reach this account:

- infra/scripts/iam-email-diagnostics.mjs is GET-only and deliberately accepts only
  synthetic al-qual-* users through private IAM or loopback on port 8080.
- infra/scripts/request-fixture-recovery-email.mjs is an unrelated, narrowly
  targeted UPDATE_PASSWORD recovery fixture for an already verified account.

Use the existing authorized operator session. If unavailable, present the actual
protected sign-in/step-up to the owner; do not extract, invent or broaden credentials.

### 2. Request one genuine verification action

For the authorized intended recipient, the native Keycloak 26.7 operator UI supports
Users -> exact user -> Credentials -> Credential Reset -> Verify Email -> Send Email.
Select only Verify Email. Record the chosen action expiry; this is not a request
to reset the password or change global session lifetimes.

The documented private operator API alternative is:

```http
PUT /admin/realms/{realm}/users/{user-id}/execute-actions-email
Content-Type: application/json

["VERIFY_EMAIL"]
```

This is an AccessLobby internal operator operation, not a new Matlao endpoint or
browser capability. Any actual invocation must use the authorized private route
and credential handling already established by AccessLobby operations.

For this supervised action, omit a custom application redirect. A custom redirect
must match the selected client's registration, and Matlao's callback expects an
OIDC authorization response with its transaction state. Do not point an email-action
completion directly at /api/auth/callback or widen the callback allow-list for it.

Leave the shared realm's verification policy unchanged. Assigning VERIFY_EMAIL
only to this user is another supported operator option, but it can affect that
user's next login through another client. Prefer the deliberate targeted message
for this current acceptance attempt. Preserve unrelated required actions.

### 3. Let the mailbox owner complete the real message

An accepted send request is not proof of delivery or mailbox control. The intended
person must receive and complete the genuine email action. Keep its link/action
token private. Record a sanitized completion result and actual observation time.
If expired, request a new ordinary action; do not replay or forge the previous one.
Do not administratively set emailVerified=true or manufacture a verified token.

### 4. Start a fresh Matlao login

After successful mailbox proof, begin a new /api/auth/login transaction through the
existing protected staging hostname. Use fresh state, nonce, code and PKCE verifier;
the rejected callback consumed its flow and cannot be replayed.

Confirm the same intended identity now has a freshly signed and fully validated
boolean email_verified=true. Then prove current /v1/me receipt and application
entry, exactly one personal Free account, its owner membership and the authenticated
/api/auth/me session. Re-enter to demonstrate account reuse rather than duplication.
Do not replace signature/issuer/audience/session checks with decoded claims.

## Continue work according to its actual dependencies

- The admitted member's baseline session checks have passed. Begin actual upload,
  processing, library reuse and post submission without waiting for three users.
  An approved locality is needed for submission, not media upload.
- Separate authorized AccessLobby identities are required for ownership isolation
  and participant/unrelated-user enquiry tests. Use isolated browser sessions;
  multiple tabs using one Matlao session do not establish isolation.
- Cloudflare tester permission and AccessLobby application identity are separate.
  An approved operator can exercise explicitly authorized test identities without
  opening staging to everyone. Add a person's gate access only when their browser
  needs it and the owner approves that exact person.
- Operator-assisted verification can qualify a supervised cohort. Unassisted
  new registration, verification initiation/resend, expiry and return to Matlao
  remain a separate AccessLobby acceptance gap before open self-service signup.
- Shell, media, social presentation and Studio approval copy through 84c3393 are
  now reported deployed to staging; CI run 48432276214 passed on that source.
  The live Create/Library routes were exercised. Proceed to actual media/review
  acceptance. Seamless credential renewal remains unsupported: include one
  controlled expiry-boundary check rather than changing shared realm lifetimes.
- A protected account-bearing dump and matching off-host copy now exist; restore
  is still unaccepted. Add populated media/publication recovery after those records
  exist. Preserve older dumps as history and never restore them over live records.

## Report the next concrete result

Use separate states for operator route available, action requested, email received,
mailbox action completed, fresh verified claim, peer admission, local account,
session/reuse/logout/restart, and self-service registration. Never publish SMTP
credentials, IAM tokens, verification links, signed media URLs or private recordings.
If a prerequisite fails, record its observed failure and continue independent work.

Update [the setup record](STAGING-SETUP-RECORD-2026-12-09.md) and
[the staging continuation](STAGING-NEXT-STEPS.md). Correct source references:

- Shell commit: 06d3821e7ef9e94c670483bba24d3207f937f6b2.
- Media commit: 3dff8641a62d9d7aca40483ed0fcf151449a677d.
- Social presentation commit: a23c5ae1adccd20d19ab053ac176f56c0e1c5179.
- Studio approval copy / current verified CI head: 84c3393c8bcb7bd5f7a388a5af726a301977569a.
- CI run 48432276214: verify and both containers passed; publish skipped.
- Reported running sources are now web 84c3393 and unchanged API/worker bddf1a9.
- Documentation-only bc8a3d7 passed CI run 48436051248; it is not the deployed web source.

## Primary evidence

- [AccessLobby consumer contract](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/docs/integration-contract-v0.1.md)
- [Existing targeted verification runbook](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/docs/runbooks/wordpress-verified-join-qualification.md)
- [Reconciled genuine-verification evidence](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/docs/qa/wordpress-jane-2026-11-25/README.md)
- [Scope-limited metadata helper](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/infra/scripts/iam-email-diagnostics.mjs)
- [AccessLobby login route](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/apps/web/app/auth/login/route.ts)
- [Keycloak 26.7 administration guide](https://www.keycloak.org/docs/26.7.0/server_admin/index.html)
- [Keycloak 26.7 Admin REST API](https://www.keycloak.org/docs-api/26.7.0/rest-api/index.html)
