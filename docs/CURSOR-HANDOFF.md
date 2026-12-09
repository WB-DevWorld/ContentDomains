# Cursor: qualify Matlao staging infrastructure

## Current instruction and authority

The owner's latest instruction is: **skip frontend work and focus on everything
else required to qualify staging.** Complete the already authorized infrastructure,
identity, private storage, publishing/review, enquiry and recovery work. Do not ask
for generic permission to start or reactivate an already approved subscription.

Repository: WB-DevWorld/ContentDomains. Branch: feat/production-foundation.
Staging: ubuntu@49.12.212.170. Production 49.13.152.39 is a separate later acceptance.

Read AGENTS.md, STAGING-SETUP-RECORD-2026-12-09.md, STAGING-NEXT-STEPS.md,
LAUNCH-STATUS.md, API-CONTRACT.md and OPERATIONS.md. The current user instruction
overrides older requests in these files to continue the v8 frontend port.

The shell commit 890802bbf6e42adb9eb208d1a4b98c655c6846df passed
[CI 48356794656](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48356794656),
with publication skipped. Fetch current branch state without overwriting local
work. Do not redeploy that frontend as part of this task.

## Preserve the accepted deployment

Running web: b9b44bf, manifest
127.0.0.1:5000/matlao-web@sha256:927eadbd0e20d3ac4d02bd414ab2311f7b5953a6c8d7a6417735b5a6aba36287.

Running API/worker: bddf1a9, manifest
127.0.0.1:5000/matlao-api@sha256:e647224beb1df0404566a31ef53465ac6a93e3e5dd0dbb7765bea29228021032.

Preserve project matlao, volume matlao_postgres_data, private matlao-api alias,
current authentication encryption key and restricted database roles. Keep API and
PostgreSQL without public host ports. Existing headless shops and AccessLobby are
neighboring applications, not resources to reconfigure for this task.

The active AccessLobby application/client is
5ce18982-9c43-4a08-ac8f-0b070cedbd87 / matlao-staging. Public AuthCode + PKCE S256,
no secret; callback https://staging.matlao.com/api/auth/callback and logout
https://staging.matlao.com/. Do not repeat its request, proof, review or activation.

## Work in this order

1. **Refresh and preserve the operational record.** Take protected timestamped
   snapshots of the current environment/Compose/router settings before mutation.
   Keep all resource/configuration identities, public certificate metadata, test
   results and rollback references in STAGING-SETUP-RECORD-2026-12-09.md. The existing
   Windows Markdown and b2-staging.env reportedly both contain the B2 secret.
   Preserve the secret only in protected storage and redact the readable record.
   Do not paste, upload or commit those original secret-bearing files.

2. **Finish protected staging ingress.** Cloudflare is already signed in in your
   reported browser, and Zero Trust Free was explicitly approved and activated:
   team tight-boat-a90d. Create the exact-host Access application for known intended
   testers and all paths. AccessLobby remains app login. Test compatible Access
   cookies and preserve the full callback; do not add a public callback bypass.

   Follow section 3 of STAGING-NEXT-STEPS.md. Reuse an established, maintained origin
   JWT verifier scoped only to Matlao if one exists. Otherwise use an isolated
   cloudflared tunnel with Protect with Access, required=true, the exact team/AUD,
   and the old direct Matlao route disabled. Do not assume ordinary Traefik has its
   Hub-only JWT feature, or improvise a header-presence/IP-spoofable gate. Choose one
   supported ingress model, document it and continue; do not ask the owner to repeat
   the general staging authorization.

   If keeping public Traefik ingress, the stored staging DNS target 164.132.87.74
   must become the intended 49.12.212.170 after protection is established. Inspect
   A/AAAA/CNAME and origin overrides. Verify/issue the exact-host certificate using
   the existing server-held key/CSR; issuance is not yet proved. Use a hostname
   Configuration Rule for Full (strict), preserving the zone's current Full mode
   for other hosts. If using Tunnel, publish its CNAME instead and record why the
   prepared origin certificate is not needed for its private hop. Do not implement
   both paths or change a shared-host firewall/trust policy as a shortcut.

   Verify authorized/unapproved access and callback continuity through the hostname.
   Test invalid assertions/forged IP headers at the origin verifier or local tunnel
   connector separately; an edge rejection does not prove origin enforcement.
   Confirm the old direct-origin route cannot bypass the gate and neighbors still work.

3. **Run real identity acceptance immediately.** It does not require B2. Complete
   verified-person sign-in, callback, application admission, personal Free account,
   /api/auth/me, CSRF-protected mutation, second-user isolation, repeated-login
   identity stability, local logout, expiry/revocation and API-restart persistence.
   Then test new registration and actual inbox verification through AccessLobby.
   Preserve email_verified=true. Do not toggle the shared realm or manufacture a
   verified claim. Label assisted verification as a supervised beta if self-service
   registration is still blocked; record and address that exact gap.

4. **Qualify B2 already provisioned.** Reuse private bucket matlao-staging-media,
   eu-central-003, runtime key matlao-staging-runtime and the five B2 values already
   loaded in /etc/matlao/staging.env. Do not recreate the bucket or demand the master
   key. Read the v4 authorization capability metadata safely inside the API container;
   print no credentials or authorization token. Bucket-only and Read and Write do
   not determine exact administrative permissions. Newer official docs supersede
   the old categorical claim that a bucket-only key cannot have writeBuckets.

   Current application code uses object Put/Head/Copy/Get/Delete, not ListBuckets.
   Missing listAllBucketNames alone is not a blocker or reason to broaden the key.
   If actual unnecessary administration is present, verify a narrower replacement
   before switching and revoking the old key. Use a separate protected operator
   credential for bucket settings. Read back CORS/privacy/encryption/lifecycle.

   Exercise the running SDK's actual operations on unique disposable objects and
   clean up exact versions. Then test browser image/audio upload, completion,
   original copy, worker processing, private read and library reuse. Retain the
   exact-origin PUT/GET/HEAD/content-type CORS rule. Browser JS must not set
   Content-Length. Test ownership/unsigned-read/CORS failures. Check for blocked
   jobs; restarting the worker does not automatically retry them.

5. **Complete the existing publishing/enquiry path.** Grant the intended verified
   local reviewer with the audited operator script. Approve a small genuine fine
   locality set. Publish one image/narration post through grounded human review;
   confirm transcript, >=300 useful article words, owner notification, second-device
   visibility and private-source exclusion. Test an illustrated offering, durable
   enquiry/reply, unrelated-user denial and a report reaching/resolving in staff
   review. Do not enable unimplemented commercial benefits or simulated records.

6. **Prove populated recovery and report.** Produce an encrypted off-host populated
   DB backup; retrieve and restore separately. Check sample relationships and
   separately verify roles, encryption-key recovery, media availability/recovery
   and configuration. The old empty-schema restore is not this evidence. Preserve
   the current artifact/configuration rollback pair and database; no compose down
   -v and no old empty dump restored over new records.

## Completion and dependencies

Use the owner's existing Cursor browser sessions for provider work; do not assume
sessions from another agent or browser are shared. If an account expires or a tester
identity is missing, ask only for that exact manual input and continue independent
work. No repeated request to activate the approved Free plan is needed.

If a backend/operations defect blocks acceptance, make a bounded fix with meaningful
verification and record exactly which component image changed. No frontend port,
new theme, prototype import or routine frontend redeployment belongs to this task.

Return PASS/FAIL/BLOCKED/NOT RUN for ingress, identity/signup, B2 capabilities and
browser processing, publication/privacy/enquiry/reporting and recovery. Include
source/image/configuration identities, timestamps, record link and exact rollback.
A healthy container or 303 login start is not a completed user journey.

Finish qualified staging before forecasting public production. Production still
needs an approved identity environment and separate configuration/storage/recovery.
Do not use the staging issuer silently or call personal-login acceptance the full
commercial Matlao launch. The 11 December target remains a goal subject to this
actual evidence.
