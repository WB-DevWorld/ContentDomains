# Matlao: unblock the existing account's genuine email verification

Prepared 9 December 2026 after the reported rejected staging callback. This is an
operator handoff, not a claim that an email was sent or a user was verified by this
documentation change. Preserve the accepted tunnel, Access policy, active client,
current images, database and authentication key.

## What the latest result establishes

The operator reports that the intended existing identity reached Matlao's public
callback and was refused with email_verified=false. No local account or session
was created. This is accepted evidence of the unverified-identity refusal path.
It is not a completed login or proof of an SMTP failure.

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

### Current handoff: administrator sign-in pending

The operator's later report records private-console HTTP 200 at 19:30 UTC on
9 December 2026. A dedicated Cursor-controlled Chrome window is at the master-realm
IAM administrator sign-in. There is no administrator session; the exact-user check
and verification action remain NOT RUN. No message has been sent.

The owner signs in there with the existing IAM administrator identity. Once
authenticated, confirm authority and select accesslobby-first-party as the realm
being managed before opening its Users list. Master is the operator's authentication
realm here, not the member's realm. Do not create another member in master or infer
that the ordinary member, Cloudflare tester or application reviewer can administer IAM.

If the owner does not know those administrator credentials, use the established
protected credential/recovery arrangement. Do not guess a default login, read secrets
into chat, replace the IAM database or perform an unreviewed administrator reset.
Record an unavailable operator credential as the precise blocker while continuing
independent frontend work.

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

- One verified account is enough to begin its session, CSRF, upload, processing,
  library-reuse and draft checks. Do not wait for three users to start these.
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
- The v10 shell at 06d3821 is implemented and included in successful CI at 538dedc,
  but not deployed. Continue the media/feed slice independently. A web cutover is
  a separately coordinated release; the email claim is not changed by that image.
- Begin populated recovery after qualifying records exist. Preserve the empty
  dump as historical evidence and never restore it over those records.

## Report the next concrete result

Use separate states for operator route available, action requested, email received,
mailbox action completed, fresh verified claim, peer admission, local account,
session/reuse/logout/restart, and self-service registration. Never publish SMTP
credentials, IAM tokens, verification links, signed media URLs or private recordings.
If a prerequisite fails, record its observed failure and continue independent work.

Update [the setup record](STAGING-SETUP-RECORD-2026-12-09.md) and
[the staging continuation](STAGING-NEXT-STEPS.md). Correct source references:

- Shell commit: 06d3821e7ef9e94c670483bba24d3207f937f6b2.
- Subsequent evidence commit / CI head: 538dedc001b0b91cf0856e081952856a99084c5a.
- CI run 48382404831: verify and both containers passed; publish skipped.
- Reported running sources remain web b9b44bf and API/worker bddf1a9.

## Primary evidence

- [AccessLobby consumer contract](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/docs/integration-contract-v0.1.md)
- [Existing targeted verification runbook](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/docs/runbooks/wordpress-verified-join-qualification.md)
- [Reconciled genuine-verification evidence](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/docs/qa/wordpress-jane-2026-11-25/README.md)
- [Scope-limited metadata helper](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/infra/scripts/iam-email-diagnostics.mjs)
- [AccessLobby login route](https://github.com/WB-DevWorld/AccessLobby/blob/850c95a1921ee88c6fe3f2d987130033a4fb1626/apps/web/app/auth/login/route.ts)
- [Keycloak 26.7 administration guide](https://www.keycloak.org/docs/26.7.0/server_admin/index.html)
- [Keycloak 26.7 Admin REST API](https://www.keycloak.org/docs-api/26.7.0/rest-api/index.html)
