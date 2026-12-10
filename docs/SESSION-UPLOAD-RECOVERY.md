# Session and upload recovery repair — 10 December 2026

## Why this change takes priority

The operator reported a real image upload reaching `ready`, followed by a
narration reservation left `pending` through repeated five-minute sessions.
The Library remained visually signed in after expiry. Asking the owner to keep
repeating sign-in and race the same deadline is not a release strategy.

The ready image is accepted browser/worker evidence. The narration is not:
3,612,204 bytes were reserved, but no decoded duration or processing job was
reported. Its intended 82-second duration is still unverified. The previously
reported 01:46 UTC reservation deadline may already have elapsed; inspect current
server state rather than copying that deadline into a new assumption.

Source inspection established four connected faults in the previous release:

1. Local session/cookie validity was capped by the shorter provider credentials.
   The issued online refresh credential, if any, was discarded.
2. The connected UI did not watch session expiry. A 401 then unmounted private
   pages, losing their in-memory File, reservation and unfinished form state.
3. An uncertain browser PUT could discard its asset ID; a lost initial response
   could allocate a second reservation. There was no owned-asset recovery action.
4. A successful server Copy followed by a lost response/commit could be retried
   against the mutable incoming key. Completion needed original-first custody.

The wording `Matlao took too long to respond` came from the API fetch deadline,
not from a measured storage transfer. It alone does not identify the stalled
request or establish that the bytes never reached storage. Record safe method,
route, status, elapsed time, asset ID and job outcome; never signed URLs/tokens.

## What is implemented

### Work-preserving sign-in

The browser reads the effective UTC `expiresAt`, checks `/auth/me` while visible
and on focus/connectivity return, and hides expired/unconfirmed private work.
An ordinary successful check keeps the editor mounted. Late responses from an
older session cannot invalidate the newly accepted one.

Library and Studio retain state only inside their mounted tab. React Activity
preserves the actual File/input state while cleaning up upload/request effects.
Media players pause when hidden. The original identity ID **and** account ID must
match before work is restored; a different identity cannot inherit it even if the
account is the same. Explicit discard starts a new, empty editor.

The user opens the existing AccessLobby login in another window and returns to
`/auth-complete/` through the existing registered callback. Only an untrusted
completion hint crosses windows; authority comes from a new `/auth/me` response.
Popup blocking/opener separation has a separate-tab and Check again fallback.
Unsent context is not written to local storage, session storage or IndexedDB.
Full navigation/reload/closing the original tab still loses its unsent form and
File object. A server-owned pending upload remains recoverable from the Library.

Reauthentication does not automatically publish or replay writes. Studio retains
the exact submission UUID for an unchanged retry and uses the newly confirmed
CSRF token. Reuse consent survives recovery but resets when the narration or
public/private choice actually changes.

### Recover the same upload

`POST /api/media/:id/resume` requires the current owner, mutation authority and
CSRF. It holds the asset row lock and checks processing history before recovery.

- Already received/processing/ready assets return their current state.
- The immutable server original is checked first. A valid existing original is
  accepted without copying over it, including an ambiguous earlier Copy result.
- With no original, valid incoming bytes are copied, independently checked and
  committed with one processing job. Available object VersionId is recorded and
  the worker reads that exact version, so a late Copy cannot change its source.
- If bytes are absent or the incoming size is wrong, the same eligible reservation
  receives another bounded upload permission. Size, format and quota stay fixed.
- Only a real 404 establishes absence. Denials, timeouts and other failures do
  not mint a replacement upload permission or overwrite an original.
- Expiry-swept failures can resume only without a process-media job, derivative or
  decoded duration. A real processing failure remains a processing failure.

The client preserves its asset ID on rejected/uncertain transfer and confirmation.
Its PUT has a finite timeout. A retry checks custody before resending; it asks for
the original file only when browser bytes are needed. New reservation requests
carry an account-scoped idempotency UUID before transport, so a lost response does
not create another row or charge. Changing file metadata under that UUID fails.

Neither recovery nor a B2 delete marker proves storage versions were reclaimed.
The original quota charge remains. Existing original/rendition retention and
private bucket controls remain in force.

### Optional bounded online renewal

`ACCESSLOBBY_SESSION_RENEWAL_ENABLED=false` is the default. The UI and upload repair
work with that setting. Do not enable it merely because discovery has a token URL
or a fresh token differs from the previous token.

When explicitly enabled for a qualified client, Matlao retains only an actually
issued, bounded online refresh credential, encrypted server-side. It uses the
discovered standard `refresh_token` grant, no new provider endpoint or scope.
No `offline_access`, password grant, realm-policy extension or browser token store
is involved. Legacy sessions or responses without the required online credential
keep their original deadline and use normal sign-in recovery.

Renewal begins proactively while the old receipt is still active. It checks the
old receipt, commits a one-use database claim removing the old credential, then
exchanges it once. It validates issuer/client/person/subject/provider-session and
verified-email bindings, resolves a new peer receipt and application admission,
then checks the old receipt again. A present refresh nonce must match; initial
login still requires its nonce. Only the same unrevoked claim/generation may
install the replacement. An uncertain response or process failure never restores
the possibly consumed old refresh credential.

The absolute local deadline remains anchored to the original login, at most the
existing configured one hour. Current token/receipt deadlines still control each
request. Logout, membership loss, provider denial and expiry cannot be undone by
renewal. Old receipt responses are generation-fenced. Ordinary read grace does
not extend credentials; mutations and sensitive reads still fail closed.

## Cursor: stage this repair, then recover the existing narration

Continue from the accepted protected staging environment. This document does not
claim that its source changes are already deployed. See the release record for
the old web/API digests and current rollback directory.

1. Fetch `feat/production-foundation` without overwriting local changes. Inspect the
   exact source diff, successful tests and CI for the selected commit. Use an
   isolated worktree if local work needs preserving. Do not reset or force-push.
2. Record the current API/worker/web images, database volume, migration checksums,
   tunnel override and protected environment locations. Take a new account/media
   backup and protect its off-host copy. Do not restore the earlier empty or
   pre-media dump over the live data. Keep secrets out of source and reports.
3. Build API/worker and web from the verified source; pin both images to digests.
   This is **not a web-only release**. Apply additive migrations `0006_auth_renewal`
   and `0007_media_upload_requests` using the established migration/runtime roles.
   Preserve the prior five migration bytes and the existing authentication key.
4. Keep `ACCESSLOBBY_SESSION_RENEWAL_ENABLED=false` for initial cutover. Update only
   Matlao staging API/worker and web, keeping its private `matlao-api` alias, DB
   volume, tunnel/gate, B2 bucket and neighboring applications. Add no public DB/API
   ports. Check readiness/source identities and the protected browser route.
5. In the existing approved browser, open Library. If authentication has ended,
   use the app's deliberate sign-in recovery and the intended verified member.
   Reuse AccessLobby SSO where available. Do not resume the old callback, request
   passwords in chat, manually mark email verified or repeat timed upload races.
6. Preserve the ready image. Find the existing narration reservation using the
   protected operator record. Choose **Resume upload** on that exact tile. If
   the server already has valid bytes, it should finalize them without another
   selection/PUT. If it asks for the original file, select that file and finish
   the **same** reservation. Do not delete the row or create another upload merely
   because its earlier deadline elapsed.
7. Confirm the narration becomes ready, its decoded duration qualifies, its private
   Library playback works, and only one processing job and one quota charge exist.
   Record the same asset ID and safe outcome. If storage HEAD is denied or the
   original length conflicts, report that exact category; do not relabel it absent.
8. Run one controlled expiry during an unfinished upload/editor. Confirm the paused
   view, same-owner return, preserved File/private fields and fresh CSRF. Confirm
   another verified identity cannot reveal or reuse that work. A new sign-in must
   reuse the same local Free account rather than creating another account.
9. Continue locality approval, reviewed publication, independent participant tests
   and encrypted populated restore from STAGING-NEXT-STEPS.md. The first image
   success does not establish audio/video, publication or recovery acceptance.

### Qualify renewal separately, then enable only when established

Use the existing registered public Matlao client. Read actual provider issuance,
online refresh lifetime and rotation/replay controls through the authorized
operator path. Record nonsecret settings and outcomes only. Test replay detection
with a disposable authorized session; do not replay the owner's active credential
or alter a shared realm to make a test pass.

The native profile must return a valid refreshed ID/access pair and a bounded
replacement online refresh credential. Confirm replay handling as required for
public-client refresh tokens, fresh peer receipt/application admission, and the
same durable person/session/client. Unsupported or unverified behavior leaves the
flag off; it does not block the work-preserving fallback or narration recovery.

After qualifying, enable the Matlao-only flag and establish a new normal login.
Existing sessions cannot gain a discarded refresh credential retrospectively.
Observe at least two renewal cycles past the old five-minute boundary, with the
same account and local session, advancing credential generation, current receipt
checks and an unchanged absolute deadline. Confirm API restart, concurrent calls,
local logout and applicable provider revocation. Treat unobserved cases honestly.

### Rollback

Keep the pre-repair image pair and full protected route/environment snapshot.
The two migrations are additive; do not reverse them or restore old data as normal
rollback. If an API repair must be rolled back, first stop new upload/recovery
actions and let accepted processing finish or pause the worker. Preserve pinned
object-version metadata; an older worker does not understand it. Reverting only
the web image can remove recovery controls while keeping durable records intact.
The renewal flag can be disabled independently; current authority still expires
at the validated token/receipt boundary.

## Verification recorded for this source change

- Frozen-lockfile installation succeeded; no dependency or lockfile change.
- Full API suite: **86 passed, zero failed/skipped**.
- Full web suite: **98 passed, zero failed/skipped**. This includes existing preview
  tests; the new connected recovery checks are separately identified in their files.
- Optimized Next.js production build, API build and both TypeScript checks passed.
- Real local Chromium/Next Studio exercise at 1280px: actual File, caption, private
  context, narration/collection/locality selection and per-use consent survived
  expiry and same-owner sign-in. A different identity sharing the same account
  stayed locked; explicit discard cleared it. No automatic post replay or browser
  exception occurred.
- Real local Chromium/Next Library exercise at 390px: an already-received upload
  finalized without File selection or PUT. A missing transfer kept its selected
  File across expiry and completed the same reservation with fresh CSRF: zero
  new reservations, one PUT and one completion. The ready image remained and the
  recovery header target was at least 44px. No browser exception occurred.
- Independent authentication review found a late-old-receipt denial/cache race;
  its regression failed before correction. Generation retries now force a fresh
  current receipt check without outage grace. A separate browser-response counter
  ignores stale 401s after renewal without aborting still-valid upload/post work.

GitHub CI/container status must be read for the selected commit; local tests do
not stand in for that run. The branch record and operator record must continue to
separate source, CI, deployed images and accepted live journeys.

## Evidence boundaries

Local browser tests use an isolated Next.js instance, Chromium and controlled API
fixtures. Server tests use signed disposable JWTs, PGlite and storage fixtures.
Those establish code behavior, not live AccessLobby/B2/Cloudflare qualification.
Record the exact test/CI and staging release separately. Do not declare production
ready from the earlier image upload or from this source change.

Protocol references: [OIDC refresh response](https://openid.net/specs/openid-connect-core-1_0.html#RefreshTokenResponse),
[OAuth refresh-token protection](https://www.rfc-editor.org/rfc/rfc9700.html#name-refresh-token-protection),
[React Activity state/effect behavior](https://react.dev/reference/react/Activity),
and the pinned AccessLobby contract/source reviewed at
`850c95a1921ee88c6fe3f2d987130033a4fb1626`.
